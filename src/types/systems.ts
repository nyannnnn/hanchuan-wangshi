// Types for S3 systems data: data/systems.json, patron schema, random events.

import type { DataNote } from './content';
import type { Stats } from './state';

// --- S3 systems data -------------------------------------------------------

export interface SystemsFile extends DataNote {
  stats: { growthPerLevel: number; gearSlotStats: Record<string, string[]> };
  recruit: {
    baseCost: number;
    /** S20: stat quality of a cash-hired 小弟 relative to its roll, and the level they stop at (no 突破). */
    statMult: number;
    levelCap: number;
    /** S20: each 小弟 already hired with cash multiplies the next price by this. */
    costGrowth: number;
    /** Reputation rank id -> [min, max] stat-roll quality. */
    rankQuality: Record<string, number[]>;
    /** Role id -> lowest reputation rank id that can recruit it. */
    roleMinRank: Record<string, string>;
    roleStatWeights: Record<string, Stats>;
  };
  loyalty: { moneyPerPoint: number; battleWinGain: number; slackLossPerBattleLoss: number };
  turf: {
    rewardMoneyBase: number;
    rewardFameBase: number;
    incomePerSecBase: number;
    famePerHourBase: number;
    sweepRewardFactor: number;
    /** Rewarded sweeps per local day; each pays sweepIncomeSeconds of income (at least sweepMinFirstClearShare of the first-clear reward). */
    sweepsPerDay?: number;
    sweepIncomeSeconds?: number;
    sweepMinFirstClearShare?: number;
    heatPerNodeTaken: number;
    heatPerBattle: number;
    counterattack: { chancePerHourPerNode: number; powerFactor: number; maxTrialsPerNode: number };
  };
  heat: { crackdownCloseShare: number; maxRaidTrialsPerCall: number };
  patrons: { favorBonusPerJunShi: number; maxFavorBonus: number; maxDiscount: number };
  events: { minIntervalSec: number; maxIntervalSec: number; maxActive: number };
}

// --- Patrons (entries live in data/story/patrons.json, schema here) --------

export interface PatronBenefit {
  /** One of patrons.json benefitKinds. */
  kind: 'heat_reduction_rate' | 'discount' | 'unlock_contract' | 'unlock_business' | 'raid_warning';
  /** heat_reduction_rate: extra heat lost per hour. discount: fraction off costs (0.1 = 10%). Unused for unlocks. */
  value?: number;
  /** Contract or business id for the unlock kinds. */
  target?: string;
  /** 人情 needed for the benefit to be active (default 0). */
  minFavor?: number;
}

export interface PatronRequest {
  id: string;
  /** One of patrons.json favorActions. */
  action: 'timed_favor' | 'pay' | 'fight';
  favorGain: number;
  /** timed_favor: how many 兄弟 go and for how many hours. */
  brothers?: number;
  hours?: number;
  /** pay: base amount, multiplied by the era cost multiplier. */
  cost?: number;
  /** fight: turf node id whose win completes the request. */
  nodeId?: string;
}

export interface PatronDef {
  id: string;
  name: string;
  /** Era from which the patron is available. */
  minEra: number;
  benefits: PatronBenefit[];
  requests: PatronRequest[];
}

// --- Random events (data/events.json) --------------------------------------

export interface EventEffect {
  kind: 'money' | 'heat' | 'fame' | 'loyalty';
  /** Signed. money is multiplied by the era cost multiplier. */
  amount: number;
  /** loyalty only: 'random_brother' (default) or 'all_brothers'. */
  target?: 'random_brother' | 'all_brothers';
  /** Probability this effect applies (default 1). */
  chance?: number;
}

export interface EventChoice {
  id: string;
  /** Chinese button text. */
  text: string;
  effects: EventEffect[];
}

export interface RandomEventDef {
  id: string;
  title: string;
  /** Chinese copy shown in the event card. */
  text: string;
  minEra: number;
  /** Relative pick weight. */
  weight: number;
  /** Needs at least one built business / that specific business / one 兄弟 / at least this much heat. */
  requires?: { business?: boolean; businessId?: string; brother?: boolean; minHeat?: number };
  /** 1–2 choices. */
  choices: EventChoice[];
}

export interface EventsFile extends DataNote {
  events: RandomEventDef[];
}
