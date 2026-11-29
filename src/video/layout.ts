import { isBaseVideoTrack, projectDuration, sequencePlacements } from '../../lib/video/index';
import type { ClipKind, ProjectTrack, TransitionType, VideoProject } from '../../lib/video/types';
import { fileBase } from './files';

export interface BlockView {
  id: string;
  trackId: string;
  role: 'video' | 'overlay' | 'music';
  label: string;
  detail: string;
  start: number;
  duration: number;
  kind?: ClipKind;
  mode: 'sequence' | 'placed';
  inPoint: number;
  outPoint: number;
  transition: TransitionType | null;
}

export interface TrackRow {
  track: ProjectTrack;
  blocks: BlockView[];
}

export function layoutTracks(project: VideoProject): { rows: TrackRow[]; duration: number } {
  const rows = project.tracks.map((track) => ({ track, blocks: blocksFor(project, track) }));
  const duration = Math.max(projectDuration(project), 1);
  return { rows, duration };
}

function blocksFor(project: VideoProject, track: ProjectTrack): BlockView[] {
  switch (track.role) {
    case 'video':
      return videoBlocks(project, track);
    case 'overlay':
      return track.items.map((item) => ({
        id: item.id,
        trackId: track.id,
        role: 'overlay',
        label: item.text || 'tekst',
        detail: `${item.fontSize}px`,
        start: item.start,
        duration: item.duration,
        mode: 'placed',
        inPoint: 0,
        outPoint: item.duration,
        transition: null,
      }));
    case 'music':
      return track.clips.map((clip) => ({
        id: clip.id,
        trackId: track.id,
        role: 'music',
        label: fileBase(clip.file),
        detail: clip.duckUnderTalk ? 'duck' : 'muziek',
        start: clip.start,
        duration: clip.duration,
        mode: 'placed',
        inPoint: 0,
        outPoint: clip.duration,
        transition: null,
      }));
    default: {
      const never: never = track;
      return never;
    }
  }
}

function videoBlocks(project: VideoProject, track: Extract<ProjectTrack, { role: 'video' }>): BlockView[] {
  if (isBaseVideoTrack(project, track.id)) {
    const placed = sequencePlacements(track, project.transitions);
    return placed.items.map((item) => ({
      id: item.clip.id,
      trackId: track.id,
      role: 'video',
      label: fileBase(item.clip.file),
      detail: item.clip.kind,
      start: item.start,
      duration: item.duration,
      kind: item.clip.kind,
      mode: 'sequence',
      inPoint: item.clip.in,
      outPoint: item.clip.out,
      transition: item.transitionOut && item.transitionOut.type !== 'cut' ? item.transitionOut.type : null,
    }));
  }
  return track.clips.map((clip) => ({
    id: clip.id,
    trackId: track.id,
    role: 'video',
    label: fileBase(clip.file),
    detail: clip.kind,
    start: clip.start ?? 0,
    duration: clip.out - clip.in,
    kind: clip.kind,
    mode: 'placed',
    inPoint: clip.in,
    outPoint: clip.out,
    transition: null,
  }));
}
