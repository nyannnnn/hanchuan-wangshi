// Generates placeholder app icons (180 apple-touch, 192, 512) into public/icons/. Replace with real art later.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createImage, encodePNG, fillRect } from './png.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public/icons');
mkdirSync(out, { recursive: true });

function icon(size) {
  const img = createImage(size, size);
  fillRect(img, 0, 0, size, size, [26, 26, 46]); // #1a1a2e, full bleed so it is safe for maskable
  const u = Math.floor(size / 16);
  // a blocky snowflake plus a lit window, in whole "pixels" of size u
  const cx = Math.floor(size / 2);
  const c = [242, 230, 196];
  fillRect(img, cx - u / 2, 4 * u, u, 8 * u, c);
  fillRect(img, 4 * u, cx - u / 2, 8 * u, u, c);
  for (let i = -3; i <= 3; i++) {
    fillRect(img, cx + i * u - u / 2, cx + i * u - u / 2, u, u, c);
    fillRect(img, cx + i * u - u / 2, cx - i * u - u / 2, u, u, c);
  }
  fillRect(img, cx - u, cx - u, 2 * u, 2 * u, [232, 150, 40]);
  return encodePNG(img);
}
for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  writeFileSync(join(out, name), icon(size));
  console.log(`wrote public/icons/${name}`);
}
