// Story script format and story data types (task S8). Chapter files are data/story/chNN.json.
import type { Stats } from './state';

export type FlagValue = string | number | boolean;

/** Condition on a flag. With no operator the flag must be truthy. An unset flag counts as false / 0.
 * `loyalty.<id>` reads the current 义气 of a story 兄弟 (0 when not in the roster). */
export interface FlagCond {
  flag: string;
  /** Flag equals this value. */
  is?: FlagValue;
  /** Flag does not equal this value. */
  not?: FlagValue;
  /** Numeric flag is at least / at most this. */
  min?: number;
  max?: number;
}

export type PortraitSide = 'left' | 'right';

/** Optional on every command (and on choice options): the command is skipped when the condition fails. */
interface Cond {
  if?: FlagCond;
}

export type StoryCommand = Cond &
  (
    | { op: 'bg'; /** manifest id of a bg_story_* image */ id: string }
    | { op: 'music'; /** music id, or null to stop */ id: string | null }
    | { op: 'sfx'; id: string }
    /** Portrait on a side. `who` is a character id (or "player"); `expr` defaults to "neutral". */
    | { op: 'show'; who: string; expr?: string; side: PortraitSide }
    | { op: 'hide'; side: PortraitSide | 'all' }
    /** Dialogue. No `who` = narrator. Text may contain the `{player}` token. */
    | { op: 'say'; who?: string; text: string }
    | { op: 'choice'; options: StoryChoiceOption[] }
    | { op: 'flag'; key: string; set?: FlagValue; add?: number }
    /** `patron` + `favor` adds (or removes, if negative) 人情 with a patron. */
    | { op: 'give'; money?: number; fame?: number; heat?: number; business?: string; brother?: string; item?: string; count?: number; patron?: string; favor?: number }
    /** `who` is a story 兄弟 id, or "all". */
    | { op: 'loyalty'; who: string; amount: number }
    | { op: 'battle'; node?: string; squad?: ScriptedSquad; clear?: string; win?: string; lose?: string }
    | { op: 'wait'; ms: number }
    | { op: 'label'; name: string }
    | { op: 'jump'; to: string }
    | { op: 'end' }
  );

export type StoryOp = StoryCommand['op'];

export interface StoryChoiceOption extends Cond {
  text: string;
  /** Flags to set when picked. */
  set?: Record<string, FlagValue>;
  /** Label to continue from (default: the command after the choice). */
  goto?: string;
}

/** A fighter in a scripted battle. Give either `stats` or `power` (stats are derived from the role's weights). */
export interface ScriptedUnit {
  role: string;
  name?: string;
  level?: number;
  stats?: Stats;
  power?: number;
  boss?: boolean;
  ultimateId?: string;
}

/** Scripted squads. Allies default to the player's own squad; enemies are required. */
export interface ScriptedSquad {
  enemies: ScriptedUnit[];
  allies?: ScriptedUnit[];
  /** District whose backdrop to use (default: the first district). */
  district?: string;
}

/** What gates a chapter. Every field that is present must hold. */
export interface ChapterGate {
  /** A turf node is cleared. */
  node?: string;
  /** An era boss node is cleared. */
  boss?: string;
  /** 名声 rank id reached. */
  rank?: string;
  /** Another chapter is completed. */
  chapter?: string;
  /** A business has reached this level. */
  business?: { id: string; level: number };
}

export interface ChapterFile {
  /** Equals the file name without extension ("ch01"). */
  id: string;
  gate: ChapterGate;
  commands: StoryCommand[];
}

// --- character data (data/story/brothers.json) -------------------------------

export interface StoryBrotherDef {
  id: string;
  name: string;
  role: string;
  baseStats: Stats;
  /** Portrait id stem: expressions are `portrait_story_<portrait>_<expr>`. Defaults to the id. */
  portrait?: string;
  /** Overrides the role's 绝技 in battle. */
  ultimateId?: string;
  level?: number;
  /** Starting 义气 (default: data/loyalty.json startValue). */
  loyalty?: number;
}

/** A speaker who is not a 兄弟 (rivals, patrons, extras): name and portrait only. */
export interface StoryCharacterDef {
  id: string;
  name: string;
  portrait?: string;
}

export interface BrothersFile {
  _note?: string;
  brothers: StoryBrotherDef[];
  characters: StoryCharacterDef[];
}

// --- story effects (data/story/effects.json) ---------------------------------

/** Multiplies one business's income while a story flag is set and the current era is at most `untilEra`. */
export interface StoryIncomeModifier {
  flag: string;
  businessId: string;
  mult: number;
  untilEra: number;
}

export interface StoryEffectsFile {
  _note?: string;
  incomeModifiers: StoryIncomeModifier[];
}

// --- start state (data/start.json) -------------------------------------------

export interface StartFile {
  _note?: string;
  money: number;
  /** The protagonist joins the roster as this unit. Name and look come from character creation. */
  player: {
    id: string;
    role: string;
    level: number;
    loyalty: number;
    baseStats: Stats;
    squad: boolean;
  };
}

// --- runner state saved in GameState.story -----------------------------------

/** What is on screen, so a resumed chapter can rebuild it. */
export interface StoryScene {
  bg?: string;
  music?: string | null;
  left?: { who: string; expr: string };
  right?: { who: string; expr: string };
}

export interface StoryProgress {
  chapterId: string;
  /** Index of the command to resume at (the say, choice, wait or battle that was on screen). */
  pc: number;
  scene: StoryScene;
}

export interface StoryState {
  /** The chapter in progress, or null. */
  current: StoryProgress | null;
  /** Chapter id -> indexes of `say` commands already read (for skip-read). */
  read: Record<string, number[]>;
}

/** What the runner hands the scene. Non-blocking events are shown and the scene calls next() again. */
export type StoryEvent =
  | { kind: 'restore'; scene: StoryScene }
  | { kind: 'bg'; id: string }
  | { kind: 'music'; id: string | null }
  | { kind: 'sfx'; id: string }
  | { kind: 'show'; who: string; expr: string; side: PortraitSide }
  | { kind: 'hide'; side: PortraitSide | 'all' }
  | { kind: 'give'; money?: number; fame?: number; heat?: number; business?: string; brother?: string; item?: string; count?: number; patron?: string; favor?: number }
  | { kind: 'loyalty'; who: string; amount: number }
  /** Blocking: show it, then next(). */
  | { kind: 'say'; index: number; who: string | null; name: string | null; text: string; seen: boolean }
  | { kind: 'wait'; ms: number }
  /** Blocking: show the options, then choose(option.id). */
  | { kind: 'choice'; options: { id: number; text: string }[] }
  /** Blocking: fight it, then resolveBattle(won). */
  | { kind: 'battle'; node?: string; squad?: ScriptedSquad; clear?: string }
  | { kind: 'end' };
