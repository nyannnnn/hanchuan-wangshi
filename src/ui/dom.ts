// Tiny DOM helpers: element builder, buttons with press animation and click sound, toasts.
import type { SfxName } from '../types';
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

/** Where the last finger went down (page coordinates), so a purchase burst can appear under the tap. */
let lastTap = { x: 195, y: 560 };
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => (lastTap = { x: e.clientX, y: e.clientY }), { capture: true, passive: true });
}

const BURST_COLORS = ['#e0a030', '#ffd23f', '#fff4cf', '#ffffff'];

/**
 * Purchase feedback: buy sound, a short amber flash over the screen and a burst of pixel squares at the last tap.
 * Pure DOM + Web Animations, so it works on every tab and inside sheets. Skipped motion when reduced-motion is on.
 */
export function buyFx(sound: SfxName = 'buy'): void {
  playSfx(sound);
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const host = document.querySelector('.shell') ?? document.body;
  const layer = h('div', 'buy-fx');
  const flash = h('div', 'buy-flash');
  layer.append(flash);
  flash.animate([{ opacity: 0.35 }, { opacity: 0 }], { duration: 220, easing: 'ease-out' });
  const rect = host.getBoundingClientRect();
  for (let i = 0; i < 16; i++) {
    const sq = h('i', 'buy-sq');
    const size = 3 + Math.floor(Math.random() * 3);
    sq.style.cssText = `width:${size}px;height:${size}px;left:${lastTap.x - rect.left}px;top:${lastTap.y - rect.top}px;background:${BURST_COLORS[i % BURST_COLORS.length]}`;
    const a = Math.random() * Math.PI * 2;
    const d = 34 + Math.random() * 46;
    layer.append(sq);
    sq.animate(
      [
        { transform: 'translate(0,0)', opacity: 1 },
        { transform: `translate(${Math.round(Math.cos(a) * d)}px,${Math.round(Math.sin(a) * d - 14)}px)`, opacity: 0 },
      ],
      { duration: 420 + Math.random() * 220, easing: 'cubic-bezier(.2,.7,.4,1)' },
    );
  }
  host.append(layer);
  window.setTimeout(() => layer.remove(), 800);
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

/** Job assigned: a green "+X%" floats up from where the player tapped, with a coin sound (S20). */
export function incomeUpFx(text: string): void {
  playSfx('coin');
  if (!motionOk()) return;
  const host = document.querySelector('.shell') ?? document.body;
  const rect = host.getBoundingClientRect();
  const el = h('div', 'income-up', `\u25B2 ${text}`);
  el.style.cssText = `left:${lastTap.x - rect.left}px;top:${lastTap.y - rect.top}px`;
  host.append(el);
  el.animate([{ transform: 'translate(-50%,0) scale(0.6)', opacity: 0 }, { transform: 'translate(-50%,-14px) scale(1.15)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%,-54px) scale(1)', opacity: 0 }], { duration: 1100, easing: 'cubic-bezier(.2,.7,.4,1)' });
  window.setTimeout(() => el.remove(), 1150);
}

/** "+N 好烟"-style toast whose number counts up from 0 (template has {n}). */
export function toastCount(template: string, n: number): void {
  toast(template.replace('{n}', '0'));
  const el = toastLayer?.lastElementChild as HTMLElement | null;
  if (!el || !motionOk()) { if (el) el.textContent = template.replace('{n}', String(n)); return; }
  const t0 = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / 500);
    el.textContent = template.replace('{n}', String(Math.round(n * k)));
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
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

// ---------------------------------------------------------------------------------------------------------------------
// S19 motion helpers. Everything here is a no-op under prefers-reduced-motion.
// ---------------------------------------------------------------------------------------------------------------------

/** False when the player asked for reduced motion: transitions land instantly, loops stop. */
export function motionOk(): boolean {
  return !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/** Screen/tab transition: the new content fades and slides 16 px in from the direction of travel (200 ms). */
export function enterAnim(el: HTMLElement, dir: 1 | -1 = 1): void {
  if (!motionOk()) return;
  el.animate(
    [{ opacity: 0, transform: `translateX(${16 * dir}px)` }, { opacity: 1, transform: 'none' }],
    { duration: 200, easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)' },
  );
}

/** List items stagger in: the first `max` matches of `sel` rise and fade in 40 ms apart (180 ms each). */
export function stagger(root: HTMLElement, sel = '.block, .bcard, .row, .goal-row, .gi-row, .pool-cell, .notice', max = 10): void {
  if (!motionOk()) return;
  const items = Array.from(root.querySelectorAll<HTMLElement>(sel)).slice(0, max);
  items.forEach((el, i) => {
    el.animate(
      [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }],
      { duration: 180, delay: i * 40, easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)', fill: 'backwards' },
    );
  });
}

/** Last value shown per key, so a re-rendered panel can count from what the player saw to the new number. */
const lastNum = new Map<string, number>();

/**
 * A number that counts to its value and pops when it changes. `key` ties it to the same number across re-renders
 * (panels rebuild their DOM about once a second): the first time a key is seen it just shows the value.
 */
export function numSpan(key: string, value: number, fmt: (n: number) => string = (n) => String(Math.round(n)), cls = ''): HTMLSpanElement {
  const el = h('span', `num${cls ? ` ${cls}` : ''}`, fmt(value));
  const prev = lastNum.get(key);
  lastNum.set(key, value);
  if (prev === undefined || prev === value || !motionOk()) return el;
  el.textContent = fmt(prev);
  el.classList.add('num-pop');
  if (value < prev) el.classList.add('num-down');
  const t0 = performance.now();
  const dur = 420;
  const tick = (now: number) => {
    const k = Math.min(1, (now - t0) / dur);
    const e = 1 - (1 - k) * (1 - k) * (1 - k);
    if (!el.isConnected && k < 1) {
      // rebuilt again before it finished: stop, the new span continues from the stored value
      return;
    }
    el.textContent = fmt(prev + (value - prev) * e);
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return el;
}

/** Retriggers the pop on an element that is updated in place (top bar numbers). */
export function pop(el: HTMLElement, down = false): void {
  if (!motionOk()) return;
  el.classList.remove('num-pop', 'num-down');
  void el.offsetWidth;
  el.classList.add('num-pop');
  if (down) el.classList.add('num-down');
}

/** Removes an overlay after its closing animation (class `closing` is styled in theme.css). */
export function closeAnimated(el: Element, ms: number, then: () => void): void {
  if (!motionOk()) return then();
  el.classList.add('closing');
  window.setTimeout(then, ms);
}
