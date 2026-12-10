// 江湖 tab: 名声 progress, heat (打点), patrons, active street events, stats.
import {
  availablePatrons, bribe, currentEra, currentEraNumber, decayPerHour, findEvent, ownedNodes, patronBenefits, patronFavor, reputationRank,
  resolveEvent, startRequest, type GameData,
} from '../../systems';
import { formatCnNumber, formatMoney } from '../../systems/format';
import type { EventEffect, GameState, PatronBenefit } from '../../types';
import type { Ui } from '../context';
import { numSpan, btn, buyFx, failText, h, toast, refuse } from '../dom';
import { t } from '../i18n';
import { durationText } from '../names';

function kv(k: string, v: string | HTMLElement): HTMLElement {
  return h('div', 'kv', h('span', 'k', k), h('span', 'v', v));
}

function effectText(e: EventEffect): string {
  const label = t(`events.effects.${e.kind === 'fame' ? 'reputation' : e.kind}`);
  return t('jianghu.effectLine', { label, sign: e.amount >= 0 ? '+' : '-', n: Math.abs(e.amount) });
}

const BRIBE_STEP = 10;
const RAID_TIP_MARGIN = 15;

function benefitText(b: PatronBenefit, data: GameData): string {
  let v = '';
  if (b.kind === 'discount') v = String(Math.round((b.value ?? 0) * 100));
  else if (b.kind === 'heat_reduction_rate') v = String(b.value ?? 0);
  else if (b.kind === 'unlock_business') v = data.businesses.businesses.find((x) => x.id === b.target)?.name ?? '';
  else if (b.kind === 'unlock_contract') v = b.target ?? '';
  return t(`jianghu.benefit.${b.kind}`, { v });
}

export function renderJianghu(ui: Ui): HTMLElement {
  const { game } = ui;
  const { state, data } = game;
  const wrap = h('div', 'panel-inner');
  wrap.append(h('div', 'sign page-head', h('h1', 'page-title', t('jianghu.title'))));

  // 名声
  const ranks = data.resources.reputationRanks;
  const rank = reputationRank(state.fame, data);
  const idx = ranks.findIndex((r) => r.id === rank.id);
  const next = ranks[idx + 1];
  const fill = h('div', 'bar-fill');
  fill.style.width = next ? `${Math.min(100, ((state.fame - rank.min) / (next.min - rank.min)) * 100)}%` : '100%';
  wrap.append(
    h('div', 'paper block',
      h('h2', 'block-title', t('jianghu.reputation')),
      h('div', 'rank-big', rank.name),
      h('div', 'bar big', fill),
      h('div', 'note', next
        ? `${t('jianghu.nextRank')} ${next.name} · ${t('jianghu.rankProgress', { cur: formatCnNumber(Math.floor(state.fame)), next: formatCnNumber(next.min) })}`
        : t('jianghu.topRank'))),
  );

  // heat
  const pts = Math.min(BRIBE_STEP, Math.ceil(state.heat));
  const era = currentEra(state, data);
  const bribeCost = pts * data.heat.bribeMoneyPerHeat * era.costMultiplier;
  wrap.append(
    h('div', 'paper block',
      h('h2', 'block-title', t('jianghu.heatTitle')),
      kv(t('resource.heat'), t('jianghu.heatNow', { n: Math.round(state.heat) })),
      kv(t('jianghu.heatDecay'), (Math.round(decayPerHour(state, data) * 10) / 10).toString()),
      state.heatState.crackdown ? h('div', 'note danger', t('jianghu.crackdownOn'))
        : state.heat >= data.heat.raidThreshold ? h('div', 'note danger', t('jianghu.raidSoon'))
        : state.heat >= data.heat.raidThreshold - RAID_TIP_MARGIN && patronBenefits(state, data).raidWarning
          ? h('div', 'note danger', t('jianghu.raidTip', { n: data.heat.raidThreshold })) : null,
      h('div', 'note', t('jianghu.heatHint', { raid: data.heat.raidThreshold, max: data.heat.crackdownThreshold })),
      btn(t('jianghu.bribeBtn', { n: pts }), () => {
        const r = bribe(state, pts, data);
        if (!r.ok) return refuse(failText(r.reason));
        buyFx();
        toast(t('jianghu.bribed'));
        game.changed();
        ui.refresh();
      }, { wide: true, sub: formatMoney(bribeCost), disabled: pts <= 0 || state.money < bribeCost, reason: pts <= 0 ? failText('no heat to remove') : t('toast.noMoney') })),
  );

  // patrons
  const patrons = availablePatrons(state, data);
  const pBlock = h('div', 'paper block', h('h2', 'block-title', t('jianghu.patrons')), h('div', 'note', t('jianghu.patronsHint')));
  if (patrons.length === 0) pBlock.append(h('div', 'empty', t('jianghu.noPatrons')));
  for (const p of patrons) {
    const ps = state.patrons[p.id];
    const favor = patronFavor(state, p.id);
    const perks = [...p.benefits].sort((a, b) => (a.minFavor ?? 0) - (b.minFavor ?? 0)).map((b) => {
      const on = favor >= (b.minFavor ?? 0);
      return h('div', on ? 'perk on' : 'perk off', on
        ? t('jianghu.benefitOn', { text: benefitText(b, data) })
        : t('jianghu.benefitLocked', { n: b.minFavor ?? 0, text: benefitText(b, data) }));
    });
    pBlock.append(h('div', 'row col',
      h('div', 'row-main', h('div', 'row-title', p.name), h('div', 'row-sub', t('jianghu.favor', { n: Math.round(favor) }))),
      h('div', 'perks', ...perks),
      ...(ps?.activeRequest && ps.timerEndsAt !== undefined
        ? [h('div', 'row-sub', t('jianghu.reqRunning', { t: durationText(Math.max(0, ps.timerEndsAt - game.now()) / 1000) }))]
        : []),
      ...p.requests.filter((r) => r.action !== 'fight').map((r) =>
        btn(r.action === 'pay' ? t('jianghu.reqPay') : t('jianghu.reqFavor', { n: r.brothers ?? 0, h: r.hours ?? 1 }), () => {
          const idle = state.brothers.filter((b) => b.assignment.kind === 'idle').slice(0, r.brothers ?? 0).map((b) => b.id);
          const res = startRequest(state, p.id, r.id, game.now(), data, idle);
          if (!res.ok) return refuse(failText(res.reason));
          game.changed();
          ui.refresh();
        }, {
          sub: r.action === 'pay'
            ? `${formatMoney((r.cost ?? 0) * currentEra(state, data).costMultiplier)} · ${t('jianghu.reqGain', { n: r.favorGain })}`
            : t('jianghu.reqGain', { n: r.favorGain }),
          disabled: !!ps?.activeRequest || (r.action === 'timed_favor' && state.brothers.filter((b) => b.assignment.kind === 'idle').length < (r.brothers ?? 0)),
          reason: ps?.activeRequest ? t('jianghu.requestBusy') : t('jianghu.reqNeedIdle', { n: r.brothers ?? 0 }),
        })),
    ));
  }
  wrap.append(pBlock);

  // events
  const eBlock = h('div', 'paper block', h('h2', 'block-title', t('jianghu.events')));
  if (state.events.active.length === 0) eBlock.append(h('div', 'empty', t('jianghu.noEvents')));
  for (const id of [...state.events.active]) {
    const ev = findEvent(data, id);
    if (!ev) continue;
    eBlock.append(h('div', 'notice',
      h('div', 'notice-title', ev.title),
      h('div', 'notice-text', ev.text),
      h('div', 'btn-col', ...ev.choices.map((c) =>
        btn(c.text, () => {
          const r = game.withRng((rng) => resolveEvent(state, id, c.id, rng, data));
          if (!r.ok) return refuse(failText(r.reason));
          toast(t('jianghu.eventDone'));
          game.changed();
          ui.refresh();
        }, { wide: true, sub: c.effects.length ? c.effects.map(effectText).join('  ') : undefined })))));
  }
  wrap.append(eBlock);

  wrap.append(statsBlock(state, data));
  return wrap;
}

function statsBlock(state: GameState, data: GameData): HTMLElement {
  return h('div', 'paper block',
    h('h2', 'block-title', t('jianghu.stats')),
    kv(t('jianghu.statEra'), t('jianghu.eraName', { name: data.eras.eras.find((e) => e.era === currentEraNumber(state, data))?.name ?? '' })),
    kv(t('jianghu.statPlay'), durationText(state.clock.playSeconds)),
    kv(t('jianghu.statEarned'), formatMoney(state.stats.totalMoneyEarned)),
    kv(t('jianghu.statWins'), numSpan('st:wins', state.stats.battlesWon)),
    kv(t('jianghu.statBrothers'), numSpan('st:bro', state.brothers.length)),
    kv(t('jianghu.statRecruited'), numSpan('st:rec', state.stats.recruited)),
    kv(t('jianghu.statNodes'), `${ownedNodes(state, data).length}/${data.turf.nodes.length}`),
    kv(t('jianghu.statBusinesses'), String(Object.keys(state.businesses).length)),
  );
}
