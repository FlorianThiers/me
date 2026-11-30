#!/usr/bin/env node
/**
 * Zet een knipplan-CSV om naar *.project.json.
 *
 *   node scripts/video/import-cutlist.mjs \
 *     --csv plan.csv --map clips.json --overlays teksten.json \
 *     --style examples/video/styles/neutral.style.json \
 *     --source-dir C:\Video\bron --proxy-dir C:\Video\proxies \
 *     --out video-projects/plan.project.json
 *
 * CSV-kolommen: id,clip,in,out,kind,ov,ovat,note
 * clips.json: { "1": "DJI_0001.MP4" }
 * teksten.json: ["regel", "tweede regel"] of { "texts": ["regel"] }
 * ov = index in die lijst, ovat = start binnen de clip, duur van de tekst = 2s.
 */
import fs from 'node:fs';
import path from 'node:path';
import { importCutlist } from '../../lib/video/importCutlist.mjs';
import { parseStyle } from '../../lib/video/style.mjs';

function parseArgs(argv) {
  const out = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else {
        out[key] = next;
        index += 1;
      }
    } else out._.push(arg);
  }
  return out;
}

function help() {
  return `Gebruik: node scripts/video/import-cutlist.mjs --csv <file> --map <file.json> --out <project.json>

Opties:
  --overlays <file.json>   tekstlijst; ov in de CSV is de index, duur is 2s
  --style <file.style.json>  kleur, loudnorm en standaard-crossfade
  --title <tekst>
  --source-dir <pad>       bronmap in meta.sourceDir
  --proxy-dir <pad>        proxymap in meta.proxyDir
  --dry-run                JSON naar stdout, niets schrijven

Het resultaat is een lokaal project. Schrijf het naar video-projects/ zodat het niet in git komt.
`;
}

function readJson(file, label) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'onleesbaar';
    throw new Error(`${label} (${file}): ${detail}`);
  }
}

function loadOverlays(file) {
  if (typeof file !== 'string') return [];
  const data = readJson(file, 'overlays');
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object' && Array.isArray(data.texts)) return data.texts;
  throw new Error('overlays JSON moet een lijst of { "texts": [] } zijn');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(help());
    return;
  }
  if (typeof args.csv !== 'string' || typeof args.map !== 'string') {
    process.stdout.write(help());
    process.exit(1);
  }
  if (typeof args.out !== 'string' && !args['dry-run']) {
    console.error('Geef --out of --dry-run.');
    process.exit(1);
  }

  const clipMap = readJson(args.map, 'map');
  if (!clipMap || typeof clipMap !== 'object' || Array.isArray(clipMap)) {
    console.error('map JSON moet een object zijn');
    process.exit(1);
  }
  const styleRaw = typeof args.style === 'string' ? readJson(args.style, 'stijl') : null;
  let style = null;
  if (styleRaw) {
    const parsedStyle = parseStyle(styleRaw);
    if (!parsedStyle.ok) {
      for (const error of parsedStyle.errors) console.error(error);
      process.exit(1);
    }
    style = parsedStyle.style;
  }

  const result = importCutlist({
    csv: fs.readFileSync(args.csv, 'utf8'),
    clipMap,
    overlayTexts: loadOverlays(args.overlays),
    style,
    meta: {
      title: typeof args.title === 'string' ? args.title : undefined,
      sourceDir: typeof args['source-dir'] === 'string' ? args['source-dir'] : '',
      proxyDir: typeof args['proxy-dir'] === 'string' ? args['proxy-dir'] : '',
    },
  });
  if (!result.ok) {
    for (const error of result.errors) console.error(error);
    process.exit(1);
  }

  const json = `${JSON.stringify(result.project, null, 2)}\n`;
  if (args['dry-run'] || typeof args.out !== 'string') {
    process.stdout.write(json);
    return;
  }
  const out = path.resolve(args.out);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, json, 'utf8');
  console.error(`geschreven: ${out}`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
