// CC0 PVFX Foundry clips (assets/vfx/fx_*.png, imported by tools/import_pvfx.py): impacts, melee smears, movement, dust,
// status auras. A clip is a horizontal strip of frames with a pivot; playing one drops a pooled FxLayer sprite whose
// anchor is the pivot, so the clip lands exactly on the point you give it. Clips face right; pass flip for enemies.
import { Assets, Rectangle, Texture } from 'pixi.js';
import info from '../../../assets/vfx/pvfx.json';
import type { FxLayer } from './layer';
import { fxQuality } from './quality';

const urls = import.meta.glob('/assets/vfx/fx_*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

export interface PvfxClip {
  frames: Texture[];
  /** frame time in ms at the pack's own speed */
  ms: number;
  w: number;
  h: number;
  pivot: [number, number];
  loop: boolean;
  /** play time in seconds at the pack's own speed */
  seconds: number;
}

export type PvfxName = keyof typeof info;
export type PvfxSet = Partial<Record<PvfxName, PvfxClip>>;

/** Loads every clip (small: about 100 KB of PNG in all). */
export async function loadPvfx(): Promise<PvfxSet> {
  const out: PvfxSet = {};
  for (const [name, c] of Object.entries(info) as [PvfxName, (typeof info)[PvfxName]][]) {
    const url = urls[`/assets/vfx/fx_${name.replace(/_/g, '-')}.png`];
    if (!url) continue;
    const tex = (await Assets.load(url)) as Texture;
    tex.source.scaleMode = 'nearest';
    const frames: Texture[] = [];
    for (let i = 0; i < c.frames; i++) frames.push(new Texture({ source: tex.source, frame: new Rectangle(i * c.w, 0, c.w, c.h) }));
    out[name] = { frames, ms: c.ms, w: c.w, h: c.h, pivot: c.pivot as [number, number], loop: c.loop, seconds: (c.frames * c.ms) / 1000 };
  }
  return out;
}

/** Above this many live FX sprites new clips are skipped (the pool holds 64, 30 on the low tier). */
const PVFX_BUSY = 40;

export interface PlayOpts {
  /** mirror around the pivot (enemies hit towards the left) */
  flip?: boolean;
  /** whole numbers only (the layer rounds) */
  scale?: number;
  /** playback speed multiplier (2 = twice as fast) */
  speed?: number;
  /** total play time in seconds (loops repeat, one-shots stretch); overrides speed */
  life?: number;
  ground?: boolean;
  additive?: boolean;
  alpha?: number;
  /** seconds-per-frame cycling for looping clips (frames per second); omit to spread the frames over the life */
  loopFps?: number;
}

/** Plays a clip with its pivot at (x, y). Returns false if the clip is missing or the pool is full. */
export function playPvfx(layer: FxLayer, clip: PvfxClip | undefined, x: number, y: number, o: PlayOpts = {}): boolean {
  if (!clip || layer.count > PVFX_BUSY) return false; // a crowded layer drops the extras first, never the frame rate

  const life = o.life ?? clip.seconds / (o.speed ?? 1);
  const s = layer.spawn({
    tex: clip.frames, x, y, life, scale: o.scale ?? 1, flipX: o.flip, ground: o.ground, additive: o.additive, alpha: o.alpha,
    anchor: [clip.pivot[0] / clip.w, clip.pivot[1] / clip.h], fadeOut: 0.05,
    ...(o.loopFps ? { fps: o.loopFps } : {}),
  });
  return s !== null;
}

/** True when optional extras (second and third layers of an effect) should be drawn. */
export const pvfxExtras = (): boolean => !fxQuality.low;
