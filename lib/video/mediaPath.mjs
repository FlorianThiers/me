import fs from 'node:fs';
import path from 'node:path';

const ALLOWED = new Map([
  ['.mp4', 'video/mp4'],
  ['.m4v', 'video/mp4'],
  ['.mov', 'video/quicktime'],
  ['.webm', 'video/webm'],
  ['.mkv', 'video/x-matroska'],
  ['.aac', 'audio/aac'],
  ['.wav', 'audio/wav'],
  ['.mp3', 'audio/mpeg'],
  ['.m4a', 'audio/mp4'],
  ['.ogg', 'audio/ogg'],
]);

/**
 * @param {typeof path} pathImpl
 * @param {string} rootDir
 * @param {string} file
 */
export function resolveInside(pathImpl, rootDir, file) {
  const root = pathImpl.resolve(rootDir);
  const full = pathImpl.resolve(root, file);
  const relative = pathImpl.relative(root, full);
  if (relative === '' || relative.startsWith('..') || pathImpl.isAbsolute(relative)) return null;
  return full;
}

/**
 * @param {unknown} rootDir
 * @param {unknown} file
 * @returns {{ ok: true, path: string, ext: string, mime: string } | { ok: false, status: number, message: string }}
 */
export function resolveMediaPath(rootDir, file) {
  if (typeof rootDir !== 'string' || !rootDir.trim() || rootDir.length > 1024) {
    return { ok: false, status: 400, message: 'dir ontbreekt' };
  }
  if (typeof file !== 'string' || !file.trim() || file.length > 512 || file.includes('\0')) {
    return { ok: false, status: 400, message: 'file ontbreekt' };
  }
  const full = resolveInside(path, rootDir, file);
  if (!full) return { ok: false, status: 403, message: 'pad valt buiten de map' };
  const ext = path.extname(full).toLowerCase();
  const mime = ALLOWED.get(ext);
  if (!mime) return { ok: false, status: 415, message: 'bestandstype niet toegestaan' };
  return { ok: true, path: full, ext, mime };
}

/** Voegt een bronmap en een relatief bestand. Windows-paden blijven Windows-paden. */
export function joinMedia(dir, file) {
  if (!dir) return file;
  const windows = /^[A-Za-z]:[\\/]/.test(dir) || dir.includes('\\');
  const impl = windows ? path.win32 : path;
  return impl.join(dir, file);
}

function parseRange(header, size) {
  if (!header || Array.isArray(header)) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return { invalid: true };
  let start;
  let end;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (!Number.isFinite(suffix)) return { invalid: true };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Number(match[2]);
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end >= size || start > end) {
    return { invalid: true };
  }
  return { start, end };
}

function sendText(res, status, message, extra = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extra,
  });
  res.end(message);
}

/**
 * @param {unknown} rootDir
 * @param {unknown} file
 * @param {string | string[] | undefined} rangeHeader
 */
export function mediaResponse(rootDir, file, rangeHeader) {
  const resolved = resolveMediaPath(rootDir, file);
  if (!resolved.ok) return resolved;
  let stat;
  try {
    stat = fs.statSync(resolved.path);
  } catch {
    return { ok: false, status: 404, message: 'niet gevonden' };
  }
  if (!stat.isFile()) return { ok: false, status: 404, message: 'niet gevonden' };
  const range = parseRange(rangeHeader, stat.size);
  if (range?.invalid) {
    return { ok: false, status: 416, message: 'range', size: stat.size };
  }
  const start = range?.start ?? 0;
  const end = range?.end ?? Math.max(0, stat.size - 1);
  return {
    ok: true,
    path: resolved.path,
    mime: resolved.mime,
    status: range ? 206 : 200,
    start,
    end,
    size: stat.size,
  };
}

/**
 * Dev-server route `/__video/media?dir=&file=`. Leest alleen media onder `dir`.
 * @param {{ url?: string, method?: string, headers: { range?: string | string[] } }} req
 * @param {{ writeHead: Function, end: Function }} res
 */
export function handleVideoMedia(req, res) {
  const method = req.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    sendText(res, 405, 'alleen GET');
    return;
  }
  let url;
  try {
    url = new URL(req.url ?? '/', 'http://127.0.0.1');
  } catch {
    sendText(res, 400, 'ongeldige url');
    return;
  }
  const resolved = mediaResponse(url.searchParams.get('dir'), url.searchParams.get('file'), req.headers.range);
  if (!resolved.ok) {
    const extra = resolved.status === 416 ? { 'Content-Range': `bytes */${resolved.size ?? '*'}` } : {};
    sendText(res, resolved.status, resolved.message, extra);
    return;
  }
  const headers = {
    'Content-Type': resolved.mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Content-Length': resolved.end - resolved.start + 1,
  };
  if (resolved.status === 206) {
    headers['Content-Range'] = `bytes ${resolved.start}-${resolved.end}/${resolved.size}`;
  }
  res.writeHead(resolved.status, headers);
  if (method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(resolved.path, { start: resolved.start, end: resolved.end });
  stream.on('error', () => {
    res.end();
  });
  stream.pipe(res);
}
