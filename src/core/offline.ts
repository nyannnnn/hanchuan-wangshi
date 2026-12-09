// Offline progress: credit businesses/turf income and heat decay for the time away, clamped to 0..8 h.
import type { GameState, OfflineSummary } from '../types';
import type { Rng } from './rng';

export const OFFLINE_CAP_SECONDS = 8 * 3600;

/** Supplied by the systems layer (S3) so core never depends on game formulas. */
export interface OfflineRates {
  /** ¥ per second from all businesses and turf at 100%. */
  incomePerSec: number;
  /** Heat points lost per second (0 if none). */
  heatDecayPerSec: number;
  /** Optional: resolves automatic counterattacks on guarded nodes; returns result ids. May mutate state. */
  counterattacks?: (state: GameState, creditedSeconds: number, rng: Rng) => string[];
}

/** Seconds to credit for a gap of rawMs: never negative, never above the cap. */
export function clampElapsed(rawMs: number, capSeconds = OFFLINE_CAP_SECONDS): number {
  if (!Number.isFinite(rawMs) || rawMs <= 0) return 0;
  return Math.min(rawMs / 1000, capSeconds);
}

/**
 * Applies offline progress to `state` in place and returns the summary.
 * Moves clock.lastSeenAt to `now`, so a clock moved backwards cannot be farmed (the cap bounds a forward jump).
 */
export function applyOffline(
  state: GameState,
  now: number,
  rates: OfflineRates,
  rng: Rng,
  capSeconds = OFFLINE_CAP_SECONDS,
): OfflineSummary {
  const rawElapsedMs = now - state.clock.lastSeenAt;
  const creditedSeconds = clampElapsed(rawElapsedMs, capSeconds);
  const heatBefore = state.heat;

  const moneyEarned = Math.max(0, rates.incomePerSec) * creditedSeconds;
  state.money += moneyEarned;
  state.stats.totalMoneyEarned += moneyEarned;
  state.heat = Math.min(100, Math.max(0, state.heat - Math.max(0, rates.heatDecayPerSec) * creditedSeconds));
  const counterattacks = rates.counterattacks?.(state, creditedSeconds, rng) ?? [];

  state.clock.lastSeenAt = now;
  return {
    rawElapsedMs,
    creditedSeconds,
    capped: rawElapsedMs / 1000 > capSeconds,
    moneyEarned,
    heatBefore,
    heatAfter: state.heat,
    counterattacks,
  };
}
