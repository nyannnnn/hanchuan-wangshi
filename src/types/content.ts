// Types for game content files in data/*.json.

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
  /** Display name from a given era on (keys are era numbers), e.g. company titles once the crew goes legit. */
  eraNames?: Record<string, string>;
  /** 'front' | 'back' | 'any' (where the role acts best in formation). */
  preferredRow: string;
  /** Id of the active skill in skills.json. */
  activeSkill: string;
  /** Id of the 绝技 in skills.json. */
  ultimate: string;
  /** Business bonus when this role manages a business: 'large' or 'small'. */
  managerBonus: string;
  /** S20: the three 绝技 of the role (the first equals `ultimate`). */
  ultimates: string[];
  description: string;
}

export interface RolesFile extends DataNote {
  stats: StatDef[];
  roles: RoleDef[];
  levelCap: number;
  breakthroughs: BreakthroughDef[];
  /** Gear slot ids, see gear.json. */
  gearSlots: string[];
  /** S20: when each 绝技 slot (1..3) can be chosen: by 兄弟 level and/or a 突破 level done. */
  ultUnlocks: { slot: number; level?: number; breakthrough?: number }[];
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
  /** S20: extra numbers of the effect kind (row, stun, push, mark refund, ...). Read by src/battle/sim.ts. */
  params?: Record<string, number | string | boolean>;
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
  /** Base skill id when this is a stronger variant granted by a gacha passive (S16). */
  variantOf?: string;
  /** S20: how much slower the energy bar fills for this 绝技 (1 = standard; guns use more). */
  charge?: number;
  /** S20: a gun 绝技 (muzzle flash, smoke, shell casings in the view). */
  gun?: boolean;
  effect: SkillEffect;
}

export interface SkillsFile extends DataNote {
  skills: SkillDef[];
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
  /** Formation-punishing traits (data/enemies.json > traits), S18. */
  traits?: string[];
}

export interface EnemiesFile extends DataNote {
  traits: import('./formation').EnemyTraitDef[];
  traitParams: { bruiserSplit: number };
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
  /** Multiplies every hit (both sides); paired with slower energy so fights keep their length with fewer 绝技. */
  damageScale?: number;
  sweepPowerRatio: number;
  crit: { base: number; perAgility: number; cap: number; multiplier: number };
  damageVariance: { min: number; max: number };
  hp: { perVitality: number; perLevel: number };
  power: { attack: number; hp: number; agility: number; wisdom: number };
  bossPhaseHpShare: number;
  hitStopMs: { min: number; max: number };
  knockbackPx: { min: number; max: number };
  finishingSlowMoSeconds: number;
  /** m_skill of a basic attack. */
  basicMSkill: number;
  /** Gauge fills at (1 + 身法 / agilityScale) / baseIntervalSeconds per second; at 1 the unit acts. */
  gauge: { baseIntervalSeconds: number; agilityScale: number };
  /** Energy gained per hit dealt / received (绝技 at energyMax). */
  energyGain: { dealt: number; received: { perHpShare: number; min: number; max: number } };
  /** Damage multiplier on units standing in the back row. */
  backRowDamageMultiplier: number;
  bossPhase: { attackMultiplier: number; gaugeMultiplier: number };
  /** Boss node: the boss carries bossShare of the node's power, the rest is split among `adds` enemies. */
  bossComposition: { bossShare: number; adds: number };
  /** Generic enemy count: base + floor(k / nodesPerExtra), capped. */
  enemyCount: { base: number; nodesPerExtra: number; max: number };
  maxSeconds: number;
  stepSeconds: number;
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
  /** Growth per node of turf rewards and passive income (also the old enemy growth). */
  nodePowerGrowth: number;
  /** Enemy power growth per node, by era: power(k) = P0 × Π growth(era of j), j ≤ k. */
  enemyGrowthByEra: number[];
  bossPowerFactor: number;
  offlineCapHours: number;
}
