// Shared TypeScript types for data files, save state and the asset manifest.

export type AssetType =
  | 'unit'
  | 'boss'
  | 'portrait_card'
  | 'portrait_story'
  | 'bg_story'
  | 'bg_battle'
  | 'building'
  | 'icon'
  | 'vfx'
  | 'ui_frame';

export type AssetStatus = 'placeholder' | 'generated' | 'cleaned' | 'final';

/** One entry of assets/manifest.json. Schema is documented in the manifest's "_schema" field. */
export interface AssetEntry {
  id: string;
  type: AssetType;
  /** Path relative to assets/, for example "units/unit_dingMen_a.png". */
  path: string;
  /** Size of ONE frame in px. */
  width: number;
  height: number;
  /** Number of frames laid out left to right in the PNG (1 = single image). */
  frames: number;
  status: AssetStatus;
  /** Key into the prompt table (story-character prompts live in the story bible, not here). */
  promptKey: string;
}

export interface AssetManifest {
  version: number;
  assets: AssetEntry[];
}

// ---------------------------------------------------------------------------
// Game data (data/*.json). Values come from docs/PLAN.md "Systems" and
// "Battle system". Fields marked "starting value" are tuned by the balance
// sim (H6). Ids are English, names are Chinese (UI text lives in i18n/zh.json).
// JSON imports widen string literals to `string`, so enum-like fields are
// typed as `string` and checked by tests/data.test.ts.
// ---------------------------------------------------------------------------

/** Optional free-text note at the top of a data file. Ignored by the game. */
export interface DataNote {
  _note?: string;
}

// --- Resources (Systems > Resources) ---------------------------------------

export interface ResourceDef {
  id: string; // 'money' | 'reputation' | 'heat' | 'loyalty' | 'favor'
  name: string;
  description: string;
  min: number;
  max: number | null; // null = no cap
  start: number;
}

export interface ReputationRank {
  id: string;
  name: string;
  /** Reputation needed to reach this rank (starting value). */
  min: number;
}

export interface ResourcesFile extends DataNote {
  resources: ResourceDef[];
  reputationRanks: ReputationRank[];
}

// --- Eras (Systems > What each era unlocks) --------------------------------

export interface EraDef {
  era: number; // 1, 2, 3
  name: string;
  /** Multiplier e in 兄弟 level-up cost = 50 × e × 1.15^L. */
  costMultiplier: number;
  /** Turf districts that open in this era (ids from turf.json). */
  districts: string[];
  /** Highest gear tier available in this era. */
  maxGearTier: number;
  /** Generic 小弟 recruiting is open. */
  recruiting: boolean;
  /** Patrons (靠山) are available. */
  patrons: boolean;
  /** Heat raids are active. */
  raids: boolean;
  /** Contracts are available. */
  contracts: boolean;
}

export interface ErasFile extends DataNote {
  eras: EraDef[];
}

// --- Businesses (Systems > Businesses) -------------------------------------

export interface BusinessDef {
  id: string;
  era: number;
  name: string;
  /** b in upgrade cost b × 1.12^L (starting value). */
  baseCost: number;
  /** r in income r × L × … (starting value, ¥ per second at level 1). */
  baseIncome: number;
}

export interface BusinessesFile extends DataNote {
  maxLevel: number;
  businesses: BusinessDef[];
}

// --- 兄弟: roles, stats, growth (Systems > 兄弟) ----------------------------

export interface StatDef {
  id: string; // 'attack' | 'vitality' | 'agility' | 'wisdom'
  name: string; // 武力 | 体魄 | 身法 | 智谋
  description: string;
}

export interface BreakthroughDef {
  /** Level at which the 兄弟 must break through to go past it. */
  level: number;
  name: string;
  /** Era in which this breakthrough becomes available. */
  unlockEra: number;
  /** What the breakthrough needs: 'story_or_boss_item'. */
  requires: string;
}

export interface RoleDef {
  id: string; // 'dingMen' | 'daShou' | 'shenShou' | 'junShi' | 'zhangFang'
  name: string;
  /** 'front' | 'back' | 'any' (where the role acts best in formation). */
  preferredRow: string;
  /** Id of the active skill in skills.json. */
  activeSkill: string;
  /** Id of the 绝技 in skills.json. */
  ultimate: string;
  /** Business bonus when this role manages a business: 'large' or 'small'. */
  managerBonus: string;
  description: string;
}

export interface RolesFile extends DataNote {
  stats: StatDef[];
  roles: RoleDef[];
  levelCap: number;
  breakthroughs: BreakthroughDef[];
  /** Gear slot ids, see gear.json. */
  gearSlots: string[];
}

// --- Skills and 绝技 (Battle system > Skills) ------------------------------

export interface SkillEffect {
  /** e.g. 'taunt_shield', 'block_allies', 'stun', 'dash', 'slow_gauge',
   * 'buff_attack_allies', 'skip_turn', 'buff_crit_allies', 'multi_hit'. */
  kind: string;
  /** Seconds (or 0 when not timed). */
  duration: number;
  /** Strength: percentage as fraction (0.3 = 30%), or shield share of HP. */
  value: number;
}

export interface SkillDef {
  id: string;
  name: string;
  kind: string; // 'active' | 'ultimate'
  role: string; // role id
  description: string;
  /** Seconds between casts (active only). 0 for 绝技. */
  cooldown: number;
  /** Damage multiplier m_skill per hit (0 when the skill does no damage). */
  mSkill: number;
  /** Number of hits. */
  hits: number;
  effect: SkillEffect;
}

export interface SkillsFile extends DataNote {
  skills: SkillDef[];
}

// --- Gear (Systems > 兄弟 > Gear slots) ------------------------------------

export interface GearTierDef {
  tier: number; // 1–4
  name: string;
  /** Multiplier applied to a gear item's base stats (starting value). */
  statMultiplier: number;
}

export interface GearFile extends DataNote {
  slots: string[]; // '武器' | '衣服' | '饰品' as ids: weapon, clothes, accessory
  tiers: GearTierDef[];
}

// --- Turf map (Systems > Turf map) -----------------------------------------

export interface DistrictDef {
  id: string;
  name: string;
  /** Map order; node k in turf.json counts across districts in this order. */
  order: number;
  era: number;
}

export interface TurfNodeDef {
  id: string;
  district: string; // district id
  name: string;
  kind: string; // 'street' | 'venue' | 'market'
  /** k in enemy power P0 × 1.08^k, counted across the whole map from 1. */
  index: number;
  /** Business slots this node opens. */
  businessSlots: number;
  /** Last node of its era: the era boss is fought here. */
  eraBoss: boolean;
}

export interface TurfFile extends DataNote {
  districts: DistrictDef[];
  nodes: TurfNodeDef[];
}

// --- Heat and raids (Systems > Heat and raids) -----------------------------

export interface HeatFile extends DataNote {
  min: number;
  max: number;
  raidThreshold: number;
  raidClosesHours: number;
  /** Chance per hour of a raid while heat ≥ raidThreshold (starting value). */
  raidChancePerHour: number;
  crackdownThreshold: number;
  /** A crackdown ends when heat falls below this value. */
  crackdownEndBelow: number;
  /** Heat lost per hour while the app is running or offline (starting value). */
  decayPerHour: number;
  /** Extra heat lost per hour for each turf guard (starting value). */
  decayPerGuardPerHour: number;
  /** Money per heat point paid to 打点, before the era multiplier. */
  bribeMoneyPerHeat: number;
}

// --- 义气 loyalty (Systems > 兄弟 > 义气 effects) --------------------------

export interface LoyaltyFile extends DataNote {
  min: number;
  max: number;
  startValue: number;
  highThreshold: number;
  highStatBonus: number;
  lowThreshold: number;
  lowOutputMultiplier: number;
  /** Chance per hour that a 兄弟 below lowThreshold leaves (starting value). */
  leaveChancePerHour: number;
}

// --- Enemies (Battle system > Enemies) -------------------------------------

export interface EnemyTypeDef {
  id: string;
  era: number;
  name: string;
  /** Role whose kit this enemy reuses. */
  roleKit: string;
  /** Palette swap key for the era's sprite set. */
  paletteSwap: string;
  /** Relative stat weights; the sim scales them to hit node power. */
  statWeights: Record<string, number>;
}

export interface EnemiesFile extends DataNote {
  enemyTypes: EnemyTypeDef[];
}

// --- Patrons (Systems > Patrons) -------------------------------------------

export interface PatronsFile extends DataNote {
  /** Patron entries come from the story bible, so this list starts empty. */
  patrons: unknown[];
  favorMin: number;
  favorMax: number;
  /** Benefit kinds a patron can give. */
  benefitKinds: string[];
  /** Ways to raise 人情: 'timed_favor' | 'pay' | 'fight'. */
  favorActions: string[];
}

// --- Battle format and formulas (Battle system) ----------------------------

export interface BattleFile extends DataNote {
  squadMax: number;
  enemiesMax: number;
  formation: { front: number; back: number };
  speeds: number[];
  energyMax: number;
  sweepPowerRatio: number;
  crit: { base: number; perAgility: number; cap: number; multiplier: number };
  damageVariance: { min: number; max: number };
  hp: { perVitality: number; perLevel: number };
  power: { attack: number; hp: number; agility: number; wisdom: number };
  bossPhaseHpShare: number;
  hitStopMs: { min: number; max: number };
  knockbackPx: { min: number; max: number };
  finishingSlowMoSeconds: number;
}

// --- Economy and pacing constants (Progression and pacing) -----------------

export interface EconomyFile extends DataNote {
  businessUpgradeGrowth: number;
  businessIncomeStepEvery: number;
  businessIncomeStepBonus: number;
  managerBonus: { large: number; small: number };
  brotherLevelUpBaseCost: number;
  brotherLevelUpGrowth: number;
  /** P0 in enemy power P0 × 1.08^k (starting value). */
  nodePowerBase: number;
  nodePowerGrowth: number;
  bossPowerFactor: number;
  offlineCapHours: number;
}

// ---------------------------------------------------------------------------
// Save state (task S2). Systems (S3+) read and write this object; add fields via a save migration.
// ---------------------------------------------------------------------------

export type BrotherAssignment =
  | { kind: 'idle' }
  | { kind: 'squad' }
  | { kind: 'manager'; businessId: string }
  | { kind: 'guard'; nodeId: string };

export interface BrotherState {
  /** Data id (story 兄弟 use their char_xx id; 小弟 get generated ids). */
  id: string;
  level: number;
  /** 义气, 0-100. */
  loyalty: number;
  assignment: BrotherAssignment;
  /** Equipped gear item ids by slot. */
  gear: { weapon?: string; clothes?: string; accessory?: string };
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
}

export interface Settings {
  musicVolume: number; // 0-1
  sfxVolume: number; // 0-1
  textSpeed: number; // 1 = normal
  autoUltimate: boolean;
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
  settings: Settings;
  /** Current seeded-RNG state (mulberry32), so saves are reproducible. */
  rngState: number;
  clock: {
    /** Epoch ms of the last tick or save; the offline window starts here. */
    lastSeenAt: number;
    /** Seconds of active play. */
    playSeconds: number;
  };
  stats: { totalMoneyEarned: number; battlesWon: number };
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

// --- Random street events (Systems > Random events) ------------------------

/** Effect keys an event choice may change. Values are signed amounts. */
export type EventEffectKey = 'money' | 'heat' | 'loyalty' | 'reputation';

/** Starting-value changes for one choice: ¥, heat, 义气, 名声. */
export type EventEffects = Partial<Record<EventEffectKey, number>>;

export interface EventChoiceDef {
  label: string;
  effects: EventEffects;
}

export interface EventDef {
  id: string;
  title: string;
  body: string;
  /** 1 or 2 choices; each has at least one effect. */
  choices: EventChoiceDef[];
}

export interface EventsFile extends DataNote {
  events: EventDef[];
}
