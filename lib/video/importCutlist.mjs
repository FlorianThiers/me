import { emptyProject, parseProject } from './schema.mjs';
import { applyDefaultTransitions, applyStyle } from './style.mjs';
import { sequencePlacements } from './timeline.mjs';

export function detectDelimiter(text) {
  const header = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  if (header.includes(';') && !header.includes(',')) return ';';
  return ',';
}

/** RFC-achtige CSV. `delimiter` is `,` of `;`. */
export function parseCsv(text, delimiter = detectDelimiter(text)) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < src.length; index += 1) {
    const char = src[index];
    if (quoted) {
      if (char === '"') {
        if (src[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === delimiter) {
      row.push(field);
      field = '';
      continue;
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && src[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      continue;
    }
    field += char;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  }
  return rows;
}

function parseNumber(raw, delimiter) {
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  const normalized = delimiter === ';' ? trimmed.replace(',', '.') : trimmed;
  return Number(normalized);
}

function lookupFile(clipMap, clipKey) {
  if (Object.prototype.hasOwnProperty.call(clipMap, clipKey)) return clipMap[clipKey];
  const trimmed = clipKey.trim();
  if (Object.prototype.hasOwnProperty.call(clipMap, trimmed)) return clipMap[trimmed];
  const asNumber = String(Number(trimmed));
  if (asNumber !== 'NaN' && Object.prototype.hasOwnProperty.call(clipMap, asNumber)) {
    return clipMap[asNumber];
  }
  return undefined;
}

/**
 * CSV-kolommen: id, clip, in, out, kind, ov, ovat, note.
 * `ov` is een index in `overlayTexts` (leeg = geen tekst). `ovat` is de start
 * binnen de clip; de tekst duurt 2 seconden.
 *
 * @param {object} input
 * @param {string} input.csv
 * @param {Record<string, string>} input.clipMap
 * @param {string[]} [input.overlayTexts]
 * @param {object} [input.meta]
 * @param {object | null} [input.style]
 */
export function importCutlist(input) {
  const errors = [];
  if (!input || typeof input.csv !== 'string') {
    return { ok: false, errors: ['csv: ontbreekt'] };
  }
  if (!input.clipMap || typeof input.clipMap !== 'object' || Array.isArray(input.clipMap)) {
    return { ok: false, errors: ['clipMap: moet een object clipnummer → bestandsnaam zijn'] };
  }
  const overlayTexts = input.overlayTexts ?? [];
  if (!Array.isArray(overlayTexts) || overlayTexts.some((item) => typeof item !== 'string')) {
    return { ok: false, errors: ['overlayTexts: moet een lijst teksten zijn'] };
  }

  const delimiter = detectDelimiter(input.csv);
  const rows = parseCsv(input.csv, delimiter);
  if (rows.length < 2) return { ok: false, errors: ['csv: geen datarijen'] };
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const expected = ['id', 'clip', 'in', 'out', 'kind', 'ov', 'ovat', 'note'];
  for (const column of expected) {
    if (!header.includes(column)) errors.push(`csv: kolom "${column}" ontbreekt`);
  }
  if (errors.length) return { ok: false, errors };
  const column = Object.fromEntries(expected.map((name) => [name, header.indexOf(name)]));

  const clips = [];
  const pendingOverlays = [];
  const seen = new Set();

  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index];
    const line = index + 1;
    const id = (row[column.id] ?? '').trim() || `c${index}`;
    if (seen.has(id)) {
      errors.push(`rij ${line}: dubbele id "${id}"`);
      continue;
    }
    seen.add(id);
    const clipKey = (row[column.clip] ?? '').trim();
    const file = lookupFile(input.clipMap, clipKey);
    if (typeof file !== 'string' || !file.trim()) {
      errors.push(`rij ${line}: geen bronbestand voor clip "${clipKey}"`);
      continue;
    }
    const inn = parseNumber(row[column.in] ?? '', delimiter);
    const out = parseNumber(row[column.out] ?? '', delimiter);
    if (!Number.isFinite(inn) || !Number.isFinite(out) || out <= inn || inn < 0) {
      errors.push(`rij ${line}: in/out ongeldig`);
      continue;
    }
    const kind = (row[column.kind] ?? '').trim().toLowerCase();
    if (!['talk', 'bed', 'vtalk', 'vbed'].includes(kind)) {
      errors.push(`rij ${line}: kind moet talk, bed, vtalk of vbed zijn`);
      continue;
    }
    const note = row[column.note] ?? '';
    clips.push({
      id,
      file: file.trim(),
      in: inn,
      out,
      kind,
      note: note.trim(),
      opacity: 1,
      audio: { volume: 1, fadeIn: 0, fadeOut: 0, muted: false },
      effects: [],
    });

    const ovRaw = (row[column.ov] ?? '').trim();
    if (!ovRaw) continue;
    const ov = Number(delimiter === ';' ? ovRaw.replace(',', '.') : ovRaw);
    if (!Number.isInteger(ov) || ov < 0 || ov >= overlayTexts.length) {
      errors.push(`rij ${line}: ov ${ovRaw} valt buiten de tekstlijst`);
      continue;
    }
    const ovatRaw = (row[column.ovat] ?? '').trim();
    const ovat = ovatRaw ? parseNumber(ovatRaw, delimiter) : 0;
    if (!Number.isFinite(ovat) || ovat < 0) {
      errors.push(`rij ${line}: ovat ongeldig`);
      continue;
    }
    pendingOverlays.push({
      id: `ov-${id}-${ov}`,
      text: overlayTexts[ov],
      ovat,
      clipId: id,
    });
  }
  if (errors.length) return { ok: false, errors };
  if (!clips.length) return { ok: false, errors: ['csv: geen clips'] };

  const meta = input.meta ?? {};
  let project = emptyProject(meta.title?.trim() || 'Knipplan');
  project.meta.sourceDir = meta.sourceDir ?? '';
  project.meta.proxyDir = meta.proxyDir ?? '';
  if (meta.fps) project.meta.fps = meta.fps;
  if (meta.resolution) project.meta.resolution = meta.resolution;
  const video = project.tracks.find((track) => track.role === 'video');
  video.clips = clips;

  if (input.style) {
    project = applyStyle(project, input.style);
    project = applyDefaultTransitions(project);
  }

  const videoTrack = project.tracks.find((track) => track.role === 'video');
  const placed = sequencePlacements(videoTrack, project.transitions);
  const startById = new Map(placed.items.map((item) => [item.clip.id, item.start]));
  const textDefaults = project.defaults?.text ?? {
    fontFamily: 'Arial',
    fontSize: 56,
    color: '#f4f4f4',
    fade: 0.25,
    position: 'bottom',
  };
  const overlay = project.tracks.find((track) => track.role === 'overlay');
  overlay.items = pendingOverlays.map((item) => ({
    id: item.id,
    text: item.text,
    start: (startById.get(item.clipId) ?? 0) + item.ovat,
    duration: 2,
    position: textDefaults.position,
    fontSize: textDefaults.fontSize,
    fontFamily: textDefaults.fontFamily,
    color: textDefaults.color,
    fade: textDefaults.fade,
    opacity: 1,
  }));

  return parseProject(project);
}
