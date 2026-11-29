import type path from 'node:path';

export function resolveInside(pathImpl: typeof path, rootDir: string, file: string): string | null;
export function resolveMediaPath(
  rootDir: unknown,
  file: unknown,
):
  | { ok: true; path: string; ext: string; mime: string }
  | { ok: false; status: number; message: string };
export function joinMedia(dir: string, file: string): string;
export function mediaResponse(
  rootDir: unknown,
  file: unknown,
  rangeHeader: string | string[] | undefined,
):
  | {
      ok: true;
      path: string;
      mime: string;
      status: number;
      start: number;
      end: number;
      size: number;
    }
  | { ok: false; status: number; message: string; size?: number };
export function handleVideoMedia(
  req: { url?: string; method?: string; headers: { range?: string | string[] } },
  res: { writeHead: (code: number, headers?: Record<string, string | number>) => void; end: (body?: string) => void },
): void;
