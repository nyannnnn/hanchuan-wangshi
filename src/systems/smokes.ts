// 好烟: the currency of 递烟招人. Never bought with ¥ (or real money); earned from first clears of turf nodes,
// daily goals, achievements and, later, street brawls and customers. Pure state helpers, no DOM.
import type { GameState } from '../types';

/** Why 好烟 was granted. Free-form strings are allowed so later systems (street brawls, customers) can add reasons. */
export type SmokeReason = 'turf' | 'daily' | 'achievement' | 'brawl' | 'customer' | 'refund' | (string & {});

/**
 * Adds whole 好烟 to the save and books them under `reason` (state.gacha.earned). The lead hooks street brawls and
 * customers to this later: `grantSmokes(state, 3, 'brawl')`. Returns the amount actually granted (0 for n <= 0).
 */
export function grantSmokes(state: GameState, n: number, reason: SmokeReason): number {
  const amount = Math.floor(n);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  state.smokes += amount;
  state.gacha.earned[reason] = (state.gacha.earned[reason] ?? 0) + amount;
  return amount;
}

/** Spends 好烟 if the player has enough. */
export function spendSmokes(state: GameState, n: number): boolean {
  if (!(n >= 0) || state.smokes < n) return false;
  state.smokes -= n;
  state.gacha.spent += n;
  return true;
}
