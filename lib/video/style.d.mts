import type { StyleParseResult, StylePreset, VideoProject } from './types.js';

export function parseStyle(input: unknown): StyleParseResult;
export function applyStyle(project: VideoProject, style: StylePreset): VideoProject;
export function applyDefaultTransitions(project: VideoProject): VideoProject;
