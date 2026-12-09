#!/usr/bin/env node
// Subsets the OFL fonts in fonts-src/ to the characters the game uses and writes
// WOFF2 files to public/fonts/. The character set is every string in i18n/zh.json
// and data/*.json, plus Basic Latin, Latin-1 (¥ × ·), CJK punctuation and
// fullwidth forms. Fails if the total is over 1 MB.
//
// Needs Python with fonttools and brotli for WOFF2:
//   pip install fonttools brotli
// Run: npm run fonts

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const FONT_BUDGET_BYTES = 1024 * 1024;

/** Code point ranges always included, whatever the text says. */
export const BASE_RANGES = [
  [0x20, 0x7e], // Basic Latin
  [0xa0, 0xff], // Latin-1: ¥ × · and friends
  [0x2000, 0x206f], // General Punctuation: — … ‘ ’ “ ”
  [0x3000, 0x303f], // CJK punctuation: 。、《》【】
  [0xff00, 0xffef], // Fullwidth forms: ，：！？（）
];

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

/** Throws with a readable message when the total size is over budget. */
export function checkBudget(totalBytes, budgetBytes = FONT_BUDGET_BYTES) {
  if (totalBytes > budgetBytes) {
    throw new Error(
      `Subset fonts total ${totalBytes} bytes, over the ${budgetBytes} byte budget. Drop a font weight or trim the text.`,
    );
  }
}

/** Reads every top-level data/*.json file (data/story and other folders are not read). */
export function readDataTexts(dataDir) {
  return readdirSync(dataDir)
    .filter((f) => extname(f) === '.json' && statSync(join(dataDir, f)).isFile())
    .flatMap((f) => collectStrings(JSON.parse(readFileSync(join(dataDir, f), 'utf8'))));
}

const FONT_EXTENSIONS = new Set(['.ttf', '.otf', '.woff', '.woff2']);

function subsetOne(fontPath, charsFile, outPath) {
  // python3 -m fontTools.subset is the same tool as pyftsubset and needs no PATH setup.
  execFileSync(
    'python3',
    [
      '-m', 'fontTools.subset', fontPath,
      `--text-file=${charsFile}`,
      '--flavor=woff2',
      '--layout-features=*',
      `--output-file=${outPath}`,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
}

export function main(root = resolve(fileURLToPath(new URL('..', import.meta.url)))) {
  const srcDir = join(root, 'fonts-src');
  const outDir = join(root, 'public', 'fonts');
  const dataDir = join(root, 'data');

  const fonts = existsSync(srcDir)
    ? readdirSync(srcDir).filter((f) => FONT_EXTENSIONS.has(extname(f).toLowerCase()))
    : [];
  if (fonts.length === 0) {
    throw new Error(
      `No source fonts in fonts-src/. Put the OFL .ttf/.otf files there (站酷高端黑, Fusion Pixel, LXGW WenKai) and run again.`,
    );
  }

  const i18n = JSON.parse(readFileSync(join(root, 'i18n', 'zh.json'), 'utf8'));
  const chars = collectCharSet([...collectStrings(i18n), ...readDataTexts(dataDir)]);
  mkdirSync(outDir, { recursive: true });
  const charsFile = join(root, 'fonts-src', '.chars.txt');
  writeFileSync(charsFile, chars.join(''), 'utf8');

  let total = 0;
  for (const f of fonts) {
    const out = join(outDir, `${basename(f, extname(f))}.woff2`);
    subsetOne(join(srcDir, f), charsFile, out);
    const size = statSync(out).size;
    total += size;
    console.log(`${f} -> ${out} (${(size / 1024).toFixed(1)} KB)`);
  }
  console.log(`${chars.length} characters, ${(total / 1024).toFixed(1)} KB total`);
  checkBudget(total);
  return { chars: chars.length, total };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
