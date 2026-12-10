// Save state types.
import type { HustleState } from './hustle';
import type { StoryState } from './story';
import type { DailyState, GachaBrotherInfo, GachaState } from './gacha';
import type { GearItem, GearState } from './gear';
import type { RewardsState } from './rewards';

// ---------------------------------------------------------------------------
// Save state (task S2). Systems (S3+) read and write this object; add fields via a save migration.
// ---------------------------------------------------------------------------

export type BrotherAssignment =
  | { kind: 'idle' }
  | { kind: 'squad' }
  | { kind: 'manager'; businessId: string }
  | { kind: 'guard'; nodeId: string }
  /** S20 jobs: 打手's protection collection at a turf node, 参谋's planning desk, 快刀's errands. */
  | { kind: 'collector'; nodeId: string }
  | { kind: 'planner' }
  | { kind: 'runner' }
  /** Away on a patron's timed favor. */
  | { kind: 'favor'; patronId: string };

/** The four stats (武力, 体魄, 身法, 智谋). */
export interface Stats {
  attack: number;
  vitality: number;
  agility: number;
  wisdom: number;
}

export interface BrotherState {
  /** Data id (story 兄弟 use their char_xx id; 小弟 get generated ids). */
  id: string;
  /** 'story' (joined through a chapter), 'recruit' (generic 小弟 bought with ¥) or 'gacha' (递烟招人, paid in 好烟). */
  kind: 'story' | 'recruit' | 'gacha';
  /** Set when kind is 'gacha'. */
  gacha?: GachaBrotherInfo;
  /** Role id from roles.json. */
  role: string;
  /** Level-1 stats; current stats come from systems/brothers.ts. */
  baseStats: Stats;
  /** Levels at which a 突破 has been done (10, 20). */
  breakthroughs: number[];
  level: number;
  /** 义气, 0-100. */
  loyalty: number;
  assignment: BrotherAssignment;
  /** Worn gear by slot (S17: items are stored whole). */
  gear: { weapon?: GearItem; clothes?: GearItem; accessory?: GearItem };
  /** 外号 of a plain recruit (S17). Story 兄弟 and gacha recruits have their own names. */
  nick?: string;
  /** S20: chosen 绝技 (skill id); absent = the role's first. Unlocks come from systems/ults.ts. */
  ult?: string;
  /** S20: look seed for the character variety (absent = derived from the id). */
  look?: number;
}

export interface BusinessState {
  level: number;
}

export interface TurfNodeState {
  owned: boolean;
  cleared: boolean;
}

export interface PatronState {
  /** 人情 balance. */
  favor: number;
  /** Epoch ms at which the running favor timer ends, if any. */
  timerEndsAt?: number;
  /** Request being carried out (timed favor), if any. */
  activeRequest?: string;
}

export interface HeatState {
  /** A crackdown is on until heat falls below the end threshold. */
  crackdown: boolean;
  /** Businesses closed by the current crackdown. */
  crackdownClosed: string[];
  /** Businesses closed by a raid: id -> epoch ms when they reopen. */
  raidClosedUntil: Record<string, number>;
}

export interface Settings {
  musicVolume: number; // 0-1
  sfxVolume: number; // 0-1
  textSpeed: number; // 1 = normal
  autoUltimate: boolean;
  /** 特效 quality (S13). Missing in older saves = 'high'. */
  fxQuality?: 'high' | 'low';
}

export interface GameState {
  /** Schema version of this object; see SAVE_VERSION in src/core/save.ts. */
  version: number;
  player: { name: string; look: number };
  /** 钱 (¥). */
  money: number;
  /** 名声 points. */
  fame: number;
  /** 热度, 0-100. */
  heat: number;
  businesses: Record<string, BusinessState>;
  brothers: BrotherState[];
  turf: Record<string, TurfNodeState>;
  patrons: Record<string, PatronState>;
  /** Story flags and choices. */
  flags: Record<string, string | number | boolean>;
  /** Completed chapter ids. */
  chapters: string[];
  /** Chapter in progress and which lines were read (task S8). */
  story: StoryState;
  settings: Settings;
  /** Current seeded-RNG state (mulberry32), so saves are reproducible. */
  rngState: number;
  clock: {
    /** Epoch ms of the last tick or save; the offline window starts here. */
    lastSeenAt: number;
    /** Seconds of active play. */
    playSeconds: number;
  };
  stats: {
    totalMoneyEarned: number; battlesWon: number; recruited: number;
    /** Business builds/upgrades, 兄弟 level-ups, nodes taken and offline collections (daily goals, achievements). */
    upgrades: number; levelUps: number; nodesTaken: number; offlineCollects: number;
    /** S20 weekly-goal counters. */
    sweeps?: number; brawlsWon?: number;
  };
  /** 好烟: handed out to win people over. Never bought with ¥. */
  smokes: number;
  gacha: GachaState;
  daily: DailyState;
  /** Achievement ids already claimed. */
  achievements: { claimed: string[] };
  /** Inventory of stackable items: breakthrough items "breakthrough_<level>" -> count. */
  items: Record<string, number>;
  /** Dropped gear: the bag and the drop RNG counter (S17). */
  gear: GearState;
  heatState: HeatState;
  /** Owned nodes whose counterattack is waiting for a defense battle. */
  pendingDefense: string[];
  /** Random events: ids waiting for a choice, and when the next one may appear (play seconds). */
  events: { active: string[]; nextAtPlaySec: number };
  /** Squad formation (S18): 5 slots, 0-2 front, 3-4 back, 兄弟 ids or null. Read it through systems/formation.ts. */
  formation: (string | null)[];
  /** Hub active play (task S14): tap bank, combo, rush, street walkers, daily brawls, night market. */
  hustle: HustleState;
  /** S20: login streak, weekly goals, one-time grants and the 夜市摊 stall. */
  rewards: RewardsState;
}

/** What the "while you were away" modal shows. */
export interface OfflineSummary {
  /** Real time passed, ms (can be negative if the clock moved back). */
  rawElapsedMs: number;
  /** Seconds actually credited: clamped to 0..cap. */
  creditedSeconds: number;
  capped: boolean;
  moneyEarned: number;
  heatBefore: number;
  heatAfter: number;
  /** Results of automatic counterattacks on guarded nodes, as i18n-key strings or ids. */
  counterattacks: string[];
}
