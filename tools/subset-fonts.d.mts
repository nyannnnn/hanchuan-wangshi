export const FONT_BUDGET_BYTES: number;
export const BASE_RANGES: [number, number][];
export function collectStrings(value: unknown, out?: string[]): string[];
export function collectCharSet(texts: Iterable<string>): string[];
export function checkBudget(totalBytes: number, budgetBytes?: number): void;
export function readDataTexts(dataDir: string): string[];
export function main(root?: string): { chars: number; total: number };
