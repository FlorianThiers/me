import type { RenderPlanResult, RenderStep, VideoClip, VideoProject } from './types.js';

export function fmt(value: number): string;
export function fontCandidates(): string[];
export function escapeFilterPath(filePath: string): string;
export function escapeDrawtext(text: string): string;
export function videoFilterChain(project: VideoProject, clip: VideoClip): string;
export function segmentArgs(input: {
  project: VideoProject;
  clip: VideoClip;
  sourcePath: string;
  outputPath: string;
  hasAudio?: boolean;
  videoOnly?: boolean;
  audioPath?: string;
}): string[];
export function joinMedia(dir: string, file: string): string;
export function buildRenderPlan(
  projectInput: unknown,
  options: {
    workDir: string;
    outputPath: string;
    fontFile?: string;
    fontFiles?: Record<string, string>;
    hasAudio?: (clip: VideoClip) => boolean;
  },
): RenderPlanResult;
export function quotePowerShell(value: string): string;
export function commandsToPowerShell(steps: RenderStep[]): string;
