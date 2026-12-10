// Hub active play, render side (task S14): tap coins and squash, combo meter and rush glow, street walkers,
// the daily brawl bubble and its tap-fast mini-fight, and the night-market look. Logic lives in src/systems/hustle.ts.
import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import { VIRTUAL_W } from '../core/stage';
import { playMusicOnce, playSfx as playAudio } from '../audio';
import { glowTexture } from '../battle/vfx';
import { brawlTap, brawlTick, claimWalker, finishBrawl, itemName, startBrawl, tapBusiness, type Brawl, type WalkerOutcome } from '../systems';
import { formatMoney } from '../systems/format';
import type { Game } from '../ui/game';
import { t } from '../ui/i18n';
import { playSfx } from '../ui/sound';
import { COLORS, border, panelFrame, createBursts, label, rect } from './common';
import { createEmote, createHubFx } from './hubfx';
import { FOLK_H, makeFolk, type Folk } from './pixelFolk';

export interface HustleEnv {
  viewH: number;
  /** Building feet y. */
  groundY: number;
  /** The sprite of a built business (hub-owned), for the squash and rush glow. */
  sprite(id: string): Sprite | undefined;
  /** Current horizontal scroll of the street (world.x). */
  worldX(): number;
}

export interface HustleView {
  /** Under the snow: night tint, lanterns, rush glow. */
  back: Container;
  /** Above the street's tap layer: walkers, pops, meter, banners, brawl bubble and mini-fight. */
  front: Container;
  /** A tap on a built business body. gx/gy are stage coordinates. Returns true if it paid. */
  tapBusiness(id: string, gx: number, gy: number): boolean;
  update(dt: number): void;
  /** Starts a walker of that kind crossing the street (called for the tick's `walker` event; debug hook too). */
  spawnWalker(kind: string): void;
  /** True while the mini-fight covers the street. */
  modalOpen(): boolean;
  /** Stage x of every walker still on the street (screenshot/debug hook). */
  walkerXs(): number[];
}

interface Pop { tx: Text; vy: number; age: number; life: number }
interface Walker { folk: Folk; box: Container; dir: 1 | -1; speed: number; claimed: boolean; bubble: Container; kind: string; hop: number }
const GOLD = 0xffd23f;

export function createHustleView(game: Game, env: HustleEnv): HustleView {
  const { viewH, groundY } = env;
  const back = new Container();
  const front = new Container();
  const bursts = createBursts();
  const popLayer = new Container();
  const walkerLayer = new Container();
  const meterLayer = new Container();
  const offerLayer = new Container();
  const bannerLayer = new Container();
  const fightLayer = new Container();
  const fxc = createHubFx();
  front.addChild(walkerLayer, offerLayer, bursts.layer, fxc.root, popLayer, meterLayer, bannerLayer, fightLayer);

  // ---------- pops (coin numbers, labels) ----------
  const pops: Pop[] = [];
  function pop(text: string, x: number, y: number, color = GOLD, size = 15, life = 0.85): void {
    const tx = label(text, size, color);
    tx.anchor.set(0.5);
    tx.position.set(Math.round(Math.max(40, Math.min(VIRTUAL_W - 40, x))), Math.round(y));
    tx.scale.set(0.2);
    popLayer.addChild(tx);
    pops.push({ tx, vy: -34, age: 0, life });
    while (pops.length > 30) pops.shift()?.tx.destroy();
  }
  function updatePops(dt: number): void {
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i];
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        p.tx.destroy();
        pops.splice(i, 1);
        continue;
      }
      p.tx.scale.set(p.age < 0.07 ? 0.2 + (p.age / 0.07) * 1.1 : p.age < 0.14 ? 1.3 - ((p.age - 0.07) / 0.07) * 0.3 : 1);
      p.tx.y = Math.round(p.tx.y + p.vy * dt);
      p.vy *= 0.94;
      p.tx.alpha = k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1;
    }
  }

  // ---------- tap to hustle ----------
  function tapBiz(id: string, gx: number, gy: number): boolean {
    const r = tapBusiness(game.state, id, game.now(), game.data);
    if (!r.ok) {
      playSfx('error');
      pop(t('hustle.closedTap'), gx, gy - 10, 0xff6060);
      return false;
    }
    playSfx('coin');
    const weak = r.efficiency < 0.3;
    const text = r.paid > 0 ? `+${formatMoney(r.paid)}` : '+0';
    pop(text, gx, gy - 18, weak ? 0xa8a8c0 : GOLD, weak ? 15 : 18);
    if (weak) bursts.burst(gx, gy - 6, 0x8a90a8, 3);
    else fxc.play('coin_pickup', gx, gy - 12);
    if (r.rushStarted) startRushFx(id, gx);
    return true;
  }
  function startRushFx(id: string, gx: number): void {
    playSfx('buy');
    playAudio('bass_hit');
    const s = env.sprite(id);
    const x = s ? s.x + env.worldX() : gx;
    fxc.play('combo_flash', x, groundY - 60, { scale: 2, additive: true });
    fxc.play('star_burst_pickup', x, groundY - 70, { scale: 2 });
    bursts.burst(x, groundY - 60, GOLD, 10);
    pop(t('hustle.rush'), x, groundY - 130, GOLD, 24, 1.2);
    flashAmt = 0.35;
  }

  // ---------- rush glow (back layer) ----------
  const rushGlow = new Sprite(glowTexture());
  rushGlow.anchor.set(0.5);
  rushGlow.blendMode = 'add';
  rushGlow.tint = 0xffc040;
  rushGlow.visible = false;
  rushGlow.width = rushGlow.height = 190;
  back.addChild(rushGlow);
  let sparkT = 0;

  // ---------- night market look ----------
  const night = new Container();
  night.visible = false;
  const nightTint = new Graphics();
  rect(nightTint, 0, 0, VIRTUAL_W, viewH, 0xff6a24, 1);
  nightTint.blendMode = 'add';
  night.addChild(nightTint);
  const lanterns: { g: Container; glow: Sprite; baseX: number; phase: number }[] = [];
  const lanternLayer = new Container();
  night.addChild(lanternLayer);
  const strings = new Graphics();
  lanternLayer.addChild(strings);
  const glowTex = glowTexture();
  for (const [row, y0, sag] of [[0, 96, 16], [1, 150, 12]] as const) {
    for (let x = 0; x <= VIRTUAL_W; x += 3) rect(strings, x, y0 + Math.sin((x / VIRTUAL_W) * Math.PI) * sag, 2, 2, 0x3a2a1e);
    const n = row === 0 ? 8 : 7;
    for (let i = 0; i < n; i++) {
      const lx = ((i + 0.5) / n) * VIRTUAL_W;
      const ly = y0 + Math.sin((lx / VIRTUAL_W) * Math.PI) * sag + 2;
      const g = new Container();
      const body = new Graphics();
      rect(body, -6, 0, 12, 14, 0xd03030);
      rect(body, -6, 0, 12, 2, 0xffd070);
      rect(body, -6, 12, 12, 2, 0xffd070);
      rect(body, -2, 3, 4, 8, 0xff9040, 0.8);
      rect(body, -1, 14, 2, 5, 0xffd070);
      g.addChild(body);
      g.position.set(Math.round(lx), Math.round(ly));
      const glow = new Sprite(glowTex);
      glow.anchor.set(0.5);
      glow.width = glow.height = 56;
      glow.tint = 0xff7a30;
      glow.blendMode = 'add';
      glow.position.set(Math.round(lx), Math.round(ly + 8));
      lanternLayer.addChild(g, glow);
      lanterns.push({ g, glow, baseX: lx, phase: i * 1.7 + row });
    }
  }
  back.addChild(night);
  let nightK = 0;
  let prevNight = game.state.hustle.nightLeft > 0;

  // banner sign that drops in when the market opens
  const banner = new Container();
  banner.visible = false;
  {
    const bg = new Container();
    bg.addChild(panelFrame('gold', 0, 0, 290, 66, 0x3a1010, 0.95));
    const title = label(t('hustle.nightOpen'), 24, GOLD);
    title.anchor.set(0.5, 0);
    title.position.set(145, 12);
    const sub = label(t('hustle.nightSub', { mult: game.data.hustle.nightMarket.incomeMultiplier }), 15, 0xffe8c0);
    sub.anchor.set(0.5, 0);
    sub.position.set(145, 40);
    banner.addChild(bg, title, sub);
    banner.x = Math.round((VIRTUAL_W - 290) / 2);
  }
  bannerLayer.addChild(banner);
  let bannerT = -1;

  // full-screen white-gold flash (rush start, night open)
  const flash = new Graphics();
  rect(flash, 0, 0, VIRTUAL_W, viewH, 0xfff0b0, 1);
  flash.alpha = 0;
  flash.eventMode = 'none';
  bannerLayer.addChild(flash);
  let flashAmt = 0;

  // ---------- combo meter ----------
  const METER_W = 236;
  const METER_X = Math.round((VIRTUAL_W - METER_W) / 2);
  const METER_Y = groundY + 138;
  const meterBg = new Graphics();
  const meterFill = new Graphics();
  const meterText = label('', 15, 0xf2e6c4);
  meterText.anchor.set(0.5, 0);
  meterText.position.set(VIRTUAL_W / 2, METER_Y + 4);
  meterLayer.addChild(meterBg, meterFill, meterText);
  meterLayer.addChildAt(panelFrame('gold', METER_X, METER_Y, METER_W, 40, 0x1a1420, 0.88), 0);
  let meterStr = '';

  function drawMeter(time: number): void {
    const h = game.state.hustle;
    const d = game.data.hustle.tap;
    const owns = Object.keys(game.state.businesses).length > 0;
    meterBg.visible = meterFill.visible = meterText.visible = owns;
    if (!owns) return;
    const cells = 20;
    const rushing = h.rushLeft > 0;
    const frac = rushing ? h.rushLeft / d.rushSeconds : h.combo;
    const full = !rushing && h.combo >= 1;
    const on = Math.round(frac * cells);
    const nm = h.nightLeft > 0;
    meterFill.clear();
    for (let i = 0; i < cells; i++) {
      const lit = i < on;
      const hot = rushing ? GOLD : full ? (Math.floor(time * 8) % 2 ? 0xff5030 : GOLD) : i > cells * 0.7 ? 0xff9a30 : COLORS.amber;
      rect(meterFill, METER_X + 6 + i * 11, METER_Y + 25, 9, 9, lit ? hot : 0x2c2638);
    }
    let s: string;
    if (rushing) s = t('hustle.rushBar', { mult: d.rushMultiplier, sec: Math.ceil(h.rushLeft) });
    else if (full && h.rushCooldown > 0) s = t('hustle.comboReady') + ` ${Math.ceil(h.rushCooldown)}`;
    else if (h.combo > 0.02) s = t('hustle.combo') + (nm ? ' ×2' : '');
    else if (h.rushCooldown > 0) s = t('hustle.cooldown', { sec: Math.ceil(h.rushCooldown) });
    else s = t('hustle.tapHint');
    if (nm) s = t('hustle.nightChip', { sec: Math.ceil(h.nightLeft) }) + '　' + (s === t('hustle.tapHint') ? t('hustle.combo') + ' ×2' : s);
    if (s !== meterStr) {
      meterStr = s;
      meterText.text = s;
      meterText.style.fill = rushing || nm ? GOLD : 0xf2e6c4;
    }
  }

  // ---------- street walkers ----------
  const walkers: Walker[] = [];
  const emotes = new Set<{ em: NonNullable<ReturnType<typeof createEmote>>; owner: Container }>();
  const WALK_FEET_Y = groundY + 118;
  function spawnWalker(kind: string): void {
    const dir: 1 | -1 = game.withRng((r) => (r.chance(0.5) ? 1 : -1));
    const folk = makeFolk(kind);
    folk.face(dir);
    const box = new Container();
    box.addChild(folk.root);
    const bubble = new Container();
    const em = createEmote('alert-exclaim');
    if (em) {
      bubble.addChild(em.sprite);
      em.sprite.y = 20;
      emotes.add({ em, owner: bubble });
    } else {
      const bg = new Graphics(); // fallback if the emote sheet is missing
      rect(bg, -9, 0, 18, 18, 0xfff4cf);
      border(bg, -9, 0, 18, 18, COLORS.ink, 2);
      rect(bg, -2, 3, 4, 8, COLORS.red);
      rect(bg, -2, 13, 4, 3, COLORS.red);
      rect(bg, -2, 18, 4, 3, 0xfff4cf);
      bubble.addChild(bg);
    }
    bubble.position.set(0, -FOLK_H - 24);
    box.addChild(bubble);
    box.eventMode = 'static';
    box.cursor = 'pointer';
    box.hitArea = new Rectangle(-30, -FOLK_H - 36, 60, FOLK_H + 46);
    const w: Walker = { folk, box, dir, speed: (VIRTUAL_W + 80) / game.data.hustle.walkers.crossSec, claimed: false, bubble, kind, hop: 0 };
    box.position.set(dir > 0 ? -40 : VIRTUAL_W + 40, WALK_FEET_Y);
    box.on('pointertap', () => claim(w));
    walkerLayer.addChild(box);
    walkers.push(w);
  }
  function claim(w: Walker): void {
    if (w.claimed) return;
    w.claimed = true;
    w.bubble.visible = false;
    w.folk.flash(0.08);
    w.hop = 0.25;
    const o = game.withRng((r) => claimWalker(game.state, w.kind, game.now(), r, game.data));
    outcomePop(o, w.box.x, w.box.y - FOLK_H - 8);
    playSfx(o.kind === 'heatUp' ? 'error' : 'coin');
    if (o.kind === 'heatUp' || o.kind === 'heatDown') bursts.burst(w.box.x, w.box.y - FOLK_H / 2, o.kind === 'heatUp' ? 0xff5030 : 0x60d0ff, 14);
    else fxc.play('star_burst_pickup', w.box.x, w.box.y - FOLK_H / 2, { scale: 2 });
    game.saveNow();
  }
  function outcomePop(o: WalkerOutcome, x: number, y: number): void {
    const n = o.kind === 'tip' ? formatMoney(o.amount) : String(Math.max(1, Math.round(o.amount * 10) / 10));
    const color = o.kind === 'tip' ? GOLD : o.kind === 'fame' ? 0xb0ffb0 : o.kind === 'heatDown' ? 0x80e0ff : o.kind === 'smokes' ? 0xffb040 : o.kind === 'item' ? 0xd090ff : 0xff7060;
    pop(t(`hustle.${o.kind}`, { n }), x, y, color, 18, 1.3);
  }
  function updateWalkers(dt: number): void {
    for (let i = walkers.length - 1; i >= 0; i--) {
      const w = walkers[i];
      w.box.x += w.dir * w.speed * dt;
      w.folk.step(dt);
      if (w.hop > 0) {
        w.hop -= dt;
        w.folk.root.y = -Math.round(Math.sin((1 - w.hop / 0.25) * Math.PI) * 8);
      } else w.folk.root.y = 0;
      if (!w.claimed) w.bubble.y = -FOLK_H - 24 + Math.round(Math.sin(time * 8) * 2);
      w.box.x = Math.round(w.box.x);
      if ((w.dir > 0 && w.box.x > VIRTUAL_W + 50) || (w.dir < 0 && w.box.x < -50)) {
        w.box.destroy({ children: true });
        walkers.splice(i, 1);
      }
    }
  }

  // ---------- brawl offer bubble ----------
  const OFFER_X = 286;
  const OFFER_Y = groundY + 118;
  const offer = new Container();
  offer.visible = false;
  const offerFolk = makeFolk('punk');
  offerFolk.face(-1);
  const offerBar = new Graphics();
  {
    const bub = new Graphics();
    rect(bub, -58, 0, 116, 38, 0xfff4cf);
    border(bub, -58, 0, 116, 38, COLORS.ink, 2);
    rect(bub, 58, 14, 7, 8, 0xfff4cf); // tail towards the punk
    const tx = label(t('hustle.brawlOffer'), 15, 0xb02020, { stroke: { color: 0xfff4cf, width: 0 } });
    tx.anchor.set(0.5, 0);
    tx.position.set(0, 4);
    bub.addChild(tx);
    bub.position.set(-72, -FOLK_H + 4);
    offer.addChild(offerFolk.root, bub, offerBar);
    offerBar.position.set(-72, -FOLK_H + 4);
    offer.position.set(OFFER_X, OFFER_Y);
    offer.eventMode = 'static';
    offer.cursor = 'pointer';
    offer.hitArea = new Rectangle(-134, -FOLK_H - 8, 168, FOLK_H + 18);
    offer.on('pointertap', () => openBrawl());
  }
  offerLayer.addChild(offer);
  let prevOffer = false;

  function updateOffer(dt: number): void {
    const h = game.state.hustle;
    const show = h.brawlOffer > 0 && !brawl;
    offer.visible = show;
    if (!show) {
      prevOffer = false;
      return;
    }
    if (!prevOffer) {
      prevOffer = true;
      playAudio('whoosh');
      playSfx('open');
    }
    offerFolk.step(dt, false);
    offer.scale.set(1 + Math.sin(time * 9) * 0.03);
    offer.y = OFFER_Y;
    const k = Math.max(0, h.brawlOffer / game.data.hustle.brawl.offerSec);
    offerBar.clear();
    rect(offerBar, -52, 28, 104, 5, 0x3a2a2a);
    rect(offerBar, -52, 28, Math.round(104 * k), 5, k < 0.3 ? COLORS.red : COLORS.amber);
  }

  // ---------- brawl mini-fight ----------
  let brawl: Brawl | null = null;
  let fight: ReturnType<typeof buildFight> | null = null;

  function openBrawl(): void {
    if (brawl) return;
    const b = game.withRng((r) => startBrawl(game.state, game.now(), r, game.data));
    if (!b) return;
    brawl = b;
    playSfx('open');
    playAudio('whoosh');
    fight = buildFight(b);
    fightLayer.addChild(fight.root);
    game.saveNow();
  }

  function buildFight(b: Brawl) {
    const root = new Container();
    root.eventMode = 'static';
    root.hitArea = new Rectangle(0, 0, VIRTUAL_W, viewH);
    const stageC = new Container(); // shaken + zoomed
    const dim = new Graphics();
    rect(dim, 0, 0, VIRTUAL_W, viewH, 0x08060e, 0.84);
    root.addChild(dim, stageC);
    const floorY = Math.round(viewH * 0.6);
    const floor = new Graphics();
    rect(floor, 0, floorY, VIRTUAL_W, viewH, 0x1c1f2e);
    rect(floor, 0, floorY, VIRTUAL_W, 3, 0x3a3f5a);
    for (let x = 10; x < VIRTUAL_W; x += 48) rect(floor, x, floorY + 40, 26, 3, 0x2a2f48);
    rect(floor, 0, 0, VIRTUAL_W, floorY, 0x1a1a2e, 0.5);
    stageC.addChild(floor);
    const hero = makeFolk('hero');
    const foe = makeFolk('punk');
    const heroX = 112;
    const foeX = 252;
    for (const [f, x, dir] of [[hero, heroX, 1], [foe, foeX, -1]] as const) {
      f.root.scale.set(3);
      f.root.position.set(x, floorY + 56);
      f.face(dir);
      stageC.addChild(f.root);
    }
    const fx = createBursts();
    stageC.addChild(fx.layer);
    const fpops = new Container();
    stageC.addChild(fpops);
    // HUD
    const hud = new Container();
    const title = label(t('hustle.brawlTitle'), 22, GOLD);
    title.anchor.set(0.5, 0);
    title.position.set(VIRTUAL_W / 2, 24);
    const name = label(t('hustle.enemyName'), 15, 0xf2e6c4);
    name.anchor.set(0, 0);
    name.position.set(50, 60);
    const hpBar = new Graphics();
    const timeBar = new Graphics();
    const prompt = label(t('hustle.brawlGo'), 22, 0xffffff);
    prompt.anchor.set(0.5);
    prompt.position.set(VIRTUAL_W / 2, viewH - 120);
    const result = label('', 30, GOLD);
    result.anchor.set(0.5);
    result.position.set(VIRTUAL_W / 2, floorY - 150);
    result.visible = false;
    const reward = label('', 18, 0xf2e6c4);
    reward.anchor.set(0.5);
    reward.position.set(VIRTUAL_W / 2, floorY - 112);
    reward.visible = false;
    const closeHint = label(t('hustle.brawlTapClose'), 15, 0xa8a8c0);
    closeHint.anchor.set(0.5);
    closeHint.position.set(VIRTUAL_W / 2, viewH - 120);
    closeHint.visible = false;
    hud.addChild(title, name, hpBar, timeBar, prompt, result, reward, closeHint);
    root.addChild(hud);
    root.on('pointertap', fightTap);
    const left = label(t('hustle.brawlLeft', { n: Math.max(0, game.data.hustle.brawl.perDay - game.state.hustle.brawlsToday) }), 15, 0xa8a8c0);
    left.anchor.set(0.5);
    left.position.set(VIRTUAL_W / 2, viewH - 84);
    hud.addChild(left);
    return {
      root, stageC, hero, foe, foeX, heroX, floorY, fx, fpops, hpBar, timeBar, prompt, result, reward, closeHint, popList: [] as { tx: Text; age: number }[], hpLag: 1, foeKnock: 0, heroKnock: 0,
      shakeT: 0, shakeAmp: 0, stop: 0, slow: 0, zoom: 1, phase: 'fight' as 'fight' | 'ko' | 'done', koT: 0, foeAlpha: 1, enemyHitT: 0.6, doneAt: 0, b, time: 0,
    };
  }

  function fightPop(text: string, x: number, y: number, color: number, size: number): void {
    if (!fight) return;
    const tx = label(text, size, color);
    tx.anchor.set(0.5);
    tx.position.set(Math.round(x), Math.round(y));
    fight.fpops.addChild(tx);
    fight.popList.push({ tx, age: 0 });
  }

  function fightTap(): void {
    const f = fight;
    if (!f) return;
    if (f.phase === 'done') {
      if (performance.now() >= f.doneAt) closeFight();
      return;
    }
    if (f.phase !== 'fight') return;
    const r = game.withRng((rng) => brawlTap(f.b, rng, game.data));
    if (r.damage <= 0) return;
    f.foe.flash(0.07);
    f.heroKnock = 10;
    f.foeKnock = r.crit ? 16 : 7;
    const ex = f.foeX + 8;
    const ey = f.floorY - 64;
    if (r.crit) {
      playAudio('crit');
      playAudio('hit_heavy');
      f.stop = 0.07;
      f.shakeT = 0.22;
      f.shakeAmp = 4.5;
      fxc.play('crit_hit', ex, ey, { scale: 1 });
      f.fx.burst(ex, ey, GOLD, 10);
      fightPop(`${r.damage}!`, ex, ey - 24, GOLD, 30);
    } else {
      playSfx('hit');
      f.shakeT = 0.14;
      f.shakeAmp = 2;
      fxc.play('punch_hit', ex, ey, { scale: 2 });
      fightPop(String(r.damage), ex + (Math.random() - 0.5) * 20, ey - 20, 0xffffff, 18);
    }
    if (f.b.result === 'win') {
      f.phase = 'ko';
      f.koT = 0;
      f.slow = 0.6;
      playAudio('ko');
      f.prompt.visible = false;
    }
  }

  function endFight(f: NonNullable<typeof fight>, win: boolean): void {
    f.phase = 'done';
    f.doneAt = performance.now() + 700;
    f.prompt.visible = false;
    f.result.visible = true;
    f.result.text = t(win ? 'hustle.brawlWin' : 'hustle.brawlLose');
    f.result.style.fill = win ? GOLD : 0xa8a8c0;
    f.closeHint.visible = true;
    if (win) {
      const rw = finishBrawl(game.state, f.b, game.now(), game.data);
      if (rw) {
        f.reward.visible = true;
        f.reward.text = t('hustle.brawlReward', { money: formatMoney(rw.money), fame: Math.max(1, Math.round(rw.fame * 10) / 10), smokes: rw.smokes }) + (rw.item ? t('hustle.brawlItem', { name: itemName(game.data, rw.item) }) : '');
        playSfx('win');
        playSfx('coin');
        f.fx.burst(VIRTUAL_W / 2, f.floorY - 120, GOLD, 30);
        f.fx.burst(VIRTUAL_W / 2, f.floorY - 120, 0xffffff, 12);
      }
    } else {
      playSfx('lose');
      f.hero.flash(0.1);
    }
    game.saveNow();
  }

  function closeFight(): void {
    if (!fight) return;
    playSfx('close');
    fight.root.destroy({ children: true });
    fight = null;
    brawl = null;
    game.changed();
  }

  function updateFight(rawDt: number): void {
    const f = fight;
    if (!f) return;
    f.time += rawDt;
    let dt = rawDt;
    if (f.stop > 0) {
      f.stop -= rawDt;
      dt = 0; // hit-stop: everything freezes for a beat
    }
    const slowDt = f.slow > 0 ? dt * 0.3 : dt;
    if (f.slow > 0) f.slow -= rawDt;
    f.hero.step(slowDt, false);
    f.foe.step(slowDt, false);
    f.fx.update(slowDt);
    if (f.phase === 'fight') {
      brawlTick(f.b, dt);
      f.enemyHitT -= dt;
      if (f.enemyHitT <= 0) {
        f.enemyHitT = 0.9 + Math.random() * 0.5;
        f.heroKnock = -14; // the punk swings back (look only: losing is decided by the clock)
        f.hero.flash(0.06);
        f.shakeT = 0.1;
        f.shakeAmp = 1.5;
        playSfx('hit');
        f.fx.burst(f.heroX - 6, f.floorY - 56, 0xff6050, 4);
      }
      if (f.b.result === 'lose') endFight(f, false);
    } else if (f.phase === 'ko') {
      f.koT += rawDt;
      f.zoom = 1 + Math.min(0.12, f.koT * 0.2);
      f.foeAlpha = Math.max(0.2, 1 - f.koT * 1.2);
      if (f.koT >= 0.9) {
        f.zoom = 1;
        endFight(f, true);
      }
    }
    // knockback springs back
    f.foeKnock *= 0.8;
    f.heroKnock *= 0.8;
    f.foe.root.x = Math.round(f.foeX + f.foeKnock + (f.b.result === 'win' && f.phase !== 'fight' ? -(Math.min(0.9, f.koT) / 0.9) * 62 : 0));
    f.hero.root.x = Math.round(f.heroX + f.heroKnock);
    const downed = f.b.result === 'win' && f.phase !== 'fight'; // the punk stays on the ground
    f.foe.root.alpha = downed ? Math.max(0.3, f.foeAlpha) : 1;
    f.foe.root.rotation = downed ? Math.min(1.45, f.koT * 2.6) : 0;
    f.hero.root.y = f.floorY + 56 - (f.phase === 'done' && f.b.result === 'win' ? Math.round(Math.abs(Math.sin(f.time * 7)) * 14) : 0); // victory hops
    // shake + zoom on the stage container
    f.shakeT = Math.max(0, f.shakeT - rawDt);
    const a = f.shakeT > 0 ? f.shakeAmp : 0;
    f.stageC.pivot.set(Math.round(VIRTUAL_W / 2), Math.round(f.floorY));
    f.stageC.scale.set(f.zoom);
    f.stageC.position.set(Math.round(VIRTUAL_W / 2 + (Math.random() - 0.5) * 2 * a), Math.round(f.floorY + (Math.random() - 0.5) * 2 * a));
    // HP + time bars
    const hpK = f.b.hp / f.b.maxHp;
    f.hpLag += (hpK - f.hpLag) * Math.min(1, rawDt * 6);
    f.hpBar.clear();
    rect(f.hpBar, 50, 80, 260, 16, 0x1a1420);
    rect(f.hpBar, 52, 82, Math.round(256 * f.hpLag), 12, 0xf2e6c4);
    rect(f.hpBar, 52, 82, Math.round(256 * hpK), 12, COLORS.red);
    border(f.hpBar, 50, 80, 260, 16, COLORS.amber, 2);
    f.timeBar.clear();
    const tk = f.b.timeLeft / game.data.hustle.brawl.durationSec;
    rect(f.timeBar, 50, 102, 260, 6, 0x1a1420);
    rect(f.timeBar, 50, 102, Math.round(260 * tk), 6, tk < 0.3 ? COLORS.red : COLORS.teal);
    f.prompt.scale.set(1 + Math.sin(f.time * 12) * 0.06);
    for (let i = f.popList.length - 1; i >= 0; i--) {
      const p = f.popList[i];
      p.age += rawDt;
      p.tx.y -= 54 * rawDt;
      p.tx.alpha = Math.max(0, 1 - p.age / 0.8);
      p.tx.scale.set(p.age < 0.1 ? 1 + (0.1 - p.age) * 8 : 1);
      if (p.age >= 0.8) {
        p.tx.destroy();
        f.popList.splice(i, 1);
      }
    }
  }

  // ---------- night-market edge events and look ----------
  function updateNight(dt: number): void {
    const on = game.state.hustle.nightLeft > 0;
    if (on && !prevNight) {
      playAudio('whoosh');
      playMusicOnce('victory_sting');
      banner.visible = true;
      bannerT = 0;
      flashAmt = 0.4;
      fxc.play('combo_flash', VIRTUAL_W / 2, 90, { scale: 4, additive: true });
      bursts.burst(VIRTUAL_W / 2, 90, GOLD, 12);
      for (const l of lanterns) fxc.loop('lantern_glow', l.baseX, l.g.y + 8, game.state.hustle.nightLeft + 1, { scale: 2, alpha: 0.85 });
    }
    prevNight = on;
    nightK += ((on ? 1 : 0) - nightK) * Math.min(1, dt * 2.5);
    night.visible = nightK > 0.02;
    nightTint.alpha = 0.13 * nightK;
    lanternLayer.alpha = nightK;
    if (night.visible) {
      for (const l of lanterns) {
        const sw = Math.sin(time * 1.6 + l.phase) * 2;
        l.g.x = Math.round(l.baseX + sw);
        l.glow.alpha = 0.3 + Math.sin(time * 5 + l.phase * 3) * 0.08;
      }
    }
    if (bannerT >= 0) {
      bannerT += dt;
      const slide = bannerT < 0.3 ? bannerT / 0.3 : bannerT > 3.4 ? Math.max(0, 1 - (bannerT - 3.4) / 0.3) : 1;
      banner.y = Math.round(-64 + slide * 134);
      if (bannerT > 3.8) {
        bannerT = -1;
        banner.visible = false;
      }
    }
  }

  // ---------- rush glow ----------
  function updateRush(dt: number): void {
    const h = game.state.hustle;
    const s = h.rushLeft > 0 && h.rushBusiness ? env.sprite(h.rushBusiness) : undefined;
    rushGlow.visible = !!s;
    if (!s) return;
    const x = s.x + env.worldX();
    rushGlow.position.set(Math.round(x), groundY - 56);
    rushGlow.alpha = 0.7 + Math.sin(time * 10) * 0.2;
    sparkT -= dt;
    if (sparkT <= 0) {
      sparkT = 0.09;
      bursts.burst(x + (Math.random() - 0.5) * 70, groundY - 20 - Math.random() * 60, GOLD, 1);
    }
  }

  let time = 0;
  return {
    back,
    front,
    tapBusiness: tapBiz,
    spawnWalker,
    modalOpen: () => fight !== null,
    walkerXs: () => walkers.map((w) => w.box.x),
    update(dt) {
      time += dt;
      bursts.update(dt);
      fxc.update(dt);
      for (const e of emotes) {
        if (e.owner.destroyed) emotes.delete(e);
        else e.em.tick(time);
      }
      updatePops(dt);
      updateWalkers(dt);
      updateOffer(dt);
      updateFight(dt);
      updateNight(dt);
      updateRush(dt);
      drawMeter(time);
      if (flashAmt > 0) {
        flashAmt = Math.max(0, flashAmt - dt * 2.4);
        flash.alpha = flashAmt;
      }
    },
  };
}
