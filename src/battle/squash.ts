// Squash and stretch for pixel sprites: pick the scale whose drawn size is a whole number of pixels, so nothing shimmers.
/** Scale closest to `want` that turns `size` source pixels into a whole number of screen pixels (never below 1 px). */
export function quantScale(size: number, want: number): number {
  return Math.max(1, Math.round(size * want)) / size;
}
