// Story scene (task S8): full-screen visual novel. Backdrop, portraits left and right, dialogue box with typewriter text,
// tap to advance, auto and skip-read, choice buttons, history log. HTML/CSS only; the runner (systems/story.ts) drives it.
import './story.css';
import { fitStage } from '../core/stage';
import { characterName, portraitCandidates, type StoryRunner } from '../systems';
import { formatMoney } from '../systems/format';
import type { PortraitSide, StoryEvent, StoryScene } from '../types';
import { btn, clear, h } from '../ui/dom';
import type { Game } from '../ui/game';
import { t } from '../ui/i18n';
import { businessName, roleName } from '../ui/names';
import { assetUrl } from './common';

/** Sound hooks. The audio manager (H5) wires these to real files; all are optional. */
export interface StorySounds {
  music?(id: string | null): void;
  sfx?(id: string): void;
  /** Soft typewriter blip, called every few characters. */
  blip?(): void;
  coin?(): void;
}

export interface StoryOptions {
  host: HTMLElement;
  game: Game;
  runner: StoryRunner;
  /** Plays a battle (the host wraps `launchStoryBattle`) and resolves with win or lose. */
  runBattle: (ev: Extract<StoryEvent, { kind: 'battle' }>) => Promise<boolean>;
  sounds?: StorySounds;
}

const BASE_CPS = 30;
const SKIP_DELAY_MS = 70;

interface LogLine {
  who: string | null;
  text: string;
  pick?: boolean;
}

/** Plays the runner to its end in a full-screen layer. Resolves when the chapter has ended (the layer is gone by then). */
export function playStory(opts: StoryOptions): Promise<void> {
  const { host, game, runner, sounds } = opts;
  const { state, data } = game;
  const speed = () => Math.max(0.25, state.settings.textSpeed || 1);

  // --- DOM ---
  const root = h('div', 'story');
  const stage = h('div', 'st-stage');
  const bgA = h('img', 'st-bg');
  const bgB = h('img', 'st-bg2');
  const left = h('img', 'st-char left');
  const right = h('img', 'st-char right');
  stage.append(bgA, bgB, left, right, h('div', 'st-vignette'));
  const name = h('div', 'st-name sign');
  const text = h('div', 'st-text');
  const next = h('div', 'st-next', '▼');
  next.hidden = true;
  const box = h('div', 'st-box plate', name, text, next);
  const notices = h('div', 'st-notices');
  const autoBtn = btn(t('story.auto'), () => setAuto(!auto));
  const skipBtn = btn(t('story.skip'), () => setSkip(!skip));
  const logBtn = btn(t('story.log'), () => openLog());
  const top = h('div', 'st-top', logBtn, autoBtn, skipBtn);
  root.append(stage, box, top, notices);
  host.append(root);
  for (const img of [bgA, bgB, left, right]) img.alt = '';

  // --- layout: integer-scaled stage at the top, portraits sit on the dialogue box ---
  const layout = () => {
    fitStage(root, stage);
    const free = root.clientHeight - stage.offsetHeight;
    const boxH = box.offsetHeight;
    stage.style.top = `${free >= boxH + 8 ? Math.floor((free - boxH) / 2) : 0}px`;
    const stageBottom = stage.offsetTop + stage.offsetHeight;
    const boxTop = root.clientHeight - parseFloat(getComputedStyle(root).paddingBottom) - boxH;
    const lift = Math.max(0, stageBottom - boxTop) + 4;
    left.style.bottom = right.style.bottom = `${lift}px`;
  };
  layout();
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', layout);

  // --- state ---
  let auto = false;
  let skip = false;
  let alive = true;
  const history: LogLine[] = [];
  let sides: Record<PortraitSide, { who: string; expr: string } | undefined> = { left: undefined, right: undefined };
  let frontBg = bgA;
  let tapWaiter: (() => void) | null = null; // resolves the current "wait for tap"
  let typer: { full: string[]; shown: number; acc: number; done: boolean; finish: () => void } | null = null;
  const timers = new Set<number>();

  const sleep = (ms: number) =>
    new Promise<void>((res) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        res();
      }, ms);
      timers.add(id);
    });

  function setAuto(on: boolean): void {
    auto = on;
    autoBtn.classList.toggle('on', on);
    if (on) setSkip(false);
    if (on && tapWaiter && typer?.done) tapWaiter();
  }
  function setSkip(on: boolean): void {
    skip = on;
    skipBtn.classList.toggle('on', on);
    if (on) {
      auto = false;
      autoBtn.classList.remove('on');
      if (tapWaiter && typer?.done) tapWaiter();
    }
  }

  // --- images ---
  function portraitUrl(who: string, expr: string): string {
    for (const id of portraitCandidates(who, expr, state, data)) {
      const u = assetUrl(id);
      if (u) return u;
    }
    return '';
  }
  function setBg(id: string | undefined, instant: boolean): void {
    if (!id) return;
    const url = assetUrl(id);
    if (!url) return;
    if (instant || !frontBg.src) {
      frontBg.src = url;
      return;
    }
    // the new image fades in on top of the old one (which stays opaque underneath, so there is no dark dip)
    const back = frontBg === bgA ? bgB : bgA;
    back.style.transition = 'none';
    back.style.opacity = '0';
    back.src = url;
    back.style.zIndex = '1';
    frontBg.style.zIndex = '0';
    void back.offsetWidth;
    back.style.transition = '';
    back.style.opacity = '1';
    frontBg = back;
  }
  function showPortrait(side: PortraitSide, who: string, expr: string, instant: boolean): void {
    const el = side === 'left' ? left : right;
    sides[side] = { who, expr };
    el.src = portraitUrl(who, expr);
    if (instant) el.style.transition = 'none';
    el.classList.add('on');
    if (instant) requestAnimationFrame(() => (el.style.transition = ''));
  }
  function hidePortrait(side: PortraitSide | 'all'): void {
    for (const s of side === 'all' ? (['left', 'right'] as const) : [side]) {
      sides[s] = undefined;
      (s === 'left' ? left : right).classList.remove('on', 'active');
    }
  }
  function applyScene(sc: StoryScene): void {
    setBg(sc.bg, true);
    sounds?.music?.(sc.music ?? null);
    for (const s of ['left', 'right'] as const) {
      const p = sc[s];
      if (p) showPortrait(s, p.who, p.expr, true);
    }
  }
  function highlight(who: string | null): void {
    const l = sides.left?.who;
    const r = sides.right?.who;
    left.classList.toggle('active', !!who && who === l);
    right.classList.toggle('active', !!who && who === r);
    // narrator or an unseen speaker: nobody is dimmed
    const dim = !who || (who !== l && who !== r);
    left.classList.toggle('hold', dim);
    right.classList.toggle('hold', dim);
  }

  function notice(msg: string): void {
    const el = h('div', 'st-notice', msg);
    notices.append(el);
    while (notices.children.length > 5) notices.firstElementChild?.remove();
    window.setTimeout(() => el.remove(), 2500);
  }

  // --- dialogue ---
  function tapped(): void {
    if (typer && !typer.done) typer.finish();
    else if (tapWaiter) tapWaiter();
  }
  root.addEventListener('click', (e) => {
    if ((e.target as Element).closest('.st-top, .st-choices, .st-log')) return;
    tapped();
  });

  let raf = 0;
  let last = 0;
  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!typer || typer.done) return;
    typer.acc += dt * BASE_CPS * speed();
    const n = Math.min(typer.full.length, Math.floor(typer.acc));
    if (n !== typer.shown) {
      if (Math.floor(n / 3) !== Math.floor(typer.shown / 3)) sounds?.blip?.();
      typer.shown = n;
      text.textContent = typer.full.slice(0, n).join('');
      if (n >= typer.full.length) typer.finish();
    }
  }
  raf = requestAnimationFrame((t0) => {
    last = t0;
    frame(t0);
  });

  /** Types the line, then waits for a tap (or auto / skip). */
  async function say(ev: Extract<StoryEvent, { kind: 'say' }>): Promise<void> {
    name.textContent = ev.name ?? '';
    text.classList.toggle('narr', ev.who === null);
    highlight(ev.who);
    history.push({ who: ev.name, text: ev.text });
    const full = Array.from(ev.text);
    // unread lines stop skip mode
    if (skip && !ev.seen) setSkip(false);
    next.hidden = true;
    await new Promise<void>((resolve) => {
      const finish = () => {
        if (!typer || typer.done) return;
        typer.done = true;
        typer.shown = full.length;
        text.textContent = ev.text;
        next.hidden = false;
        const cont = () => {
          tapWaiter = null;
          resolve();
        };
        tapWaiter = cont;
        if (skip) void sleep(SKIP_DELAY_MS).then(() => skip && tapWaiter === cont && cont());
        else if (auto) void sleep((1100 + full.length * 55) / speed()).then(() => auto && tapWaiter === cont && cont());
      };
      typer = { full, shown: 0, acc: 0, done: false, finish };
      text.textContent = '';
      if (skip) finish();
    });
    next.hidden = true;
  }

  async function choose(ev: Extract<StoryEvent, { kind: 'choice' }>): Promise<number> {
    setSkip(false);
    next.hidden = true;
    return new Promise<number>((resolve) => {
      const layer = h('div', 'st-choices');
      for (const o of ev.options) {
        layer.append(
          btn(o.text, () => {
            layer.remove();
            history.push({ who: null, text: o.text, pick: true });
            resolve(o.id);
          }),
        );
      }
      root.append(layer);
    });
  }

  function openLog(): void {
    const wasAuto = auto;
    setAuto(false);
    setSkip(false);
    const list = h('div', 'st-log-list');
    if (history.length === 0) list.append(h('div', 'st-log-empty', t('story.logEmpty')));
    for (const l of history) {
      list.append(h('div', `st-log-line${l.pick ? ' pick' : ''}`, l.who ? h('span', 'who', l.who) : null, l.pick ? `▶ ${l.text}` : l.text));
    }
    const layer = h(
      'div', 'st-log',
      h('div', 'st-log-head', h('span', '', t('story.logTitle')), btn(t('story.close'), () => {
        layer.remove();
        if (wasAuto) setAuto(true);
      })),
      list,
    );
    root.append(layer);
    list.scrollTop = list.scrollHeight;
  }

  function giveNotices(ev: Extract<StoryEvent, { kind: 'give' }>): void {
    if (ev.money) {
      notice(t(ev.money > 0 ? 'story.gotMoney' : 'story.lostMoney', { amount: formatMoney(Math.abs(ev.money)) }));
      if (ev.money > 0) sounds?.coin?.();
    }
    if (ev.business) notice(t('story.gotBusiness', { name: businessName(data, ev.business) }));
    if (ev.brother) {
      const role = data.storyBrothers.brothers.find((b) => b.id === ev.brother)?.role;
      notice(t('story.gotBrother', { name: `${characterName(ev.brother, state, data) ?? ev.brother}${role ? `（${roleName(data, role, state)}）` : ''}` }));
    }
    if (ev.item) notice(t('story.gotItem', { n: ev.count ?? 1 }));
  }

  // --- main loop ---
  async function run(): Promise<void> {
    for (;;) {
      if (!alive) return;
      const ev = runner.next();
      switch (ev.kind) {
        case 'restore': applyScene(ev.scene); break;
        case 'bg': setBg(ev.id, false); break;
        case 'music': sounds?.music?.(ev.id); break;
        case 'sfx': sounds?.sfx?.(ev.id); break;
        case 'show': showPortrait(ev.side, ev.who, ev.expr, false); break;
        case 'hide': hidePortrait(ev.side); break;
        case 'give':
          giveNotices(ev);
          game.saveNow();
          break;
        case 'loyalty': {
          const who = ev.who === 'all' ? null : (characterName(ev.who, state, data) ?? ev.who);
          const msg = t(ev.amount >= 0 ? 'story.loyaltyUp' : 'story.loyaltyDown', { n: Math.abs(ev.amount) });
          notice(who ? `${who} ${msg}` : msg);
          break;
        }
        case 'say':
          game.saveNow();
          await say(ev);
          break;
        case 'wait':
          game.saveNow();
          await Promise.race([sleep(skip ? 0 : ev.ms), new Promise<void>((res) => (tapWaiter = () => res()))]);
          tapWaiter = null;
          break;
        case 'choice': {
          game.saveNow();
          runner.choose(await choose(ev));
          break;
        }
        case 'battle': {
          game.saveNow();
          setSkip(false);
          root.classList.add('battling');
          let won = false;
          try {
            won = await opts.runBattle(ev);
          } catch (err) {
            console.warn('story battle failed', err);
          }
          root.classList.remove('battling');
          runner.resolveBattle(won);
          game.saveNow();
          break;
        }
        case 'end':
          return;
      }
    }
  }

  return run().finally(() => {
    alive = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', layout);
    window.removeEventListener('orientationchange', layout);
    for (const id of timers) clearTimeout(id);
    sounds?.music?.(null);
    clear(root);
    root.remove();
    game.saveNow();
  });
}
