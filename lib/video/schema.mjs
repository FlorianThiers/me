/**
 * Validatie en normalisatie van `*.project.json`.
 * schemaVersion 1 en 2 openen. Een geslaagde parse levert versie 2:
 * expliciet `audio.muted`, markeringen (ook uit `⚑`-regels in de notitie) en `fadeToBlack`.
 */

const KINDS = new Set(['talk', 'bed', 'vtalk', 'vbed']);
const TRANSITIONS = new Set(['cut', 'crossfade', 'dip-to-black']);
const ANCHORS = new Set(['top', 'center', 'bottom']);

export function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(errors, path, message) {
  errors.push(`${path}: ${message}`);
}

function finite(value, path, errors, bounds = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(errors, path, 'moet een eindig getal zijn');
    return false;
  }
  if (bounds.min !== undefined && value < bounds.min) {
    fail(errors, path, `moet ≥ ${bounds.min} zijn`);
    return false;
  }
  if (bounds.max !== undefined && value > bounds.max) {
    fail(errors, path, `moet ≤ ${bounds.max} zijn`);
    return false;
  }
  return true;
}

export function defaultColor() {
  return { brightness: 0, contrast: 1, saturation: 1, gamma: 1, lut: null };
}

export function defaultAudioTargets() {
  return {
    talk: { integrated: -16, truePeak: -1.5, lra: 11 },
    bed: { integrated: -32, truePeak: -9, lra: 11 },
  };
}

export function defaultClipAudio() {
  return { volume: 1, fadeIn: 0, fadeOut: 0, muted: false };
}

export function neutralDefaults() {
  return {
    text: {
      fontFamily: 'Arial',
      fontSize: 56,
      color: '#f4f4f4',
      fade: 0.25,
      position: 'bottom',
    },
    transition: { type: 'cut', duration: 0 },
    music: {
      volume: 0.32,
      fadeIn: 1.2,
      fadeOut: 1.8,
      duckUnderTalk: true,
      duckTo: 0.22,
    },
  };
}

export function newId(prefix) {
  const bytes = new Uint32Array(2);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    bytes[0] = Math.floor(Math.random() * 0xffffffff);
    bytes[1] = Math.floor(Math.random() * 0xffffffff);
  }
  return `${prefix}-${bytes[0].toString(36)}${bytes[1].toString(36)}`;
}

export function emptyProject(title = 'Naamloos') {
  return {
    schemaVersion: 2,
    meta: {
      title,
      resolution: { width: 1920, height: 1080 },
      fps: { num: 30000, den: 1001 },
      sourceDir: '',
      proxyDir: '',
    },
    styleId: null,
    color: defaultColor(),
    audio: defaultAudioTargets(),
    defaults: neutralDefaults(),
    tracks: [
      { id: 'video-main', role: 'video', name: 'Beeld', z: 0, opacity: 1, clips: [] },
      { id: 'overlay-text', role: 'overlay', name: 'Tekst', z: 10, opacity: 1, items: [] },
      { id: 'music-bed', role: 'music', name: 'Muziek', clips: [] },
    ],
    transitions: [],
    effects: [],
    markers: [],
    fadeToBlack: { in: 0, out: 0 },
  };
}

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

/** `12.5`, `12,5`, `1:02` of `1:02:03.5` → seconden. Anders null. */
export function parseClock(text) {
  const normalized = String(text).trim().replace(',', '.');
  const parts = normalized.split(':');
  if (parts.length < 1 || parts.length > 3) return null;
  if (parts.some((part) => !/^\d+(?:\.\d+)?$/.test(part))) return null;
  const numbers = parts.map(Number);
  if (numbers.some((value) => !Number.isFinite(value))) return null;
  if (numbers.length === 3) return numbers[0] * 3600 + numbers[1] * 60 + numbers[2];
  if (numbers.length === 2) return numbers[0] * 60 + numbers[1];
  return numbers[0];
}

function markerSourceTime(parsed, clip) {
  if (parsed === null) return round3(clip.in);
  const span = clip.out - clip.in;
  if (parsed >= clip.in && parsed <= clip.out) return round3(parsed);
  if (parsed >= 0 && parsed <= span) return round3(clip.in + parsed);
  return round3(Math.max(0, parsed));
}

function parseFlagLine(line, clip) {
  const match = /^\s*⚑\s*(.*?)\s*$/.exec(line);
  if (!match) return null;
  let body = match[1].trim();
  let color;
  const colorMatch = /\s(#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}))$/.exec(body);
  if (colorMatch) {
    color = colorMatch[1];
    body = body.slice(0, colorMatch.index).trim();
  }
  let parsed = null;
  let label = body;
  const timeMatch = /^(\d+(?::\d{1,2}){0,2}(?:[.,]\d+)?)(?:\s+(.*))?$/.exec(body);
  if (timeMatch) {
    const clock = parseClock(timeMatch[1]);
    if (clock !== null) {
      parsed = clock;
      label = (timeMatch[2] ?? '').trim();
    }
  }
  if (!label) label = 'markering';
  const marker = { t: markerSourceTime(parsed, clip), label };
  if (color) marker.color = color;
  return marker;
}

function sameMarker(left, right) {
  return left.label === right.label && Math.abs(left.t - right.t) < 0.001;
}

function migrateClip(clip) {
  if (!isPlainObject(clip.audio)) {
    clip.audio = { volume: 1, fadeIn: 0, fadeOut: 0, muted: false };
  } else if (typeof clip.audio.muted !== 'boolean') {
    clip.audio.muted = false;
  }
  if (typeof clip.audioSrc === 'string') {
    const trimmed = clip.audioSrc.trim();
    if (trimmed) clip.audioSrc = trimmed;
    else delete clip.audioSrc;
  }
  if (typeof clip.audioSrc === 'string' && clip.audioOffset === undefined) clip.audioOffset = 0;

  const imported = [];
  if (typeof clip.note === 'string' && clip.note.includes('⚑')) {
    const kept = [];
    for (const line of clip.note.split(/\r?\n/)) {
      const marker = parseFlagLine(line, clip);
      if (marker) imported.push(marker);
      else kept.push(line);
    }
    clip.note = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  const existing = Array.isArray(clip.markers) ? clip.markers : [];
  const merged = [...existing];
  for (const marker of imported) {
    if (!merged.some((item) => sameMarker(item, marker))) merged.push(marker);
  }
  clip.markers = merged;
}

function migrateProject(project) {
  project.schemaVersion = 2;
  if (!isPlainObject(project.fadeToBlack)) project.fadeToBlack = { in: 0, out: 0 };
  if (!Array.isArray(project.markers)) project.markers = [];
  for (const track of project.tracks) {
    if (!isPlainObject(track) || track.role !== 'video' || !Array.isArray(track.clips)) continue;
    for (const clip of track.clips) {
      if (isPlainObject(clip)) migrateClip(clip);
    }
  }
}

function normalizeFps(fps, path, errors) {
  if (typeof fps === 'string') {
    const match = /^(\d+)\s*\/\s*(\d+)$/.exec(fps.trim());
    if (!match) {
      fail(errors, path, 'verwacht "30000/1001" of { num, den }');
      return null;
    }
    return { num: Number(match[1]), den: Number(match[2]) };
  }
  if (typeof fps === 'number' && Number.isInteger(fps) && fps > 0) {
    return { num: fps, den: 1 };
  }
  if (!isPlainObject(fps)) {
    fail(errors, path, 'verwacht { num, den }');
    return null;
  }
  if (!finite(fps.num, `${path}.num`, errors, { min: 1 }) || !finite(fps.den, `${path}.den`, errors, { min: 1 })) {
    return null;
  }
  if (!Number.isInteger(fps.num) || !Number.isInteger(fps.den)) {
    fail(errors, path, 'num en den moeten gehele getallen zijn');
    return null;
  }
  return { num: fps.num, den: fps.den };
}

function validateColor(color, path, errors, { partial } = { partial: false }) {
  if (color === null) return;
  if (!isPlainObject(color)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  const keys = ['brightness', 'contrast', 'saturation', 'gamma'];
  for (const key of keys) {
    if (color[key] === undefined) {
      if (!partial) fail(errors, `${path}.${key}`, 'ontbreekt');
      continue;
    }
    finite(color[key], `${path}.${key}`, errors);
  }
  if (color.lut !== undefined && color.lut !== null && typeof color.lut !== 'string') {
    fail(errors, `${path}.lut`, 'moet een pad of null zijn');
  }
}

function validateLoudnorm(target, path, errors) {
  if (!isPlainObject(target)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  finite(target.integrated, `${path}.integrated`, errors);
  finite(target.truePeak, `${path}.truePeak`, errors);
  finite(target.lra, `${path}.lra`, errors, { min: 0 });
}

function validateEffect(effect, path, errors, ids) {
  if (!isPlainObject(effect)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  if (typeof effect.id !== 'string' || !effect.id.trim()) fail(errors, `${path}.id`, 'ontbreekt');
  else if (ids.all.has(effect.id)) fail(errors, `${path}.id`, `duplicaat "${effect.id}"`);
  else ids.all.add(effect.id);
  if (typeof effect.type !== 'string' || !effect.type.trim()) fail(errors, `${path}.type`, 'ontbreekt');
  if (effect.enabled !== undefined && typeof effect.enabled !== 'boolean') {
    fail(errors, `${path}.enabled`, 'moet true of false zijn');
  }
  if (!isPlainObject(effect.params)) {
    fail(errors, `${path}.params`, 'moet een object zijn');
    return;
  }
  for (const [key, value] of Object.entries(effect.params)) {
    const ok = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
    if (!ok || (typeof value === 'number' && !Number.isFinite(value))) {
      fail(errors, `${path}.params.${key}`, 'moet tekst, getal of boolean zijn');
    }
  }
}

function claimId(id, path, errors, ids) {
  if (typeof id !== 'string' || !id.trim()) {
    fail(errors, path, 'ontbreekt');
    return;
  }
  if (ids.all.has(id)) fail(errors, path, `duplicaat "${id}"`);
  else ids.all.add(id);
}

function validateClip(clip, path, errors, ids) {
  if (!isPlainObject(clip)) {
    fail(errors, path, 'moet een object zijn');
    return null;
  }
  claimId(clip.id, `${path}.id`, errors, ids);
  if (typeof clip.file !== 'string' || !clip.file.trim()) fail(errors, `${path}.file`, 'ontbreekt');
  const inn = finite(clip.in, `${path}.in`, errors, { min: 0 });
  const out = finite(clip.out, `${path}.out`, errors, { min: 0 });
  if (inn && out && clip.out <= clip.in) fail(errors, `${path}.out`, 'moet groter zijn dan in');
  if (!KINDS.has(clip.kind)) fail(errors, `${path}.kind`, 'moet talk, bed, vtalk of vbed zijn');
  if (clip.note !== undefined && typeof clip.note !== 'string') fail(errors, `${path}.note`, 'moet tekst zijn');
  if (clip.start !== undefined) finite(clip.start, `${path}.start`, errors, { min: 0 });
  if (clip.opacity !== undefined) finite(clip.opacity, `${path}.opacity`, errors, { min: 0, max: 1 });
  if (clip.color !== undefined) validateColor(clip.color, `${path}.color`, errors, { partial: true });
  if (clip.audio !== undefined) {
    if (!isPlainObject(clip.audio)) fail(errors, `${path}.audio`, 'moet een object zijn');
    else {
      if (clip.audio.volume !== undefined) finite(clip.audio.volume, `${path}.audio.volume`, errors, { min: 0 });
      if (clip.audio.fadeIn !== undefined) finite(clip.audio.fadeIn, `${path}.audio.fadeIn`, errors, { min: 0 });
      if (clip.audio.fadeOut !== undefined) finite(clip.audio.fadeOut, `${path}.audio.fadeOut`, errors, { min: 0 });
      if (clip.audio.muted !== undefined && typeof clip.audio.muted !== 'boolean') {
        fail(errors, `${path}.audio.muted`, 'moet true of false zijn');
      }
    }
  }
  if (clip.audioSrc !== undefined && typeof clip.audioSrc !== 'string') {
    fail(errors, `${path}.audioSrc`, 'moet tekst zijn');
  }
  if (clip.audioOffset !== undefined) finite(clip.audioOffset, `${path}.audioOffset`, errors, { min: 0 });
  if (clip.markers !== undefined) validateMarkers(clip.markers, `${path}.markers`, errors);
  if (clip.effects !== undefined) {
    if (!Array.isArray(clip.effects)) fail(errors, `${path}.effects`, 'moet een lijst zijn');
    else clip.effects.forEach((effect, index) => validateEffect(effect, `${path}.effects[${index}]`, errors, ids));
  }
  return typeof clip.id === 'string' ? clip : null;
}

function validatePosition(position, path, errors) {
  if (typeof position === 'string') {
    if (!ANCHORS.has(position)) fail(errors, path, 'moet top, center, bottom of { x, y } zijn');
    return;
  }
  if (!isPlainObject(position)) {
    fail(errors, path, 'moet top, center, bottom of { x, y } zijn');
    return;
  }
  finite(position.x, `${path}.x`, errors);
  finite(position.y, `${path}.y`, errors);
}

function validateOverlayItem(item, path, errors, ids) {
  if (!isPlainObject(item)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  claimId(item.id, `${path}.id`, errors, ids);
  if (typeof item.text !== 'string') fail(errors, `${path}.text`, 'moet tekst zijn');
  finite(item.start, `${path}.start`, errors, { min: 0 });
  finite(item.duration, `${path}.duration`, errors, { min: 0.01 });
  validatePosition(item.position, `${path}.position`, errors);
  finite(item.fontSize, `${path}.fontSize`, errors, { min: 1 });
  if (item.fontFamily !== undefined && typeof item.fontFamily !== 'string') {
    fail(errors, `${path}.fontFamily`, 'moet tekst zijn');
  }
  if (typeof item.color !== 'string' || !item.color.trim()) fail(errors, `${path}.color`, 'ontbreekt');
  finite(item.fade, `${path}.fade`, errors, { min: 0 });
  if (item.opacity !== undefined) finite(item.opacity, `${path}.opacity`, errors, { min: 0, max: 1 });
  if (item.shadow !== undefined) validateShadow(item.shadow, `${path}.shadow`, errors);
}

function validateShadow(shadow, path, errors) {
  if (!isPlainObject(shadow)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  if (typeof shadow.enabled !== 'boolean') fail(errors, `${path}.enabled`, 'moet true of false zijn');
  if (typeof shadow.color !== 'string' || !shadow.color.trim()) fail(errors, `${path}.color`, 'ontbreekt');
  finite(shadow.blur, `${path}.blur`, errors, { min: 0 });
  finite(shadow.x, `${path}.x`, errors);
  finite(shadow.y, `${path}.y`, errors);
}

function validateMarkers(markers, path, errors) {
  if (!Array.isArray(markers)) {
    fail(errors, path, 'moet een lijst zijn');
    return;
  }
  markers.forEach((marker, index) => validateMarker(marker, `${path}[${index}]`, errors));
}

function validateMarker(marker, path, errors) {
  if (!isPlainObject(marker)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  finite(marker.t, `${path}.t`, errors, { min: 0 });
  if (typeof marker.label !== 'string') fail(errors, `${path}.label`, 'moet tekst zijn');
  if (marker.color !== undefined && typeof marker.color !== 'string') {
    fail(errors, `${path}.color`, 'moet tekst zijn');
  }
}

function validateFade(fade, path, errors) {
  if (!isPlainObject(fade)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  finite(fade.in, `${path}.in`, errors, { min: 0 });
  finite(fade.out, `${path}.out`, errors, { min: 0 });
}

function validateMusicClip(clip, path, errors, ids) {
  if (!isPlainObject(clip)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  claimId(clip.id, `${path}.id`, errors, ids);
  if (typeof clip.file !== 'string' || !clip.file.trim()) fail(errors, `${path}.file`, 'ontbreekt');
  finite(clip.start, `${path}.start`, errors, { min: 0 });
  finite(clip.duration, `${path}.duration`, errors, { min: 0.01 });
  finite(clip.volume, `${path}.volume`, errors, { min: 0 });
  finite(clip.fadeIn, `${path}.fadeIn`, errors, { min: 0 });
  finite(clip.fadeOut, `${path}.fadeOut`, errors, { min: 0 });
  if (typeof clip.duckUnderTalk !== 'boolean') fail(errors, `${path}.duckUnderTalk`, 'moet true of false zijn');
  if (clip.duckTo !== undefined) finite(clip.duckTo, `${path}.duckTo`, errors, { min: 0 });
}

function validateTrack(track, path, errors, ids) {
  if (!isPlainObject(track)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  claimId(track.id, `${path}.id`, errors, ids);
  if (typeof track.name !== 'string') fail(errors, `${path}.name`, 'moet tekst zijn');
  if (track.opacity !== undefined) finite(track.opacity, `${path}.opacity`, errors, { min: 0, max: 1 });
  if (track.role === 'video') {
    finite(track.z, `${path}.z`, errors);
    if (!Array.isArray(track.clips)) fail(errors, `${path}.clips`, 'moet een lijst zijn');
    else track.clips.forEach((clip, index) => validateClip(clip, `${path}.clips[${index}]`, errors, ids));
    return;
  }
  if (track.role === 'overlay') {
    finite(track.z, `${path}.z`, errors);
    if (!Array.isArray(track.items)) fail(errors, `${path}.items`, 'moet een lijst zijn');
    else track.items.forEach((item, index) => validateOverlayItem(item, `${path}.items[${index}]`, errors, ids));
    return;
  }
  if (track.role === 'music') {
    if (!Array.isArray(track.clips)) fail(errors, `${path}.clips`, 'moet een lijst zijn');
    else track.clips.forEach((clip, index) => validateMusicClip(clip, `${path}.clips[${index}]`, errors, ids));
    return;
  }
  fail(errors, `${path}.role`, 'moet video, overlay of music zijn');
}

function synthesizeTracks(project) {
  const hasFlat = Array.isArray(project.clips) || Array.isArray(project.overlays) || Array.isArray(project.music);
  if (Array.isArray(project.tracks) || !hasFlat) return;
  project.tracks = [
    {
      id: 'video-main',
      role: 'video',
      name: 'Beeld',
      z: 0,
      opacity: 1,
      clips: Array.isArray(project.clips) ? project.clips : [],
    },
    {
      id: 'overlay-text',
      role: 'overlay',
      name: 'Tekst',
      z: 10,
      opacity: 1,
      items: Array.isArray(project.overlays) ? project.overlays : [],
    },
    {
      id: 'music-bed',
      role: 'music',
      name: 'Muziek',
      clips: Array.isArray(project.music) ? project.music : [],
    },
  ];
  delete project.clips;
  delete project.overlays;
  delete project.music;
}

function validateTransition(transition, path, errors, ids, clipsById) {
  if (!isPlainObject(transition)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  claimId(transition.id, `${path}.id`, errors, ids);
  if (!TRANSITIONS.has(transition.type)) {
    fail(errors, `${path}.type`, 'moet cut, crossfade of dip-to-black zijn');
  }
  finite(transition.duration, `${path}.duration`, errors, { min: 0 });
  if (typeof transition.fromClipId !== 'string' || typeof transition.toClipId !== 'string') {
    fail(errors, path, 'fromClipId en toClipId zijn verplicht');
    return;
  }
  const from = clipsById.get(transition.fromClipId);
  const to = clipsById.get(transition.toClipId);
  if (!from) fail(errors, `${path}.fromClipId`, `onbekende clip "${transition.fromClipId}"`);
  if (!to) fail(errors, `${path}.toClipId`, `onbekende clip "${transition.toClipId}"`);
  if (transition.type === 'cut' && transition.duration !== 0) {
    fail(errors, `${path}.duration`, 'een cut heeft duur 0');
  }
  if ((transition.type === 'crossfade' || transition.type === 'dip-to-black') && transition.duration <= 0) {
    fail(errors, `${path}.duration`, 'een overgang langer dan 0 seconden is nodig');
  }
  if (from && to && (transition.type === 'crossfade' || transition.type === 'dip-to-black')) {
    const limit = Math.min(from.out - from.in, to.out - to.in);
    if (transition.duration >= limit) {
      fail(errors, `${path}.duration`, `moet korter zijn dan beide clips (${limit}s)`);
    }
  }
}

function validateDefaults(defaults, path, errors) {
  if (defaults === undefined) return;
  if (!isPlainObject(defaults)) {
    fail(errors, path, 'moet een object zijn');
    return;
  }
  const text = defaults.text;
  if (!isPlainObject(text)) fail(errors, `${path}.text`, 'moet een object zijn');
  else {
    if (typeof text.fontFamily !== 'string') fail(errors, `${path}.text.fontFamily`, 'moet tekst zijn');
    finite(text.fontSize, `${path}.text.fontSize`, errors, { min: 1 });
    if (typeof text.color !== 'string') fail(errors, `${path}.text.color`, 'moet tekst zijn');
    finite(text.fade, `${path}.text.fade`, errors, { min: 0 });
    if (!ANCHORS.has(text.position)) fail(errors, `${path}.text.position`, 'moet top, center of bottom zijn');
  }
  const transition = defaults.transition;
  if (!isPlainObject(transition)) fail(errors, `${path}.transition`, 'moet een object zijn');
  else {
    if (!TRANSITIONS.has(transition.type)) fail(errors, `${path}.transition.type`, 'onbekend type');
    finite(transition.duration, `${path}.transition.duration`, errors, { min: 0 });
  }
  const music = defaults.music;
  if (!isPlainObject(music)) fail(errors, `${path}.music`, 'moet een object zijn');
  else {
    finite(music.volume, `${path}.music.volume`, errors, { min: 0 });
    finite(music.fadeIn, `${path}.music.fadeIn`, errors, { min: 0 });
    finite(music.fadeOut, `${path}.music.fadeOut`, errors, { min: 0 });
    if (typeof music.duckUnderTalk !== 'boolean') fail(errors, `${path}.music.duckUnderTalk`, 'moet true of false zijn');
    finite(music.duckTo, `${path}.music.duckTo`, errors, { min: 0 });
  }
}

/**
 * @param {unknown} input
 * @returns {{ ok: true, project: object } | { ok: false, errors: string[] }}
 */
export function parseProject(input) {
  const errors = [];
  if (!isPlainObject(input)) return { ok: false, errors: ['project: moet een JSON-object zijn'] };
  const project = structuredClone(input);
  if (project.schemaVersion !== 1 && project.schemaVersion !== 2) {
    fail(errors, 'schemaVersion', 'moet 1 of 2 zijn');
  }

  if (!isPlainObject(project.meta)) fail(errors, 'meta', 'moet een object zijn');
  else {
    if (typeof project.meta.title !== 'string' || !project.meta.title.trim()) {
      fail(errors, 'meta.title', 'ontbreekt');
    }
    if (!isPlainObject(project.meta.resolution)) fail(errors, 'meta.resolution', 'moet { width, height } zijn');
    else {
      finite(project.meta.resolution.width, 'meta.resolution.width', errors, { min: 2 });
      finite(project.meta.resolution.height, 'meta.resolution.height', errors, { min: 2 });
    }
    const fps = normalizeFps(project.meta.fps, 'meta.fps', errors);
    if (fps) project.meta.fps = fps;
    if (typeof project.meta.sourceDir !== 'string') fail(errors, 'meta.sourceDir', 'moet tekst zijn');
    if (typeof project.meta.proxyDir !== 'string') fail(errors, 'meta.proxyDir', 'moet tekst zijn');
  }

  if (project.styleId !== undefined && project.styleId !== null && typeof project.styleId !== 'string') {
    fail(errors, 'styleId', 'moet tekst of null zijn');
  }

  if (!isPlainObject(project.color)) fail(errors, 'color', 'moet een object zijn');
  else {
    if (project.color.gamma === undefined) project.color.gamma = 1;
    if (project.color.lut === undefined) project.color.lut = null;
    validateColor(project.color, 'color', errors, { partial: false });
  }

  if (!isPlainObject(project.audio)) fail(errors, 'audio', 'moet een object zijn');
  else {
    validateLoudnorm(project.audio.talk, 'audio.talk', errors);
    validateLoudnorm(project.audio.bed, 'audio.bed', errors);
  }

  synthesizeTracks(project);
  if (!Array.isArray(project.tracks)) fail(errors, 'tracks', 'moet een lijst zijn');

  const ids = { all: new Set() };
  const clipsById = new Map();
  if (Array.isArray(project.tracks)) {
    project.tracks.forEach((track, index) => validateTrack(track, `tracks[${index}]`, errors, ids));
    for (const track of project.tracks) {
      if (!isPlainObject(track) || track.role !== 'video' || !Array.isArray(track.clips)) continue;
      if (track.opacity === undefined) track.opacity = 1;
      for (const clip of track.clips) {
        if (isPlainObject(clip) && typeof clip.id === 'string') clipsById.set(clip.id, clip);
      }
    }
    for (const track of project.tracks) {
      if (isPlainObject(track) && track.opacity === undefined && track.role !== 'music') track.opacity = 1;
    }
  }

  if (project.transitions === undefined) project.transitions = [];
  if (!Array.isArray(project.transitions)) fail(errors, 'transitions', 'moet een lijst zijn');
  else {
    project.transitions.forEach((transition, index) => {
      validateTransition(transition, `transitions[${index}]`, errors, ids, clipsById);
    });
  }

  if (project.effects === undefined) project.effects = [];
  if (!Array.isArray(project.effects)) fail(errors, 'effects', 'moet een lijst zijn');
  else project.effects.forEach((effect, index) => validateEffect(effect, `effects[${index}]`, errors, ids));

  validateDefaults(project.defaults, 'defaults', errors);

  if (project.markers !== undefined) validateMarkers(project.markers, 'markers', errors);
  if (project.fadeToBlack !== undefined) validateFade(project.fadeToBlack, 'fadeToBlack', errors);

  if (errors.length) return { ok: false, errors };
  migrateProject(project);
  return { ok: true, project };
}

export function isTalkKind(kind) {
  return kind === 'talk' || kind === 'vtalk';
}

export function isVerticalKind(kind) {
  return kind === 'vtalk' || kind === 'vbed';
}
