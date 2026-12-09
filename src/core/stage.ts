// Stage sizing: 360x640 virtual resolution, integer scaling in device pixels, letterboxed.
export const VIRTUAL_W = 360;
export const VIRTUAL_H = 640;

/** Largest integer scale (in device pixels) that fits the box, at least 1. */
export function integerScale(boxW: number, boxH: number, dpr: number): number {
  const s = Math.floor(Math.min((boxW * dpr) / VIRTUAL_W, (boxH * dpr) / VIRTUAL_H));
  return Math.max(1, s);
}

/** Sizes the stage element so each virtual pixel covers a whole number of device pixels. */
export function fitStage(app: HTMLElement, stage: HTMLElement): void {
  const cs = getComputedStyle(app);
  const w = app.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const h = app.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const dpr = window.devicePixelRatio || 1;
  const s = integerScale(w, h, dpr);
  stage.style.width = `${(VIRTUAL_W * s) / dpr}px`;
  stage.style.height = `${(VIRTUAL_H * s) / dpr}px`;
}
