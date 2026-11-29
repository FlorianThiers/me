import type { ImportCutlistInput, ImportCutlistResult } from './types.js';

export function detectDelimiter(text: string): ',' | ';';
export function parseCsv(text: string, delimiter?: string): string[][];
export function importCutlist(input: ImportCutlistInput): ImportCutlistResult;
