// Types for S17: dropped gear (data/gear.json), nicknames (data/nicknames.json), barks (data/barks.json), palettes.
import type { DataNote } from './content';

export type GearEffectKind =
  | 'attackPct' | 'vitalityPct' | 'agilityPct' | 'wisdomPct' | 'crit' | 'lifesteal' | 'firstStrike' | 'energyGain';

export interface GearEffect {
  kind: GearEffectKind;
  value: number;
}

export interface GearTierDef {
  tier: number; // 1–4
  id: string;
  name: string;
  /** Multiplier on the slot's stat (before affixes). */
  statMultiplier: number;
  /** CSS colour of frames and names. */
  color: string;
  /** Min and max affixes rolled. */
  affixCount: number[];
  /** Scales every affix value. */
  affixScale: number;
  /** What salvaging pays: ¥ = money × era cost multiplier × 100, 好烟 flat. */
  salvage: { money: number; smokes: number };
}

export interface GearAffixDef {
  id: string;
  name: string;
  kind: GearEffectKind;
  min: number;
  max: number;
  weight: number;
  /** Text with {v}. */
  fmt: string;
}

export interface GearBaseDef {
  id: string;
  slot: string;
  name: string;
  /** Manifest icon id. */
  icon: string;
  set?: string;
}

export interface GearSetDef {
  id: string;
  name: string;
  pieces: string[];
  bonuses: { pieces: number; effects: GearEffect[] }[];
}

export interface GearDropsDef {
  /** Item stat multiplier is tier multiplier × (1 ± rollSpread). */
  rollSpread: number;
  /** Per era (index 0 = era 1): weights of tiers 1..4. */
  eraTierWeights: number[][];
  firstClear: { node: number; boss: number };
  /** Boss first clears give at least this tier. */
  bossMinTier: number;
  /** Chance that a won sweep drops one item. */
  sweepChance: number;
  /** Gear chance of a rewarded sweep (one of the daily rewarded ones). */
  sweepRewardedChance?: number;
  /** Chance that a drop is a piece of a named set. */
  setBias: number;
  /** Affix ids each slot can roll. */
  affixSlots: Record<string, string[]>;
}

export interface GearFile extends DataNote {
  slots: string[];
  tiers: GearTierDef[];
  affixes: GearAffixDef[];
  bases: GearBaseDef[];
  sets: GearSetDef[];
  drops: GearDropsDef;
  /** Most items the bag holds; older commons are salvaged when it is exceeded. */
  bagMax: number;
}

/** A dropped item (stored whole, in the bag or on a 兄弟). */
export interface GearItem {
  uid: string;
  /** Id of a base in gear.json. */
  base: string;
  slot: string;
  tier: number;
  /** Final multiplier on the slot stat. */
  mult: number;
  affixes: GearEffect[];
}

export interface GearState {
  bag: GearItem[];
  /** Last uid number handed out. */
  seq: number;
  /** Drop rolls so far (seeds the drop RNG so a given save always rolls the same). */
  rolls: number;
  /** Items from the latest battle win (for the result screen). */
  lastDrops: GearItem[];
}

export interface NicknamesFile extends DataNote {
  nicknames: string[];
}

export interface BarkDef {
  text: string;
  emote?: string;
}

export interface BarksFile extends DataNote {
  generic: BarkDef[];
  roles: Record<string, BarkDef[]>;
  tap: BarkDef[];
  levelUp: BarkDef[];
  equip: BarkDef[];
  lowLoyalty: BarkDef[];
}

/** A hat/hair, coat and trouser colour swap of the unit sheets (data/palettes.json). Colours are "rrggbb" targets; missing = keep. */
export interface PaletteVariant {
  id: string;
  name: string;
  hat?: string;
  coat?: string;
  pants?: string;
  /** S20: 'outer' variants are the outerwear colours of a look, 'gang' ones the rival gangs'; the generic pool skips both. */
  family?: 'outer' | 'gang';
}

export interface PalettesFile extends DataNote {
  /** Share of the frame height where each part group starts and ends (top to bottom). */
  bands: { hat: [number, number]; coat: [number, number]; pants: [number, number] };
  /** How strongly the target replaces the original (0..1). */
  strength: number;
  variants: PaletteVariant[];
}
