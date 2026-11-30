export const TEXT_FONTS: ReadonlyArray<{ family: string; css: string }>;
export const FONT_FILES: Record<string, readonly string[]>;
export const FONT_DIRS: readonly string[];
export function fontCss(family: string | undefined): string;
