// Turns a 兄弟 into the fighter's numbers (role, level, stats with gear, gun look) and pays the run's rewards. No DOM, no Pixi.
import type { BrawlData, BrawlPlayerSpec, BrotherState, GameState } from '../types';
import { brotherStats, maxHp } from '../systems/brothers';
import { earn } from '../systems/economy';
import { grantEraItem } from '../systems/gearItems';
import { lookForBrother } from '../systems/looks';
import { grantSmokes } from '../systems/smokes';
import type { GameData } from '../systems/data';
import type { GearItem } from '../types';

export function specFromBrother(b: BrotherState, data: GameData): BrawlPlayerSpec {
  const s = brotherStats(b, data);
  const look = lookForBrother(b, data);
  return {
    role: b.role, level: b.level, attack: s.attack, vitality: s.vitality, agility: s.agility, wisdom: s.wisdom,
    maxHp: maxHp(s, b.level, data), gun: !!look.weapon && look.weapon.startsWith('gun_'),
  };
}

export interface BrawlReward {
  money: number;
  smokes: number;
  item: GearItem | null;
  won: boolean;
}

/** What a run pays: a win gives money (about two minutes of income), a few 好烟 and one gear drop; a loss keeps half the money and 好烟. */
export function payBrawl(state: GameState, data: GameData, brawl: BrawlData, won: boolean, incomePerSec: number): BrawlReward {
  const rw = brawl.tune.reward;
  const money = Math.max(rw.minMoney, Math.round(incomePerSec * rw.winMoneySec));
  const share = won ? 1 : rw.loseShare;
  const out: BrawlReward = { money: Math.floor(money * share), smokes: Math.floor(rw.smokes * share), item: null, won };
  earn(state, out.money);
  if (out.smokes > 0) grantSmokes(state, out.smokes, 'brawl');
  if (won) out.item = grantEraItem(state, data);
  return out;
}
