// Gear UI: item cards, the bag (sort, filter, compare, equip, salvage) and the drop popup. Logic lives in systems/gearItems.ts.
import type { BrotherState, GearItem } from '../types';
import {
  brotherPower, effectText, equipItem, findBrother, gearTierDef, itemIcon, itemName, itemSet, salvageItems, salvageValue,
  setProgress, sortedBag, unequipItem, type GameData, type GearSort,
} from '../systems';
import { formatMoney } from '../systems/format';
import type { Ui } from './context';
import { btn, buyFx, h, toast } from './dom';
import { t } from './i18n';
import { iconImg } from './portraits';
import { sheetHeader } from './shell';

/** Icon in a tier-coloured frame. */
export function itemIconEl(data: GameData, item: GearItem, cls = 'gi-icon'): HTMLElement {
  const frame = h('span', `${cls} tier-${item.tier}`, iconImg(itemIcon(data, item)));
  frame.style.setProperty('--tc', gearTierDef(data, item.tier).color);
  return frame;
}

export function itemTitle(data: GameData, item: GearItem): string {
  return t('gearName.full', { tier: gearTierDef(data, item.tier).name, name: itemName(data, item) });
}

/** Lines under an item: slot multiplier, affixes, set name. */
export function itemLines(data: GameData, item: GearItem): HTMLElement[] {
  const lines = [h('div', 'gi-line base', t('char.mult', { n: String(Math.round(item.mult * 100) / 100) }))];
  for (const a of item.affixes) lines.push(h('div', 'gi-line affix', effectText(data, a)));
  const set = itemSet(data, item);
  if (set) lines.push(h('div', 'gi-line set', set.name));
  return lines;
}

/** Power gain of wearing `item` instead of what is in its slot (negative = worse). */
export function powerDelta(b: BrotherState, item: GearItem, data: GameData): number {
  const before = brotherPower(b, data);
  return brotherPower({ ...b, gear: { ...b.gear, [item.slot]: item } }, data) - before;
}

/** A set summary block for a brother: pieces worn and the bonuses that are on. */
export function setBlock(data: GameData, b: BrotherState): HTMLElement | null {
  const prog = setProgress(b, data);
  if (!prog.length) return null;
  const wrap = h('div', 'cv-sets');
  for (const p of prog) {
    const box = h('div', 'cv-set');
    box.append(h('div', 'cv-set-name', t('char.setPieces', { name: p.set.name, n: p.count, max: p.set.pieces.length })));
    for (const bonus of p.set.bonuses) {
      const on = p.count >= bonus.pieces;
      box.append(h('div', `cv-set-bonus${on ? ' on' : ''}`, t('char.setBonus', { n: bonus.pieces, text: bonus.effects.map((e) => effectText(data, e)).join('，') })));
    }
    wrap.append(box);
  }
  return wrap;
}

interface BagOpts {
  /** Brother the compare and equip buttons act on. */
  brotherId?: string;
  slot?: string | null;
  onChange?: () => void;
}

let sortKey: GearSort = 'tier';

/** The bag sheet. With a brother, each item shows the power change and an equip button. */
export function openBag(ui: Ui, o: BagOpts = {}): void {
  const { game, shell } = ui;
  const { state, data } = game;
  let filter: string | null = o.slot ?? null;
  const draw = () => {
    const b = o.brotherId ? findBrother(state, o.brotherId) : undefined;
    const body = h('div', 'sheet-body bag', sheetHeader(`${t('char.bagTitle')} ${t('char.bagCount', { n: state.gear.bag.length, max: data.gear.bagMax })}`, shell.closeSheet));
    const chips = h('div', 'chips');
    for (const slot of [null, ...data.gear.slots]) {
      chips.append(btn(slot ? t(`brothers.slots.${slot}`) : t('char.filterAll'), () => { filter = slot; draw(); }, { kind: filter === slot ? 'primary' : 'plain' }));
    }
    const sorts = h('div', 'chips');
    for (const [k, key] of [['tier', 'char.sortTier'], ['mult', 'char.sortMult'], ['slot', 'char.sortSlot'], ['new', 'char.sortNew']] as const) {
      sorts.append(btn(t(key), () => { sortKey = k; draw(); }, { kind: sortKey === k ? 'primary' : 'plain' }));
    }
    body.append(chips, sorts);
    const list = sortedBag(state.gear.bag, sortKey, filter, data);
    const scroll = h('div', 'bag-list');
    if (!list.length) scroll.append(h('div', 'empty', t('char.noItems')));
    for (const it of list) {
      const delta = b ? powerDelta(b, it, data) : 0;
      const sv = salvageValue(state, it, data);
      const row = h('div', 'gi-row');
      row.append(
        itemIconEl(data, it),
        h('div', 'gi-main', h('div', 'gi-name', itemTitle(data, it)), ...itemLines(data, it),
          b ? h('div', `gi-delta ${delta > 0.5 ? 'up' : delta < -0.5 ? 'down' : ''}`, delta > 0.5 ? t('char.better', { n: Math.round(delta) }) : delta < -0.5 ? t('char.worse', { n: Math.round(-delta) }) : t('char.same')) : null),
        h('div', 'gi-actions',
          b ? btn(t('char.equip'), () => {
            const r = equipItem(state, b.id, it.uid, data);
            if (!r.ok) return;
            buyFx();
            toast(t('char.equipped', { name: itemName(data, it) }));
            game.changed();
            o.onChange?.();
            draw();
          }, { kind: 'primary' }) : null,
          btn(t('char.salvage'), () => {
            const r = salvageItems(state, [it.uid], data);
            toast(t('char.salvageGot', { n: r.count, money: formatMoney(r.money), smokes: r.smokes ? t('char.salvageSmokes', { n: r.smokes }) : '' }));
            game.changed();
            o.onChange?.();
            draw();
          }, { sub: formatMoney(sv.money) })),
      );
      scroll.append(row);
    }
    body.append(scroll);
    const extras = state.gear.bag.filter((i) => i.tier <= 2);
    body.append(h('div', 'btn-row',
      btn(t('char.salvageAll'), () => {
        const r = salvageItems(state, extras.map((i) => i.uid), data);
        buyFx('coin');
        toast(t('char.salvageGot', { n: r.count, money: formatMoney(r.money), smokes: r.smokes ? t('char.salvageSmokes', { n: r.smokes }) : '' }));
        game.changed();
        o.onChange?.();
        draw();
      }, { wide: true, disabled: extras.length === 0, reason: t('char.noItems'), sub: t('char.salvageSkip') })));
    shell.openSheet(body);
  };
  draw();
}

/** Takes a worn item off (sound, toast); returns whether it worked. */
export function takeOff(ui: Ui, brotherId: string, slot: string): boolean {
  const { game } = ui;
  const b = findBrother(game.state, brotherId);
  const it = b?.gear[slot as keyof BrotherState['gear']];
  if (!b || !it) return false;
  const r = unequipItem(game.state, brotherId, slot);
  if (!r.ok) return false;
  toast(t('char.unequipped', { name: itemName(game.data, it) }));
  game.changed();
  return true;
}

/** Cards of the items a battle dropped (inside the result popup). */
export function dropsStrip(data: GameData, items: GearItem[]): HTMLDivElement {
  const wrap = h('div', 'drop-strip');
  items.forEach((it, i) => {
    const card = h('div', `drop-card tier-${it.tier}`, itemIconEl(data, it), h('div', 'gi-main', h('div', 'gi-name', itemTitle(data, it)), ...itemLines(data, it).slice(1, 3)));
    card.style.setProperty('--tc', gearTierDef(data, it.tier).color);
    card.style.animationDelay = `${i * 140}ms`;
    wrap.append(card);
  });
  return wrap;
}
