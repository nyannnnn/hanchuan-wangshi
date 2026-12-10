// Goals panel: today's 3 goals (reset at 04:00) and the achievements list, each with a claim button that pays 好烟.
import {
  buyBreakthrough, buyStallSmoke, claimLogin, claimWeekly, exchangeTokens, loginReward, openGates, stallBreakthroughLeft, stallBreakthroughPrice,
  stallSmokePrice, stallSmokesLeft, TOKEN_ITEM, weeklyDef, weeklyProgress,
  achievementClaimed, achievementDone, achievementProgress, claimAchievement, claimDaily, dailyDone, dailyProgress,
  goalDef, itemName, nextResetAt,
} from '../../systems';
import type { Ui } from '../context';
import { formatMoney } from '../../systems/format';
import { numSpan, btn, buyFx, clear, failText, h, refuse, toast } from '../dom';
import { t } from '../i18n';
import { iconImg } from '../portraits';
import { sheetHeader } from '../shell';

let section: 'daily' | 'weekly' | 'ach' | 'stall' = 'daily';

function bar(now: number, max: number): HTMLElement {
  const fill = h('div', 'bar-fill');
  fill.style.width = `${Math.min(100, (now / Math.max(1, max)) * 100)}%`;
  return h('div', 'bar', fill);
}

function countdown(ui: Ui): string {
  const { game } = ui;
  const ms = nextResetAt(game.now(), game.data.goals.resetHour) - game.now();
  const mins = Math.max(0, Math.floor(ms / 60000));
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
}

function rewardChip(n: number): HTMLElement {
  return h('span', 'reward-chip', iconImg('icon_smoke', 'icon-img'), h('span', '', `+${n}`));
}

function goalRow(
  icon: string, title: string, sub: string | null, now: number, max: number, reward: number, state: 'locked' | 'ready' | 'claimed', onClaim: () => void,
): HTMLElement {
  const main = h('div', 'row-main', h('div', 'row-title', title), sub ? h('div', 'row-sub', sub) : null,
    h('div', 'goal-prog', bar(now, max), h('span', 'goal-prog-n', numSpan(`goal:${title}`, Math.floor(now)), `/${max}`)));
  const action = state === 'claimed'
    ? btn(t('goals.claimed'), () => {}, { disabled: true })
    : btn(t('goals.claim'), onClaim, { kind: state === 'ready' ? 'primary' : 'plain', disabled: state === 'locked', reason: t('goals.nothing') });
  if (state === 'ready') action.classList.add('shimmer');
  return h('div', `row goal-row ${state}`, iconImg(icon, 'icon-img goal-icon'), main, h('div', 'goal-side', rewardChip(reward), action));
}

export function openGoals(ui: Ui, open?: 'daily' | 'weekly' | 'ach' | 'stall'): void {
  if (open) section = open;
  const { game, shell } = ui;
  const { state, data } = game;

  const body = h('div', 'sheet-body');
  const draw = () => {
    clear(body);
    body.append(sheetHeader(t('goals.title'), shell.closeSheet));
    const seg = h('div', 'seg');
    for (const [id, key] of [['daily', 'goals.daily'], ['weekly', 'goals.weekly'], ['ach', 'goals.achievements'], ['stall', 'goals.stall']] as const) {
      seg.append(btn(t(key), () => { section = id; draw(); }, { kind: section === id ? 'primary' : 'plain' }));
    }
    body.append(seg);

    if (section === 'daily') {
      body.append(loginCard());
      body.append(h('div', 'note', t('goals.dailyHint', { hour: data.goals.resetHour })), h('div', 'note', t('goals.resetIn', { time: countdown(ui), hour: data.goals.resetHour })));
      state.daily.goals.forEach((g, i) => {
        const def = goalDef(data, g.id);
        if (!def) return;
        const done = dailyDone(state, g, data);
        body.append(goalRow(def.icon, def.text.replace('{n}', String(g.target)) + (def.itemTier ? ` ${t('goals.itemTag')}` : ''), null, dailyProgress(state, g, data), g.target, g.reward,
          g.claimed ? 'claimed' : done ? 'ready' : 'locked', () => {
            const r = claimDaily(state, i, data);
            if (!r.ok) return refuse(failText(r.reason));
            claimed(r.reward ?? 0);
            if (r.item) toast(t('goals.itemGot', { name: itemName(data, r.item) }));
          }));
      });
      if (state.daily.goals.length && state.daily.goals.every((g) => g.claimed)) body.append(h('div', 'note good', t('goals.allDone')));
    } else if (section === 'weekly') {
      const daysLeft = 7 - ((new Date(game.now() - data.goals.resetHour * 3600_000).getDay() + 6) % 7);
      body.append(h('div', 'note', t('goals.weeklyHint', { hour: data.goals.resetHour })), h('div', 'note', t('goals.weeklyResetIn', { d: daysLeft })));
      state.rewards.weekly.goals.forEach((g, i) => {
        const def = weeklyDef(data, g.id);
        if (!def) return;
        const done = weeklyProgress(state, g, data) >= g.target;
        body.append(goalRow(def.icon, def.text.replace('{n}', String(g.target)), null, weeklyProgress(state, g, data), g.target, g.reward,
          g.claimed ? 'claimed' : done ? 'ready' : 'locked', () => {
            const r = claimWeekly(state, i, data);
            if (!r.ok) return refuse(failText(r.reason));
            claimed(r.reward ?? 0);
          }));
      });
    } else if (section === 'stall') {
      stallSection();
    } else {
      body.append(h('div', 'note', t('goals.achHint')));
      // reached-but-unclaimed first, then in progress, then claimed
      const rank = (a: typeof data.achievements.achievements[number]) => (achievementClaimed(state, a.id) ? 2 : achievementDone(state, a) ? 0 : 1);
      const list = [...data.achievements.achievements].sort((a, b) => rank(a) - rank(b));
      for (const a of list) {
        const done = achievementDone(state, a);
        const isClaimed = achievementClaimed(state, a.id);
        body.append(goalRow(a.icon, a.name, a.text, achievementProgress(state, a), a.target, a.reward, isClaimed ? 'claimed' : done ? 'ready' : 'locked', () => {
          const r = claimAchievement(state, a.id, data);
          if (!r.ok) return refuse(failText(r.reason));
          claimed(r.reward ?? 0);
        }));
      }
    }
  };

  /** The 7-day streak: seven stamps, today's one lit, with the claim button. */
  function loginCard(): HTMLElement {
    const l = state.rewards.login;
    const days = data.rewards.login.rewards;
    const row = h('div', 'login-days');
    days.forEach((r, i) => {
      const cls = i + 1 < l.streak || (i + 1 === l.streak && l.claimed) ? 'got' : i + 1 === l.streak ? 'today' : '';
      row.append(h('div', `login-day ${cls}${i === days.length - 1 ? ' big' : ''}`, h('div', 'login-day-n', t('goals.loginDay', { n: i + 1 })), h('div', 'login-day-r', iconImg('icon_smoke', 'icon-img sm'), `+${r}`)));
    });
    const can = l.streak > 0 && !l.claimed;
    const b = btn(l.claimed ? t('goals.claimed') : t('goals.claim'), () => {
      const r = claimLogin(state, data);
      if (!r.ok) return refuse(failText(r.reason));
      claimed(r.reward ?? 0);
    }, { kind: can ? 'primary' : 'plain', disabled: !can, reason: t('goals.nothing') });
    if (can) b.classList.add('shimmer');
    return h('div', 'paper block login-card', h('h2', 'block-title', t('goals.loginTitle')), h('div', 'note', t('goals.loginHint')), row,
      h('div', 'btn-row', rewardChip(loginReward(state, data)), b));
  }

  /** 夜市摊: 好烟 for cash, 突破令 for 好烟 or 信物. */
  function stallSection(): void {
    const now = game.now();
    const left = stallSmokesLeft(state, now, data);
    const price = stallSmokePrice(state, now, data);
    const done = (msg: string) => { buyFx('coin'); toast(msg); game.changed(); draw(); };
    body.append(h('div', 'note', t('stall.hint')));
    body.append(h('div', 'paper block',
      h('h2', 'block-title', t('stall.smokeName')), h('div', 'note', t('stall.smokeLeft', { n: left })),
      btn(left > 0 ? t('stall.buy') : t('stall.soldOut'), () => {
        const r = buyStallSmoke(state, now, data);
        if (!r.ok) return refuse(failText(r.reason));
        done(t('stall.bought'));
      }, { wide: true, kind: 'primary', sub: left > 0 ? formatMoney(price) : undefined, disabled: left <= 0 || state.money < price, reason: left <= 0 ? t('stall.soldOut') : t('toast.noMoney') })));
    const gates = openGates(state, data);
    const bk = h('div', 'paper block', h('h2', 'block-title', t('stall.bkTitle')), h('div', 'note', t('stall.bkHint')),
      h('div', 'note', t('stall.bkLeft', { n: stallBreakthroughLeft(state, now, data) })));
    const tokens = state.items[TOKEN_ITEM] ?? 0;
    for (const g of data.roles.breakthroughs) {
      const open = gates.includes(g.level);
      const owned = state.items[`breakthrough_${g.level}`] ?? 0;
      const row = h('div', 'row col', h('div', 'row-main', h('div', 'row-title', t('char.bkItem', { name: g.name, n: owned })), open ? null : h('div', 'row-sub', t('stall.bkLocked'))));
      const price2 = stallBreakthroughPrice(state, now, data);
      row.append(btn(t('stall.bkBuy', { name: g.name }), () => {
        const r = buyBreakthrough(state, g.level, now, data);
        if (!r.ok) return refuse(failText(r.reason));
        done(t('stall.bought'));
      }, { sub: `${price2} ${t('bar.smokes')}`, disabled: !open || stallBreakthroughLeft(state, now, data) <= 0 || state.smokes < price2, reason: !open ? t('stall.bkLocked') : failText('not enough smokes') }));
      row.append(btn(t('stall.tokenBuy', { name: g.name }), () => {
        const r = exchangeTokens(state, g.level, data);
        if (!r.ok) return refuse(failText(r.reason));
        done(t('stall.exchanged'));
      }, { sub: `${data.rewards.stall.tokens.perBreakthrough} ${t('stall.tokenName')}`, disabled: !open || tokens < data.rewards.stall.tokens.perBreakthrough, reason: !open ? t('stall.bkLocked') : failText('not enough tokens') }));
      bk.append(row);
    }
    bk.append(h('div', 'note', t('stall.tokenHint', { need: data.rewards.stall.tokens.perBreakthrough })), h('div', 'note', t('stall.tokenOwned', { n: tokens })));
    body.append(bk);
  }

  function claimed(_n: number): void {
    buyFx('coin'); // claim burst at the tapped button + coin sound; the "+N 好烟" toast comes from the top bar
    game.changed();
    draw();
  }
  draw();
  shell.openSheet(body);
}
