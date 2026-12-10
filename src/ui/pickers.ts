// Small helpers shared by the roster and the character view: assignment text, 义气 bar, manager/guard picker.
import type { BrotherState, JobId } from '../types';
import type { GameData } from '../systems/data';
import { assign, ownedNodes, jobValue, slotsLeftAt } from '../systems';
import type { Ui } from './context';
import { btn, failText, h, incomeUpFx, refuse } from './dom';
import { t } from './i18n';
import { businessName, nodeName } from './names';
import { sheetHeader } from './shell';

export function assignmentText(ui: Ui, b: BrotherState): string {
  const { data } = ui.game;
  const a = b.assignment;
  switch (a.kind) {
    case 'squad': return t('brothers.squad');
    case 'manager': return t('brothers.manages', { name: businessName(data, a.businessId) });
    case 'guard': return t('brothers.guards', { name: nodeName(data, a.nodeId) });
    case 'collector': return t('brothers.collects', { name: nodeName(data, a.nodeId) });
    case 'planner': return t('brothers.plans');
    case 'runner': return t('brothers.runs');
    case 'favor': return t('brothers.onFavor');
    default: return t('brothers.idle');
  }
}

export function loyaltyBar(ui: Ui, b: BrotherState): HTMLElement {
  const { data } = ui.game;
  const cls = b.loyalty >= data.loyalty.highThreshold ? 'high' : b.loyalty < data.loyalty.lowThreshold ? 'low' : '';
  const fill = h('div', `bar-fill ${cls}`);
  fill.style.width = `${Math.min(100, Math.max(0, b.loyalty))}%`;
  return h('div', 'bar', fill);
}

/** The text of what a job is worth for one 兄弟 ("+50% 收入"), shown on cards and pickers. */
export function jobBonusText(b: BrotherState, job: JobId, data: GameData): string {
  const v = jobValue(b, job, data);
  switch (job) {
    case 'manager': return t('jobs.bonusIncome', { n: Math.round(v * 100) });
    case 'collector': return t('jobs.bonusTurf', { n: Math.round(v * 100) });
    case 'guard': return t('jobs.bonusGuard', { n: Math.round(v * 100) });
    case 'planner': return t('jobs.bonusPlanner', { n: Math.round(v * 10) / 10 });
    case 'runner': return t('jobs.bonusRunner', { n: Math.round(v * 100) });
  }
}

/** Picks the place (business or turf node) for a manager, guard or collector job. */
export function openPicker(ui: Ui, b: BrotherState, kind: 'manager' | 'guard' | 'collector', done: (msg?: string) => void): void {
  const { game, shell } = ui;
  const { state, data } = game;
  const body = h('div', 'sheet-body', sheetHeader(t(kind === 'manager' ? 'brothers.pickBusiness' : 'brothers.pickNode'), shell.closeSheet));
  body.append(h('div', 'note', `${t(`jobs.name.${kind}`)} · ${jobBonusText(b, kind, data)}`));
  const options = kind === 'manager'
    ? Object.keys(state.businesses).map((id) => ({ id, name: businessName(data, id) }))
    : ownedNodes(state, data).map((n) => ({ id: n.id, name: n.name }));
  if (options.length === 0) body.append(h('div', 'empty', t(kind === 'manager' ? 'brothers.noBusinesses' : 'brothers.noNodes')));
  for (const o of options) {
    const left = slotsLeftAt(state, kind, o.id, data);
    body.append(h('div', 'row', h('div', 'row-main', h('div', 'row-title', o.name), h('div', 'row-sub', left > 0 ? t('jobs.slotFree') : t('jobs.slotFull'))),
      btn(t('common.ok'), () => {
        const r = assign(state, b.id, kind === 'manager' ? { kind: 'manager', businessId: o.id } : { kind, nodeId: o.id }, data);
        if (!r.ok) return refuse(failText(r.reason));
        incomeUpFx(jobBonusText(b, kind, data));
        shell.closeSheet();
        done(t('brothers.assigned'));
      }, { disabled: left <= 0 && !(b.assignment.kind === kind), reason: t('jobs.slotFull') })));
  }
  shell.openSheet(body);
}
