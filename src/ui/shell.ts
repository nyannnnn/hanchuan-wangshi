// App shell: top bar (¥, 名声 badge, heat meter), content area, bottom tabs, bottom sheets and modals.
import { claimableCount, reputationRank } from '../systems';
import { formatMoney } from '../systems/format';
import { TAB_ORDER, type TabId } from '../types';
import { btn, clear, closeAnimated, h, pop, stagger, toastCount } from './dom';
import type { Game } from './game';
import { t } from './i18n';
import { formatRate } from './names';
import { iconImg } from './portraits';
import { playSfx } from './sound';

export interface Shell {
  root: HTMLElement;
  /** Area between the top bar and the tabs. The Pixi stage and the HTML panels live here. */
  main: HTMLElement;
  panelLayer: HTMLElement;
  sheetLayer: HTMLElement;
  setActiveTab(id: TabId): void;
  onTab(fn: (id: TabId) => void): void;
  /** The goals button in the top bar was tapped. */
  onGoals(fn: () => void): void;
  /** Per-frame refresh of the top bar (money count-up, heat colour). */
  updateTopBar(dtSec: number): void;
  openSheet(content: HTMLElement, onClose?: () => void): () => void;
  closeSheet(): void;
  openModal(content: HTMLElement, opts?: { dismissable?: boolean }): () => void;
}

export function createShell(game: Game): Shell {
  const root = h('div', 'shell');

  // --- top bar ---
  const money = h('div', 'tb-money-value');
  const income = h('div', 'tb-money-rate');
  const rank = h('div', 'tb-rank-name');
  const heatFill = h('div', 'tb-heat-fill');
  const heatNum = h('span', 'tb-heat-num');
  // second slim row: 好烟 next to the money, and the goals button with its claim badge
  const smokeVal = h('span', 'tb-smoke-n');
  const smokeChip = h('div', 'tb-smokes', iconImg('icon_smoke', 'icon-img sm'), smokeVal, h('span', 'tb-smoke-k', t('bar.smokes')));
  const goalsBadge = h('span', 'tb-badge');
  const goalsBtn = h('button', 'tb-goals tap', iconImg('icon_goals', 'icon-img sm'), h('span', 'tb-goals-k', t('bar.goals')), goalsBadge);
  goalsBtn.type = 'button';
  goalsBtn.setAttribute('aria-label', t('goals.title'));
  const goalsListeners: (() => void)[] = [];
  goalsBtn.addEventListener('click', () => {
    for (const f of goalsListeners) f();
  });
  const top = h(
    'header',
    'topbar sign',
    h('div', 'tb-money', h('div', 'tb-label', '¥'), h('div', 'tb-money-text', money, income)),
    h('div', 'tb-rank', h('div', 'tb-label', t('bar.rank')), rank),
    h('div', 'tb-heat', h('div', 'tb-label', t('bar.heat'), heatNum), h('div', 'tb-heat-track', heatFill)),
    h('div', 'tb-sub', smokeChip, goalsBtn),
  );

  const main = h('main', 'main');
  const panelLayer = h('div', 'panel-layer');
  const sheetLayer = h('div', 'sheet-layer');
  main.append(panelLayer, sheetLayer);

  // --- tabs ---
  const nav = h('nav', 'nav sign');
  const tabButtons = new Map<TabId, HTMLButtonElement>();
  const tabListeners: ((id: TabId) => void)[] = [];
  for (const id of TAB_ORDER) {
    const b = h('button', 'tab tap');
    b.type = 'button';
    b.append(h('span', 'tab-mark'), h('span', 'tab-text', t(`tabs.${id}`)));
    b.addEventListener('click', () => {
      for (const f of tabListeners) f(id);
    });
    tabButtons.set(id, b);
    nav.append(b);
  }

  const modalLayer = h('div', 'modal-layer');
  root.append(top, main, nav, modalLayer);

  // --- top bar logic ---
  let shown = game.state.money;
  let lastMoney = game.state.money;
  game.onChange(() => {
    const gain = game.state.money - lastMoney;
    if (gain > Math.max(5, game.incomePerSec() * 2)) {
      playSfx('coin');
      pop(money);
    }
    lastMoney = game.state.money;
  });
  let shownSmokes = game.state.smokes;
  let lastSmokes = game.state.smokes;
  let lastSmokeText = '';
  let lastBadge = -1;
  game.onChange(() => {
    if (game.state.smokes > lastSmokes) {
      playSfx('coin');
      pop(smokeChip);
      toastCount(t('toast.smokes'), Math.round(game.state.smokes - lastSmokes)); // "+N 好烟" with a count-up
    }
    lastSmokes = game.state.smokes;
  });
  let lastText = '';
  let lastIncome = '';
  let lastRank = '';
  let lastHeatClass = '';

  function updateTopBar(dtSec: number): void {
    const s = game.state;
    // count-up: the shown number chases the real one
    const diff = s.money - shown;
    shown = Math.abs(diff) < 1 ? s.money : shown + diff * Math.min(1, dtSec * 7);
    const txt = formatMoney(Math.max(0, shown));
    if (txt !== lastText) {
      money.textContent = txt;
      lastText = txt;
    }
    const sd = s.smokes - shownSmokes;
    shownSmokes = Math.abs(sd) < 0.5 ? s.smokes : shownSmokes + sd * Math.min(1, dtSec * 8);
    const st = String(Math.round(shownSmokes));
    if (st !== lastSmokeText) {
      smokeVal.textContent = st;
      lastSmokeText = st;
    }
    const claimable = claimableCount(s, game.data);
    if (claimable !== lastBadge) {
      goalsBadge.textContent = claimable > 9 ? '9+' : String(claimable);
      goalsBtn.classList.toggle('has-claim', claimable > 0);
      lastBadge = claimable;
    }
    const inc = t('bar.income', { amount: formatRate(game.incomePerSec()) });
    if (inc !== lastIncome) {
      income.textContent = inc;
      lastIncome = inc;
    }
    const r = reputationRank(s.fame, game.data).name;
    if (r !== lastRank) {
      rank.textContent = r;
      lastRank = r;
    }
    const heat = Math.round(s.heat);
    heatNum.textContent = ` ${heat}`;
    heatFill.style.width = `${Math.min(100, Math.max(0, s.heat))}%`;
    const cls = s.heat >= game.data.heat.raidThreshold ? 'hot' : s.heat >= 40 ? 'warm' : 'cold';
    if (cls !== lastHeatClass) {
      top.classList.remove('heat-cold', 'heat-warm', 'heat-hot');
      top.classList.add(`heat-${cls}`);
      lastHeatClass = cls;
    }
  }

  // --- sheets (bottom panels over the content area) ---
  let sheetClose: (() => void) | null = null;
  /** Closes the open sheet. Plays the close sound when a sheet was actually open (not when one is swapped for another). */
  function closeSheet(swap = false): void {
    const cb = sheetClose;
    if (swap !== true && sheetLayer.classList.contains('open')) playSfx('close');
    sheetClose = null;
    const finish = () => {
      sheetLayer.classList.remove('closing');
      if (sheetLayer.querySelector('.sheet:not(.closing)')) return; // a new sheet opened meanwhile; it owns the layer now
      clear(sheetLayer);
      sheetLayer.classList.remove('open');
    };
    if (swap === true || !sheetLayer.firstChild) {
      clear(sheetLayer);
      sheetLayer.classList.remove('open', 'closing');
    } else {
      // keep the layer blocking taps while the sheet slides away
      for (const c of Array.from(sheetLayer.children)) c.classList.add('closing');
      closeAnimated(sheetLayer, 160, finish);
    }
    cb?.();
  }
  function openSheet(content: HTMLElement, onClose?: () => void): () => void {
    closeSheet(true);
    sheetClose = onClose ?? null;
    const backdrop = h('div', 'sheet-backdrop');
    backdrop.addEventListener('click', () => closeSheet());
    const sheet = h('div', 'sheet paper', content);
    sheetLayer.append(backdrop, sheet);
    sheetLayer.classList.add('open');
    playSfx('open');
    stagger(sheet, '.row, .goal-row, .gi-row, .block, .trait, .pool-cell', 8);
    return closeSheet;
  }

  // --- modals (over everything) ---
  function openModal(content: HTMLElement, opts: { dismissable?: boolean } = {}): () => void {
    const backdrop = h('div', 'modal-backdrop');
    const box = h('div', 'modal paper', content);
    const wrap = h('div', 'modal-wrap', backdrop, box);
    const close = () => {
      if (!wrap.isConnected || wrap.classList.contains('closing')) return;
      playSfx('close');
      closeAnimated(wrap, 140, () => {
        wrap.remove();
        if (!modalLayer.firstChild) modalLayer.classList.remove('open');
      });
      for (const c of Array.from(wrap.children)) c.classList.add('closing');
    };
    if (opts.dismissable) backdrop.addEventListener('click', close);
    modalLayer.append(wrap);
    modalLayer.classList.add('open');
    playSfx('open');
    return close;
  }

  return {
    root, main, panelLayer, sheetLayer, updateTopBar, openSheet, closeSheet, openModal,
    setActiveTab(id) {
      for (const [k, b] of tabButtons) b.classList.toggle('active', k === id);
    },
    onTab(fn) {
      tabListeners.push(fn);
    },
    onGoals(fn) {
      goalsListeners.push(fn);
    },
  };
}

/** Header row used by sheets and modals: title plus a close button. */
export function sheetHeader(title: string, onClose: () => void): HTMLElement {
  return h('div', 'sheet-head', h('h2', 'sheet-title', title), btn(t('common.close'), onClose, { kind: 'plain' }));
}
