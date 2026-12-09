// Loading screen driver. The screen itself is plain HTML/CSS in index.html (#boot), so it shows before any script runs;
// this module fills its pixel progress bar as boot stages finish and fades it out when the title (or hub) is ready.
let el: HTMLElement | null | undefined;
const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
let pct = 0;

function boot(): HTMLElement | null {
  if (el === undefined) el = document.getElementById('boot');
  return el ?? null;
}

/** Moves the bar to `p` (0..1); never goes backwards. */
export function setBootProgress(p: number): void {
  const b = boot();
  if (!b) return;
  pct = Math.max(pct, Math.min(1, p));
  b.style.setProperty('--p', String(pct));
  const n = b.querySelector('.bt-pct');
  if (n) n.textContent = `${Math.round(pct * 100)}%`;
}

/** Fills the bar, waits until it has been on screen a moment (so the fill is seen), then fades the screen out. */
export function finishBoot(): void {
  const b = boot();
  if (!b) return;
  setBootProgress(1);
  const wait = Math.max(0, 650 - (performance.now() - t0));
  window.setTimeout(() => {
    b.classList.add('done');
    window.setTimeout(() => b.remove(), 400);
    el = null;
  }, wait);
}
