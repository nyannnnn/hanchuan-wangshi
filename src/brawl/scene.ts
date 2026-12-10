// P1 brawler scene: roster pick -> run (sim + view + touch controls) -> reward. A separate mode launched from Settings and from
// `?debug=brawl`; it never touches the chapter battles, the map or the economy except to pay its own small reward at the end.
import { Application, Cache, Texture } from 'pixi.js';
import zh from '../../i18n/zh.json';
import { loadBattleAssets, loadSheetById } from '../battle/assets';
import { fxQuality } from '../battle/fx';
import { BRAWL_H, BRAWL_W, brawlScale } from './dims';
import { music, playMusicOnce, playSfx, releaseMusic } from '../audio';
import { itemName } from '../systems/gearItems';
import { formatMoney } from '../systems/format';
import { lookForBrother, lookForEnemy } from '../systems/looks';
import { paletteIdFor } from '../systems/palettes';
import type { GameData } from '../systems/data';
import { brotherName, brotherTitle } from '../ui/names';
import { brotherPortrait, brotherPortraitId } from '../ui/portraits';
import { assetUrl, hasAsset, loadAsset } from '../scenes/common';
import type { BrawlInput, BrotherState, GameState, LookSpec } from '../types';
import { botInput } from './bot';
import { createControls, ensureCss, type Controls } from './controls';
import { brawlData } from './data';
import { FighterView } from './fighterView';
import { Brawl, type BrawlOptions } from './sim';
import { payBrawl, specFromBrother, type BrawlReward } from './spec';
import { BrawlView } from './view';

const S = zh.brawl as unknown as Record<string, string>;
const ULT_NAMES = zh.brawl.ultName as Record<string, string>;

export interface BrawlLaunch {
  host: HTMLElement;
  state: GameState;
  data: GameData;
  incomePerSec: number;
  /** called after the reward is paid (save and redraw) */
  onPaid?: () => void;
  /** debug and screenshot options (`?debug=brawl&...`) */
  debug?: {
    brother?: number;
    role?: string;
    seed?: number;
    gun?: boolean;
    quality?: 'high' | 'low';
  } & BrawlOptions;
}

/** Handles for scripted runs (Playwright) and the leak checks; empty in normal play. */
export const brawlDebug: { onReady?: (h: BrawlHandle) => void } = {};

export interface BrawlHandle {
  sim: Brawl;
  view: BrawlView;
  app: Application;
  controls: Controls;
  /** what a player would do this frame */
  bot: () => BrawlInput;
  stage: HTMLElement;
  picked: BrotherState;
  /** counts for the texture and font leak check */
  counts: () => Record<string, number>;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** A simple modal card on top of the stage. */
function card(parent: HTMLElement, title: string): { panel: HTMLElement; body: HTMLElement } {
  const panel = el('div', 'bz-panel');
  const c = el('div', 'bz-card');
  c.appendChild(el('h2', '', title));
  panel.appendChild(c);
  parent.appendChild(panel);
  return { panel, body: c };
}

function pressable(label: string, cls: string, fn: () => void): HTMLButtonElement {
  const b = el('button', `bz-btn2 ${cls}`, label);
  b.type = 'button';
  b.addEventListener('pointerdown', () => { playSfx('click'); b.classList.add('pressed'); });
  const up = () => requestAnimationFrame(() => requestAnimationFrame(() => b.classList.remove('pressed')));
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('click', fn);
  return b;
}

/** Roster list: portrait, name, role and level. Resolves with the chosen 兄弟, or null when the player goes back. */
function pickBrother(wrap: HTMLElement, state: GameState, data: GameData, preset?: number): Promise<BrotherState | null> {
  const brothers = state.brothers;
  if (preset !== undefined && brothers[preset]) return Promise.resolve(brothers[preset]);
  return new Promise((resolve) => {
    const { panel, body } = card(wrap, S.title);
    panel.style.position = 'absolute';
    body.appendChild(el('div', 'bz-note', S.pick));
    let sel = 0;
    const rows: HTMLElement[] = [];
    const grid = el('div', 'bz-rows');
    body.appendChild(grid);
    brothers.forEach((b, i) => {
      const row = el('button', `bz-row${i === 0 ? ' sel' : ''}`);
      row.type = 'button';
      const art = assetUrl(brotherPortraitId(state, data, b));
      if (art) {
        const img = el('img');
        img.src = art;
        img.alt = '';
        row.appendChild(img);
      } else row.appendChild(brotherPortrait(state, data, b, 'portrait small'));
      const txt = el('div');
      txt.appendChild(el('b', '', brotherName(state, b, data)));
      txt.appendChild(el('small', '', `${brotherTitle(data, b, state)}  ${S.level.replace('{n}', String(b.level))}`));
      row.appendChild(txt);
      row.addEventListener('click', () => {
        playSfx('click');
        sel = i;
        rows.forEach((r, k) => r.classList.toggle('sel', k === i));
      });
      rows.push(row);
      grid.appendChild(row);
    });
    const btns = el('div', 'bz-btns');
    btns.appendChild(pressable(S.back, 'plain', () => { panel.remove(); resolve(null); }));
    btns.appendChild(pressable(S.start, '', () => { panel.remove(); resolve(brothers[sel]); }));
    body.appendChild(btns);
  });
}

export async function startBrawl(opts: BrawlLaunch): Promise<void> {
  const { host, state, data } = opts;
  const dbg = opts.debug ?? {};
  ensureCss();
  fxQuality.set(dbg.quality ?? state.settings.fxQuality);

  const wrap = document.createElement('div');
  wrap.className = 'bz-wrap';
  wrap.style.cssText = 'position:fixed;z-index:60;display:flex;align-items:center;justify-content:center;background:#0b0b14;transform-origin:0 0;';
  const stage = document.createElement('div');
  stage.style.cssText = 'position:relative;flex:none;overflow:hidden;background:#0b0b14;';
  wrap.appendChild(stage);
  host.appendChild(wrap);
  // Landscape only: a phone held upright plays the stage turned 90 degrees clockwise (rotation lock cannot block that).
  let rotated = false;
  const fit = () => {
    const iw = window.innerWidth;
    const ih = window.innerHeight;
    rotated = ih > iw;
    const dpr = window.devicePixelRatio || 1;
    if (rotated) {
      wrap.style.cssText += `;left:${iw}px;top:0;width:${ih}px;height:${iw}px;transform:rotate(90deg);padding:0;`;
    } else {
      wrap.style.cssText += ';left:0;top:0;width:100vw;height:100vh;transform:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
    }
    const bw = rotated ? ih : iw;
    const bh = rotated ? iw : ih;
    const sc = brawlScale(bw, bh, dpr);
    stage.style.width = `${(BRAWL_W * sc) / dpr}px`;
    stage.style.height = `${(BRAWL_H * sc) / dpr}px`;
  };
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);
  const stageScale = () => stage.clientWidth / BRAWL_W;
  try {
    // where the browser allows it (installed app, fullscreen), ask for landscape
    void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => undefined);
  } catch { /* not supported */ }

  let done: () => void = () => undefined;
  const finished = new Promise<void>((res) => (done = res));
  let teardown: () => void = () => undefined;

  const picker = el('div');
  picker.style.cssText = 'position:absolute;left:0;top:0;width:640px;height:360px;transform-origin:0 0;';
  stage.appendChild(picker);
  const placePicker = () => (picker.style.transform = `scale(${stageScale()})`);
  placePicker();
  window.addEventListener('resize', placePicker);
  const picked = dbg.role
    ? ({ ...(state.brothers.find((b) => b.role === dbg.role) ?? state.brothers[0]) } as BrotherState)
    : await pickBrother(picker, state, data, dbg.brother);
  window.removeEventListener('resize', placePicker);
  picker.remove();
  if (!picked) {
    window.removeEventListener('resize', fit);
    window.removeEventListener('orientationchange', fit);
    wrap.remove();
    return;
  }

  // --- the run ---------------------------------------------------------------------------------
  const spec = specFromBrother(picked, data);
  if (dbg.gun) spec.gun = true;
  const seed = dbg.seed ?? (Date.now() & 0x7fffffff);
  const sim = new Brawl(brawlData, spec, seed, {
    startRoom: dbg.startRoom, stress: dbg.stress, invincible: dbg.invincible, power: dbg.power, easy: dbg.easy,
  });

  const app = new Application();
  await app.init({ width: BRAWL_W, height: BRAWL_H, background: 0x0b0b14, antialias: false, roundPixels: true, resolution: 1, autoDensity: false });
  Texture.WHITE.source.scaleMode = 'nearest';
  app.canvas.style.cssText = 'display:block;width:100%;height:100%;image-rendering:pixelated;image-rendering:crisp-edges;';
  stage.appendChild(app.canvas);

  const kits = [...new Set(brawlData.enemies.map((e) => e.kit))];
  const assets = await loadBattleAssets([spec.role, ...kits], 'laochang');
  const exclaim = await loadSheetById('vfx_emote_alert_exclaim');
  const portraitId = brotherPortraitId(state, data, picked);
  const portrait = hasAsset(portraitId) ? await loadAsset(portraitId) : undefined;
  const look: LookSpec = lookForBrother(picked, data);
  const palette = look.palette !== 'base' ? look.palette : paletteIdFor(picked, data);

  let view!: BrawlView;
  let paused = false;
  let panelOpen = false;
  const controls = createControls(S, () => pause());
  stage.appendChild(controls.root);
  const refit = () => { fit(); controls.fit(stageScale(), rotated); };
  window.removeEventListener('resize', fit);
  window.addEventListener('resize', refit);
  window.addEventListener('orientationchange', refit);
  refit();

  const finish = (won: boolean, quit: boolean) => {
    releaseMusic();
    if (won) playMusicOnce('victory_sting');
    const reward: BrawlReward = quit
      ? { money: 0, smokes: 0, item: null, won: false }
      : payBrawl(state, data, brawlData, won, opts.incomePerSec);
    if (!quit) opts.onPaid?.();
    if (quit) { teardown(); done(); return; }
    controls.release();
    const { body } = card(controls.panels, won ? S.winTitle : S.loseTitle);
    body.appendChild(el('div', 'bz-note', won ? S.winHint : S.loseHint));
    const line = (k: string, v: string) => { const r = el('div', 'bz-reward'); r.append(el('span', '', k), el('b', '', v)); body.appendChild(r); };
    line(S.kills.replace('{n}', String(sim.stats.kills)), '');
    line(S.money, formatMoney(reward.money));
    line(S.smokes, String(reward.smokes));
    line(S.gear, reward.item ? itemName(data, reward.item) : S.none);
    const btns = el('div', 'bz-btns');
    btns.appendChild(pressable(S.done, '', () => { teardown(); done(); }));
    body.appendChild(btns);
  };

  function pause(): void {
    if (paused || sim.phase === 'won' || sim.phase === 'lost') return;
    paused = true;
    view.setPaused(true);
    controls.release();
    const { panel, body } = card(controls.panels, S.pause);
    panelOpen = true;
    const btns = el('div', 'bz-btns');
    btns.appendChild(pressable(S.quit, 'plain', () => { panel.remove(); panelOpen = false; finish(false, true); }));
    btns.appendChild(pressable(S.resume, '', () => { panel.remove(); panelOpen = false; paused = false; view.setPaused(false); }));
    body.appendChild(btns);
  }

  view = new BrawlView({
    app, sim, assets, look, palette, portrait, exclaim: exclaim ?? undefined, fighterSheet: assets.unit(spec.role),
    enemySheet: (kit) => assets.unit(kit),
    enemyLook: (type, id) => {
      const def = brawlData.enemies.find((e) => e.id === type);
      if (!def) return undefined;
      const l = lookForEnemy(def.lookType, def.kit, id, data);
      return def.weapon ? { ...l, weapon: def.weapon } : l;
    },
    skillName: ULT_NAMES[spec.gun ? 'gun' : sim.role.id] ?? S.ult,
    poll: () => (paused || panelOpen ? { moveX: 0, moveY: 0, attack: false, dodge: false, ult: false, jump: false } : controls.poll()),
    strings: S,
    hooks: {
      banner: (t) => controls.banner(t),
      combo: (n) => controls.setCombo(n),
      cutin: (name) => controls.cutin(name, assetUrl(portraitId) ?? undefined),
      room: (r) => { music(r >= brawlData.rooms.length ? 'boss' : 'battle'); },
      perk: (choices) => {
        controls.release();
        const { panel, body } = card(controls.panels, S.perkTitle);
        panelOpen = true;
        const perkRow = el('div', 'bz-perks');
        body.appendChild(perkRow);
        for (const id of choices) {
          const p = brawlData.perks.find((x) => x.id === id);
          if (!p) continue;
          const b = el('button', 'bz-perk');
          b.type = 'button';
          b.append(el('b', '', p.name), el('span', '', p.text));
          b.addEventListener('pointerdown', () => b.classList.add('pressed'));
          b.addEventListener('click', () => {
            playSfx('buy');
            sim.choosePerk(id);
            panel.remove();
            panelOpen = false;
          });
          perkRow.appendChild(b);
        }
      },
      end: (won) => finish(won, false),
    },
  });
  music(sim.isBossRoom ? 'boss' : 'battle');

  // HUD
  let lastHud = '';
  const hud = () => {
    const p = sim.player;
    const boss = sim.boss;
    const s = `${Math.round(p.hp)}|${Math.round(sim.ult)}|${sim.room}|${boss ? Math.round(boss.hp) : ''}`;
    if (s === lastHud) return;
    lastHud = s;
    controls.setHud({
      hp: p.hp, hpMax: p.maxHp, ult: sim.ult, ultMax: sim.tune.ult.max, room: sim.room + 1, rooms: sim.roomCount,
      ...(boss && boss.st !== 'ko' ? { boss: { hp: boss.hp, max: boss.maxHp, name: brawlData.boss.name } } : {}),
    });
  };
  hud();
  app.ticker.add((tk) => {
    view.tick(tk.deltaMS / 1000);
    hud();
  });

  // nothing renders while the page is hidden, and the run is held at a pause card on return
  const onVisibility = () => {
    if (document.hidden) {
      app.ticker.stop();
      pause();
    } else app.ticker.start();
  };
  document.addEventListener('visibilitychange', onVisibility);

  teardown = () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('resize', refit);
    window.removeEventListener('orientationchange', refit);
    app.ticker.stop();
    controls.destroy();
    view.dispose();
    app.destroy(true, { children: true, texture: false });
    wrap.remove();
    releaseMusic();
  };

  const handle: BrawlHandle = {
    sim, view, app, controls, stage, picked,
    bot: () => botInput(sim, false),
    counts: () => countResources(app),
  };
  brawlDebug.onReady?.(handle);
  void FighterView;
  return finished;
}

/** Proxies for GPU growth: Pixi's cache entries (dynamic bitmap fonts live there), textures the renderer manages, canvases in the page. */
function countResources(app: Application): Record<string, number> {
  const r = app.renderer as unknown as { texture?: { managedTextures?: unknown[] } };
  const keys = [...((Cache as unknown as { _cache: Map<string, unknown> })._cache?.keys() ?? [])];
  return {
    managedTextures: r.texture?.managedTextures?.length ?? -1,
    cacheEntries: keys.length,
    fontEntries: keys.filter((k) => /bitmap|font/i.test(String(k))).length,
    canvases: document.querySelectorAll('canvas').length,
  };
}
