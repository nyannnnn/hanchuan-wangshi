// Builds BattleUnits: allies from 兄弟, enemies from a turf node (power matches PLAN's node formula).
import type { BrotherState, Stats, TurfNodeDef } from '../types';
import type { GameData } from '../systems/data';
import { brotherStats, unitPower } from '../systems/brothers';
import { enemyPowerAt } from '../systems/turf';
import { gachaUnitMods } from '../systems/gacha';
import { gearUnitMods } from '../systems/gearItems';
import { paletteIdFor } from '../systems/palettes';
import { lookForBrother, lookForEnemy } from '../systems/looks';
import { placeSquad, slotInRow, slotRow } from '../systems/formation';
import { applySynergies, roleWeight } from '../systems/synergies';
import { ultimateOf } from '../systems/ults';
import type { BattleUnit, Row } from './sim';

/** Front roles take the 3 front slots, back roles the back slots (2 for allies, 3 for up to 6 enemies), the rest fill what is free. */
export function placeRows<T extends { role: string }>(units: T[], data: GameData, maxSlots: number = data.battle.squadMax): (T & { row: Row; slot: number })[] {
  const pref = (role: string) => data.roles.roles.find((r) => r.id === role)?.preferredRow ?? 'any';
  const cap = { front: data.battle.formation.front, back: maxSlots - data.battle.formation.front };
  const front: T[] = [];
  const back: T[] = [];
  const rest: T[] = [];
  for (const u of units) {
    const p = pref(u.role);
    if (p === 'front' && front.length < cap.front) front.push(u);
    else if (p === 'back' && back.length < cap.back) back.push(u);
    else rest.push(u);
  }
  for (const u of rest) (front.length < cap.front ? front : back).push(u);
  return [
    ...front.map((u, slot) => ({ ...u, row: 'front' as Row, slot })),
    ...back.map((u, slot) => ({ ...u, row: 'back' as Row, slot })),
  ];
}

export function unitFromBrother(b: BrotherState, data: GameData): Omit<BattleUnit, 'row' | 'slot'> {
  const gm = gearUnitMods(b, data);
  const gacha = gachaUnitMods(b, data);
  const look = lookForBrother(b, data);
  const palette = look.palette !== 'base' ? look.palette : paletteIdFor(b, data);
  return {
    id: b.id, name: b.id, side: 'ally', role: b.role, level: b.level, stats: brotherStats(b, data), ...gacha,
    // S17: gear affixes add to the gacha passives (lifesteal and gauge stack, capped at 1 for the gauge)
    ...(gm.lifesteal ? { lifesteal: (gacha.lifesteal ?? 0) + gm.lifesteal } : {}),
    ...(gm.firstStrikeGauge ? { firstStrikeGauge: Math.min(1, (gacha.firstStrikeGauge ?? 0) + gm.firstStrikeGauge) } : {}),
    ...(gm.energyGain ? { energyGain: gm.energyGain } : {}),
    ultimateId: ultimateOf(b, data), // S20: the chosen (or signature) 绝技
    ...(palette !== 'base' ? { palette } : {}),
    look,
    ...(roleWeight(b, data) > 1 ? { roleWeight: roleWeight(b, data) } : {}),
  };
}

/**
 * Allies from the squad (at most squadMax). `slots` is the saved formation (state.formation); without it the default is
 * used: front roles centre-first in the front, back roles behind. Role synergies are applied. Units come out front row first, each row in squad order.
 */
export function buildAllies(squad: BrotherState[], data: GameData, slots?: readonly (string | null)[]): BattleUnit[] {
  const members = squad.slice(0, data.battle.squadMax);
  const seats = placeSquad(members, slots, data.roles);
  const units: BattleUnit[] = [];
  members.forEach((b) => {
    const i = seats.indexOf(b.id);
    if (i >= 0) units.push({ ...unitFromBrother(b, data), row: slotRow(i), slot: slotInRow(i) });
  });
  // front row first; inside a row, fixed-row roles before flexible ones, then squad order: the acting order of the old auto-placement
  const flex = (u: BattleUnit) => ((data.roles.roles.find((r) => r.id === u.role)?.preferredRow ?? 'any') === 'any' ? 1 : 0);
  const order = (row: Row) => units.filter((u) => u.row === row).sort((a, b) => flex(a) - flex(b));
  return applySynergies([...order('front'), ...order('back')], data);
}

/** Stats of one enemy so that its power equals `power` at `level` (stat weights from data/enemies.json). */
export function statsForPower(weights: Record<string, number>, level: number, power: number, data: GameData): Stats {
  const w = data.battle.power;
  const hpPer = data.battle.hp.perVitality;
  const k = w.attack * weights.attack + w.hp * hpPer * weights.vitality + w.agility * weights.agility + w.wisdom * weights.wisdom;
  const s = Math.max(1, (power - w.hp * data.battle.hp.perLevel * level) / k);
  return {
    attack: s * weights.attack, vitality: s * weights.vitality, agility: s * weights.agility, wisdom: s * weights.wisdom,
  };
}

const ENEMY_ORDER = ['dingmen', 'hunhun', 'dashou', 'hunhun', 'toumu', 'dashou'];

/**
 * Enemy squad for a node: total power = P0 × 1.08^k (×1.5 at an era boss). Generic nodes get
 * base + floor(k / nodesPerExtra) enemies (3 to 6) of the era's types; boss nodes get one boss carrying
 * bossShare of the power plus `adds` generic enemies. Deterministic: no RNG.
 */
export function buildEnemySquad(node: TurfNodeDef, data: GameData): BattleUnit[] {
  const era = data.turf.districts.find((d) => d.id === node.district)?.era ?? data.eras.eras.length;
  const types = data.enemies.enemyTypes.filter((t) => t.era === era);
  const typeFor = (i: number) => types.find((t) => t.id.endsWith(ENEMY_ORDER[(node.index + i) % ENEMY_ORDER.length])) ?? types[i % types.length];
  const total = enemyPowerAt(node, data);
  const level = node.index;
  const bc = data.battle.bossComposition;
  const specs: { type: (typeof types)[number]; power: number; boss: boolean }[] = [];
  if (node.eraBoss) {
    const addPower = (total * (1 - bc.bossShare)) / bc.adds;
    specs.push({ type: types.find((t) => t.id.endsWith('toumu')) ?? types[0], power: total * bc.bossShare, boss: true });
    for (let i = 0; i < bc.adds; i++) specs.push({ type: typeFor(i), power: addPower, boss: false });
  } else {
    const c = data.battle.enemyCount;
    const n = Math.min(c.max, data.battle.enemiesMax, c.base + Math.floor(node.index / c.nodesPerExtra));
    for (let i = 0; i < n; i++) specs.push({ type: typeFor(i), power: total / n, boss: false });
  }
  const units = specs.map((sp, i) => ({
    id: `e${i}`, name: sp.type.name, side: 'enemy' as const, role: sp.type.roleKit, level,
    stats: statsForPower(sp.type.statWeights, level, sp.power, data), boss: sp.boss,
    ...(!sp.boss && sp.type.traits?.length ? { traits: sp.type.traits } : {}), // an era boss fights without traits; its adds keep theirs
    // S20: each enemy wears its gang's dark colours with red accents, varied by type and slot (the boss keeps its own sheet)
    ...(sp.boss ? {} : (() => { const look = lookForEnemy(sp.type.id, sp.type.roleKit, i, data); return { look, palette: look.palette }; })()),
  }));
  return placeRows(units, data, data.battle.enemiesMax);
}

/** Total power of an enemy squad (equals the node's formula power up to rounding in stats). */
export function squadUnitPower(units: BattleUnit[], data: GameData): number {
  return units.reduce((s, u) => s + unitPower(u.stats, u.level, data), 0);
}

/** Traits of the enemies at a node with how many carry each (for the node panel), most common first. */
export function enemyTraitsOf(node: TurfNodeDef, data: GameData): { id: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const u of buildEnemySquad(node, data)) for (const id of u.traits ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count);
}
