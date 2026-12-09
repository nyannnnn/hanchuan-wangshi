// Howler-based audio manager (task H5). Owns the sound files, the unlock on first tap, the music crossfade and
// the pause while the page is hidden. Music choice: `override` (battle, story, victory sting) beats `home` (hub era).
import { Howl, Howler } from 'howler';
import manifest from '../../assets/manifest.json';
import { MUSIC_IDS, type AssetManifest, type MusicId, type Settings, type SfxId } from '../types';

const urls = import.meta.glob('/assets/audio/**/*.mp3', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const entries = (manifest as AssetManifest).audio ?? [];

/** Mix levels. Settings volumes (0-1) are multiplied by these, so the defaults sit at a comfortable level. */
const MUSIC_GAIN = 0.7;
const SFX_GAIN = 0.75;
const FADE_MS = 900;
/** Same sound at most once per window, so a flurry of hits does not stack into noise. */
const MIN_GAP_MS = 35;
const LOG_MAX = 300;

type Getter = () => Settings | null;

interface Log {
  kind: 'music' | 'sfx';
  id: string;
  /** False when a request could not sound yet (no tap yet, or hidden, or volume 0). A true entry means it started. */
  played: boolean;
  at: number;
}

const state = {
  getSettings: (() => null) as Getter,
  unlocked: false,
  visible: typeof document === 'undefined' || !document.hidden,
  home: null as MusicId | null,
  override: null as MusicId | null,
  current: null as MusicId | null,
  tracks: new Map<MusicId, Howl>(),
  sfx: new Map<SfxId, Howl>(),
  lastSfxAt: new Map<SfxId, number>(),
  log: [] as Log[],
};

function record(entry: Omit<Log, 'at'>): void {
  state.log.push({ ...entry, at: Math.round(performance.now()) });
  if (state.log.length > LOG_MAX) state.log.splice(0, state.log.length - LOG_MAX);
  // Visible to Playwright runs and to the browser console. Read it as window.__audioLog.
  (globalThis as { __audioLog?: Log[] }).__audioLog = state.log;
}

function urlFor(kind: 'music' | 'sfx', id: string): { url: string; loop: boolean } | null {
  const entry = entries.find((e) => e.kind === kind && e.id === id);
  if (!entry) return null;
  const url = urls[`/assets/${entry.path}`];
  return url ? { url, loop: entry.loop } : null;
}

function musicLevel(): number {
  return (state.getSettings()?.musicVolume ?? 0.7) * MUSIC_GAIN;
}

function sfxLevel(): number {
  return (state.getSettings()?.sfxVolume ?? 0.8) * SFX_GAIN;
}

function trackFor(id: MusicId): Howl | null {
  const hit = state.tracks.get(id);
  if (hit) return hit;
  const file = urlFor('music', id);
  if (!file) return null;
  const howl = new Howl({ src: [file.url], loop: file.loop, volume: 0, html5: false, preload: true });
  // A one-shot (the victory sting) hands the stage back to whatever the home track is.
  howl.on('end', () => {
    if (state.override === id && !file.loop) {
      state.override = null;
      applyTarget();
    }
  });
  state.tracks.set(id, howl);
  return howl;
}

function sfxFor(id: SfxId): Howl | null {
  const hit = state.sfx.get(id);
  if (hit) return hit;
  const file = urlFor('sfx', id);
  if (!file) return null;
  const howl = new Howl({ src: [file.url], volume: 1, html5: false, preload: true });
  state.sfx.set(id, howl);
  return howl;
}

/** Brings the playing music in line with the wanted track, crossfading between tracks. */
function applyTarget(): void {
  const want = state.override ?? state.home;
  if (!state.unlocked || !state.visible) return; // retried on unlock and on becoming visible
  if (want === state.current) {
    if (want) trackFor(want)?.volume(musicLevel());
    return;
  }
  const oldId = state.current;
  const old = oldId ? state.tracks.get(oldId) : undefined;
  if (old && oldId) {
    old.fade(old.volume(), 0, FADE_MS);
    // stop later, unless the same track was asked for again in the meantime
    setTimeout(() => {
      if (state.current !== oldId) old.stop();
    }, FADE_MS + 50);
  }
  state.current = want;
  if (!want) return;
  const next = trackFor(want);
  if (!next) {
    state.current = null;
    return;
  }
  if (!next.playing()) {
    next.volume(0);
    next.play();
    record({ kind: 'music', id: want, played: true }); // the track actually started
  }
  next.fade(next.volume(), musicLevel(), FADE_MS);
}

/**
 * Master limiter: a fast compressor between Howler's master gain and the speakers, so a flurry of simultaneous
 * hits, a 绝技 bass hit and the music can never add up past full scale (the files peak at -1 to -11 dBFS each).
 * Installed once, when the audio context first exists.
 */
let limiterOn = false;
function ensureLimiter(): void {
  if (limiterOn) return;
  const ctx = Howler.ctx;
  const master = (Howler as unknown as { masterGain?: GainNode }).masterGain;
  if (!ctx || !master || typeof ctx.createDynamicsCompressor !== 'function') return;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -6;
  comp.knee.value = 6;
  comp.ratio.value = 12;
  comp.attack.value = 0.003;
  comp.release.value = 0.12;
  master.disconnect();
  master.connect(comp);
  comp.connect(ctx.destination);
  limiterOn = true;
}

/** True once the player has tapped and the page is visible: audio can actually sound. */
function canPlay(): boolean {
  return state.unlocked && state.visible;
}

function setVisible(visible: boolean): void {
  state.visible = visible;
  const ctx = Howler.ctx;
  if (!visible) {
    // stop all sound while hidden; iOS would suspend it anyway
    void ctx?.suspend?.();
    return;
  }
  if (state.unlocked) void ctx?.resume?.();
  applyTarget();
}

/**
 * Call once at boot. Installs the sfx handler for the UI, the settings listener for volumes, the first-tap unlock
 * (iOS needs a user gesture before any audio), and the pause while hidden. Safe to call once; later calls are ignored.
 */
let installed = false;
export function installAudio(getSettings: Getter): void {
  if (installed) return;
  installed = true;
  state.getSettings = getSettings;
  if (typeof window === 'undefined') return;

  const unlock = () => {
    if (state.unlocked) return;
    state.unlocked = true;
    ensureLimiter();
    void Howler.ctx?.resume?.();
    applyTarget();
    for (const ev of ['pointerdown', 'touchend', 'keydown']) window.removeEventListener(ev, unlock, true);
  };
  for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, true);
  document.addEventListener('visibilitychange', () => setVisible(!document.hidden));
  window.addEventListener('pagehide', () => setVisible(false));
}

/** Plays a sound effect now (if unlocked, visible and not muted). Repeats within MIN_GAP_MS are dropped. */
export function playSfx(id: SfxId): void {
  const level = sfxLevel();
  const now = performance.now();
  const last = state.lastSfxAt.get(id) ?? -Infinity;
  const can = canPlay() && level > 0 && now - last >= MIN_GAP_MS;
  record({ kind: 'sfx', id, played: can });
  if (!can) return;
  ensureLimiter();
  const howl = sfxFor(id);
  if (!howl) return;
  state.lastSfxAt.set(id, now);
  howl.volume(level);
  howl.play();
}

/**
 * Sets the music that plays on its own: the era track on the hub. Changes only when it differs.
 * Ignored while an override is active (battle, story, victory sting).
 */
export function setHomeMusic(id: MusicId | null): void {
  if (state.home === id) return;
  state.home = id;
  if (id && !canPlay()) record({ kind: 'music', id, played: false });
  applyTarget();
}

/**
 * Overrides the music until released: a battle track, or a story track. `null` gives the stage back to the home track.
 * Story scripts call this with their `music` command; the story must call music(null) (or releaseMusic) when it ends.
 */
export function music(id: MusicId | null): void {
  if (id !== null && !MUSIC_IDS.includes(id)) return; // unknown ids are ignored, so a typo in a story script is silent
  if (id && !canPlay()) record({ kind: 'music', id, played: false });
  state.override = id;
  applyTarget();
}

/** Plays a non-looping track once, then returns to the home track. */
export function playMusicOnce(id: MusicId): void {
  music(id);
}

export function releaseMusic(): void {
  music(null);
}

/** Re-reads the volumes from settings (after a slider moves). */
export function applyVolumes(): void {
  if (state.current) state.tracks.get(state.current)?.volume(musicLevel());
}

/** The track now playing (or null). For tests and debugging. */
export function currentMusic(): MusicId | null {
  return state.current;
}

/** The play log: every music and sfx request, with whether it sounded. For tests and Playwright runs. */
export function playLog(): readonly Log[] {
  return state.log;
}
