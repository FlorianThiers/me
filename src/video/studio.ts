import type { ClipKind } from '../../lib/video/types';

/** Zelfde donkere studiopalet als de lokale muziektool. */
export const STUDIO = {
  bg: '#0d0d0d',
  surface: '#141414',
  panel: '#181818',
  line: '#2a2a2a',
  text: '#d4d4d4',
  muted: '#8a8a8a',
  accent: '#ff8c00',
} as const;

export const KIND_COLOR: Record<ClipKind, string> = {
  talk: '#2f6f9f',
  vtalk: '#6a4c93',
  bed: '#3d6b4f',
  vbed: '#8a5a3a',
};

export const KIND_LABEL: Record<ClipKind, string> = {
  talk: 'talk — spreken, liggend',
  vtalk: 'vtalk — spreken, verticaal',
  bed: 'bed — sfeer, liggend',
  vbed: 'vbed — sfeer, verticaal',
};
