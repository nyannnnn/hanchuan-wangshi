// Types for the HTML/CSS UI shell and the Pixi hub/map scenes (task S7).

import type { GearItem } from './gear';

export type TabId = 'hub' | 'brothers' | 'turf' | 'jianghu' | 'settings';

export const TAB_ORDER: TabId[] = ['hub', 'brothers', 'turf', 'jianghu', 'settings'];

/** Result of a fought battle, as returned by the battle launcher. `events` is the simulator's event list. */
export interface BattleOutcome {
  won: boolean;
  events: unknown[];
}

/** What the battle result modal shows. */
export interface BattleReport {
  nodeId: string;
  mode: 'fight' | 'sweep';
  won: boolean;
  /** Money and 名声 gained by the fight (can be 0). */
  money: number;
  fame: number;
  /** Gear dropped by this win (S17). */
  drops?: GearItem[];
}

/** Optional hooks other tasks plug in (story runner, audio). All are safe to leave unset. */
export interface UiHooks {
  /** Id of a story chapter that is ready to play, or null. Shows the glowing chapter button on the hub. */
  chapterReady?: () => string | null;
  openChapter?: (chapterId: string) => void;
}

/** Named UI sounds. The audio manager (H5) maps each to a file. */
export type SfxName =
  | 'click' | 'coin' | 'buy' | 'error' | 'open' | 'close' | 'hit' | 'win' | 'lose' | 'defeat'
  // S16 pull screen: card drop, flip, rarity flash, 传说 bass hit
  | 'whoosh' | 'bass_hit' | 'crit' | 'ready' | 'victory';
