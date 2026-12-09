// 特效 quality: 低 halves particles and weather and turns off the shockwave filter and afterimages (older phones).
export type FxQuality = 'high' | 'low';

let level: FxQuality = 'high';

export const fxQuality = {
  get level(): FxQuality { return level; },
  set(l: FxQuality | undefined): void { level = l === 'low' ? 'low' : 'high'; },
  get low(): boolean { return level === 'low'; },
  /** Multiplier for particle counts. */
  get mult(): number { return level === 'low' ? 0.5 : 1; },
};
