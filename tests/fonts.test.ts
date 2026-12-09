import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_RANGES, checkBudget, collectCharSet, collectSourceChars, collectStrings, FONT_BUDGET_BYTES, parseFusionFaces,
  parseUnicodeRange, pixelFontCss, readDataTexts, toUnicodeRangeList,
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

  it('covers every character in the data files (data/**, including data/story)', () => {
    const chars = new Set(collectCharSet(readDataTexts(join(root, 'data'))));
    for (const text of readDataTexts(join(root, 'data'))) {
      for (const ch of text) {
        if (ch.trim() !== '') expect(chars.has(ch)).toBe(true);
      }
    }
  });

  it('covers CJK characters used in the source files (scene and UI strings)', () => {
    expect(collectSourceChars('const a = "寒川往事"; // 注释 ok').join('')).toBe('寒川往事注释');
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

describe('font source parsing', () => {
  it('parses unicode-range values into code point pairs', () => {
    expect(parseUnicodeRange('U+20-7E')).toEqual([[0x20, 0x7e]]);
    expect(parseUnicodeRange('U+4E00, U+3000-303F')).toEqual([[0x4e00, 0x4e00], [0x3000, 0x303f]]);
  });

  it('reads the Fusion Pixel block faces from its CSS', () => {
    const css = `@font-face { font-family: "X"; src: url(a.b.woff2) format("woff2"); unicode-range: U+20-7E; }
@font-face { font-family: "X"; src: url("c.woff2"); unicode-range: U+4E00-4E10; }`;
    expect(parseFusionFaces(css)).toEqual([
      { file: 'a.b.woff2', ranges: [[0x20, 0x7e]] },
      { file: 'c.woff2', ranges: [[0x4e00, 0x4e10]] },
    ]);
  });

  it('writes compact unicode-range lists', () => {
    expect(toUnicodeRangeList([0x41, 0x42, 0x43, 0x50, 0x5e8])).toBe('U+41-43, U+50, U+5E8');
  });

  it('generates @font-face rules for the pixel font under the HC Pixel family', () => {
    const css = pixelFontCss([{ file: 'x.woff2', codePoints: [0x41] }]);
    expect(css).toContain('font-family: "HC Pixel";');
    expect(css).toContain('url("/fonts/fusion/x.woff2")');
    expect(css).toContain('unicode-range: U+41;');
  });
});

describe('built font files', () => {
  it('keeps the total of public/fonts WOFF2 files under the 1 MB budget', () => {
    const dir = join(root, 'public', 'fonts');
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.woff2') ? [p] : [];
    });
    const files = walk(dir);
    expect(files.length).toBeGreaterThan(0);
    const total = files.reduce((sum, f) => sum + statSync(f).size, 0);
    expect(() => checkBudget(total)).not.toThrow();
  });
});
