// HTML overlay of the battle: speed / auto / skip toggles, the 兄弟 portrait bar with energy rings, result panel.
// Laid out in the 360x640 virtual space and scaled with the stage; text stays crisp vector text.
import type { BattleSpeed, BattleStrings, PortraitState } from '../types';
import { VIRTUAL_H, VIRTUAL_W } from '../core/stage';
import { playSfx } from './sfx';

const CSS = `
.bt-hud{position:absolute;left:0;top:0;width:${VIRTUAL_W}px;height:${VIRTUAL_H}px;transform-origin:0 0;pointer-events:none;color:#efe6cf;
  font-family:"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC","WenQuanYi Zen Hei","Microsoft YaHei",sans-serif}
.bt-hud button{font:inherit;color:inherit;border:0;margin:0;padding:0;cursor:pointer;pointer-events:auto;-webkit-appearance:none;appearance:none}
.bt-top{position:absolute;right:8px;top:8px;display:flex;gap:6px}
.bt-btn{min-width:54px;height:44px;padding:0 8px;font-size:14px;font-weight:700;background:#2a2433;border:2px solid #6b5a3c !important;border-radius:2px;
  box-shadow:0 3px 0 #120f18;transition:none}
.bt-btn.on{background:#7a5a1e;border-color:#e0b04a !important;color:#fff4cf}
.bt-btn.down,.bt-port.down{transform:translateY(2px) scale(.96);box-shadow:0 1px 0 #120f18}
.bt-btn[hidden]{display:none}
.bt-syn{position:absolute;left:8px;top:10px;display:flex;gap:4px}
.bt-badge{width:26px;height:26px;background:#2a2433;border:2px solid #e0b04a;box-shadow:0 0 6px rgba(224,176,74,.55);display:grid;place-items:center;border-radius:2px;animation:bt-glow 1.6s ease-in-out infinite alternate}
.bt-badge img{width:20px;height:20px;image-rendering:pixelated}
@keyframes bt-glow{from{box-shadow:0 0 3px rgba(224,176,74,.35)}to{box-shadow:0 0 9px rgba(224,176,74,.9)}}
.bt-bar{position:absolute;left:0;right:0;bottom:10px;display:flex;justify-content:center;gap:6px}
.bt-port{position:relative;width:58px;height:78px;background:none;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;transition:none}
.bt-ring{position:relative;width:54px;height:54px;border-radius:50%;background:conic-gradient(#58b8ff calc(var(--p,0)*1%),#2b2838 0);padding:3px}
.bt-ring img{width:48px;height:48px;border-radius:50%;object-fit:cover;image-rendering:pixelated;display:block;background:#1a1a2e}
.bt-port .bt-role{margin-top:3px;font-size:12px;font-weight:700;text-shadow:0 1px 0 #000}
.bt-port .bt-ult{position:absolute;top:-2px;left:50%;transform:translateX(-50%);font-size:11px;font-weight:800;white-space:nowrap;line-height:15px;background:#e0b04a;color:#2a1600;padding:0 5px;border-radius:2px;display:none}
.bt-port.ready .bt-ring{background:#ffd23f;animation:bt-pulse .6s ease-in-out infinite alternate}
.bt-port.ready .bt-ult{display:block}
.bt-port.dead{filter:grayscale(1);opacity:.4;pointer-events:none}
@keyframes bt-pulse{from{box-shadow:0 0 4px 1px rgba(255,210,63,.4)}to{box-shadow:0 0 14px 5px rgba(255,210,63,.95)}}
.bt-result{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(6,6,14,.55);pointer-events:auto}
.bt-result.show{display:flex}
.bt-panel{width:240px;padding:20px 16px 18px;background:#1d1a24;border:2px solid #c8a43a;box-shadow:0 0 0 2px #0c0a12,0 8px 0 #0c0a12;text-align:center}
.bt-panel h2{margin:0 0 16px;font-size:34px;letter-spacing:.3em;padding-left:.3em;color:#ffd23f;text-shadow:0 2px 0 #3a1c00}
.bt-panel.lose h2{color:#d86a5a;text-shadow:0 2px 0 #2c0a06}
.bt-panel .bt-btn{min-width:120px;height:46px;font-size:17px}
`;

export interface HudOptions {
  strings: BattleStrings;
  portraitUrl: string;
  /** `portraitUrl` is that brother's own portrait (falls back to `portraitUrl` above). */
  allies: { id: string; roleName: string; portraitUrl?: string }[];
  /** Active role synergies, shown as small badges (S18). */
  synergies?: { id: string; name: string; text: string; iconUrl: string }[];
  canSkip: boolean;
  autoDefault: boolean;
  onTap(id: string): void;
  onSpeed(s: BattleSpeed): void;
  onAuto(on: boolean): void;
  onSkip(): void;
  onContinue(): void;
}

export class BattleHud {
  readonly root = document.createElement('div');
  private readonly ports = new Map<string, HTMLElement>();
  private readonly rings = new Map<string, HTMLElement>();
  private readonly result = document.createElement('div');
  private readonly style = document.createElement('style');
  private speed: BattleSpeed = 1;
  private skipBtn: HTMLButtonElement;

  constructor(private readonly o: HudOptions) {
    this.style.textContent = CSS;
    document.head.appendChild(this.style);
    this.root.className = 'bt-hud';
    const s = o.strings;

    const top = el('div', 'bt-top');
    const speedBtn = this.button(s.speed1, 'bt-btn', () => {
      this.speed = this.speed === 1 ? 2 : 1;
      speedBtn.textContent = this.speed === 1 ? s.speed1 : s.speed2;
      speedBtn.classList.toggle('on', this.speed === 2);
      o.onSpeed(this.speed);
    });
    let auto = o.autoDefault;
    const autoBtn = this.button(s.auto, 'bt-btn' + (auto ? ' on' : ''), () => {
      auto = !auto;
      autoBtn.classList.toggle('on', auto);
      o.onAuto(auto);
    });
    this.skipBtn = this.button(s.skip, 'bt-btn', () => o.onSkip());
    this.skipBtn.hidden = !o.canSkip;
    top.append(speedBtn, autoBtn, this.skipBtn);

    const bar = el('div', 'bt-bar');
    for (const a of o.allies) {
      const b = el('button', 'bt-port') as HTMLButtonElement;
      const ring = el('div', 'bt-ring');
      const img = new Image();
      img.src = a.portraitUrl ?? o.portraitUrl;
      img.draggable = false;
      ring.appendChild(img);
      const role = el('div', 'bt-role');
      role.textContent = a.roleName;
      const ult = el('div', 'bt-ult');
      ult.textContent = s.ultimate;
      b.append(ring, role, ult);
      this.press(b);
      b.addEventListener('pointerdown', () => o.onTap(a.id));
      this.ports.set(a.id, b);
      this.rings.set(a.id, ring);
      bar.appendChild(b);
    }

    const badges = el('div', 'bt-syn');
    for (const sy of o.synergies ?? []) {
      const b = el('div', 'bt-badge');
      b.title = `${sy.name}：${sy.text}`;
      const icon = new Image();
      icon.src = sy.iconUrl;
      icon.draggable = false;
      icon.alt = '';
      b.append(icon);
      badges.appendChild(b);
    }
    this.result.className = 'bt-result';
    this.root.append(top, badges, bar, this.result);
  }

  private button(text: string, cls: string, onClick: () => void): HTMLButtonElement {
    const b = el('button', cls) as HTMLButtonElement;
    b.textContent = text;
    this.press(b);
    b.addEventListener('click', onClick);
    return b;
  }

  /** 1-2 frame press animation plus the click sound. */
  private press(b: HTMLElement): void {
    const up = () => setTimeout(() => b.classList.remove('down'), 50);
    b.addEventListener('pointerdown', () => {
      b.classList.add('down');
      playSfx('click');
    });
    b.addEventListener('pointerup', up);
    b.addEventListener('pointerleave', up);
    b.addEventListener('pointercancel', up);
  }

  setPortrait(id: string, st: PortraitState): void {
    const p = this.ports.get(id);
    if (!p) return;
    this.rings.get(id)?.style.setProperty('--p', String(Math.round(st.energy * 100)));
    p.classList.toggle('ready', st.ready && st.alive);
    p.classList.toggle('dead', !st.alive);
  }

  hideSkip(): void {
    this.skipBtn.hidden = true;
  }

  showResult(won: boolean): void {
    const s = this.o.strings;
    this.result.innerHTML = '';
    const panel = el('div', 'bt-panel' + (won ? '' : ' lose'));
    const h = el('h2', '');
    h.textContent = won ? s.victory : s.defeat;
    const ok = this.button(s.continue, 'bt-btn on', () => this.o.onContinue());
    panel.append(h, ok);
    this.result.appendChild(panel);
    this.result.classList.add('show');
  }

  fit(scale: number): void {
    this.root.style.transform = `scale(${scale})`;
  }

  destroy(): void {
    this.root.remove();
    this.style.remove();
  }
}

function el(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}
