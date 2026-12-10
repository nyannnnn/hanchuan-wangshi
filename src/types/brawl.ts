// Types for the brawler prototype (P1): content files in data/brawl/*.json and the sim's inputs.

/** One enemy type (data/brawl/enemies.json). Health is "hits to kill" so it scales with the brother's attack. */
export interface BrawlEnemyDef {
  id: string;
  name: string;
  /** battle unit sheet (role kit) and the enemy type id the battle scene derives its look from */
  kit: string;
  lookType: string;
  ai: 'brawler' | 'lunge' | 'thrower';
  hitsToKill: number;
  speed: number;
  /** telegraph time before the blow (seconds) */
  windup: number;
  recover: number;
  cooldown: [number, number];
  /** share of the fighter's max HP one hit takes */
  dmgPct: number;
  reach: number;
  lunge?: { speed: number; dur: number };
  keepAway?: [number, number];
  /** thrower: seconds the bottle is in the air, and its splash half-width */
  throwFlight?: number;
  throwRadius?: number;
  weapon?: string;
}

export interface BrawlWave {
  enemies: { type: string; n: number }[];
}

export interface BrawlPlatform {
  x: number;
  w: number;
  /** height of the top surface above the ground */
  z: number;
}

export interface BrawlRoom {
  platforms: BrawlPlatform[];
  id: string;
  /** which slice of the 720 px wide backdrop frames this room (0..1) */
  scroll: number;
  waves: BrawlWave[];
}

export interface BrawlBossDef {
  id: string;
  name: string;
  hitsToKill: number;
  speed: number;
  scale: number;
  palette: string;
  moves: {
    charge: { windup: number; speed: number; dur: number; recover: number; dmgPct: number };
    pound: { windup: number; radius: number; recover: number; dmgPct: number };
    summon: { at: number; adds: { type: string; n: number }; roar: number };
  };
  platforms: BrawlPlatform[];
  cooldown: [number, number];
  /** seconds between the knockdowns a finisher can cause */
  downCooldown: number;
}

export type BrawlPerkKind =
  | 'attack_pct' | 'finisher_wave' | 'lifesteal' | 'dodge_trail' | 'ult_charge' | 'combo_plus' | 'heal_now' | 'crit_boost';

export interface BrawlPerkDef {
  id: string;
  name: string;
  text: string;
  kind: BrawlPerkKind;
  value: number;
}

export interface BrawlRoleDef {
  id: string;
  hpMul: number;
  atkMul: number;
  speedMul: number;
  ultMul: number;
  ult: 'slam' | 'rush' | 'dash' | 'volley' | 'coins';
}

export interface ComboStep {
  startup: number;
  active: number;
  recover: number;
  mult: number;
  reach: number;
  push: number;
  kd: boolean;
}

export interface BrawlTune {
  dt: number;
  room: { w: number; yMax: number; marginX: number; exitX: number };
  player: {
    speed: number; depthSpeed: number; hpScale: number; baseCrit: number; critPerAgility: number; critMult: number;
    hurtInv: number; stagger: number; buffer: number; baseSpeed: number; jump: number;
  };
  combo: ComboStep[];
  chainWindow: number;
  dodge: { dur: number; speed: number; inv: number; cd: number };
  ult: { max: number; perHit: number; perHurt: number };
  depthTol: number;
  knock: { vz: number; vx: number; gravity: number; down: number; getup: number; stagger: number };
  enemyVitRatio: number;
  easy: { hpMul: number; dmgMul: number };
  maxAttackers: number;
  spawnDelay: number;
  clearBanner: number;
  reward: { winMoneySec: number; minMoney: number; smokes: number; loseShare: number };
}

export interface BrawlData {
  tune: BrawlTune;
  enemies: BrawlEnemyDef[];
  rooms: BrawlRoom[];
  boss: BrawlBossDef;
  perks: BrawlPerkDef[];
  roles: BrawlRoleDef[];
}

/** What the sim reads each fixed step. attack/dodge/ult are presses (true on the frame the button went down). */
export interface BrawlInput {
  moveX: number;
  moveY: number;
  attack: boolean;
  dodge: boolean;
  ult: boolean;
  jump: boolean;
}

/** The fighter's numbers, derived from the chosen brother (role, level, stats, gear). */
export interface BrawlPlayerSpec {
  role: string;
  level: number;
  attack: number;
  vitality: number;
  agility: number;
  wisdom: number;
  maxHp: number;
  /** a gun recruit: the 绝技 is a shot down the lane */
  gun: boolean;
}
