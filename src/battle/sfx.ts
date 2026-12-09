// Sound hook for the battle. Names map to files in src/audio (H5) through the manifest.
import { playSfx as playAudioSfx } from '../audio';
import type { BattleSfx } from '../types';

export function playSfx(name: BattleSfx): void {
  playAudioSfx(name);
}
