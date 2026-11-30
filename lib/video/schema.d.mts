import type { ParseResult, VideoProject } from './types.js';

export function isPlainObject(value: unknown): value is Record<string, unknown>;
export function defaultColor(): VideoProject['color'];
export function defaultAudioTargets(): VideoProject['audio'];
export function defaultClipAudio(): NonNullable<import('./types.js').VideoClip['audio']>;
export function neutralDefaults(): NonNullable<VideoProject['defaults']>;
export function newId(prefix: string): string;
export function parseClock(text: string): number | null;
export function emptyProject(title?: string): VideoProject;
export function parseProject(input: unknown): ParseResult;
export function isTalkKind(kind: string): boolean;
export function isVerticalKind(kind: string): boolean;
