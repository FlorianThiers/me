import type { FadeToBlack } from './types.js';

export function clampFade(duration: number, fade: Partial<FadeToBlack> | null | undefined): FadeToBlack;
export function blackAmount(time: number, duration: number, fade: Partial<FadeToBlack> | null | undefined): number;
