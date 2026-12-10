// Types for the battle scene and view (task S6).
import type { GameState } from './state';
import type { GameData } from '../systems/data';

/** Options for `startBattleScene` (src/scenes/battle.ts). */
export interface BattleSceneOptions {
  nodeId: string;
  state: GameState;
  data: GameData;
  /** Seed for the simulator; the same seed and taps give the same battle. */
  seed: number;
}

/** What the scene resolves with once the player leaves the result panel. `events` are the sim's BattleEvents. */
export interface BattleSceneResult {
  won: boolean;
  events: unknown[];
}

export type BattleSpeed = 1 | 2;
export type WeatherKind = 'snow' | 'rain';

/** Sound hooks the battle plays; src/audio (H5) maps these names to real files. */
export type BattleSfx =
  | 'click' | 'hit' | 'hit_heavy' | 'crit' | 'whoosh' | 'bass_hit' | 'skill' | 'ko' | 'victory' | 'win' | 'lose' | 'defeat' | 'ready' | 'phase'
  | 'gun_boom' | 'gun_cock' | 'coin_rain' | 'crackle' | 'heal' | 'plan'
  | 'pistol_shot' | 'rifle_boom' | 'bolt_action' | 'shell_clink' | 'slam_heavy' | 'blink' | 'claw_slash' | 'crack_big';

/** UI strings of i18n/zh.json > battle. */
export type BattleStrings = Record<string, string>;

/** Per-unit state the portrait bar shows. */
export interface PortraitState {
  /** 0..1 */
  energy: number;
  ready: boolean;
  alive: boolean;
}
