import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_RANGES, checkBudget, collectCharSet, collectStrings, FONT_BUDGET_BYTES, readDataTexts,
} from '../tools/subset-fonts.mjs';

const root = join(import.meta.dirname, '..');
const zh = JSON.parse(readFileSync(join(root, 'i18n', 'zh.json'), 'utf8'));

describe('font subset character set', () => {
  it('includes ASCII, ¥, CJK punctuation and fullwidth forms from the base ranges', () => {
    const chars = new Set(collectCharSet([]));
    for (const ch of ['A', '~', '¥', '×', '·', '—', '…', '。', '《', '》', '，', '：', '！']) {
      expect(chars.has(ch)).toBe(true);
    }
    expect(BASE_RANGES.length).toBeGreaterThan(0);
  });

  it('covers every character in i18n/zh.json', () => {
    const chars = new Set(collectCharSet(collectStrings(zh)));
    for (const text of collectStrings(zh)) {
      for (const ch of text) {
        if (ch.trim() !== '') expect(chars.has(ch)).toBe(true);
      }
    }
  });

  it('covers every character in the top-level data files', () => {
    const chars = new Set(collectCharSet(readDataTexts(join(root, 'data'))));
    for (const text of readDataTexts(join(root, 'data'))) {
      for (const ch of text) {
        if (ch.trim() !== '') expect(chars.has(ch)).toBe(true);
      }
    }
  });

  it('returns sorted unique characters', () => {
    const chars = collectCharSet(['寒川往事', '寒川']);
    expect(new Set(chars).size).toBe(chars.length);
    const codes = chars.map((c) => c.codePointAt(0) as number);
    expect([...codes].sort((a, b) => a - b)).toEqual(codes);
  });

  it('collects only string values, not keys or numbers', () => {
    expect(collectStrings({ key: 'value', n: 3, list: ['a', { deep: 'b' }] })).toEqual(['value', 'a', 'b']);
  });
});

describe('font budget', () => {
  it('allows totals up to 1 MB and rejects anything over', () => {
    expect(FONT_BUDGET_BYTES).toBe(1024 * 1024);
    expect(() => checkBudget(FONT_BUDGET_BYTES)).not.toThrow();
    expect(() => checkBudget(FONT_BUDGET_BYTES + 1)).toThrow(/over the/);
  });
});
