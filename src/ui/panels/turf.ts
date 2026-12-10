// Turf node sheet (enemy power vs squad power, fight or sweep) and the battle result modal.
import { canSweep, enemyTraitsOf } from '../../battle';
import {
  canAttack, collectorBonus, enemyPowerAt, findNode, guardsOf, nodeIncomePerSec, nodeRewardFame, nodeRewardMoney, squadMembers,
  squadPower, sweepPay, sweepsLeft, districtEra, currentEraNumber,
} from '../../systems';
import { formatCnNumber, formatMoney } from '../../systems/format';
import type { BattleReport } from '../../types';
import { dropsStrip } from '../gearui';
import { launchBattle } from '../battleLauncher';
import type { Ui } from '../context';
import { jobBonusText } from '../pickers';
import { btn, h, toast } from '../dom';
import { t } from '../i18n';
import { brotherName, formatRate, nodeName } from '../names';
import { iconImg } from '../portraits';
import { sheetHeader } from '../shell';
import { playSfx } from '../sound';

function kv(k: string, v: string | HTMLElement, cls = ''): HTMLElement {
  return h('div', `kv ${cls}`, h('span', 'k', k), h('span', 'v', v));
}

const KIND_KEY: Record<string, string> = { street: 'turf.kindStreet', venue: 'turf.kindVenue', market: 'turf.kindMarket' };

export function openNodeSheet(ui: Ui, nodeId: string, onClose?: () => void): void {
  const { game, shell } = ui;
  const { state, data } = game;
  const node = findNode(data, nodeId);
  if (!node) return;
  const draw = () => {
    const owned = state.turf[nodeId]?.owned === true;
    const pending = state.pendingDefense.includes(nodeId);
    const attackable = canAttack(state, nodeId, data);
    const squad = squadMembers(state);
    const mine = squadPower(squad, data);
    const enemy = enemyPowerAt(node, data);
    const eraOpen = districtEra(data, node.district) <= currentEraNumber(state, data);
    const statusKey = pending ? 'turf.statusPending' : owned ? 'turf.statusOwned' : attackable.ok ? 'turf.statusOpen' : 'turf.statusLocked';
    const sweepOk = canSweep(state, nodeId, data);
    const left = sweepsLeft(state, game.now(), data);
    const pay = sweepPay(state, node, game.now(), data);
    const guards = guardsOf(state, nodeId);
    const collectors = state.brothers.filter((b) => b.assignment.kind === 'collector' && b.assignment.nodeId === nodeId);
    const canFight = (attackable.ok || pending) && squad.length > 0;
    const fightReason = squad.length === 0
      ? t('turf.emptySquad')
      : !eraOpen ? t('turf.eraClosed') : t('turf.need');

    const bar = h('div', 'powerbar');
    const total = Math.max(1, mine + enemy);
    const mineFill = h('div', 'pb-mine');
    mineFill.style.width = `${(mine / total) * 100}%`;
    bar.append(mineFill, h('div', 'pb-enemy'));

    const traits = enemyTraitsOf(node, data);
    const traitBox = h('div', 'traits');
    for (const tr of traits) {
      const def = data.enemies.traits.find((x) => x.id === tr.id);
      if (!def) continue;
      traitBox.append(h('div', 'trait', iconImg(def.icon, 'icon-img'), h('div', 'trait-main', h('div', 'trait-line', h('span', 'trait-name', `${def.name}${tr.count > 1 ? ` ${t('turf.traitCount', { n: tr.count })}` : ''}`), h('span', 'trait-text', def.text)), h('div', 'trait-hint', def.hint))));
    }

    const body = h('div', 'sheet-body',
      sheetHeader(`${node.name}${node.eraBoss ? ` · ${t('turf.boss')}` : ''}`, () => {
        shell.closeSheet();
      }),
      h('div', 'note', `${t(KIND_KEY[node.kind] ?? 'turf.kindStreet')} · ${t('turf.slots', { n: node.businessSlots })}`),
      kv(t('turf.status'), t(statusKey), pending ? 'danger' : owned ? 'good' : ''),
      kv(t('turf.enemyPower'), formatCnNumber(Math.round(enemy))),
      kv(t('turf.squadPower'), formatCnNumber(Math.round(mine))),
      bar,
      squad.length === 0 ? h('div', 'note danger', t('turf.emptySquad')) : null,
      traits.length ? h('div', 'block-title', t('turf.traits')) : null,
      traits.length ? traitBox : null,
      kv(owned ? t('turf.sweepReward') : t('turf.reward'),
        `${formatMoney(owned ? pay.money : nodeRewardMoney(node, data))} · ${t('turf.gainFame', { amount: formatCnNumber(Math.round(owned ? pay.fame : nodeRewardFame(node, data))) })}`),
      owned && !pending ? h('div', left > 0 ? 'note good' : 'note', left > 0
        ? t('turf.sweepsLeft', { n: left, max: data.systems.turf.sweepsPerDay ?? 0, m: Math.round((data.systems.turf.sweepIncomeSeconds ?? 0) / 60) })
        : t('turf.sweepsOut')) : null,
      owned ? kv(t('turf.income'), t('hub.incomeShort', { amount: formatRate(nodeIncomePerSec(node, data) * (1 + collectorBonus(state, nodeId, data))) })) : null,
      owned ? kv(t('turf.guards'), guards.length ? guards.map((g) => `${brotherName(state, g, data)} (${jobBonusText(g, 'guard', data)})`).join('、') : t('turf.noGuards')) : null,
      owned ? kv(t('jobs.name.collector'), collectors.length ? collectors.map((g) => `${brotherName(state, g, data)} (${jobBonusText(g, 'collector', data)})`).join('、') : t('jobs.noCollector')) : null,
      h('div', 'btn-row',
        btn(pending ? t('turf.defend') : t('turf.fight'), async () => {
          shell.closeSheet();
          const report = await launchBattle(ui.shell.root, game, { nodeId, mode: 'fight' });
          ui.refresh();
          showBattleResult(ui, report, { defense: pending });
        }, { kind: 'primary', wide: true, disabled: !canFight, reason: fightReason }),
        owned && !pending
          ? btn(t('turf.sweep'), async () => {
              shell.closeSheet();
              const report = await launchBattle(ui.shell.root, game, { nodeId, mode: 'sweep' });
              ui.refresh();
              showBattleResult(ui, report);
            }, { wide: true, disabled: !sweepOk.ok, reason: sweepOk.ok ? '' : sweepOk.reason === 'squad too weak' ? t('turf.tooWeakForSweep') : squad.length === 0 ? t('turf.emptySquad') : t('turf.sweepNotCleared') })
          : null,
      ),
    );
    shell.openSheet(body, onClose);
  };
  draw();
}

/** `defense`: the fight was a defense of a node under attack. Losing it plays the defeat sting. */
export function showBattleResult(ui: Ui, r: BattleReport, opts: { defense?: boolean } = {}): void {
  const { game, shell } = ui;
  playSfx(r.won ? 'win' : opts.defense ? 'defeat' : 'lose');
  if (r.won && r.money > 0) setTimeout(() => playSfx('coin'), 450); // the reward count-up comes after the sting
  const title = r.mode === 'sweep' ? (r.won ? t('turf.sweepWon') : t('turf.sweepLost')) : r.won ? t('turf.fightWon') : t('turf.fightLost');
  const gains = r.won && (r.money > 0 || r.fame > 0)
    ? [
        h('div', 'kv', h('span', 'k', t('resource.money')), h('span', 'v good', `+${formatMoney(r.money)}`)),
        h('div', 'kv', h('span', 'k', t('resource.reputation')), h('span', 'v good', `+${formatCnNumber(Math.round(r.fame))}`)),
      ]
    : [h('div', 'note', t('turf.none'))];
  if (r.won && r.drops?.length) gains.push(dropsStrip(game.data, r.drops));
  let close = () => {};
  const body = h('div', 'modal-body',
    h('h2', `modal-title ${r.won ? 'win' : 'lose'}`, title),
    h('div', 'note', nodeName(game.data, r.nodeId)),
    ...gains,
    btn(t('turf.continue'), () => {
      close();
      ui.refresh();
    }, { kind: 'primary', wide: true }),
  );
  close = shell.openModal(body);
  toast(title);
}
