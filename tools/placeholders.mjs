// Reads assets/manifest.json and writes a placeholder PNG (colored box + id label) for each entry.
// Usage: npm run placeholders [-- --force]   (by default only entries with status "placeholder" are written)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createImage, drawText, encodePNG, fillRect, strokeRect } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'assets/manifest.json'), 'utf8'));

// Solid fill color per asset type, dark and distinguishable.
const COLORS = {
  unit: [46, 98, 122], boss: [122, 36, 52], portrait_card: [88, 70, 124], portrait_story: [110, 62, 100],
  bg_story: [34, 50, 82], bg_battle: [36, 70, 70], building: [124, 84, 40], icon: [62, 110, 60],
  vfx: [130, 120, 40], ui_frame: [80, 80, 90],
};
const LABEL = [240, 236, 220];

for (const a of manifest.assets) {
  if (a.status !== 'placeholder' && !process.argv.includes('--force')) continue;
  const base = COLORS[a.type] ?? [90, 90, 90];
  const img = createImage(a.width * a.frames, a.height);
  for (let f = 0; f < a.frames; f++) {
    const x0 = f * a.width;
    // alternate frames slightly lighter so frame boundaries are visible
    const k = f % 2 ? 1.18 : 1;
    fillRect(img, x0, 0, a.width, a.height, base.map((v) => Math.min(255, Math.round(v * k))));
    strokeRect(img, x0, 0, a.width, a.height, LABEL);
    if (a.width >= 40 && a.height >= 40) {
      // diagonal cross so the exact box size is obvious
      for (let i = 0; i < Math.min(a.width, a.height); i++) {
        fillRect(img, x0 + i, i, 1, 1, [255, 255, 255, 60]);
        fillRect(img, x0 + a.width - 1 - i, i, 1, 1, [255, 255, 255, 60]);
      }
    }
  }
  // id label on the first frame (and a frame index on later ones when there is room)
  const scale = a.width >= 300 ? 3 : a.width >= 90 ? 2 : 1;
  if (a.width >= 24) {
    drawText(img, a.id, 3, 3, scale, LABEL, a.width - 6);
    if (a.frames > 1 && a.width >= 40)
      for (let f = 1; f < a.frames; f++) drawText(img, String(f), f * a.width + 3, 3, scale, LABEL, a.width - 6);
  }
  const out = join(root, 'assets', a.path);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePNG(img));
  console.log(`wrote assets/${a.path} (${img.w}x${img.h})`);
}
