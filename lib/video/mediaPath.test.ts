import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mediaResponse, resolveInside, resolveMediaPath } from './mediaPath.mjs';

describe('resolveInside', () => {
  it('blijft binnen de map, ook met een Windows-pad', () => {
    expect(resolveInside(path.win32, 'C:\\Video\\proxies', 'plein-breed.mp4')).toBe(
      'C:\\Video\\proxies\\plein-breed.mp4',
    );
    expect(resolveInside(path.win32, 'C:\\Video\\proxies', '..\\..\\Windows\\notepad.exe')).toBeNull();
    expect(resolveInside(path.posix, '/video/proxies', '../secrets/key.mp4')).toBeNull();
    expect(resolveInside(path.posix, '/video/proxies', '/etc/passwd.mp4')).toBeNull();
  });
});

describe('mediaResponse', () => {
  it('weigert vreemde types en ontsnapte paden', () => {
    const dir = mkdtempSync(join(tmpdir(), 'video-media-'));
    writeFileSync(join(dir, 'clip.mp4'), '0123456789');
    writeFileSync(join(dir, 'note.txt'), 'nee');

    expect(resolveMediaPath(dir, 'note.txt')).toMatchObject({ ok: false, status: 415 });
    expect(resolveMediaPath(dir, '../clip.mp4')).toMatchObject({ ok: false, status: 403 });

    const full = mediaResponse(dir, 'clip.mp4', undefined);
    expect(full).toMatchObject({ ok: true, status: 200, start: 0, end: 9, size: 10 });

    const partial = mediaResponse(dir, 'clip.mp4', 'bytes=0-3');
    expect(partial).toMatchObject({ ok: true, status: 206, start: 0, end: 3 });

    const suffix = mediaResponse(dir, 'clip.mp4', 'bytes=-4');
    expect(suffix).toMatchObject({ ok: true, status: 206, start: 6, end: 9 });

    expect(mediaResponse(dir, 'mist.mp4', undefined)).toMatchObject({ ok: false, status: 404 });
    expect(mediaResponse(dir, 'clip.mp4', 'bytes=20-30')).toMatchObject({ ok: false, status: 416 });
  });
});
