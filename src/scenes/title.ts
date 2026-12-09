// Title screen (task S8, replaces titlePlaceholder): snow over a pixel skyline at night, the logo, 开始 / 继续.
import './intro.css';
import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { VIRTUAL_H, VIRTUAL_W, fitStage } from '../core/stage';
import { Rng } from '../core/rng';
import { btn, h } from '../ui/dom';
import { t } from '../ui/i18n';
import { createSnow, rect } from './common';

export type TitleChoice = 'new' | 'continue';

const SKY = [0x0a0c20, 0x0e1128, 0x131633, 0x1a1a3c, 0x241f44, 0x33264a, 0x452d4a, 0x5a3948];
const HORIZON = 455;

interface Smoke { s: Sprite; vy: number; life: number; x0: number }

/** Builds the pixel skyline scene (all rects on a 360x640 grid). Returns what needs animating. */
function buildSkyline(): { layer: Container; windows: { g: Graphics; x: number; y: number; on: boolean; next: number }[]; chimneys: { x: number; y: number }[]; far: Container; near: Container; ground: Container; lampGlow: Graphics } {
  const layer = new Container();
  const skyL = new Container(), farL = new Container(), nearL = new Container(), groundL = new Container();
  layer.addChild(skyL, farL, nearL, groundL);
  const rng = new Rng(0x5eed1998);
  const g = new Graphics();
  // sky bands
  const band = HORIZON / SKY.length;
  SKY.forEach((c, i) => rect(g, 0, Math.floor(i * band), VIRTUAL_W, Math.ceil(band) + 1, c));
  // stars
  for (let i = 0; i < 46; i++) rect(g, rng.int(0, VIRTUAL_W - 1), rng.int(0, 300), 1, 1, i % 5 === 0 ? 0xffe9a8 : 0x8a90b8, 0.3 + rng.next() * 0.6);
  // moon + halo
  const mx = 262, my = 92;
  for (let r = 34; r > 14; r -= 4) circle(g, mx, my, r, 0xcfd8f0, 0.035);
  circle(g, mx, my, 15, 0xe9edf8, 1);
  circle(g, mx - 5, my - 3, 3, 0xc2c9de, 1);
  circle(g, mx + 4, my + 5, 2, 0xc2c9de, 1);
  skyL.addChild(g);

  // far skyline: dim silhouettes with a few factory chimneys
  const far = new Graphics();
  const chimneys: { x: number; y: number }[] = [];
  for (let x = -34; x < VIRTUAL_W + 34; ) {
    const w = rng.int(18, 38), hh = rng.int(34, 92);
    rect(far, x, HORIZON - hh + 30, w, hh + 6, 0x1c2040);
    if (rng.chance(0.25)) {
      const cx = x + rng.int(3, Math.max(4, w - 7));
      rect(far, cx, HORIZON - hh + 4, 5, 28, 0x1c2040);
      rect(far, cx - 1, HORIZON - hh + 4, 7, 2, 0x2a3058);
      chimneys.push({ x: cx + 2, y: HORIZON - hh + 3 });
    }
    x += w + rng.int(0, 3);
  }
  rect(far, -34, HORIZON + 18, VIRTUAL_W + 68, 40, 0x1c2040);
  farL.addChild(far);

  // near skyline: darker, taller, with lit windows
  const near = new Graphics();
  const wins: { x: number; y: number }[] = [];
  for (let x = -34; x < VIRTUAL_W + 34; ) {
    const w = rng.int(34, 64), hh = rng.int(70, 150);
    const top = HORIZON + 50 - hh;
    rect(near, x, top, w, hh + 40, 0x12142a);
    rect(near, x, top, w, 2, 0x20254a); // roof edge catch-light
    if (rng.chance(0.3)) rect(near, x + 4, top - 6, w - 8, 6, 0x12142a); // water tank / parapet
    for (let wy = top + 8; wy < HORIZON + 40; wy += 11) {
      for (let wx = x + 5; wx < x + w - 6; wx += 9) if (rng.chance(0.38)) wins.push({ x: wx, y: wy });
    }
    x += w + rng.int(0, 4);
  }
  nearL.addChild(near);
  const windows = wins.map((w) => {
    const wg = new Graphics();
    const on = rng.chance(0.7);
    const col = rng.chance(0.12) ? 0x3aa6a0 : 0xe0a030;
    rect(wg, w.x, w.y, 4, 5, col, on ? 0.95 : 0.0);
    nearL.addChild(wg);
    return { g: wg, x: w.x, y: w.y, on, next: rng.next() * 8 };
  });

  // ground: snowy street with a lamp
  const ground = new Graphics();
  const gy = HORIZON + 40;
  rect(ground, -34, gy, VIRTUAL_W + 68, VIRTUAL_H - gy, 0x1c2038);
  rect(ground, -34, gy, VIRTUAL_W + 68, 3, 0x6a7090);
  for (let i = 0; i < 6; i++) rect(ground, -34, gy + 3 + i * 6, VIRTUAL_W + 68, 6, [0x353a5a, 0x2c3050, 0x252a46, 0x1f2340, 0x1a1e38, 0x151830][i]);
  for (let i = 0; i < 40; i++) rect(ground, rng.int(0, VIRTUAL_W - 6), gy + 6 + rng.int(0, 90), rng.int(3, 8), 1, 0x8a93b4, 0.5);
  // lamp (left) with a warm cone of light
  const lx = 64;
  const lampGlow = new Graphics();
  for (let r = 70; r > 8; r -= 8) circle(lampGlow, lx, gy - 78, r, 0xe0a030, 0.045);
  groundL.addChild(lampGlow);
  rect(ground, lx - 1, gy - 78, 3, 80, 0x0b0b16);
  rect(ground, lx - 1, gy - 80, 14, 3, 0x0b0b16);
  rect(ground, lx + 9, gy - 78, 6, 3, 0xffd070);
  rect(ground, lx + 8, gy - 75, 8, 4, 0xe0a030, 0.5);
  groundL.addChild(ground);
  return { layer, windows, chimneys, far: farL, near: nearL, ground: groundL, lampGlow };
}

function circle(g: Graphics, cx: number, cy: number, r: number, color: number, alpha: number): void {
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y));
    g.rect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1).fill({ color, alpha });
  }
}

/** Shows the title and resolves with the player's choice. The scene is torn down before it resolves. */
export async function showTitle(root: HTMLElement, opts: { canContinue: boolean; onReady?: () => void }): Promise<TitleChoice> {
  const wrap = h('div', 'intro title');
  const stage = h('div', 'ti-stage');
  wrap.append(stage);
  root.append(wrap);
  const fit = () => fitStage(wrap, stage);
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);

  const app = new Application();
  await app.init({ width: VIRTUAL_W, height: VIRTUAL_H, background: 0x0a0c20, antialias: false, roundPixels: true, resolution: 1, autoDensity: false });
  Texture.WHITE.source.scaleMode = 'nearest';
  stage.append(app.canvas);

  const sky = buildSkyline();
  app.stage.addChild(sky.layer);
  const snowBack = createSnow(60);
  const snowFront = createSnow(34);
  snowFront.layer.alpha = 1;
  // a third, chunky layer right in front of the lens: 2x flakes drifting faster (parallax depth)
  const snowNear = createSnow(14);
  snowNear.layer.scale.set(2);
  snowNear.layer.alpha = 0.9;
  app.stage.addChild(snowBack.layer, snowFront.layer, snowNear.layer);

  // chimney smoke: little grey squares rising and fading
  const smokeLayer = new Container();
  sky.far.addChild(smokeLayer); // the smoke drifts with the far skyline
  const smoke: Smoke[] = [];
  const rng = new Rng(7);
  let smokeTimer = 0;
  let clock = 0;
  app.ticker.add((tk) => {
    const dt = Math.min(0.1, tk.deltaMS / 1000);
    clock += dt;
    snowBack.update(dt);
    snowFront.update(dt * 1.4);
    snowNear.update(dt * 2.2);
    // slow camera sway: far, near and street layers shift by different amounts (rounded to whole virtual pixels)
    const sway = Math.sin(clock * 0.3);
    sky.far.x = Math.round(sway * 4);
    sky.near.x = Math.round(sway * 9);
    sky.ground.x = Math.round(sway * 15);
    sky.lampGlow.alpha = 0.85 + Math.sin(clock * 7.3) * 0.06 + Math.sin(clock * 2.1) * 0.09;
    smokeTimer -= dt;
    if (smokeTimer <= 0 && sky.chimneys.length) {
      smokeTimer = 0.45;
      const c = sky.chimneys[rng.int(0, sky.chimneys.length - 1)];
      const s = new Sprite(Texture.WHITE);
      s.tint = 0x59607f;
      s.width = s.height = 3;
      s.x = c.x;
      s.y = c.y;
      smokeLayer.addChild(s);
      smoke.push({ s, vy: -9 - rng.next() * 6, life: 4.5, x0: c.x });
    }
    for (let i = smoke.length - 1; i >= 0; i--) {
      const p = smoke[i];
      p.life -= dt;
      p.s.y = Math.round(p.s.y + p.vy * dt);
      p.s.x = Math.round(p.x0 + Math.sin(clock + p.x0) * 3 + (4.5 - p.life) * 4);
      p.s.alpha = Math.max(0, Math.min(0.55, p.life / 4.5));
      const sz = 3 + Math.floor((4.5 - p.life) * 1.2);
      p.s.width = p.s.height = sz;
      if (p.life <= 0) {
        p.s.destroy();
        smoke.splice(i, 1);
      }
    }
    // windows flick on and off now and then
    for (const w of sky.windows) {
      w.next -= dt;
      if (w.next > 0) continue;
      w.next = 3 + rng.next() * 14;
      if (rng.chance(0.25)) {
        w.on = !w.on;
        w.g.alpha = w.on ? 1 : 0;
      }
    }
  });
  for (const w of sky.windows) w.g.alpha = w.on ? 1 : 0;
  const onVisibility = () => (document.hidden ? app.ticker.stop() : app.ticker.start());
  document.addEventListener('visibilitychange', onVisibility);

  const teardown = () => {
    window.removeEventListener('resize', fit);
    window.removeEventListener('orientationchange', fit);
    document.removeEventListener('visibilitychange', onVisibility);
    app.destroy(true, { children: true, texture: false });
    wrap.remove();
  };

  return new Promise<TitleChoice>((resolve) => {
    const done = (c: TitleChoice) => {
      teardown();
      resolve(c);
    };
    const confirm = () => {
      const box = h('div', 'box sign', t('titleScreen.overwrite'),
        h('div', 'row', btn(t('common.cancel'), () => layer.remove()), btn(t('common.confirm'), () => done('new'), { kind: 'danger' })));
      const layer = h('div', 'ti-confirm', box);
      stage.append(layer);
    };
    const menu = h('div', 'ti-menu', btn(t('titleScreen.start'), () => (opts.canContinue ? confirm() : done('new')), { kind: opts.canContinue ? 'plain' : 'primary' }));
    if (opts.canContinue) menu.prepend(btn(t('titleScreen.continue'), () => done('continue'), { kind: 'primary' }));
    stage.append(h('div', 'ti-ui', h('h1', 'ti-logo', t('title')), h('div', 'ti-rule'), menu));
    opts.onReady?.();
  });
}
