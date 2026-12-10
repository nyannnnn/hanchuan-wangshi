// Offline progress for the real game: builds the OfflineRates that core/offline.ts needs.
import { Rng } from '../core/rng';
import { applyOffline, clampElapsed, type OfflineRates } from '../core/offline';
import type { GameState, OfflineSummary } from '../types';
import type { GameData } from './data';
import { incomeOf } from './businesses';
import { offlineCapSeconds } from './economy';
import { decayPerSec, refreshClosures } from './heat';
import { tickPatrons } from './patrons';
import { resolveCounterattacks, turfFamePerHour, turfIncomePerSec } from './turf';

/**
 * Average ¥ per second over the credited window. Businesses closed by a raid stay closed until their reopen
 * time; a crackdown keeps its closures for the whole window (it ends when heat falls, applied afterwards).
 */
export function offlineIncomePerSec(state: GameState, creditedSeconds: number, data: GameData): number {
  let total = turfIncomePerSec(state, data);
  if (creditedSeconds <= 0) return total;
  const start = state.clock.lastSeenAt;
  for (const id of Object.keys(state.businesses)) {
    const open = incomeOf(state, id, Number.POSITIVE_INFINITY, data); // income if open
    const h = state.heatState;
    if (h.crackdown && h.crackdownClosed.includes(id)) continue;
    const reopen = h.raidClosedUntil[id] ?? 0;
    const closedFor = Math.min(creditedSeconds, Math.max(0, (reopen - start) / 1000));
    total += open * (1 - closedFor / creditedSeconds);
  }
  return total;
}

export function makeOfflineRates(state: GameState, now: number, data: GameData): OfflineRates {
  const credited = clampElapsed(now - state.clock.lastSeenAt, offlineCapSeconds(data, state));
  return {
    incomePerSec: offlineIncomePerSec(state, credited, data),
    heatDecayPerSec: decayPerSec(state, data),
    counterattacks: (s, secs, rng) => resolveCounterattacks(s, secs / 3600, rng, data, true),
  };
}

/**
 * Everything that happens while the app is closed, in one call: income, heat decay, passive 名声, patron
 * timers, automatic counterattacks on guarded nodes, then reopening businesses and ending a crackdown.
 * Uses and advances the save's seeded RNG. Returns the "while you were away" summary.
 */
export function applyOfflineProgress(state: GameState, now: number, data: GameData): OfflineSummary {
  const rng = new Rng(state.rngState);
  const rates = makeOfflineRates(state, now, data);
  const summary = applyOffline(state, now, rates, rng, offlineCapSeconds(data, state));
  state.fame += (turfFamePerHour(state, data) * summary.creditedSeconds) / 3600;
  tickPatrons(state, now, data);
  refreshClosures(state, now, data);
  state.rngState = rng.state;
  if (summary.creditedSeconds >= 60 && summary.moneyEarned > 0) state.stats.offlineCollects = (state.stats.offlineCollects ?? 0) + 1; // daily goal "collect offline earnings"
  return summary;
}
