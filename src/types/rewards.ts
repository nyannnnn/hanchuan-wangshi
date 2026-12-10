// Types for S20: extra 好烟 sources, the 夜市摊 stall and 突破 sources (data/rewards.json, GameState.rewards).
import type { DataNote } from './content';
import type { DailyGoalState, GoalMetric } from './gacha';

export interface WeeklyGoalDef {
  id: string;
  text: string;
  metric: GoalMetric;
  target: number;
  reward: number;
  icon: string;
}

export interface RewardsFile extends DataNote {
  /** 好烟 for logging in on day 1..7 of the streak (the last is the big one). */
  login: { rewards: number[] };
  weekly: { perWeek: number; goals: WeeklyGoalDef[] };
  /** 好烟 the first time a story chapter is completed. */
  chapterFirstClear: number;
  /** 好烟 the first time each business type is built. */
  businessFirstBuild: number;
  /** 好烟 the first time any 兄弟 reaches a level. */
  levelMilestones: { level: number; reward: number }[];
  /** 突破 items for the first clear of an era boss, keyed by the boss's era. */
  bossBreakthrough: Record<string, { item: string; count: number }>;
  stall: {
    /** 好烟 on sale per game day. */
    smokesPerDay: number;
    /** Price of the first one: at least minCash × era multiplier, and at least this many seconds of income. */
    minCash: number;
    priceIncomeSeconds: number;
    /** Each further 好烟 the same day costs this much more. */
    priceGrowth: number;
    /** 突破 items bought with 好烟: price and daily limit per item. */
    breakthrough: { smokes: number; growth: number; perDay: number };
    /** 兄弟信物 (kept when a pull duplicates a 兄弟 already at max stars) by rarity id, and how many make one 突破 item. */
    tokens: { byRarity: Record<string, number>; perBreakthrough: number };
  };
}

export interface LoginState {
  /** Game day of the last opening and which day of the 7-day cycle it is (1..7). */
  dayKey: string;
  streak: number;
  claimed: boolean;
}

/** GameState.rewards (save v8). */
export interface RewardsState {
  login: LoginState;
  weekly: { weekKey: string; goals: DailyGoalState[] };
  /** One-time grants already paid, e.g. "chapter:ch01", "build:ktv", "level:10", "boss:xyz". */
  paid: string[];
  stall: { dayKey: string; smokesBought: number; breakthroughBought: number };
}
