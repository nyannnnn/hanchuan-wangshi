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
  gear: { weapon?: string; clothes?: string; trinket?: string };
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
