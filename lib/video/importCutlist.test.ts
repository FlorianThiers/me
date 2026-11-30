import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importCutlist, parseCsv } from './importCutlist.mjs';
import { parseStyle } from './style.mjs';
import { baseVideoTrack, sequencePlacements } from './timeline.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function read(relative: string): string {
  return readFileSync(join(root, relative), 'utf8');
}

describe('importCutlist', () => {
  it('zet het voorbeeld-knipplan om, met tekst op ovat en duur 2s', () => {
    const style = parseStyle(JSON.parse(read('examples/video/styles/neutral.style.json')));
    if (!style.ok) throw new Error(style.errors.join('\n'));
    const result = importCutlist({
      csv: read('examples/video/sample-cutlist.csv'),
      clipMap: JSON.parse(read('examples/video/sample-clips.json')) as Record<string, string>,
      overlayTexts: JSON.parse(read('examples/video/sample-overlays.json')) as string[],
      meta: {
        title: 'Knipplan',
        sourceDir: 'C:\\Video\\bron',
        proxyDir: 'C:\\Video\\proxies',
      },
      style: style.style,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const base = baseVideoTrack(result.project);
    if (!base) throw new Error('geen basis-track');
    expect(base.clips.map((clip) => [clip.id, clip.file, clip.kind])).toEqual([
      ['a1', 'plein-breed.mp4', 'talk'],
      ['a2', 'gevel-verticaal.mp4', 'vbed'],
    ]);
    expect(base.clips[1]?.note).toBe('verticaal, sfeer');
    const placed = sequencePlacements(base, result.project.transitions);
    expect(placed.items[1]?.start).toBeCloseTo(4 - 0.4, 5);
    const overlay = result.project.tracks.find((track) => track.role === 'overlay');
    if (overlay?.role !== 'overlay') throw new Error('overlay');
    expect(overlay.items).toEqual([
      expect.objectContaining({
        text: 'ochtendlicht',
        start: 0.5,
        duration: 2,
      }),
    ]);
    expect(result.project.transitions).toEqual([
      expect.objectContaining({ type: 'crossfade', duration: 0.4, fromClipId: 'a1', toClipId: 'a2' }),
    ]);
  });

  it('leest een Excel-puntkomma en een decimale komma', () => {
    const rows = parseCsv('id;clip;in;out;kind;ov;ovat;note\nb1;3;0;1,5;bed;;;sfeer\n', ';');
    expect(rows[1]?.[3]).toBe('1,5');
    const result = importCutlist({
      csv: 'id;clip;in;out;kind;ov;ovat;note\nb1;3;0;1,5;bed;;;sfeer\n',
      clipMap: { '3': 'sfeer.mp4' },
      overlayTexts: [],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const base = baseVideoTrack(result.project);
    expect(base?.clips[0]).toMatchObject({ file: 'sfeer.mp4', in: 0, out: 1.5, kind: 'bed' });
    expect(result.project.transitions).toEqual([]);
  });

  it('faalt als het clipnummer niet in de mapping staat', () => {
    const result = importCutlist({
      csv: 'id,clip,in,out,kind,ov,ovat,note\nx,9,0,1,talk,,,\n',
      clipMap: { '1': 'a.mp4' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((error) => error.includes('clip "9"'))).toBe(true);
  });
});

describe('import-cutlist.mjs', () => {
  it('schrijft een projectbestand vanuit de voorbeeld-CSV', () => {
    const dir = mkdtempSync(join(tmpdir(), 'video-import-'));
    const out = join(dir, 'cut.project.json');
    execFileSync(
      process.execPath,
      [
        join(root, 'scripts/video/import-cutlist.mjs'),
        '--csv',
        join(root, 'examples/video/sample-cutlist.csv'),
        '--map',
        join(root, 'examples/video/sample-clips.json'),
        '--overlays',
        join(root, 'examples/video/sample-overlays.json'),
        '--style',
        join(root, 'examples/video/styles/neutral.style.json'),
        '--source-dir',
        'C:\\Video\\bron',
        '--proxy-dir',
        'C:\\Video\\proxies',
        '--title',
        'Van het knipplan',
        '--out',
        out,
      ],
      { encoding: 'utf8' },
    );
    const written = JSON.parse(readFileSync(out, 'utf8')) as { meta: { title: string }; schemaVersion: number };
    expect(written.schemaVersion).toBe(1);
    expect(written.meta.title).toBe('Van het knipplan');
  });
});
