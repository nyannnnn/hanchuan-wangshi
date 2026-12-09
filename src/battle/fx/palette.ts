// Resurrect 64 (same list as tools/palette.py). Every colour the VFX library draws comes from here.
const HEX = `2e222f 3e3546 625565 966c6c ab947a 694f62 7f708a 9babb2 c7dcd0 ffffff 6e2727 b33831 ea4f36 f57d4a ae2334 e83b3b
fb6b1d f79617 f9c22b 7a3045 9e4539 cd683d e6904e fbb954 4c3e24 676633 a2a947 d5e04b fbff86 165a4c 239063 1ebc73 91db69 cddf6c
313638 374e4a 547e64 92a984 b2ba90 0b5e65 0b8a8f 0eaf9b 30e1b9 8ff8e2 323353 484a77 4d65b4 4d9be6 8fd3ff 45293f 6b3e75 905ea9
a884f3 eaaded 753c54 a24b6f cf657f ed8099 831c5d c32454 f04f78 f68181 fca790 fdcbb0`;

export const PALETTE: number[] = HEX.split(/\s+/).map((h) => parseInt(h, 16));

/** Readable names for the colours the effects use most. */
export const C = {
  ink: 0x2e222f, dusk: 0x3e3546, white: 0xffffff, fog: 0xc7dcd0, steel: 0x9babb2, slate: 0x7f708a, navy: 0x323353, indigo: 0x484a77,
  blue: 0x4d65b4, sky: 0x4d9be6, ice: 0x8fd3ff, cyan: 0x8ff8e2, teal: 0x0eaf9b,
  red: 0xe83b3b, crimson: 0xb33831, blood: 0xae2334, ember: 0xfb6b1d, orange: 0xf79617, amber: 0xfbb954, gold: 0xf9c22b, cream: 0xfbff86,
  brick: 0xcd683d, brickDark: 0x9e4539, clay: 0xe6904e, green: 0x1ebc73, lime: 0x91db69, forest: 0x239063,
  violet: 0x905ea9, lilac: 0xa884f3, pink: 0xf04f78, rose: 0xf68181,
} as const;

/** "ice" or "8ff8e2" or a number -> number. Recipes use names or 6-digit hex. */
export function colorOf(v: string | number | undefined, fallback: number = C.white): number {
  if (v === undefined) return fallback;
  if (typeof v === 'number') return v;
  if (v in C) return C[v as keyof typeof C];
  return /^[0-9a-f]{6}$/i.test(v) ? parseInt(v, 16) : fallback;
}

export const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
