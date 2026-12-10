// Hub active play (task S14): tap-to-hustle, combo and rush, street walkers, daily brawls, night market.
// Pure logic on the state object (no DOM, no Pixi). Every number comes from data/hustle.json.
// All timers run on play time (stepGame), so none of this accrues offline and offline earnings never see it.
import { grantSmokes } from './smokes';
import type { Rng } from '../core/rng';
import type { GameState, GearItem, HustleState } from '../types';
import { dropRng, grantEraItem } from './gearItems';
import type { GameData } from './data';
import { incomeOf } from './businesses';
import { earn } from './economy';
import { currentEra, currentEraNumber } from './era';
import { addHeat } from './heat';
import { turfIncomePerSec } from './turf';

// --- helpers ---------------------------------------------------------------------------------

/** Local calendar day as YYYY-MM-DD: the brawl counter resets when this changes. */
export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Idle ¥/s with no hustle boost: every open business plus owned turf. */
export function baseIncomePerSec(state: GameState, now: number, data: GameData): number {
  let total = turfIncomePerSec(state, data);
  for (const id of Object.keys(state.businesses)) total += incomeOf(state, id, now, data);
  return total;
}

export const isNightMarket = (state: GameState): boolean => state.hustle.nightLeft > 0;
export const isRushing = (state: GameState): boolean => state.hustle.rushLeft > 0;
const inCrackdown = (state: GameState): boolean => state.heatState.crackdown;
const randIn = (rng: Rng, [lo, hi]: number[]): number => rng.range(lo, hi);

/** Extra ¥/s on top of idle income from a running rush and night market (added to income in stepGame; never offline). */
export function hustleExtraPerSec(state: GameState, now: number, data: GameData): number {
  const h = state.hustle;
  const d = data.hustle;
  let rush = 0;
  if (h.rushLeft > 0 && h.rushBusiness) rush = incomeOf(state, h.rushBusiness, now, data) * (d.tap.rushMultiplier - 1);
  let night = 0;
  if (h.nightLeft > 0) night = (baseIncomePerSec(state, now, data) + rush) * (d.nightMarket.incomeMultiplier - 1);
  return rush + night;
}

/** Reputation needed for the next rank (the top rank's threshold once the player is there). */
function nextRankFame(state: GameState, data: GameData): number {
  const ranks = data.resources.reputationRanks;
  return (ranks.find((r) => r.min > state.fame) ?? ranks[ranks.length - 1]).min;
}

/** Clears effects that must not survive a reload (an old rush or market, an offer on a street nobody is watching). */
export function resetTransient(state: GameState): void {
  const h = state.hustle;
  h.combo = 0;
  h.rushBusiness = null;
  h.rushLeft = 0;
  h.nightLeft = 0;
  h.brawlOffer = 0;
}

// --- tap to hustle -----------------------------------------------------------------------------

export interface TapResult {
  /** The tap did something (the business is open and owned). */
  ok: boolean;
  /** ¥ paid, after the tap bank's diminishing returns. */
  paid: number;
  /** 0..1: how much of the full tap value was paid (bank running dry lowers it). */
  efficiency: number;
  rushStarted: boolean;
  combo: number;
}

/**
 * Tapping an open business pays `paySeconds` of its income, limited by the tap bank: the bank holds
 * `bankCapSeconds` of TOTAL idle income and refills at `refillPerSec`, so however fast you tap, tap income
 * averages at most `refillPerSec` (18%) of idle income. Each tap also fills the combo meter; a full meter
 * starts a rush on that business (unless one is running or cooling down).
 */
export function tapBusiness(state: GameState, businessId: string, now: number, data: GameData): TapResult {
  const h = state.hustle;
  const d = data.hustle.tap;
  const own = incomeOf(state, businessId, now, data);
  if (own <= 0) return { ok: false, paid: 0, efficiency: 0, rushStarted: false, combo: h.combo };
  const total = baseIncomePerSec(state, now, data);
  const wanted = d.paySeconds * own;
  const costSec = total > 0 ? wanted / total : 0;
  const room = Math.max(0, d.bankCapSeconds - h.tapDebt);
  const efficiency = costSec <= 0 ? 1 : Math.min(1, room / costSec);
  const paid = wanted * efficiency;
  h.tapDebt += costSec * efficiency;
  if (paid > 0) earn(state, paid);
  h.sinceTap = 0;
  let rushStarted = false;
  if (h.rushLeft <= 0) {
    h.combo = Math.min(1, h.combo + d.comboPerTap * (isNightMarket(state) ? d.nightMarketComboFactor : 1));
    if (h.combo >= 1 && h.rushCooldown <= 0) {
      h.rushBusiness = businessId;
      h.rushLeft = d.rushSeconds;
      h.combo = 0;
      rushStarted = true;
    }
  }
  return { ok: true, paid, efficiency, rushStarted, combo: h.combo };
}

// --- street walkers ----------------------------------------------------------------------------

export type WalkerOutcomeKind = 'tip' | 'fame' | 'heatDown' | 'heatUp' | 'smokes' | 'item';
export interface WalkerOutcome { kind: WalkerOutcomeKind; amount: number; item?: GearItem }

function pickWeighted<T>(items: [T, number][], rng: Rng): T {
  const sum = items.reduce((s, [, w]) => s + w, 0);
  let r = rng.next() * sum;
  for (const [item, w] of items) {
    r -= w;
    if (r < 0) return item;
  }
  return items[items.length - 1][0];
}

export function pickWalkerKind(rng: Rng, data: GameData): string {
  return pickWeighted(data.hustle.walkers.kinds.map((k) => [k.id, k.weight] as [string, number]), rng);
}

/** Tapping a walker: rolls the kind's weighted outcome and applies it to the state. */
export function claimWalker(state: GameState, kindId: string, now: number, rng: Rng, data: GameData): WalkerOutcome {
  const w = data.hustle.walkers;
  const kind = w.kinds.find((k) => k.id === kindId) ?? w.kinds[0];
  const outcome = pickWeighted(Object.entries(kind.outcomes) as [WalkerOutcomeKind, number][], rng);
  let amount = 0;
  if (outcome === 'tip') {
    const secs = randIn(rng, w.tipIncomeSeconds);
    amount = Math.max(w.tipMinMoney * currentEra(state, data).costMultiplier, secs * baseIncomePerSec(state, now, data));
    earn(state, amount);
  } else if (outcome === 'fame') {
    amount = Math.max(w.fameMin, nextRankFame(state, data) * w.fameFractionOfNextRank);
    state.fame += amount;
  } else if (outcome === 'smokes') {
    amount = grantSmokes(state, w.smokes ?? 1, 'brawl');
  } else if (outcome === 'item') {
    const item = grantEraItem(state, data);
    return { kind: outcome, amount: 1, item };
  } else if (outcome === 'heatDown') {
    amount = Math.min(w.heatDown, state.heat);
    addHeat(state, -w.heatDown, data);
  } else {
    amount = w.heatUp;
    addHeat(state, w.heatUp, data);
  }
  return { kind: outcome, amount };
}

// --- daily street brawl --------------------------------------------------------------------------

/** Brawls still available today (the counter resets when the real calendar day changes). */
export function brawlsLeft(state: GameState, now: number, data: GameData): number {
  const h = state.hustle;
  const day = dayKey(now);
  if (h.brawlDay !== day) {
    h.brawlDay = day;
    h.brawlsToday = 0;
  }
  return Math.max(0, data.hustle.brawl.perDay - h.brawlsToday);
}

export interface Brawl {
  hp: number;
  maxHp: number;
  timeLeft: number;
  taps: number;
  result: 'active' | 'win' | 'lose';
}

/** Starts the offered brawl: spends one of today's attempts (a loss still counts). Null if none is left. */
export function startBrawl(state: GameState, now: number, rng: Rng, data: GameData): Brawl | null {
  if (brawlsLeft(state, now, data) <= 0) return null;
  const b = data.hustle.brawl;
  const h = state.hustle;
  h.brawlsToday += 1;
  h.brawlOffer = 0;
  h.brawlIn = randIn(rng, b.intervalSec);
  const hp = b.enemyHpByEra[Math.min(currentEraNumber(state, data), b.enemyHpByEra.length) - 1] ?? b.enemyHpByEra[0];
  return { hp, maxHp: hp, timeLeft: b.durationSec, taps: 0, result: 'active' };
}

/** One tap of the mini-fight. Returns the damage dealt (0 once the fight is over). */
export function brawlTap(brawl: Brawl, rng: Rng, data: GameData): { damage: number; crit: boolean } {
  if (brawl.result !== 'active') return { damage: 0, crit: false };
  const b = data.hustle.brawl;
  const crit = rng.chance(b.critChance);
  const damage = b.damagePerTap * (crit ? b.critFactor : 1);
  brawl.taps += 1;
  brawl.hp = Math.max(0, brawl.hp - damage);
  if (brawl.hp <= 0) brawl.result = 'win';
  return { damage, crit };
}

export function brawlTick(brawl: Brawl, dtSec: number): void {
  if (brawl.result !== 'active') return;
  brawl.timeLeft = Math.max(0, brawl.timeLeft - dtSec);
  if (brawl.timeLeft <= 0) brawl.result = 'lose';
}

/** Pays the reward of a won brawl (a few minutes of income + 名声). Losing pays nothing and costs nothing. */
export function finishBrawl(state: GameState, brawl: Brawl, now: number, data: GameData): { money: number; fame: number; smokes: number; item?: GearItem } | null {
  if (brawl.result !== 'win') return null;
  const b = data.hustle.brawl;
  const money = Math.max(b.rewardMinMoney * currentEra(state, data).costMultiplier, b.rewardIncomeSeconds * baseIncomePerSec(state, now, data));
  const fame = Math.max(b.rewardFameMin, nextRankFame(state, data) * b.rewardFameFractionOfNextRank);
  earn(state, money);
  state.fame += fame;
  addHeat(state, b.heatOnWin, data);
  const smokes = grantSmokes(state, b.rewardSmokes ?? 0, 'brawl');
  state.stats.brawlsWon = (state.stats.brawlsWon ?? 0) + 1;
  // S22: a won brawl sometimes drops gear (drop RNG, never the save's main RNG)
  const item = dropRng(state).chance(b.itemChance ?? 0) ? grantEraItem(state, data) : undefined;
  return { money, fame, smokes, item };
}

// --- night market ----------------------------------------------------------------------------

export function startNightMarket(state: GameState, data: GameData): void {
  state.hustle.nightLeft = data.hustle.nightMarket.durationSec;
  state.hustle.nightAcc = 0;
}

// --- per-step tick -------------------------------------------------------------------------------

export interface HustleEvents {
  /** A walker should cross the street (kind id). */
  walker?: string;
  /** A brawl offer appeared / expired unclaimed. */
  brawlOffer?: boolean;
  brawlOfferEnded?: boolean;
  nightStarted?: boolean;
  nightEnded?: boolean;
  rushEnded?: boolean;
}

/**
 * Advances every hustle timer by `dtSec` of play. Walkers and brawls only count while the hub is open and never
 * start during a crackdown; the night market keeps accruing but waits out a crackdown before it starts.
 */
export function tickHustle(state: GameState, dtSec: number, ctx: { now: number; hubOpen: boolean }, rng: Rng, data: GameData): HustleEvents {
  const h: HustleState = state.hustle;
  const d = data.hustle;
  const ev: HustleEvents = {};
  const owns = Object.keys(state.businesses).length > 0;

  h.tapDebt = Math.max(0, h.tapDebt - d.tap.refillPerSec * dtSec);
  h.sinceTap += dtSec;
  if (h.combo > 0 && h.sinceTap > d.tap.comboGraceSec) h.combo = Math.max(0, h.combo - d.tap.comboDecayPerSec * dtSec);

  if (h.rushLeft > 0) {
    h.rushLeft -= dtSec;
    if (h.rushLeft <= 0) {
      h.rushLeft = 0;
      h.rushBusiness = null;
      h.rushCooldown = d.tap.rushCooldownSec;
      ev.rushEnded = true;
    }
  } else h.rushCooldown = Math.max(0, h.rushCooldown - dtSec);

  if (h.nightLeft > 0) {
    h.nightLeft -= dtSec;
    if (h.nightLeft <= 0) {
      h.nightLeft = 0;
      ev.nightEnded = true;
    }
  } else if (owns) {
    h.nightAcc += dtSec;
    if (h.nightAcc >= d.nightMarket.everyPlaySec && !inCrackdown(state)) {
      startNightMarket(state, data);
      ev.nightStarted = true;
    }
  }

  if (!ctx.hubOpen) return ev;

  h.walkerIn -= dtSec;
  if (h.walkerIn <= 0) {
    h.walkerIn = randIn(rng, d.walkers.intervalSec);
    if (owns && !inCrackdown(state)) ev.walker = pickWalkerKind(rng, data);
  }

  if (h.brawlOffer > 0) {
    h.brawlOffer -= dtSec;
    if (h.brawlOffer <= 0 || inCrackdown(state)) {
      h.brawlOffer = 0;
      h.brawlIn = randIn(rng, d.brawl.intervalSec);
      ev.brawlOfferEnded = true;
    }
  } else if (brawlsLeft(state, ctx.now, data) > 0) {
    h.brawlIn -= dtSec;
    if (h.brawlIn <= 0) {
      if (owns && !inCrackdown(state)) {
        h.brawlOffer = d.brawl.offerSec;
        ev.brawlOffer = true;
      } else h.brawlIn = randIn(rng, d.brawl.intervalSec);
    }
  }
  return ev;
}
