#!/usr/bin/env node
// Subsets the OFL fonts to the characters the game uses and writes WOFF2 files to public/fonts/.
// Pure Node: the source fonts come from npm devDependencies in node_modules/ and subsetting is done
// by subset-font (harfbuzz compiled to WASM), so no Python or pip is needed. Runs before `vite build` and `vite`
// (see the "build" and "dev" scripts in package.json).
//
// Character set = Basic Latin and the common CJK punctuation ranges, plus every string in i18n/zh.json,
// every string in data/**/*.json (including data/story, read only for its characters, never printed),
// and every CJK character in the source files under src/ (string literals in the scenes and UI).
//
// Outputs:
//   public/fonts/NotoSansSC-Black.woff2      title font (HC Title)
//   public/fonts/LXGWWenKai-Regular.woff2    text font (HC Text)
//   public/fonts/fusion/*.woff2              pixel font (HC Pixel), one file per Unicode block that has used characters
//   src/ui/fonts-pixel.css                   @font-face rules for the pixel font blocks (generated)
// The build fails if the total of the WOFF2 files is over 1 MB.
//
// Run: npm run fonts

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import subsetFont from 'subset-font';

export const FONT_BUDGET_BYTES = 1024 * 1024;

/** Code point ranges always included, whatever the text says. */
export const BASE_RANGES = [
  [0x20, 0x7e], // Basic Latin
  [0xa0, 0xff], // Latin-1: ¥ × · and friends
  [0x2000, 0x206f], // General Punctuation: — … ‘ ’ “ ”
  [0x3000, 0x303f], // CJK punctuation: 。、《》【】
  [0xff00, 0xffef], // Fullwidth forms: ，：！？（）
];

/** Source files (relative to node_modules/) for the three fonts. All three are OFL 1.1. */
export const SOURCES = {
  // @expo-google-fonts/noto-sans-sc 0.4.4: Noto Sans SC Black (weight 900)
  noto: '@expo-google-fonts/noto-sans-sc/900Black/NotoSansSC_900Black.ttf',
  // lxgw-wenkai-subset 1.235.2: full LXGW WenKai Regular (the package's "original" file)
  lxgw: 'lxgw-wenkai-subset/woff2/lxgwwenkai-regular.original.v1.235.2.woff2',
  // @vp-tw/cjk-web-fonts-fusion-pixel-font 0.0.1: Fusion Pixel 12px proportional, Simplified Chinese, split by Unicode block
  fusionDir: '@vp-tw/cjk-web-fonts-fusion-pixel-font/dist/12px/proportional/zh_hans',
  fusionCss: 'Fusion-Pixel-12px-Proportional-Simplified-Chinese.css',
};

/** Files that earlier builds wrote and that are no longer produced. Removed on each run. */
const STALE_OUTPUTS = ['FusionPixel-12px-Proportional-zh_hans.woff2'];

/** Every string value in a parsed JSON value, recursively. Object keys are skipped. */
export function collectStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectStrings(v, out));
  return out;
}

/** Sorted array of unique characters from the base ranges plus all text. */
export function collectCharSet(texts) {
  const set = new Set();
  for (const [lo, hi] of BASE_RANGES) {
    for (let cp = lo; cp <= hi; cp += 1) set.add(String.fromCodePoint(cp));
  }
  for (const text of texts) {
    for (const ch of text) {
      if (ch.trim() !== '') set.add(ch);
    }
  }
  return [...set].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
}

/** CJK characters in a source file (string literals, template text, HTML). Comments count too; that only adds a few glyphs. */
const CJK_IN_SOURCE = /[　-〿㐀-鿿豈-﫿＀-￯]/gu;
export function collectSourceChars(text) {
  return text.match(CJK_IN_SOURCE) ?? [];
}

/** Throws with a readable message when the total size is over budget. */
export function checkBudget(totalBytes, budgetBytes = FONT_BUDGET_BYTES) {
  if (totalBytes > budgetBytes) {
    throw new Error(
      `Subset fonts total ${totalBytes} bytes, over the ${budgetBytes} byte budget. Drop a font weight or trim the text.`,
    );
  }
}

/** Every .json file under dir, recursively. */
export function listJsonFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...listJsonFiles(path));
    else if (extname(name) === '.json') out.push(path);
  }
  return out.sort();
}

/** Reads every data/**\/*.json file and returns its string values. Story text is read here only for its characters. */
export function readDataTexts(dataDir) {
  return listJsonFiles(dataDir).flatMap((f) => collectStrings(JSON.parse(readFileSync(f, 'utf8'))));
}

/** All CJK characters in the source files under src/ and in index.html. Returns the characters as one string. */
export function readSourceChars(root) {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx|js|mjs|css|html)$/.test(name)) files.push(path);
    }
  };
  walk(join(root, 'src'));
  files.push(join(root, 'index.html'));
  return files.flatMap((f) => collectSourceChars(readFileSync(f, 'utf8'))).join('');
}

/** Parses a CSS unicode-range value ("U+20-7E, U+4E00") into [lo, hi] code point pairs. */
export function parseUnicodeRange(value) {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => /^U\+/i.test(part))
    .map((part) => {
      const [lo, hi] = part.slice(2).split('-');
      const start = parseInt(lo, 16);
      return [start, hi === undefined ? start : parseInt(hi, 16)];
    });
}

/**
 * Reads the Fusion Pixel package CSS: one @font-face per Unicode block file.
 * Returns [{ file, ranges }] where file is the WOFF2 name inside fusionDir.
 */
export function parseFusionFaces(css) {
  const faces = [];
  for (const block of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const body = block[1];
    const url = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(body);
    const range = /unicode-range:\s*([^;]+);/.exec(body);
    if (url && range) faces.push({ file: url[1].trim(), ranges: parseUnicodeRange(range[1]) });
  }
  return faces;
}

/** Groups sorted code points into compact "U+a-b, U+c" ranges for a CSS unicode-range descriptor. */
export function toUnicodeRangeList(codePoints) {
  const parts = [];
  let start = null;
  let prev = null;
  for (const cp of codePoints) {
    if (start === null) {
      start = cp;
    } else if (cp !== prev + 1) {
      parts.push(start === prev ? `U+${hex(start)}` : `U+${hex(start)}-${hex(prev)}`);
      start = cp;
    }
    prev = cp;
  }
  if (start !== null) parts.push(start === prev ? `U+${hex(start)}` : `U+${hex(start)}-${hex(prev)}`);
  return parts.join(', ');
}

function hex(cp) {
  return cp.toString(16).toUpperCase();
}

/** The CSS for the pixel font: one @font-face per block that has used characters. */
export function pixelFontCss(blocks) {
  const rules = blocks.map(
    (b) => `@font-face {
  font-family: "HC Pixel";
  src: url("/fonts/fusion/${b.file}") format("woff2");
  font-weight: 400 700;
  font-style: normal;
  font-display: swap;
  unicode-range: ${toUnicodeRangeList(b.codePoints)};
}`,
  );
  return `/* GENERATED by tools/subset-fonts.mjs (npm run fonts). Do not edit: the Fusion Pixel 12px blocks, subset to the game's characters. */\n${rules.join('\n')}\n`;
}

async function writeWoff2(src, text, outPath) {
  const out = await subsetFont(src, text, { targetFormat: 'woff2' });
  writeFileSync(outPath, out);
  return out.length;
}

function report(name, bytes) {
  console.log(`${name} (${(bytes / 1024).toFixed(1)} KB)`);
}

export async function main(root = resolve(fileURLToPath(new URL('..', import.meta.url)))) {
  const nodeModules = join(root, 'node_modules');
  const fontsOut = join(root, 'public', 'fonts');
  const fusionOut = join(fontsOut, 'fusion');

  for (const key of ['noto', 'lxgw']) {
    if (!existsSync(join(nodeModules, SOURCES[key]))) {
      throw new Error(`Font source missing: node_modules/${SOURCES[key]}. Run npm ci (the font packages are devDependencies).`);
    }
  }
  const fusionDir = join(nodeModules, SOURCES.fusionDir);
  const fusionCssPath = join(fusionDir, SOURCES.fusionCss);
  if (!existsSync(fusionCssPath)) {
    throw new Error(`Font source missing: node_modules/${SOURCES.fusionDir}. Run npm ci (the font packages are devDependencies).`);
  }

  const i18n = JSON.parse(readFileSync(join(root, 'i18n', 'zh.json'), 'utf8'));
  const chars = collectCharSet([
    ...collectStrings(i18n),
    ...readDataTexts(join(root, 'data')),
    readSourceChars(root),
  ]);
  const text = chars.map((c) => String.fromCodePoint(c.codePointAt(0))).join('');
  console.log(`${chars.length} characters in the subset`);

  mkdirSync(fontsOut, { recursive: true });
  for (const name of STALE_OUTPUTS) rmSync(join(fontsOut, name), { force: true });
  rmSync(fusionOut, { recursive: true, force: true });
  mkdirSync(fusionOut, { recursive: true });

  let total = 0;
  for (const [key, name] of [['noto', 'NotoSansSC-Black.woff2'], ['lxgw', 'LXGWWenKai-Regular.woff2']]) {
    const bytes = await writeWoff2(readFileSync(join(nodeModules, SOURCES[key])), text, join(fontsOut, name));
    total += bytes;
    report(name, bytes);
  }

  // Pixel font: each Unicode block file is subset to the characters that fall in its ranges.
  const blocks = [];
  for (const face of parseFusionFaces(readFileSync(fusionCssPath, 'utf8'))) {
    const inBlock = chars.filter((c) => {
      const cp = c.codePointAt(0);
      return face.ranges.some(([lo, hi]) => cp >= lo && cp <= hi);
    });
    if (inBlock.length === 0) continue;
    const codePoints = inBlock.map((c) => c.codePointAt(0));
    const src = readFileSync(join(fusionDir, face.file));
    const bytes = await writeWoff2(src, inBlock.join(''), join(fusionOut, face.file));
    total += bytes;
    blocks.push({ file: face.file, codePoints });
    report(`fusion/${face.file}`, bytes);
  }
  const cssPath = join(root, 'src', 'ui', 'fonts-pixel.css');
  writeFileSync(cssPath, pixelFontCss(blocks), 'utf8');
  console.log(`wrote ${relative(root, cssPath)} (${blocks.length} pixel font blocks)`);

  console.log(`total ${(total / 1024).toFixed(1)} KB`);
  checkBudget(total);
  return { chars: chars.length, total };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

