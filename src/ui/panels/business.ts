// Hub sheets: upgrade a building, build on an empty slot, pick its manager.
import {
  availableBusinesses, businessIncome, storyIncomeMultiplier, businessUpgradeCost, findBusiness, freeSlots, incomeOf, isOpen,
  managerBonus, upgradeBusiness, upgradeCost, visualStage, assign, currentEraNumber,
} from '../../systems';
import { formatMoney } from '../../systems/format';
import { btn, buyFx, failText, h, incomeUpFx, toast, refuse } from '../dom';
import type { Ui } from '../context';
import { jobBonusText } from '../pickers';
import { t } from '../i18n';
import { brotherName, durationText, formatRate, brotherTitle } from '../names';
import { sheetHeader } from '../shell';

function kv(k: string, v: string | HTMLElement): HTMLElement {
  return h('div', 'kv', h('span', 'k', k), h('span', 'v', v));
}

function closedNote(ui: Ui, id: string): HTMLElement | null {
  const { game } = ui;
  const hs = game.state.heatState;
  if (isOpen(game.state, id, game.now())) return null;
  if (hs.crackdown && hs.crackdownClosed.includes(id)) {
    return h('div', 'note danger', t('hub.closedCrackdown', { below: game.data.heat.crackdownEndBelow }));
  }
  const until = hs.raidClosedUntil[id] ?? 0;
  return h('div', 'note danger', t('hub.closedRaid', { time: durationText((until - game.now()) / 1000) }));
}

export function openBusinessSheet(ui: Ui, id: string): void {
  const { game, shell } = ui;
  const { data } = game;
  const def = findBusiness(data, id);
  if (!def || !game.state.businesses[id]) return;
  const draw = () => {
    const level = game.state.businesses[id]?.level ?? 0;
    const mgr = game.state.brothers.find((b) => b.assignment.kind === 'manager' && b.assignment.businessId === id);
    const bonus = managerBonus(game.state, id, data);
    const atMax = level >= data.businesses.maxLevel;
    const next = atMax ? 0 : businessIncome(def, level + 1, bonus, data) * storyIncomeMultiplier(game.state, id, data);
    const cost = upgradeCost(game.state, id, data) ?? 0;
    const body = h('div', 'sheet-body',
      sheetHeader(`${def.name}  ${t('hub.level', { n: level })}`, shell.closeSheet),
      closedNote(ui, id),
      kv(t('hub.income'), t('hub.incomeShort', { amount: formatRate(incomeOf(game.state, id, game.now(), data)) })),
      kv(t('hub.nextIncome'), atMax ? t('hub.maxLevel') : t('hub.incomeShort', { amount: formatRate(next) })),
      kv(t('hub.stage'), `${visualStage(level, data) + 1}/${Math.floor(data.businesses.maxLevel / data.economy.businessIncomeStepEvery) + 1}`),
      kv(t('hub.manager'), mgr ? `${brotherName(game.state, mgr, data)} (${brotherTitle(data, mgr, game.state)}) · ${jobBonusText(mgr, 'manager', data)}` : t('hub.noManager')),
      mgr ? null : h('div', 'note', t('jobs.idleBest', { n: Math.round((data.jobs.jobs.manager.bonus ?? 0) * 100) })),
      h('div', 'btn-row',
        atMax
          ? btn(t('hub.maxLevel'), () => {}, { disabled: true, wide: true })
          : btn(t('common.upgrade'), () => {
              const r = upgradeBusiness(game.state, id, data);
              if (!r.ok) return refuse(failText(r.reason));
              buyFx();
              ui.celebrate(id);
              toast(t('toast.upgraded', { name: def.name, n: game.state.businesses[id].level }));
              game.changed();
              draw();
            }, { kind: 'primary', wide: true, sub: formatMoney(cost), disabled: game.state.money < cost, reason: t('toast.noMoney') }),
        btn(mgr ? t('hub.removeManager') : t('hub.pickManager'), () => {
          if (mgr) {
            mgr.assignment = { kind: 'idle' };
            game.changed();
            draw();
          } else openManagerPicker(ui, id, draw);
        }, { wide: true }),
      ),
    );
    shell.openSheet(body);
  };
  draw();
}

function openManagerPicker(ui: Ui, id: string, back: () => void): void {
  const { game, shell } = ui;
  const { data } = game;
  const list = game.state.brothers.filter((b) => b.assignment.kind !== 'favor');
  const body = h('div', 'sheet-body', sheetHeader(t('hub.pickManager'), back));
  if (list.length === 0) body.append(h('div', 'empty', t('hub.noBrothers')));
  for (const b of list) {
    const bonusKind = data.roles.roles.find((r) => r.id === b.role)?.managerBonus;
    body.append(
      h('div', 'row',
        h('div', 'row-main', h('div', 'row-title', brotherName(game.state, b, data)),
          h('div', 'row-sub', `${brotherTitle(data, b, game.state)} · ${t('hub.level', { n: b.level })} · ${jobBonusText(b, 'manager', data)}${bonusKind === 'large' ? ' ★' : ''}${b.assignment.kind === 'idle' ? ` · ${t('brothers.idle')}` : ''}`)),
        btn(t('brothers.manager'), () => {
          const r = assign(game.state, b.id, { kind: 'manager', businessId: id }, data);
          if (!r.ok) return refuse(failText(r.reason));
          incomeUpFx(jobBonusText(b, 'manager', data));
          game.changed();
          back();
        }),
      ),
    );
  }
  shell.openSheet(body);
}

export function openBuildSheet(ui: Ui): void {
  const { game, shell } = ui;
  const { data, state } = game;
  const body = h('div', 'sheet-body', sheetHeader(t('hub.buildTitle'), shell.closeSheet));
  const options = availableBusinesses(state, data).filter((b) => !state.businesses[b.id]);
  if (freeSlots(state, data) < 1) body.append(h('div', 'empty', t('hub.needSlot')));
  for (const def of options) {
    const cost = businessUpgradeCost(def, 0, data);
    const afford = state.money >= cost;
    body.append(
      h('div', 'row',
        h('div', 'row-main', h('div', 'row-title', def.name),
          h('div', 'row-sub', `${t('hub.income')} ${t('hub.incomeShort', { amount: formatRate(businessIncome(def, 1, 0, data)) })}`)),
        btn(t('hub.build'), () => {
          const r = upgradeBusiness(state, def.id, data);
          if (!r.ok) return refuse(failText(r.reason));
          buyFx();
          toast(t('toast.built', { name: def.name }));
          game.changed();
          shell.closeSheet();
          ui.refresh();
          ui.celebrate(def.id);
        }, { kind: 'primary', sub: formatMoney(cost), disabled: !afford, reason: t('toast.noMoney') }),
      ),
    );
  }
  if (options.length === 0) {
    const era = currentEraNumber(state, data);
    const next = data.businesses.businesses.filter((b) => b.era === era + 1 && !state.businesses[b.id]);
    if (next.length) body.append(h('div', 'note', t('hub.allBuilt')));
    for (const def of next) {
      body.append(h('div', 'row locked',
        h('div', 'row-main', h('div', 'row-title', def.name),
          h('div', 'row-sub', `${t('hub.income')} ${t('hub.incomeShort', { amount: formatRate(businessIncome(def, 1, 0, data)) })}`)),
        btn(t('hub.lockedBiz'), () => undefined, { sub: t('hub.unlockEra', { era: def.era }), disabled: true, reason: t('hub.unlockEra', { era: def.era }) })));
    }
  }
  if (options.length === 0) {
    const era = currentEraNumber(state, data);
    const next = data.businesses.businesses.filter((b) => b.era === era + 1 && !state.businesses[b.id]);
    if (next.length) body.append(h('div', 'note', t('hub.allBuilt')));
    for (const def of next) {
      body.append(h('div', 'row locked',
        h('div', 'row-main', h('div', 'row-title', def.name),
          h('div', 'row-sub', `${t('hub.income')} ${t('hub.incomeShort', { amount: formatRate(businessIncome(def, 1, 0, data)) })}`)),
        btn(t('hub.lockedBiz'), () => undefined, { sub: t('hub.unlockEra', { era: def.era }), disabled: true, reason: t('hub.unlockEra', { era: def.era }) })));
    }
  }
  shell.openSheet(body);
}
