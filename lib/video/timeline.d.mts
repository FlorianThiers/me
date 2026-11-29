import type {
  PlacementResult,
  ProjectTrack,
  TalkInterval,
  Transition,
  VideoClip,
  VideoProject,
  VideoTrack,
} from './types.js';

export function clipDuration(clip: VideoClip): number;
export function videoTracks(project: VideoProject): VideoTrack[];
export function baseVideoTrack(project: VideoProject): VideoTrack | null;
export function isBaseVideoTrack(project: VideoProject, trackId: string): boolean;
export function findTransition(transitions: Transition[], fromId: string, toId: string): Transition | null;
export function sequencePlacements(track: VideoTrack, transitions: Transition[]): PlacementResult;
export function talkIntervals(project: VideoProject): TalkInterval[];
export function projectDuration(project: VideoProject): number;

export type { ProjectTrack };
