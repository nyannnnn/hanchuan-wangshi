// 阵型 (S18): place the squad on 3 front and 2 back slots (tap a card, then a slot to swap), see the active synergies.
import {
  activeSynergies, assign, formationOrder, getFormation, roleWeight, setFormation, slotRow, squadMembers, squadPower, swapSlots,
} from '../../systems';
import type { BrotherState, FormationSlots } from '../../types';
import type { Ui } from '../context';
import { btn, h, refuse, failText } from '../dom';
import { t } from '../i18n';
import { brotherName } from '../names';
import { roleName } from '../names';
import { brotherPortrait, iconImg } from '../portraits';
import { playSfx } from '../sound';

type Pick = { kind: 'slot'; i: number } | { kind: 'bench'; id: string } | null;

/** Opens the formation sheet. `onClose` runs when it closes (the roster behind it refreshes). */
export function openFormation(ui: Ui, onClose?: () => void): void {
  const { game, shell } = ui;
  const { state, data } = game;
  let pick: Pick = null;
  let tip: string | null = null;
  let flash = -1;

  const commit = (slots: FormationSlots) => {
    setFormation(state, slots, data);
    game.changed();
  };

  const draw = () => {
    const slots = getFormation(state, data);
    const squad = squadMembers(state);
    const byId = new Map(state.brothers.map((b) => [b.id, b]));
    const members = slots.flatMap((id, i) => {
      const b = id ? byId.get(id) : undefined;
      return b ? [{ role: b.role, row: slotRow(i), roleWeight: roleWeight(b, data) }] : [];
    });
    const active = activeSynergies(members, data);

    const slotCard = (i: number): HTMLElement => {
      const b = slots[i] ? byId.get(slots[i] as string) : undefined;
      const on = pick?.kind === 'slot' && pick.i === i;
      const cls = `fm-slot tap ${slotRow(i)}${b ? '' : ' empty'}${on ? ' picked' : ''}${flash === i ? ' flash' : ''}`;
      const el = h('button', cls);
      el.type = 'button';
      if (b) {
        el.append(
          brotherPortrait(state, data, b, 'portrait fm-portrait'),
          h('div', 'fm-name', brotherName(state, b, data)),
          h('div', 'fm-meta', `${roleName(data, b.role, state)} ${t('hub.level', { n: b.level })}`),
        );
        if (roleWeight(b, data) > 1) el.append(h('span', 'fm-x2', '×2'));
      } else {
        el.append(h('div', 'fm-plus', '+'), h('div', 'fm-meta', t('formation.empty')));
      }
      el.addEventListener('click', () => onSlot(i));
      return el;
    };

    const benchBros = state.brothers.filter((b) => b.assignment.kind === 'idle');
    const bench = h('div', 'fm-bench');
    for (const b of benchBros) {
      const on = pick?.kind === 'bench' && pick.id === b.id;
      const c = h('button', `fm-bcard tap${on ? ' picked' : ''}`, brotherPortrait(state, data, b, 'portrait fm-bportrait'), h('div', 'fm-name', brotherName(state, b, data)), h('div', 'fm-meta', roleName(data, b.role, state)));
      c.type = 'button';
      c.addEventListener('click', () => { pick = on ? null : { kind: 'bench', id: b.id }; draw(); });
      bench.append(c);
    }

    const chips = h('div', 'fm-syn');
    for (const s of data.synergies.synergies) {
      const isOn = active.some((a) => a.id === s.id);
      const chip = h('button', `fm-chip tap${isOn ? ' on' : ''}${tip === s.id ? ' tip' : ''}`, iconImg(s.icon, 'icon-img sm'), h('span', 'fm-chip-name', s.name));
      chip.type = 'button';
      chip.addEventListener('click', () => { tip = tip === s.id ? null : s.id; draw(); });
      chips.append(chip);
    }
    const tipDef = data.synergies.synergies.find((s) => s.id === tip);

    const head = h('div', 'sheet-head', h('h2', 'sheet-title', t('formation.title')),
      h('div', 'fm-head-btns', btn(t('formation.auto'), () => { pick = null; commit([]); draw(); }), btn(t('common.close'), shell.closeSheet)));
    const body = h('div', 'sheet-body fm',
      head,
      h('div', 'note fm-help', t('formation.help')),
      h('div', 'fm-board',
        h('div', 'fm-lane back', h('div', 'fm-lane-label', t('formation.back', { mult: `×${data.battle.backRowDamageMultiplier}` })), slotCard(3), slotCard(4)),
        h('div', 'fm-lane front', h('div', 'fm-lane-label', t('formation.front')), slotCard(0), slotCard(1), slotCard(2)),
        h('div', 'fm-foe', t('formation.foe')),
      ),
      h('div', 'fm-synhead', h('span', 'block-title', `${t('formation.synergy')} ${active.length}/${data.synergies.synergies.length}`), h('span', 'fm-power', t('brothers.squadPower', { power: Math.round(squadPower(squad, data)) }))),
      h('div', `fm-tip${tipDef ? ' show' : ''}`, tipDef ? `${tipDef.name}：${tipDef.text}` : t('formation.tipHelp')),
      chips,
      benchBros.length ? h('div', 'block-title', t('formation.bench')) : null,
      benchBros.length ? bench : null,
    );
    shell.openSheet(body, onClose);
  };

  const onSlot = (i: number) => {
    const slots = getFormation(state, data);
    if (!pick) {
      if (slots[i]) { pick = { kind: 'slot', i }; playSfx('click'); draw(); }
      return;
    }
    if (pick.kind === 'slot') {
      if (pick.i !== i) { commit(swapSlots(slots, pick.i, i)); flash = i; playSfx('ready'); }
      pick = null;
      draw();
      setTimeout(() => { flash = -1; }, 400);
      return;
    }
    // a bench brother takes the slot; whoever stood there goes back to the bench
    const incoming = pick.id;
    const out = slots[i];
    if (out) assign(state, out, { kind: 'idle' }, data);
    const r = assign(state, incoming, { kind: 'squad' }, data);
    if (!r.ok) {
      if (out) assign(state, out, { kind: 'squad' }, data);
      refuse(failText(r.reason));
    } else {
      const next = [...slots];
      next[i] = incoming;
      commit(next);
      flash = i;
      playSfx('ready');
    }
    pick = null;
    draw();
    setTimeout(() => { flash = -1; }, 400);
  };

  draw();
}

/** Order of the squad as the formation sets it (for summaries). */
export function formationLine(ui: Ui): BrotherState[] {
  return formationOrder(ui.game.state, ui.game.data).map((o) => o.brother);
}
