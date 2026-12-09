// Role synergies (S18): data/synergies.json. Pure: counts the squad's roles and rewrites BattleUnits.
import type { BattleUnit } from '../battle/sim';
import type { BrotherState, Stats, SynergyCondition, SynergyDef } from '../types';
import type { GameData } from './data';

const STATS: (keyof Stats)[] = ['attack', 'vitality', 'agility', 'wisdom'];

/** How many heads a 兄弟 counts as for role synergies: gacha recruits at 稀有 or better count double. */
export function roleWeight(b: BrotherState, data: GameData): number {
  if (b.kind !== 'gacha' || !b.gacha) return 1;
  const order = data.gacha.rarities.map((r) => r.id);
  return order.indexOf(b.gacha.rarity) >= order.indexOf(data.synergies.doubleRarityFrom) ? 2 : 1;
}

type Member = Pick<BattleUnit, 'role' | 'row' | 'roleWeight'>;

function holds(c: SynergyCondition, members: Member[]): boolean {
  const w = (m: Member) => m.roleWeight ?? 1;
  switch (c.kind) {
    case 'roleCount':
      return members.filter((m) => m.role === c.role && (!c.row || m.row === c.row)).reduce((n, m) => n + w(m), 0) >= c.min;
    case 'pair':
      return members.some((m) => m.role === c.a.role && (!c.a.row || m.row === c.a.row))
        && members.some((m) => m.role === c.b.role && (!c.b.row || m.row === c.b.row));
    case 'distinct':
      return new Set(members.map((m) => m.role)).size >= c.min;
  }
}

/** Synergies the given allies (with their rows) trigger, in data order. */
export function activeSynergies(members: Member[], data: GameData): SynergyDef[] {
  return data.synergies.synergies.filter((s) => holds(s.cond, members));
}

/** Ids of the synergies for a set of units (used by the battle HUD and the node panel). */
export function activeSynergyIds(units: Member[], data: GameData): string[] {
  return activeSynergies(units, data).map((s) => s.id);
}

/** Returns copies of the allies with every active synergy applied. Never changes the inputs. */
export function applySynergies(units: BattleUnit[], data: GameData): BattleUnit[] {
  const active = activeSynergies(units, data);
  if (!active.length) return units;
  return units.map((u) => {
    let out: BattleUnit = u;
    for (const s of active) {
      const e = s.effect;
      if (e.target !== 'all' && e.target !== u.role) continue;
      if (e.kind === 'critBonus') out = { ...out, critBonus: (out.critBonus ?? 0) + e.value };
      else if (e.kind === 'startEnergy') out = { ...out, startEnergy: (out.startEnergy ?? 0) + e.value };
      else if (e.kind === 'startShield') out = { ...out, startShield: { share: Math.max(out.startShield?.share ?? 0, e.value), seconds: Math.max(out.startShield?.seconds ?? 0, e.seconds) } };
      else {
        const stats = { ...out.stats };
        for (const k of e.stat === 'all' ? STATS : [e.stat]) stats[k] *= 1 + e.value;
        out = { ...out, stats };
      }
    }
    return out;
  });
}
