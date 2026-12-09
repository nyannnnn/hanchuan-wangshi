// Tiny DOM helpers: element builder, buttons with press animation and click sound, toasts.
import { playSfx } from './sound';
import { t } from './i18n';

type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}

export interface BtnOpts {
  kind?: 'primary' | 'plain' | 'danger';
  /** Greyed out; tapping it explains why (toast) instead of acting. */
  disabled?: boolean;
  /** Shown as a toast when a disabled button is tapped. */
  reason?: string;
  /** Small second line (a price, for example). */
  sub?: string;
  wide?: boolean;
}

/** Every button goes through here: 1-2 frame press animation and click sound come from installPress(). */
export function btn(label: string, onClick: () => void, o: BtnOpts = {}): HTMLButtonElement {
  const b = h('button', `btn ${o.kind ?? 'plain'}${o.wide ? ' wide' : ''}${o.disabled ? ' is-disabled' : ''}`);
  b.type = 'button';
  b.append(h('span', 'btn-label', label));
  if (o.sub) b.append(h('span', 'btn-sub', o.sub));
  if (o.disabled) b.setAttribute('aria-disabled', 'true');
  b.addEventListener('click', () => {
    if (o.disabled) {
      playSfx('error');
      if (o.reason) toast(o.reason);
      return;
    }
    onClick();
  });
  return b;
}

/** Global press feedback and click sound for every `.btn` / `.tap` element (event delegation). */
export function installPress(): void {
  const release = (el: Element) => {
    // keep the pressed look for at least 2 frames so a quick tap still shows it
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('pressed')));
  };
  document.addEventListener(
    'pointerdown',
    (e) => {
      document.body.dataset.down = '1';
      const el = (e.target as Element).closest?.('.btn,.tap');
      if (!el) return;
      el.classList.add('pressed');
      const up = () => {
        release(el);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
      };
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    },
    { passive: true },
  );
  const clear = () => {
    delete document.body.dataset.down;
  };
  window.addEventListener('pointerup', clear, { passive: true });
  window.addEventListener('pointercancel', clear, { passive: true });
  document.addEventListener(
    'click',
    (e) => {
      const el = (e.target as Element).closest?.('.btn,.tap');
      if (el && !el.classList.contains('is-disabled')) playSfx('click');
    },
    true,
  );
}

/** True while a finger is down or a text field has focus: panels must not re-render now. */
export function isInteracting(): boolean {
  if (document.body.dataset.down) return true;
  const a = document.activeElement;
  return a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement;
}

let toastLayer: HTMLElement | null = null;

export function toast(text: string): void {
  if (!toastLayer) {
    toastLayer = h('div', 'toast-layer');
    toastLayer.setAttribute('aria-live', 'polite');
    (document.querySelector('.shell') ?? document.body).append(toastLayer);
  }
  const el = h('div', 'toast', text);
  toastLayer.append(el);
  while (toastLayer.children.length > 3) toastLayer.firstElementChild?.remove();
  window.setTimeout(() => el.classList.add('out'), 2200);
  window.setTimeout(() => el.remove(), 2600);
}

/** A refused action (not enough money, locked, failed rule): error sound, then the reason as a toast. */
export function refuse(text: string): void {
  playSfx('error');
  toast(text);
}

/** Maps a systems-layer failure reason (English) to a Chinese toast. */
export function failText(reason: string): string {
  const key = `reason.${reason}`;
  const s = t(key);
  return s === key ? t('toast.error', { why: reason }) : s;
}

export function clear(el: HTMLElement): void {
  while (el.firstChild) el.firstChild.remove();
}
