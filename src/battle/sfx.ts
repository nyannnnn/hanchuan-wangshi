// Sound hook for the battle. A no-op until H5 wires src/audio; every call site already names the sound.
import type { BattleSfx } from '../types';

export function playSfx(_name: BattleSfx): void {
  // intentionally empty: H5 maps names to Howler sounds
}
