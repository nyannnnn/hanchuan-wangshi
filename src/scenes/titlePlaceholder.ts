// Title placeholder: dark backdrop + falling snow in Pixi, title text as HTML overlay (replaced in S8).
import { Application, Sprite, Texture } from 'pixi.js';
import { VIRTUAL_H, VIRTUAL_W, fitStage } from '../core/stage';

interface Flake { s: Sprite; vy: number; vx: number; phase: number }

export async function startTitle(root: HTMLElement, title: string): Promise<void> {
  const stage = document.createElement('div');
  stage.id = 'stage';
  root.appendChild(stage);
  const fit = () => fitStage(root, stage);
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);

  const app = new Application();
  await app.init({
    width: VIRTUAL_W,
    height: VIRTUAL_H,
    background: 0x1a1a2e,
    antialias: false,
    roundPixels: true,
    resolution: 1,
    autoDensity: false,
  });
  Texture.WHITE.source.scaleMode = 'nearest';
  stage.appendChild(app.canvas);

  const flakes: Flake[] = [];
  for (let i = 0; i < 70; i++) {
    const s = new Sprite(Texture.WHITE);
    const size = Math.random() < 0.3 ? 2 : 1;
    s.width = size;
    s.height = size;
    s.alpha = size === 2 ? 0.9 : 0.55;
    s.x = Math.random() * VIRTUAL_W;
    s.y = Math.random() * VIRTUAL_H;
    app.stage.addChild(s);
    flakes.push({ s, vy: 12 + Math.random() * 22 + size * 8, vx: -4 - Math.random() * 6, phase: Math.random() * 6.28 });
  }
  let t = 0;
  app.ticker.add((tk) => {
    const dt = tk.deltaMS / 1000;
    t += dt;
    for (const f of flakes) {
      f.s.y += f.vy * dt;
      f.s.x += (f.vx + Math.sin(t + f.phase) * 4) * dt;
      if (f.s.y > VIRTUAL_H) { f.s.y = -2; f.s.x = Math.random() * VIRTUAL_W; }
      if (f.s.x < -2) f.s.x = VIRTUAL_W;
      f.s.x = Math.round(f.s.x); // no sub-pixel movement
      f.s.y = Math.round(f.s.y);
    }
  });
  // nothing renders while the app is hidden
  document.addEventListener('visibilitychange', () => (document.hidden ? app.ticker.stop() : app.ticker.start()));

  const overlay = document.createElement('div');
  overlay.id = 'overlay';
  overlay.style.cssText = 'display:flex;align-items:center;justify-content:center;';
  const h = document.createElement('div');
  h.textContent = title;
  h.style.cssText = 'font-size:44px;font-weight:700;letter-spacing:0.25em;padding-left:0.25em;color:#f2e6c4;text-shadow:0 0 14px rgba(255,170,60,.55),0 2px 0 #000;';
  overlay.appendChild(h);
  stage.appendChild(overlay);
}
