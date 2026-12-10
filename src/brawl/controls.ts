// P1 brawler touch input and HUD (DOM over the Pixi stage). Multi-touch: a floating joystick on the left, 攻击 / 闪避 / 绝技 on the
// right, each with its own pointer, so moving and attacking happen at once. Keyboard works too (WASD/arrows, J, K, L) for desktop checks.
import type { BrawlInput } from '../types';
import { playSfx } from '../audio';

const CSS = `
.bz-root{position:absolute;left:0;top:0;width:640px;height:360px;transform-origin:0 0;touch-action:none;user-select:none;-webkit-user-select:none;
  font-family:"HC Pixel","HC Text",sans-serif;color:#fff3d0;pointer-events:none;overflow:hidden}
.bz-root *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
.bz-top{position:absolute;left:0;top:0;width:640px;height:48px;background:linear-gradient(rgba(8,8,20,.8),rgba(8,8,20,0));pointer-events:none}
.bz-bar{position:absolute;left:10px;height:12px;border:2px solid #0b0a14;background:#2a1418}
.bz-bar i{position:absolute;left:0;top:0;bottom:0;display:block}
.bz-hp{top:8px;width:220px}.bz-hp i{background:#e03a30}.bz-hp b{position:absolute;left:0;top:0;bottom:0;display:block;background:#ffe9a0;opacity:.8}
.bz-ultbar{top:26px;width:150px;height:9px;background:#1a2230}.bz-ultbar i{background:#58b8ff}.bz-ultbar.ready i{background:#ffd23f;animation:bzglow .5s steps(2) infinite}
.bz-lab{position:absolute;left:236px;top:6px;font-size:13px;line-height:14px;text-shadow:1px 1px 0 #0b0a14}
.bz-lab2{position:absolute;left:166px;top:23px;font-size:12px;line-height:12px;color:#b8b4d0;text-shadow:1px 1px 0 #0b0a14}
.bz-room{position:absolute;right:62px;top:8px;font-size:15px;color:#ffd23f;text-shadow:1px 1px 0 #0b0a14;text-align:right}
.bz-boss{position:absolute;left:170px;top:40px;width:300px;height:12px;border:2px solid #0b0a14;background:#2a1418;display:none}
.bz-boss i{display:block;height:100%;background:#c42430}.bz-boss span{position:absolute;left:0;top:14px;font-size:12px;color:#ffd23f;text-shadow:1px 1px 0 #0b0a14}
.bz-pausebtn{position:absolute;right:8px;top:4px;width:44px;height:44px;border:3px solid #0b0a14;background:#2a2840;color:#fff3d0;font:700 16px "HC Pixel",sans-serif;pointer-events:auto;display:flex;align-items:center;justify-content:center}
.bz-btn{position:absolute;border-radius:50%;border:4px solid #0b0a14;display:flex;align-items:center;justify-content:center;font-weight:700;color:#fff3d0;pointer-events:auto;opacity:.92;
  touch-action:none;text-shadow:1px 1px 0 #0b0a14;transition:transform .05s steps(1);box-shadow:inset 0 -6px 0 rgba(0,0,0,.35), 0 4px 0 rgba(0,0,0,.5)}
.bz-btn.down{transform:scale(.88) translateY(2px);filter:brightness(1.35)}
.bz-atk{left:522px;top:216px;width:96px;height:96px;background:#d98a1e;font-size:22px}
.bz-jump{left:434px;top:262px;width:68px;height:68px;background:#4a78c8;font-size:16px}
.bz-dodge{left:548px;top:122px;width:62px;height:62px;background:#3a8f8f;font-size:15px}
.bz-ult{left:446px;top:162px;width:66px;height:66px;background:conic-gradient(#ffd23f var(--p,0%),#3a3560 0);font-size:15px;color:#fff}
.bz-ult span{position:relative;z-index:1}.bz-ult::before{content:"";position:absolute;inset:6px;border-radius:50%;background:#2a2646;z-index:0}
.bz-ult.ready{animation:bzglow .5s steps(2) infinite;box-shadow:0 0 14px #ffd23f, 0 4px 0 rgba(0,0,0,.5)}
@keyframes bzglow{50%{filter:brightness(1.5)}}
.bz-zone{position:absolute;left:0;top:60px;width:300px;height:300px;pointer-events:auto;touch-action:none}
.bz-hint{position:absolute;left:34px;top:226px;width:100px;height:100px;border-radius:50%;border:3px dashed rgba(255,243,208,.2);pointer-events:none}
.bz-base{position:absolute;width:84px;height:84px;margin:-42px 0 0 -42px;border-radius:50%;border:4px solid rgba(255,243,208,.45);background:rgba(255,243,208,.08);display:none;pointer-events:none}
.bz-knob{position:absolute;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;background:rgba(255,243,208,.7);border:3px solid #0b0a14;display:none;pointer-events:none}
.bz-banner{position:absolute;left:0;right:0;top:80px;text-align:center;font:900 38px "HC Title","HC Pixel",sans-serif;color:#fff3d0;text-shadow:3px 3px 0 #b02a10,-1px -1px 0 #0b0a14;pointer-events:none;animation:bzpop 1.4s both}
@keyframes bzpop{0%{transform:scale(2.2);opacity:0}12%{transform:scale(1);opacity:1}80%{opacity:1}100%{opacity:0;transform:translateY(-12px)}}
.bz-combo{position:absolute;right:16px;top:64px;text-align:right;font:900 30px "HC Title","HC Pixel",sans-serif;color:#fff3d0;text-shadow:2px 2px 0 #0b0a14;pointer-events:none;transform-origin:100% 50%;display:none}
.bz-combo small{font-size:14px;margin-left:4px}
.bz-combo.pop{animation:bzcombo .12s steps(3)}
@keyframes bzcombo{0%{transform:scale(1.5)}100%{transform:scale(1)}}
.bz-combo.c10{color:#ffd23f;font-size:38px}.bz-combo.c20{color:#ff8a30;font-size:46px;text-shadow:3px 3px 0 #8a1010,0 0 10px #ff5a20}.bz-combo.c50{color:#ff3a2a;font-size:58px;text-shadow:3px 3px 0 #ffd23f,0 0 16px #ff1010}
.bz-cut{position:absolute;left:0;right:0;top:96px;height:110px;background:rgba(18,10,28,.93);border-top:3px solid #ffd23f;border-bottom:3px solid #ffd23f;display:flex;align-items:center;gap:20px;padding:0 40px;pointer-events:none;overflow:hidden;animation:bzcut .8s both}
.bz-cut img{height:104px;width:84px;object-fit:cover;object-position:top;image-rendering:pixelated;margin-top:6px;align-self:flex-end}
.bz-cut b{font:900 40px "HC Title","HC Pixel",sans-serif;color:#fff4cf;text-shadow:3px 3px 0 #b02a10;letter-spacing:4px}
@keyframes bzcut{0%{transform:translateX(-110%)}14%{transform:translateX(0)}78%{transform:translateX(12px);opacity:1}100%{transform:translateX(110%);opacity:0}}
.bz-panel{position:absolute;inset:0;z-index:30;background:rgba(8,8,20,.86);display:flex;align-items:center;justify-content:center;pointer-events:auto;padding:8px;font-family:"HC Pixel","HC Text",sans-serif;color:#fff3d0}
.bz-card{width:100%;max-width:560px;max-height:100%;overflow:auto;background:#e8e2d0;color:#2a2418;border:6px solid #0b0a14;padding:10px 14px;box-shadow:0 6px 0 rgba(0,0,0,.5)}
.bz-card h2{margin:0 0 6px;font:900 22px "HC Title","HC Pixel",sans-serif;color:#8a4a10;text-align:center}
.bz-rows{display:grid;grid-template-columns:1fr 1fr;gap:2px 10px}
.bz-row{display:flex;align-items:center;gap:10px;width:100%;margin:3px 0;padding:4px 6px;background:#f4eedb;border:3px solid #0b0a14;text-align:left;font:inherit;color:#2a2418;min-height:48px}
.bz-row.sel{background:#ffd98a;border-color:#8a4a10}
.bz-row img{width:40px;height:40px;image-rendering:pixelated;object-fit:cover;border:2px solid #0b0a14;background:#1a1a2e}
.bz-row b{display:block;font-size:16px}.bz-row small{font-size:13px;color:#5a4e38}
.bz-btn2{appearance:none;font:700 17px "HC Pixel",sans-serif;min-height:46px;min-width:96px;padding:4px 14px;border:4px solid #0b0a14;background:#e0a030;color:#2a1a00;box-shadow:inset 0 -5px 0 rgba(0,0,0,.25),0 3px 0 rgba(0,0,0,.5);touch-action:manipulation}
.bz-btn2.plain{background:#cfc6ac}.bz-btn2:active,.bz-btn2.pressed{transform:translateY(2px);filter:brightness(1.2)}
.bz-btns{display:flex;gap:10px;justify-content:center;margin-top:8px}
.bz-perks{display:flex;gap:10px}
.bz-perk{display:block;flex:1;margin:6px 0;padding:10px;text-align:left;background:#f4eedb;border:4px solid #0b0a14;font:inherit;color:#2a2418;min-height:96px;box-shadow:0 3px 0 rgba(0,0,0,.45)}
.bz-perk:active,.bz-perk.pressed{transform:translateY(2px);background:#ffd98a}.bz-perk b{display:block;font-size:19px;color:#8a4a10;margin-bottom:4px}.bz-perk span{font-size:15px}
.bz-reward{display:flex;justify-content:space-between;font-size:17px;padding:4px 2px;border-bottom:2px dotted #8a7f68}
.bz-note{font-size:14px;color:#5a4e38;text-align:center;margin:4px 0}
`;

let cssDone = false;
export function ensureCss(): void {
  if (cssDone || typeof document === 'undefined') return;
  const s = document.createElement('style');
  s.id = 'bz-css';
  s.textContent = CSS;
  document.head.appendChild(s);
  cssDone = true;
}

export interface HudState {
  hp: number;
  hpMax: number;
  ult: number;
  ultMax: number;
  room: number;
  rooms: number;
  boss?: { hp: number; max: number; name: string };
}

export interface Controls {
  /** the 640x360 overlay (add to the stage element) */
  root: HTMLElement;
  /** the panels (perk, reward, pause, roster) go here */
  panels: HTMLElement;
  /** one input frame; press edges are consumed by the call */
  poll(): BrawlInput;
  setHud(s: HudState): void;
  banner(text: string): void;
  setCombo(n: number): void;
  fit(scale: number, rotated?: boolean): void;
  /** the 绝技 cut-in band */
  cutin(name: string, portraitUrl?: string): void;
  /** releases every held input (pause, panels) */
  release(): void;
  destroy(): void;
}

export function createControls(strings: Record<string, string>, onPause: () => void): Controls {
  ensureCss();
  const root = document.createElement('div');
  root.className = 'bz-root';
  const el = (cls: string, parent: HTMLElement = root, tag = 'div'): HTMLElement => {
    const e = document.createElement(tag);
    e.className = cls;
    parent.appendChild(e);
    return e;
  };
  el('bz-top');
  const hpBar = el('bz-bar bz-hp');
  const hpTrail = el('', hpBar, 'b');
  const hpFill = el('', hpBar, 'i');
  const ultBar = el('bz-bar bz-ultbar');
  const ultFill = el('', ultBar, 'i');
  const lab = el('bz-lab');
  lab.textContent = strings.hp;
  const lab2 = el('bz-lab2');
  lab2.textContent = strings.ult;
  const roomEl = el('bz-room');
  const bossBar = el('bz-boss');
  const bossFill = el('', bossBar, 'i');
  const bossName = el('', bossBar, 'span');
  const pauseBtn = el('bz-pausebtn', root, 'button');
  pauseBtn.textContent = 'Ⅱ';
  pauseBtn.setAttribute('aria-label', strings.pause);
  const comboEl = el('bz-combo');
  const zone = el('bz-zone');
  el('bz-hint');
  const base = el('bz-base');
  const knob = el('bz-knob');
  const atk = el('bz-btn bz-atk');
  atk.textContent = strings.attack;
  const jump = el('bz-btn bz-jump');
  jump.textContent = strings.jump;
  const dodge = el('bz-btn bz-dodge');
  dodge.textContent = strings.dodge;
  const ult = el('bz-btn bz-ult');
  const ultLabel = el('', ult, 'span');
  ultLabel.textContent = strings.ult;
  const panels = el('');
  panels.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  panels.style.zIndex = '30';

  // --- state ---
  let scale = 1;
  let rotated = false;
  let moveX = 0;
  let moveY = 0;
  let pressAtk = false;
  let pressDodge = false;
  let pressUlt = false;
  let pressJump = false;
  let stickPointer = -1;
  let ox = 0;
  let oy = 0;
  const keys = new Set<string>();
  const R = 38;
  const virt = (e: PointerEvent): [number, number] => {
    const r = root.getBoundingClientRect();
    // a portrait phone plays the stage turned 90 degrees clockwise: local x runs down the screen, local y runs left
    return rotated ? [(e.clientY - r.top) / scale, (r.right - e.clientX) / scale] : [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale];
  };

  zone.addEventListener('pointerdown', (e) => {
    if (stickPointer !== -1) return;
    e.preventDefault();
    zone.setPointerCapture(e.pointerId);
    stickPointer = e.pointerId;
    [ox, oy] = virt(e);
    base.style.display = knob.style.display = 'block';
    base.style.left = knob.style.left = `${ox}px`;
    base.style.top = knob.style.top = `${oy}px`;
    moveX = moveY = 0;
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickPointer) return;
    const [x, y] = virt(e);
    let dx = x - ox;
    let dy = y - oy;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
    knob.style.left = `${ox + dx}px`;
    knob.style.top = `${oy + dy}px`;
    const m = Math.min(1, len / R);
    const k = m < 0.18 ? 0 : (m - 0.18) / 0.82;
    moveX = len > 0 ? (dx / len) * Math.min(1, k * 1.15) : 0;
    moveY = len > 0 ? (dy / len) * Math.min(1, k * 1.15) : 0;
  });
  const stickEnd = (e: PointerEvent) => {
    if (e.pointerId !== stickPointer) return;
    stickPointer = -1;
    moveX = moveY = 0;
    base.style.display = knob.style.display = 'none';
  };
  zone.addEventListener('pointerup', stickEnd);
  zone.addEventListener('pointercancel', stickEnd);
  zone.addEventListener('lostpointercapture', stickEnd);

  const button = (b: HTMLElement, press: () => void, sfx: boolean) => {
    const id = { v: -1 };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      id.v = e.pointerId;
      b.classList.add('down');
      if (sfx) playSfx('click');
      press();
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id.v) return;
      id.v = -1;
      // keep the pressed look for two frames so a quick tap still shows it
      requestAnimationFrame(() => requestAnimationFrame(() => { if (id.v === -1) b.classList.remove('down'); }));
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
  };
  button(atk, () => (pressAtk = true), false);
  button(jump, () => (pressJump = true), false);
  button(dodge, () => (pressDodge = true), false);
  button(ult, () => (pressUlt = true), false);
  pauseBtn.addEventListener('click', () => { playSfx('click'); onPause(); });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === 'j') pressAtk = true;
    if (k === ' ' || k === 'w' || k === 'arrowup') pressJump = true;
    if (k === 'k' || k === 'shift') pressDodge = true;
    if (k === 'l' || k === 'e') pressUlt = true;
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  let bannerEl: HTMLElement | null = null;
  return {
    root,
    panels,
    poll(): BrawlInput {
      let kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      let ky = keys.has('s') || keys.has('arrowdown') ? 1 : 0;
      if (kx === 0 && ky === 0) { kx = moveX; ky = moveY; }
      const out = { moveX: kx, moveY: ky, attack: pressAtk, dodge: pressDodge, ult: pressUlt, jump: pressJump };
      pressAtk = pressDodge = pressUlt = pressJump = false;
      return out;
    },
    setHud(s) {
      hpFill.style.width = `${Math.max(0, (s.hp / s.hpMax) * 100)}%`;
      hpTrail.style.width = `${Math.max(0, (s.hp / s.hpMax) * 100)}%`;
      const r = Math.min(1, s.ult / s.ultMax);
      ultFill.style.width = `${r * 100}%`;
      ultBar.classList.toggle('ready', r >= 1);
      ult.style.setProperty('--p', `${r * 100}%`);
      ult.classList.toggle('ready', r >= 1);
      roomEl.textContent = strings.room.replace('{n}', String(s.room)).replace('{m}', String(s.rooms));
      if (s.boss) {
        bossBar.style.display = 'block';
        bossFill.style.width = `${Math.max(0, (s.boss.hp / s.boss.max) * 100)}%`;
        bossName.textContent = s.boss.name;
      } else bossBar.style.display = 'none';
    },
    setCombo(n) {
      if (n < 2) { comboEl.style.display = 'none'; return; }
      comboEl.style.display = 'block';
      comboEl.className = `bz-combo ${n >= 50 ? 'c50' : n >= 20 ? 'c20' : n >= 10 ? 'c10' : ''}`;
      comboEl.textContent = String(n);
      const sm = document.createElement('small');
      sm.textContent = strings.combo;
      comboEl.appendChild(sm);
      void comboEl.offsetWidth;
      comboEl.classList.add('pop');
    },
    banner(text) {
      bannerEl?.remove();
      const b = el('bz-banner');
      b.textContent = text;
      bannerEl = b;
      window.setTimeout(() => { if (bannerEl === b) { b.remove(); bannerEl = null; } }, 1500);
    },
    fit(s, rot = false) {
      scale = s;
      rotated = rot;
      root.style.transform = `scale(${s})`;
    },
    cutin(name, portraitUrl) {
      const c = el('bz-cut');
      if (portraitUrl) {
        const img = document.createElement('img');
        img.src = portraitUrl;
        img.alt = '';
        c.appendChild(img);
      }
      el('', c, 'b').textContent = name;
      window.setTimeout(() => c.remove(), 900);
    },
    release() {
      moveX = moveY = 0;
      stickPointer = -1;
      pressAtk = pressDodge = pressUlt = pressJump = false;
      keys.clear();
      base.style.display = knob.style.display = 'none';
      for (const b of [atk, jump, dodge, ult]) b.classList.remove('down');
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      root.remove();
    },
  };
}
