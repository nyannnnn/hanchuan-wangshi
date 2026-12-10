// "检查更新" in 设置: asks the service worker for a new build right now instead of waiting for the browser's own check.
// registerType 'autoUpdate' makes a new worker skip waiting and claim the page, so once it activates a reload runs the new code.

export type UpdateResult = 'updating' | 'latest' | 'offline' | 'unsupported' | 'failed';

declare const __BUILD_TIME__: string;

/** Build time of the running code, e.g. "12-10 12:13" (local time); empty in tests. */
export function buildLabel(): string {
  const iso = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function activated(w: ServiceWorker, timeoutMs: number): Promise<boolean> {
  if (w.state === 'activated') return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    w.addEventListener('statechange', () => {
      if (w.state === 'activated') { clearTimeout(timer); resolve(true); }
      if (w.state === 'redundant') { clearTimeout(timer); resolve(false); }
    });
  });
}

/** Checks for a new build; if there is one, waits until it is installed, calls `beforeReload` (save) and reloads. */
export async function checkForUpdate(beforeReload: () => void): Promise<UpdateResult> {
  if (!('serviceWorker' in navigator)) return 'unsupported';
  if (!navigator.onLine) return 'offline';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return 'unsupported';
    await reg.update();
    const next = reg.installing ?? reg.waiting;
    if (!next) return 'latest';
    // the precache download can take a while on mobile data
    if (!(await activated(next, 120_000))) return 'failed';
    beforeReload();
    location.reload();
    return 'updating';
  } catch {
    return navigator.onLine ? 'failed' : 'offline';
  }
}
