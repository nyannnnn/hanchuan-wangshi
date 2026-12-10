// Active play on the hub (task S14): data/hustle.json schema and the saved state.
import type { DataNote } from './content';

export interface WalkerKindDef {
  id: string;
  /** Relative chance of this walker appearing. */
  weight: number;
  /** Outcome id -> weight. Ids: tip, fame, heatDown, heatUp. */
  outcomes: Record<string, number>;
}

export interface HustleFile extends DataNote {
  tap: {
    /** Seconds of the tapped business's income one full-value tap pays. */
    paySeconds: number;
    /** Tap bank size in seconds of TOTAL income; taps spend it, it refills over play time. */
    bankCapSeconds: number;
    /** Bank refill, seconds of total income per second: the long-run cap on tap income (0.18 = 18% of idle income). */
    refillPerSec: number;
    comboPerTap: number;
    /** No decay while taps keep coming faster than this gap. */
    comboGraceSec: number;
    comboDecayPerSec: number;
    rushSeconds: number;
    rushMultiplier: number;
    /** Cooldown after a rush ends before the next can start. */
    rushCooldownSec: number;
    nightMarketComboFactor: number;
  };
  walkers: {
    /** Hub-open seconds between walkers [min, max]. */
    intervalSec: number[];
    crossSec: number;
    kinds: WalkerKindDef[];
    tipIncomeSeconds: number[];
    tipMinMoney: number;
    /** 好烟 from a walker whose outcome is "smokes". */
    smokes?: number;
    fameFractionOfNextRank: number;
    fameMin: number;
    heatDown: number;
    heatUp: number;
  };
  brawl: {
    perDay: number;
    intervalSec: number[];
    offerSec: number;
    durationSec: number;
    enemyHpByEra: number[];
    damagePerTap: number;
    critChance: number;
    critFactor: number;
    rewardIncomeSeconds: number;
    rewardMinMoney: number;
    rewardFameFractionOfNextRank: number;
    rewardFameMin: number;
    /** 好烟 paid for a won brawl. */
    rewardSmokes?: number;
    /** Chance that a won brawl also drops a gear item. */
    itemChance?: number;
    heatOnWin: number;
  };
  nightMarket: { everyPlaySec: number; durationSec: number; incomeMultiplier: number };
}

/** Saved hustle state. All timers are seconds of play. */
export interface HustleState {
  /** Tap bank already spent, in seconds of total income (0 = full bank). */
  tapDebt: number;
  /** Combo meter, 0..1. */
  combo: number;
  /** Seconds since the last tap. */
  sinceTap: number;
  rushBusiness: string | null;
  rushLeft: number;
  /** Seconds until another rush may start. */
  rushCooldown: number;
  /** Hub-open seconds until the next street walker. */
  walkerIn: number;
  /** Hub-open seconds until the next brawl offer. */
  brawlIn: number;
  /** Seconds the current brawl offer stays on screen (0 = none). */
  brawlOffer: number;
  /** Real calendar day (local, YYYY-MM-DD) the brawl counter belongs to. */
  brawlDay: string;
  brawlsToday: number;
  /** Local day of the rewarded-sweep counter, and rewarded sweeps used that day. */
  sweepDay?: string;
  sweepsToday?: number;
  /** Play seconds accrued towards the next night market. */
  nightAcc: number;
  nightLeft: number;
}
