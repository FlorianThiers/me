import { isBaseVideoTrack, newId, projectDuration } from '../../lib/video/index';
import type {
  ClipAudio,
  ClipKind,
  ColorGrade,
  Effect,
  FadeToBlack,
  Marker,
  MusicClip,
  ProjectTrack,
  TextOverlay,
  TextShadow,
  TransitionType,
  VideoClip,
  VideoProject,
} from '../../lib/video/types';

export type Selection =
  | { kind: 'clip'; trackId: string; clipId: string }
  | { kind: 'overlay'; trackId: string; itemId: string }
  | { kind: 'music'; trackId: string; clipId: string };

const MIN_DURATION = 0.1;

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function patchMeta(project: VideoProject, patch: Partial<VideoProject['meta']>): VideoProject {
  const next = structuredClone(project);
  next.meta = { ...next.meta, ...patch };
  if (patch.resolution) next.meta.resolution = { ...next.meta.resolution, ...patch.resolution };
  if (patch.fps) next.meta.fps = { ...next.meta.fps, ...patch.fps };
  return next;
}

export function patchGlobalColor(project: VideoProject, patch: Partial<ColorGrade>): VideoProject {
  const next = structuredClone(project);
  next.color = { ...next.color, ...patch };
  return next;
}

export function patchLoudnorm(
  project: VideoProject,
  bus: 'talk' | 'bed',
  patch: Partial<VideoProject['audio']['talk']>,
): VideoProject {
  const next = structuredClone(project);
  next.audio[bus] = { ...next.audio[bus], ...patch };
  return next;
}

function findVideoClip(project: VideoProject, trackId: string, clipId: string): VideoClip | null {
  const track = project.tracks.find((item) => item.id === trackId);
  if (!track || track.role !== 'video') return null;
  return track.clips.find((item) => item.id === clipId) ?? null;
}

function clampTransitions(project: VideoProject): void {
  project.transitions = project.transitions.flatMap((transition) => {
    if (transition.type === 'cut') return [transition];
    const from = findAnyClip(project, transition.fromClipId);
    const to = findAnyClip(project, transition.toClipId);
    if (!from || !to) return [];
    const limit = Math.min(from.out - from.in, to.out - to.in) - 0.05;
    if (limit < MIN_DURATION) return [];
    if (transition.duration > limit) transition.duration = round3(limit);
    return [transition];
  });
}

function findAnyClip(project: VideoProject, clipId: string): VideoClip | null {
  for (const track of project.tracks) {
    if (track.role !== 'video') continue;
    const clip = track.clips.find((item) => item.id === clipId);
    if (clip) return clip;
  }
  return null;
}

export interface ClipPatch {
  file?: string;
  in?: number;
  out?: number;
  kind?: ClipKind;
  note?: string;
  start?: number;
  opacity?: number;
  color?: Partial<ColorGrade> | null;
  audio?: Partial<ClipAudio>;
  audioSrc?: string;
  audioOffset?: number;
  markers?: Marker[];
}

export function patchClip(project: VideoProject, trackId: string, clipId: string, patch: ClipPatch): VideoProject {
  const next = structuredClone(project);
  const clip = findVideoClip(next, trackId, clipId);
  if (!clip) return project;
  if (patch.file !== undefined) clip.file = patch.file;
  if (patch.in !== undefined) clip.in = Math.max(0, patch.in);
  if (patch.out !== undefined) clip.out = Math.max(0, patch.out);
  if (patch.kind !== undefined) clip.kind = patch.kind;
  if (patch.note !== undefined) clip.note = patch.note;
  if (patch.start !== undefined) clip.start = Math.max(0, patch.start);
  if (patch.opacity !== undefined) clip.opacity = clamp(patch.opacity, 0, 1);
  if (patch.color !== undefined) clip.color = patch.color;
  if (patch.audio) {
    clip.audio = { ...clip.audio, ...patch.audio };
  }
  if (patch.audioSrc !== undefined) {
    const trimmed = patch.audioSrc.trim();
    if (trimmed) clip.audioSrc = trimmed;
    else delete clip.audioSrc;
  }
  if (patch.audioOffset !== undefined) clip.audioOffset = Math.max(0, patch.audioOffset);
  if (patch.markers !== undefined) clip.markers = patch.markers;
  if (clip.out <= clip.in) clip.out = round3(clip.in + MIN_DURATION);
  clampTransitions(next);
  return next;
}

export function trimClip(
  project: VideoProject,
  trackId: string,
  clipId: string,
  edge: 'in' | 'out',
  originIn: number,
  originOut: number,
  deltaSec: number,
): VideoProject {
  if (edge === 'in') {
    const nextIn = clamp(originIn + deltaSec, 0, originOut - MIN_DURATION);
    return patchClip(project, trackId, clipId, { in: round3(nextIn), out: originOut });
  }
  return patchClip(project, trackId, clipId, { in: originIn, out: round3(Math.max(originIn + MIN_DURATION, originOut + deltaSec)) });
}

export function reorderClip(project: VideoProject, trackId: string, clipId: string, beforeId: string | null): VideoProject {
  const next = structuredClone(project);
  const track = next.tracks.find((item) => item.id === trackId);
  if (!track || track.role !== 'video') return project;
  const from = track.clips.findIndex((item) => item.id === clipId);
  if (from < 0) return project;
  const [clip] = track.clips.splice(from, 1);
  if (!clip) return project;
  if (!beforeId) {
    track.clips.push(clip);
    return next;
  }
  const to = track.clips.findIndex((item) => item.id === beforeId);
  track.clips.splice(to < 0 ? track.clips.length : to, 0, clip);
  return next;
}

export function movePlacedStart(
  project: VideoProject,
  selection: Selection,
  originStart: number,
  deltaSec: number,
): VideoProject {
  const start = round3(Math.max(0, originStart + deltaSec));
  if (selection.kind === 'clip') return patchClip(project, selection.trackId, selection.clipId, { start });
  if (selection.kind === 'overlay') return patchOverlay(project, selection.trackId, selection.itemId, { start });
  return patchMusic(project, selection.trackId, selection.clipId, { start });
}

export function trimPlacedEdge(
  project: VideoProject,
  selection: Selection,
  edge: 'in' | 'out',
  originStart: number,
  originDuration: number,
  deltaSec: number,
): VideoProject {
  const end = originStart + originDuration;
  if (selection.kind === 'overlay') {
    if (edge === 'out') {
      return patchOverlay(project, selection.trackId, selection.itemId, {
        duration: round3(Math.max(MIN_DURATION, originDuration + deltaSec)),
      });
    }
    const start = clamp(originStart + deltaSec, 0, end - MIN_DURATION);
    return patchOverlay(project, selection.trackId, selection.itemId, {
      start: round3(start),
      duration: round3(end - start),
    });
  }
  if (selection.kind === 'music' && edge === 'out') {
    return patchMusic(project, selection.trackId, selection.clipId, {
      duration: round3(Math.max(MIN_DURATION, originDuration + deltaSec)),
    });
  }
  return project;
}

export interface OverlayPatch {
  text?: string;
  start?: number;
  duration?: number;
  position?: TextOverlay['position'];
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  fade?: number;
  opacity?: number;
  shadow?: TextShadow | null;
}

export function patchOverlay(project: VideoProject, trackId: string, itemId: string, patch: OverlayPatch): VideoProject {
  const next = structuredClone(project);
  const track = next.tracks.find((item) => item.id === trackId);
  if (!track || track.role !== 'overlay') return project;
  const item = track.items.find((entry) => entry.id === itemId);
  if (!item) return project;
  if (patch.text !== undefined) item.text = patch.text;
  if (patch.start !== undefined) item.start = Math.max(0, patch.start);
  if (patch.duration !== undefined) item.duration = Math.max(MIN_DURATION, patch.duration);
  if (patch.position !== undefined) item.position = patch.position;
  if (patch.fontSize !== undefined) item.fontSize = Math.max(1, patch.fontSize);
  if (patch.fontFamily !== undefined) item.fontFamily = patch.fontFamily;
  if (patch.color !== undefined) item.color = patch.color;
  if (patch.fade !== undefined) item.fade = Math.max(0, patch.fade);
  if (patch.opacity !== undefined) item.opacity = clamp(patch.opacity, 0, 1);
  if (patch.shadow === null) delete item.shadow;
  else if (patch.shadow !== undefined) item.shadow = patch.shadow;
  return next;
}

export interface MusicPatch {
  file?: string;
  start?: number;
  duration?: number;
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
  duckUnderTalk?: boolean;
  duckTo?: number;
}

export function patchMusic(project: VideoProject, trackId: string, clipId: string, patch: MusicPatch): VideoProject {
  const next = structuredClone(project);
  const track = next.tracks.find((item) => item.id === trackId);
  if (!track || track.role !== 'music') return project;
  const clip = track.clips.find((item) => item.id === clipId);
  if (!clip) return project;
  if (patch.file !== undefined) clip.file = patch.file;
  if (patch.start !== undefined) clip.start = Math.max(0, patch.start);
  if (patch.duration !== undefined) clip.duration = Math.max(MIN_DURATION, patch.duration);
  if (patch.volume !== undefined) clip.volume = Math.max(0, patch.volume);
  if (patch.fadeIn !== undefined) clip.fadeIn = Math.max(0, patch.fadeIn);
  if (patch.fadeOut !== undefined) clip.fadeOut = Math.max(0, patch.fadeOut);
  if (patch.duckUnderTalk !== undefined) clip.duckUnderTalk = patch.duckUnderTalk;
  if (patch.duckTo !== undefined) clip.duckTo = Math.max(0, patch.duckTo);
  return next;
}

export function setOutgoingTransition(
  project: VideoProject,
  fromId: string,
  toId: string,
  type: TransitionType,
  duration: number,
): VideoProject {
  const next = structuredClone(project);
  next.transitions = next.transitions.filter((item) => !(item.fromClipId === fromId && item.toClipId === toId));
  if (type === 'cut' || duration <= 0) return next;
  const from = findAnyClip(next, fromId);
  const to = findAnyClip(next, toId);
  if (!from || !to) return next;
  const limit = Math.min(from.out - from.in, to.out - to.in) - 0.05;
  if (limit < MIN_DURATION) return next;
  next.transitions.push({
    id: newId('tr'),
    type,
    duration: round3(Math.min(duration, limit)),
    fromClipId: fromId,
    toClipId: toId,
  });
  return next;
}

export function setClipEffects(project: VideoProject, trackId: string, clipId: string, effects: Effect[]): VideoProject {
  const next = structuredClone(project);
  const clip = findVideoClip(next, trackId, clipId);
  if (!clip) return project;
  clip.effects = effects;
  return next;
}

export function patchFadeToBlack(project: VideoProject, patch: Partial<FadeToBlack>): VideoProject {
  const next = structuredClone(project);
  next.fadeToBlack = {
    in: Math.max(0, patch.in ?? next.fadeToBlack.in),
    out: Math.max(0, patch.out ?? next.fadeToBlack.out),
  };
  return next;
}

export function patchProjectMarkers(project: VideoProject, markers: Marker[]): VideoProject {
  const next = structuredClone(project);
  next.markers = markers;
  return next;
}

export function setGlobalEffects(project: VideoProject, effects: Effect[]): VideoProject {
  const next = structuredClone(project);
  next.effects = effects;
  return next;
}

export function addBlock(project: VideoProject, trackId: string): { project: VideoProject; selection: Selection } | null {
  const next = structuredClone(project);
  const track = next.tracks.find((item) => item.id === trackId);
  if (!track) return null;
  const created = pushBlock(next, track);
  if (!created) return null;
  return { project: next, selection: created };
}

function pushBlock(project: VideoProject, track: ProjectTrack): Selection | null {
  const defaults = project.defaults;
  switch (track.role) {
    case 'video': {
      const clip: VideoClip = {
        id: newId('c'),
        file: 'nieuw.mp4',
        in: 0,
        out: 3,
        kind: 'talk',
        note: '',
        opacity: 1,
        audio: { volume: 1, fadeIn: 0, fadeOut: 0, muted: false },
        markers: [],
        effects: [],
      };
      if (!isBaseVideoTrack(project, track.id)) {
        const end = track.clips.reduce((max, item) => Math.max(max, (item.start ?? 0) + (item.out - item.in)), 0);
        clip.start = round3(end);
      }
      track.clips.push(clip);
      return { kind: 'clip', trackId: track.id, clipId: clip.id };
    }
    case 'overlay': {
      const text = defaults?.text;
      const start = track.items.reduce((max, item) => Math.max(max, item.start + item.duration), 0);
      const item: TextOverlay = {
        id: newId('o'),
        text: 'tekst',
        start: round3(start),
        duration: 2,
        position: text?.position ?? 'bottom',
        fontSize: text?.fontSize ?? 56,
        fontFamily: text?.fontFamily ?? 'Arial',
        color: text?.color ?? '#f4f4f4',
        fade: text?.fade ?? 0.25,
        opacity: 1,
      };
      track.items.push(item);
      return { kind: 'overlay', trackId: track.id, itemId: item.id };
    }
    case 'music': {
      const music = defaults?.music;
      const start = track.clips.reduce((max, item) => Math.max(max, item.start + item.duration), 0);
      const clip: MusicClip = {
        id: newId('m'),
        file: 'muziek.wav',
        start: round3(start),
        duration: Math.max(4, round3(projectDuration(project) - start) || 8),
        volume: music?.volume ?? 0.32,
        fadeIn: music?.fadeIn ?? 1,
        fadeOut: music?.fadeOut ?? 1.5,
        duckUnderTalk: music?.duckUnderTalk ?? true,
        duckTo: music?.duckTo ?? 0.22,
      };
      track.clips.push(clip);
      return { kind: 'music', trackId: track.id, clipId: clip.id };
    }
    default: {
      const never: never = track;
      return never;
    }
  }
}

export function removeSelection(project: VideoProject, selection: Selection): VideoProject {
  const next = structuredClone(project);
  switch (selection.kind) {
    case 'clip': {
      const track = next.tracks.find((item) => item.id === selection.trackId);
      if (!track || track.role !== 'video') return project;
      track.clips = track.clips.filter((item) => item.id !== selection.clipId);
      next.transitions = next.transitions.filter(
        (item) => item.fromClipId !== selection.clipId && item.toClipId !== selection.clipId,
      );
      return next;
    }
    case 'overlay': {
      const track = next.tracks.find((item) => item.id === selection.trackId);
      if (!track || track.role !== 'overlay') return project;
      track.items = track.items.filter((item) => item.id !== selection.itemId);
      return next;
    }
    case 'music': {
      const track = next.tracks.find((item) => item.id === selection.trackId);
      if (!track || track.role !== 'music') return project;
      track.clips = track.clips.filter((item) => item.id !== selection.clipId);
      return next;
    }
    default: {
      const never: never = selection;
      return never;
    }
  }
}
