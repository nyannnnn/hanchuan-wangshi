// Small helpers shared by the roster and the character view: assignment text, 义气 bar, manager/guard picker.
import type { BrotherState } from '../types';
import { assign, ownedNodes } from '../systems';
import type { Ui } from './context';
import { btn, failText, h, refuse } from './dom';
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

export function openPicker(ui: Ui, b: BrotherState, kind: 'manager' | 'guard', done: (msg?: string) => void): void {
  const { game, shell } = ui;
  const { state, data } = game;
  const body = h('div', 'sheet-body', sheetHeader(t(kind === 'manager' ? 'brothers.pickBusiness' : 'brothers.pickNode'), shell.closeSheet));
  const options = kind === 'manager'
    ? Object.keys(state.businesses).map((id) => ({ id, name: businessName(data, id) }))
    : ownedNodes(state, data).map((n) => ({ id: n.id, name: n.name }));
  if (options.length === 0) body.append(h('div', 'empty', t(kind === 'manager' ? 'brothers.noBusinesses' : 'brothers.noNodes')));
  for (const o of options) {
    body.append(h('div', 'row', h('div', 'row-main', h('div', 'row-title', o.name)),
      btn(t('common.ok'), () => {
        const r = assign(state, b.id, kind === 'manager' ? { kind: 'manager', businessId: o.id } : { kind: 'guard', nodeId: o.id }, data);
        if (!r.ok) return refuse(failText(r.reason));
        shell.closeSheet();
        done(t('brothers.assigned'));
      })));
  }
  shell.openSheet(body);
}
