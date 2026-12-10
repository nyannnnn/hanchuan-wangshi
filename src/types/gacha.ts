// Types for S16: 好烟 currency, 递烟招人 gacha, daily goals and achievements (data/gacha.json, goals.json, achievements.json).
import type { DataNote } from './content';

export interface RarityDef {
  id: string;
  name: string;
  /** Drop weight in percent (the four weights sum to 100). */
  rate: number;
  /** Multiplier on the rank-quality stat roll at pull time. */
  statMult: number;
  /** CSS colour of cards, flash and badges. */
  color: string;
  /** Pixel tint (0xRRGGBB) applied to the role's unit sheet in battle. */
  tint: number;
  /** 好烟 refunded when a pull duplicates a recruit already at max stars. */
  maxStarRefund: number;
  /** Icon id of the rarity badge (assets/manifest.json). */
  badge: string;
}

/**
 * A recruit's passive. `kind` picks the effect:
 *  - stat:        +pct of one stat (params.stat, params.pct)
 *  - crit:        +pct crit chance (folded into 身法 at 0.5 % per point; also speeds the gauge a little)
 *  - lifesteal:   heal pct of damage dealt (needs the battle wiring in docs/S16-battle-wiring.md)
 *  - firstStrike: starts the action gauge at params.gauge (0..1) (needs the battle wiring)
 *  - ultimate:    swaps the role 绝技 for a stronger variant skill id (params.skillId; needs the battle wiring)
 * `perStar` is added to the main number for each star above 1.
 */
export interface PassiveDef {
  id: string;
  name: string;
  /** i18n-free description with {v} for the current value. */
  text: string;
  kind: 'stat' | 'crit' | 'lifesteal' | 'firstStrike' | 'ultimate';
  params: { stat?: string; pct?: number; gauge?: number; skillId?: string };
  perStar?: number;
}

export interface RecruitDef {
  id: string;
  /** 东北 外号. */
  name: string;
  role: string;
  rarity: string;
  passive?: string;
  /** S21: a fixed signature 绝技 (skill id) for recruits whose passive is something else (rares). Legends use an 'ultimate' passive instead. */
  signature?: string;
  /** One line of street flavour; generic, never plot. */
  blurb: string;
}

export interface GachaFile extends DataNote {
  cost: { single: number; ten: number };
  /** The 10th pull of a 10-pull is at least this rarity. */
  tenPullMinRarity: string;
  pity: {
    /** The pull number (counting since the last 传说) that is a guaranteed 传说. */
    hard: number;
    /** From this pull number the 传说 rate climbs by `step` each pull. */
    softStart: number;
    softStep: number;
  };
  /** Stars: 1..maxStars; each duplicate adds one; each star above 1 adds this fraction of the base stats. */
  /** Scales every recruit's stat roll against an average hired 小弟 (free recruits must not skip the money wall). */
  qualityScale: number;
  maxStars: number;
  starStatBonus: number;
  /** 好烟 for the first clear of a turf node. */
  turfFirstClear: { node: number; boss: number };
  rarities: RarityDef[];
  passives: PassiveDef[];
  recruits: RecruitDef[];
}

export type GoalMetric = 'battlesWon' | 'upgrades' | 'levelUps' | 'nodesTaken' | 'offlineCollects' | 'pulls' | 'recruited' | 'sweeps' | 'brawlsWon';

export interface GoalDef {
  id: string;
  /** Text with {n} for the target. */
  text: string;
  metric: GoalMetric;
  target: number;
  reward: number;
  /** Also pays a gear item of at least this tier. */
  itemTier?: number;
  icon: string;
  /** Only offered when the player has at least this many owned turf nodes. */
  minNodes?: number;
  /** Only offered when the player has at least this many businesses. */
  minBusinesses?: number;
}

export interface GoalsFile extends DataNote {
  perDay: number;
  /** Local hour at which the day rolls over. */
  resetHour: number;
  goals: GoalDef[];
}

export type AchievementMetric =
  | 'totalMoneyEarned' | 'fame' | 'nodesOwned' | 'brothers' | 'pulls' | 'legends' | 'battlesWon' | 'stars';

export interface AchievementDef {
  id: string;
  name: string;
  text: string;
  metric: AchievementMetric;
  target: number;
  reward: number;
  icon: string;
}

export interface AchievementsFile extends DataNote {
  achievements: AchievementDef[];
}

export interface CreditEntry {
  name: string;
  author: string;
  license: string;
  source: string;
  use: string;
  /** Asset ids this entry covers. */
  assets?: string[];
  licenseUrl?: string;
  /** What was done to the original (CC BY asks for a note of changes). */
  changes?: string;
}

export interface CreditsFile extends DataNote {
  assets: CreditEntry[];
}

// --- save state ---------------------------------------------------------------------------------------------

export interface GachaState {
  /** Total pulls ever. */
  pulls: number;
  /** Pulls since the last 传说 (the pity counter). */
  pityLegend: number;
  /** 传说 pulled so far. */
  legends: number;
  /** 好烟 earned by reason, and total spent. */
  earned: Record<string, number>;
  spent: number;
}

export interface DailyGoalState {
  id: string;
  /** Value of the goal's metric when the goal was drawn; progress = metric - baseline. */
  baseline: number;
  target: number;
  reward: number;
  claimed: boolean;
}

export interface DailyState {
  /** Local date (YYYY-MM-DD) of the day this set belongs to; the day starts at the reset hour. */
  dayKey: string;
  goals: DailyGoalState[];
}

/** Recruit info carried by a 兄弟 of kind 'gacha'. */
export interface GachaBrotherInfo {
  recruitId: string;
  rarity: string;
  stars: number;
}
