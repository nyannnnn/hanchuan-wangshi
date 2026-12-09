// UI sound hook. The audio manager (src/audio) installs its handler with setSfxHandler at boot; until then every call is a no-op.
import type { SfxName } from '../types';

let handler: ((name: SfxName) => void) | null = null;

export function setSfxHandler(fn: ((name: SfxName) => void) | null): void {
  handler = fn;
}

export function playSfx(name: SfxName): void {
  handler?.(name);
}

/** Settings changed (volumes etc.); the audio manager can listen. */
let settingsListener: (() => void) | null = null;
export function onSettingsChanged(fn: (() => void) | null): void {
  settingsListener = fn;
}
export function emitSettingsChanged(): void {
  settingsListener?.();
}
