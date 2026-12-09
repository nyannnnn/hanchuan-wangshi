// Goals panel: today's 3 goals (reset at 04:00) and the achievements list, each with a claim button that pays 好烟.
import {
  achievementClaimed, achievementDone, achievementProgress, claimAchievement, claimDaily, dailyDone, dailyProgress,
  goalDef, nextResetAt,
} from '../../systems';
import type { Ui } from '../context';
import { numSpan, btn, buyFx, clear, failText, h, refuse, toast } from '../dom';
import { t } from '../i18n';
import { iconImg } from '../portraits';
import { sheetHeader } from '../shell';

let section: 'daily' | 'ach' = 'daily';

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

export function openGoals(ui: Ui): void {
  const { game, shell } = ui;
  const { state, data } = game;

  const body = h('div', 'sheet-body');
  const draw = () => {
    clear(body);
    body.append(sheetHeader(t('goals.title'), shell.closeSheet));
    const seg = h('div', 'seg');
    for (const [id, key] of [['daily', 'goals.daily'], ['ach', 'goals.achievements']] as const) {
      seg.append(btn(t(key), () => { section = id; draw(); }, { kind: section === id ? 'primary' : 'plain' }));
    }
    body.append(seg);

    if (section === 'daily') {
      body.append(h('div', 'note', t('goals.dailyHint', { hour: data.goals.resetHour })), h('div', 'note', t('goals.resetIn', { time: countdown(ui), hour: data.goals.resetHour })));
      state.daily.goals.forEach((g, i) => {
        const def = goalDef(data, g.id);
        if (!def) return;
        const done = dailyDone(state, g, data);
        body.append(goalRow(def.icon, def.text.replace('{n}', String(g.target)), null, dailyProgress(state, g, data), g.target, g.reward,
          g.claimed ? 'claimed' : done ? 'ready' : 'locked', () => {
            const r = claimDaily(state, i, data);
            if (!r.ok) return refuse(failText(r.reason));
            claimed(r.reward ?? 0);
          }));
      });
      if (state.daily.goals.length && state.daily.goals.every((g) => g.claimed)) body.append(h('div', 'note good', t('goals.allDone')));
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

  function claimed(n: number): void {
    buyFx('coin'); // claim burst at the tapped button + coin sound
    toast(t('goals.claimedToast', { n }));
    game.changed();
    draw();
  }
  draw();
  shell.openSheet(body);
}
