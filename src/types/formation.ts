// Formation, role synergies and enemy traits (task S18).

/** Five slots: 0-2 are the front row (0 top lane, 1 centre, 2 bottom lane), 3-4 the back row. null = empty. */
export type FormationSlots = (string | null)[];

export const FRONT_SLOTS = 3;
export const FORMATION_SLOTS = 5;

export interface SynergyRoleRef {
  role: string;
  row?: 'front' | 'back';
}

export type SynergyCondition =
  /** At least `min` members of `role` (optionally only in `row`); gacha recruits at rare+ count double. */
  | { kind: 'roleCount'; role: string; min: number; row?: 'front' | 'back' }
  /** One of `a` and one of `b` are present, each in its row. */
  | { kind: 'pair'; a: SynergyRoleRef; b: SynergyRoleRef }
  /** At least `min` different roles. */
  | { kind: 'distinct'; min: number };

export type SynergyEffect =
  | { kind: 'critBonus'; target: string; value: number }
  | { kind: 'statPct'; target: string; stat: 'attack' | 'vitality' | 'agility' | 'wisdom' | 'all'; value: number }
  | { kind: 'startShield'; target: string; value: number; seconds: number }
  | { kind: 'startEnergy'; target: string; value: number };

export interface SynergyDef {
  id: string;
  name: string;
  /** Icon id of assets/manifest.json. */
  icon: string;
  text: string;
  cond: SynergyCondition;
  effect: SynergyEffect;
}

export interface SynergiesFile {
  _note?: string;
  /** Gacha recruits of this rarity or better count double for their role. */
  doubleRarityFrom: string;
  synergies: SynergyDef[];
}

export interface EnemyTraitDef {
  id: string;
  name: string;
  icon: string;
  text: string;
  /** Short advice shown on the node panel. */
  hint: string;
}
