// App boot: loads or creates the save, applies offline progress, builds the shell, Pixi stage and the 5 tabs.
import { Application, Texture } from 'pixi.js';
import { Rng, createInitialState, createLoop, loadGame, saveGame, startAutosave, type StorageLike } from '../core';
import { VIRTUAL_H, VIRTUAL_W } from '../core/stage';
import { applyVolumes, installAudio, music as storyMusic, playSfx as playAudioSfx, setHomeMusic } from '../audio';
import { preloadFrames } from '../scenes/common';
import { createHub, type HubScene } from '../scenes/hub';
import { createMap, type MapScene } from '../scenes/map';
import { showCreate } from '../scenes/create';
import { playStory } from '../scenes/story';
import { showTitle } from '../scenes/title';
import { TAB_ORDER, type GameState, type MusicId, type OfflineSummary, type TabId, type UiHooks } from '../types';
import { StoryRunner, applyOfflineProgress, refreshDaily, refreshLogin, refreshWeekly, createNewGame, currentEraNumber, defaultData, nextReadyChapter, recruit, pull, addToBag, rollItem, equipItem, resetTransient, startNightMarket, type GameData } from '../systems';
import { chapters, findChapter } from '../systems/storyData';
import type { Ui } from './context';
import { finishBoot, setBootProgress } from './boot';
import { btn, clear, enterAnim, h, installPress, isInteracting, stagger, toast } from './dom';
import { launchStoryBattle } from './battleLauncher';
import { createGame, stepGame, type Game } from './game';
import { t } from './i18n';
import { nodeName } from './names';
import { openBuildSheet, openBusinessSheet } from './panels/business';
import { renderBrothers } from './panels/brothers';
import { openGoals } from './panels/goals';
import { renderJianghu } from './panels/jianghu';
import { showOfflineSummary } from './panels/offline';
import { renderSettings } from './panels/settings';
import { openNodeSheet } from './panels/turf';
import { createShell } from './shell';
import { onSettingsChanged, playSfx, setSfxHandler } from './sound';

const MIN_OFFLINE_MODAL_SEC = 60;

/** The hub track for an era number (1-3). Later eras reuse the last track. */
function hubMusicFor(era: number): MusicId {
  return `hub_era${Math.min(3, Math.max(1, era))}` as MusicId;
}

export interface BootOptions {
  hooks?: UiHooks;
  data?: GameData;
  /** Dev/test helper (?dev=rich): a starter kit so every screen has something to show. Skips title and creation. */
  devKit?: boolean;
  /** Skip the title and character creation (tests, debug routes). */
  skipIntro?: boolean;
}

/** Gives a fresh save a small starting kit. Only used by `?dev=rich` for screenshots and manual testing. */
function applyDevKit(game: Game): void {
  const { state, data } = game;
  state.money = 250_000;
  state.fame = 150;
  for (const n of data.turf.nodes.slice(0, 3)) state.turf[n.id] = { owned: true, cleared: true };
  game.withRng((rng) => {
    for (const role of ['dingMen', 'daShou', 'shenShou', 'junShi', 'zhangFang']) recruit(state, role, rng, data);
  });
  // S17: protagonist, a few 递烟 recruits and some dropped gear, so the character view and bag have content
  const p = data.start.player;
  state.player = { name: 'Ayuan', look: 1 };
  state.brothers.unshift({
    id: p.id, kind: 'story', role: p.role, baseStats: { ...p.baseStats }, breakthroughs: [], level: p.level, loyalty: p.loyalty,
    assignment: { kind: 'squad' }, gear: {},
  });
  state.smokes = 1000;
  game.withRng((rng) => pull(state, 10, rng, data));
  const gr = new Rng(77);
  for (let i = 0; i < 12; i++) addToBag(state, rollItem(gr, 1 + (i % 4), data));
  for (const b of state.brothers.slice(0, 3)) for (const slot of data.gear.slots) { const it = state.gear.bag.find((x) => x.slot === slot && x.tier >= 3); if (it) equipItem(state, b.id, it.uid, data); }
  state.money = 250_000;
  state.brothers.slice(0, 3).forEach((b) => (b.assignment = { kind: 'squad' }));
  state.businesses.bbq_stall = { level: 6 };
  state.businesses.pool_hall = { level: 3 };
}

/** localStorage, or an in-memory stand-in when the browser blocks storage (the game still plays, it just cannot save). */
function safeStorage(): StorageLike {
  try {
    const probe = '__hcws_probe';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    const mem = new Map<string, string>();
    return {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => void mem.set(k, v),
      removeItem: (k) => void mem.delete(k),
    };
  }
}

/**
 * Boot flow: title -> (new) character creation -> chapter 1 if its file exists, else the hub;
 * (continue) -> hub with the offline summary. `?dev=rich` and `skipIntro` go straight to the hub.
 */
export async function bootGame(root: HTMLElement, opts: BootOptions = {}): Promise<Ui> {
  installPress();
  const data = opts.data ?? defaultData;
  const store = safeStorage();
  let loaded: GameState | null = null;
  try {
    loaded = loadGame(store)?.state ?? null;
  } catch {
    loaded = null;
  }
  let fresh: GameState | null = null;
  // fonts first, so the title never flashes fallback glyphs
  try {
    await Promise.race([
      Promise.all(['900 20px "HC Title"', '16px "HC Pixel"', '16px "HC Text"'].map((f) => document.fonts.load(f, t('title')))),
      new Promise((res) => window.setTimeout(res, 2500)),
    ]);
  } catch {
    /* the fallback fonts are fine */
  }
  setBootProgress(0.65);
  if (!opts.devKit && !opts.skipIntro) {
    const choice = await showTitle(root, { canContinue: !!loaded, onReady: finishBoot });
    if (choice === 'new') {
      const made = await showCreate(root);
      fresh = createNewGame(Date.now(), made.name, made.look, data);
      loaded = null;
      try {
        saveGame(fresh, store, Date.now()); // the old save (if any) becomes the backup copy
      } catch {
        /* the next save tries again */
      }
    }
  }
  return mountGame(root, store, data, fresh ?? loaded ?? createInitialState(Date.now()), loaded !== null, opts, fresh !== null);
}

async function mountGame(
  root: HTMLElement, store: StorageLike, data: GameData, state: GameState, wasLoaded: boolean, opts: BootOptions, isNewGame: boolean,
): Promise<Ui> {
  const now = Date.now();
  const loaded = wasLoaded ? state : null;
  const hooks: UiHooks = {
    chapterReady: () => nextReadyChapter(state, chapters, data),
    openChapter: (id) => void playChapter(id),
    ...opts.hooks,
  };
  const game = createGame(state, store, hooks, data);
  installAudio(() => game.state.settings);
  setSfxHandler((name) => playAudioSfx(name));
  onSettingsChanged(applyVolumes);
  if (!loaded && !isNewGame && opts.devKit) applyDevKit(game);
  let pendingSummary: OfflineSummary | null = null;
  if (state.events.active.length === 0 && state.events.nextAtPlaySec <= state.clock.playSeconds) {
    state.events.nextAtPlaySec = state.clock.playSeconds + data.systems.events.minIntervalSec; // no street event the instant the game opens
  }
  refreshLogin(state, now, data);
  refreshWeekly(state, now, data);
  refreshDaily(state, now, data); // draw today's goals first, so collecting the offline earnings counts towards them
  if (loaded) pendingSummary = applyOfflineProgress(game.state, now, data);
  resetTransient(state); // a rush, night market or brawl offer from the last run does not carry over

  // --- shell and stage ---
  setBootProgress(0.8);
  const shell = createShell(game);
  root.append(shell.root);
  const stage = h('div', 'stage-host');
  stage.id = 'stage';
  shell.main.prepend(stage);
  const app = new Application();
  await app.init({ width: VIRTUAL_W, height: VIRTUAL_H, background: 0x1a1a2e, antialias: false, roundPixels: true, resolution: 1, autoDensity: false });
  Texture.WHITE.source.scaleMode = 'nearest';
  stage.append(app.canvas);
  let viewH = VIRTUAL_H;
  /**
   * Integer scale by width (whole device pixels per virtual pixel). The virtual height shrinks from 640 to as low as
   * 480 on short phones instead of dropping the scale, so the scenes keep their size and lay out against the real height.
   */
  const fit = () => {
    const dpr = window.devicePixelRatio || 1;
    const scale = Math.max(1, Math.floor((shell.main.clientWidth * dpr) / VIRTUAL_W));
    const vh = Math.min(VIRTUAL_H, Math.max(480, Math.floor((shell.main.clientHeight * dpr) / scale)));
    stage.style.width = `${(VIRTUAL_W * scale) / dpr}px`;
    stage.style.height = `${(vh * scale) / dpr}px`;
    if (vh !== viewH) {
      viewH = vh;
      app.renderer.resize(VIRTUAL_W, vh);
      if (hub) mountScenes();
    }
  };
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);

  let hub!: HubScene;
  let map!: MapScene;
  let tab: TabId = 'hub';
  const ui: Ui = {
    game, shell,
    openBusiness: (id) => openBusinessSheet(ui, id),
    openBuild: () => openBuildSheet(ui),
    openNode: (id) => {
      map.select(id);
      openNodeSheet(ui, id, () => map.select(null));
    },
    refresh: () => render(true),
    celebrate: (id) => hub.celebrate(id),
    goTab: (id) => setTab(id),
  };
  function mountScenes(): void {
    app.stage.removeChildren().forEach((c) => c.destroy({ children: true }));
    hub = createHub(game, { onBuilding: (id) => ui.openBusiness(id), onEmptySlot: () => ui.openBuild() }, viewH);
    map = createMap(game, (id) => ui.openNode(id), viewH);
    app.stage.addChild(hub.root, map.root);
    hub.setVisible(tab === 'hub');
    map.setVisible(tab === 'turf');
  }
  await preloadFrames();
  fit();
  mountScenes();

  // hub overlay (no-slots hint, chapter button)
  const hubOverlay = h('div', 'hub-overlay');
  shell.main.append(hubOverlay);
  function drawHubOverlay(): void {
    clear(hubOverlay);
    if (tab !== 'hub') return;
    const noSlots = Object.keys(game.state.businesses).length === 0 && !data.turf.nodes.some((n) => game.state.turf[n.id]?.owned);
    if (noSlots) {
      hubOverlay.append(h('div', 'paper hint', h('div', 'hint-text', t('hub.noSlots')), btn(t('hub.goTurf'), () => setTab('turf'), { kind: 'primary' })));
    }
    const ch = game.hooks.chapterReady?.() ?? null;
    if (ch) {
      const cb = btn(t('hub.chapterReady'), () => game.hooks.openChapter?.(ch), { kind: 'primary' });
      cb.classList.add('shimmer');
      hubOverlay.append(cb);
    }
  }

  // --- tab routing ---
  const panel = h('div', 'panel');
  shell.panelLayer.append(panel);
  let enterDir: 1 | -1 = 1;
  let entering = false; // set by setTab: the next render plays the screen transition
  function render(keepScroll: boolean): void {
    setHomeMusic(hubMusicFor(currentEraNumber(game.state, data)));
    const useStage = tab === 'hub' || tab === 'turf';
    stage.style.visibility = useStage ? 'visible' : 'hidden';
    shell.panelLayer.style.display = useStage ? 'none' : 'block';
    hub.setVisible(tab === 'hub');
    map.setVisible(tab === 'turf');
    game.hubOpen = tab === 'hub' && !playing;
    hub.refresh();
    map.refresh();
    drawHubOverlay();
    if (entering) {
      enterAnim(useStage ? stage : panel, enterDir);
    }
    if (useStage) {
      entering = false;
      return;
    }
    const scroll = keepScroll ? panel.scrollTop : 0;
    clear(panel);
    const content = tab === 'brothers' ? renderBrothers(ui) : tab === 'jianghu' ? renderJianghu(ui) : renderSettings(ui);
    panel.append(content);
    panel.scrollTop = scroll;
    if (entering) stagger(panel);
    entering = false;
  }
  function setTab(id: TabId): void {
    if (tab !== id) {
      shell.closeSheet();
      playSfx('click');
      enterDir = TAB_ORDER.indexOf(id) >= TAB_ORDER.indexOf(tab) ? 1 : -1;
      entering = true;
    }
    tab = id;
    shell.setActiveTab(id);
    render(false);
  }
  shell.onTab(setTab);
  shell.onGoals(() => openGoals(ui));
  if (opts.devKit) (window as unknown as { __ui?: Ui }).__ui = ui; // screenshots and manual testing (?dev=rich)
  game.onChange(() => render(true));

  // --- loop ---
  const loop = createLoop({
    step: (dt) => {
      const n = stepGame(game, dt);
      if (n.newEvent) toast(t('toast.newEvent'));
      if (n.hustle.walker) hub.hustle.spawnWalker(n.hustle.walker);
      if (n.hustle.nightStarted) toast(t('hustle.toastNight'));
      if (n.hustle.nightEnded) toast(t('hustle.toastNightEnd'));
      if (n.newDay) toast(t('goals.newDay'));
      for (const c of n.counterattacks) {
        const [kind, node] = c.split(':');
        toast(t(kind === 'repelled' ? 'toast.counterRepelled' : 'toast.counterPending', { node: nodeName(data, node ?? '') }));
      }
      if (n.departed) toast(t('toast.left'));
      if (n.counterattacks.length || n.departed || n.newDay) game.changed();
    },
    render: () => {
      const dt = app.ticker.deltaMS / 1000;
      shell.updateTopBar(dt);
      hub.update(dt);
      map.update(dt);
    },
  });
  // re-render the active HTML panel about once a second (affordability, timers), never mid-tap or while typing
  let lastScrollAt = 0;
  panel.addEventListener('scroll', () => (lastScrollAt = performance.now()), { passive: true });
  window.setInterval(() => {
    // settings is static (and holds typed text); skip while a finger is down, a field has focus or momentum scrolling runs
    if (tab === 'settings' || document.hidden || isInteracting() || performance.now() - lastScrollAt < 700) return;
    render(true);
  }, 1000);

  const stopAutosave = startAutosave({ save: () => game.saveNow() });
  void stopAutosave;

  // coming back from the background: credit the time away and show the summary
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      loop.stop();
      app.ticker.stop();
      return;
    }
    const gap = (Date.now() - game.state.clock.lastSeenAt) / 1000;
    refreshDaily(game.state, Date.now(), data);
    if (gap >= MIN_OFFLINE_MODAL_SEC) {
      const sum = applyOfflineProgress(game.state, Date.now(), data);
      game.changed();
      showOfflineSummary(ui, sum);
    }
    app.ticker.start();
    loop.start();
  });

  // --- story chapters: the hub's chapter button opens them; a new game starts chapter 1 when its file exists ---
  let playing = false;
  async function playChapter(id: string): Promise<void> {
    const chapter = findChapter(id);
    if (!chapter || playing) return;
    playing = true;
    game.hubOpen = false;
    try {
      await playStory({
        host: root, game, runner: new StoryRunner(game.state, data, chapter),
        runBattle: (ev) => launchStoryBattle(root, game, ev),
        sounds: { music: (id) => storyMusic(id as MusicId | null), sfx: (id) => playAudioSfx(id as never) },
      });
    } finally {
      playing = false;
      game.hubOpen = tab === 'hub';
      game.changed();
    }
  }

  shell.setActiveTab(tab);
  render(false);
  loop.start();
  finishBoot();
  if (pendingSummary && pendingSummary.creditedSeconds >= MIN_OFFLINE_MODAL_SEC) showOfflineSummary(ui, pendingSummary);
  game.saveNow();
  (window as unknown as { __game?: Game }).__game = game; // handy for debugging and screenshot scripts
  // screenshot/debug hooks for the hub active-play features
  (window as unknown as { __hustle?: unknown }).__hustle = {
    walker: (kind = 'customer') => hub.hustle.spawnWalker(kind),
    brawlOffer: () => { game.state.hustle.brawlOffer = data.hustle.brawl.offerSec; },
    night: () => startNightMarket(game.state, data),
    walkerXs: () => hub.hustle.walkerXs(),
  };
  if (isNewGame && findChapter('ch01')) void playChapter('ch01');
  return ui;
}
