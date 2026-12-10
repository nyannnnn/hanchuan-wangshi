// Audio types and ids (task H5). Files and their sources are listed in assets/manifest.json ("audio").
import type { BattleSfx } from './battle';
import type { SfxName } from './ui';

/** Music ids. Each is a manifest entry with kind "music" and a file under assets/audio/music/. */
export const MUSIC_IDS = [
  'title', 'hub_era1', 'hub_era2', 'hub_era3', 'battle', 'boss', 'tension', 'sadness', 'victory_sting',
] as const;
export type MusicId = (typeof MUSIC_IDS)[number];

/** Every sound effect the code plays: the UI names (ui.ts) plus the battle hooks (battle.ts). */
export const SFX_IDS = [
  'click', 'coin', 'buy', 'error', 'open', 'close', 'hit', 'win', 'lose',
  'hit_heavy', 'crit', 'whoosh', 'bass_hit', 'skill', 'ko', 'victory', 'defeat', 'ready', 'phase',
  'gun_boom', 'gun_cock', 'coin_rain', 'crackle', 'heal', 'plan',
  'pistol_shot', 'rifle_boom', 'bolt_action', 'shell_clink', 'slam_heavy', 'blink', 'claw_slash', 'crack_big',
] as const satisfies readonly (SfxName | BattleSfx)[];
export type SfxId = (typeof SFX_IDS)[number];

export type AudioStatus = 'placeholder' | 'final';

/** One audio entry of assets/manifest.json ("audio" list). */
export interface AudioEntry {
  id: string;
  type: 'audio';
  kind: 'music' | 'sfx';
  /** Path relative to assets/, for example "audio/sfx/click.mp3". */
  path: string;
  seconds: number;
  loop: boolean;
  status: AudioStatus;
  license: string;
  source: string;
}
