// The brawler is a landscape platformer: its own 640x360 virtual stage (the rest of the game stays portrait 360x640).
export const BRAWL_W = 640;
export const BRAWL_H = 360;
/** screen y of the ground line (the fighters' feet) */
export const GROUND_Y = 322;
/** screen y of the top of the backdrop art */
export const BG_Y = 30;

/** Largest integer scale (device pixels) that fits the box, at least 1. */
export function brawlScale(boxW: number, boxH: number, dpr: number): number {
  return Math.max(1, Math.floor(Math.min((boxW * dpr) / BRAWL_W, (boxH * dpr) / BRAWL_H)));
}
