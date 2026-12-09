// Hub-side CC0 PVFX clips (coins, level-up, combo flash, star burst, lantern glow, punches): one pooled FxLayer per scene,
// drawn in stage coordinates above the code-drawn particles, which remain as small accents and as the fallback.
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import emoteInfo from '../../assets/vfx/emotes.json';
import { loadAsset } from './common';
import { FxLayer } from '../battle/fx/layer';
import { loadPvfx, playPvfx, type PlayOpts, type PvfxName, type PvfxSet } from '../battle/fx/pvfx';

let clips: PvfxSet = {};
const emoteSheets = new Map<string, Texture[]>();
const EMOTES = ['alert-exclaim', 'happy-sparkles', 'anger-vein'] as const;

/** Loads the clip set once (about 190 KB of PNG). Call before building the scenes. */
export async function preloadHubFx(): Promise<void> {
  if (!clips.coin_pickup) clips = await loadPvfx();
  for (const name of EMOTES) {
    if (emoteSheets.has(name)) continue;
    const info = (emoteInfo as Record<string, { id: string; frames: number; w: number; h: number }>)[name];
    const tex = await loadAsset(info.id);
    emoteSheets.set(name, Array.from({ length: info.frames }, (_, i) => new Texture({ source: tex.source, frame: new Rectangle(tex.frame.x + i * info.w, tex.frame.y, info.w, info.h) })));
  }
}

export interface HubFx {
  root: Container;
  /** Plays a clip with its pivot at (x, y); false when the clip is missing or the pool is full. */
  play(name: PvfxName, x: number, y: number, o?: PlayOpts): boolean;
  /** Keeps `name` looping at (x, y) for `seconds` (night-market lanterns). */
  loop(name: PvfxName, x: number, y: number, seconds: number, o?: PlayOpts): boolean;
  update(dt: number): void;
  clear(): void;
}

export function createHubFx(): HubFx {
  const layer = new FxLayer(48);
  const root = new Container();
  root.addChild(layer.ground, layer.air);
  return {
    root,
    play: (name, x, y, o) => playPvfx(layer, clips[name], x, y, o),
    loop: (name, x, y, seconds, o) => playPvfx(layer, clips[name], x, y, { additive: true, life: seconds, loopFps: 12, ...o }),
    update: (dt) => layer.update(dt),
    clear: () => layer.clear(),
  };
}

/** An animated CC0 emote sprite (speech-bubble stand-in above walkers and brawlers); call `tick(seconds)` every frame. Null if the sheet is missing. */
export function createEmote(name: (typeof EMOTES)[number]): { sprite: Sprite; tick(time: number): void } | null {
  const frames = emoteSheets.get(name);
  const info = (emoteInfo as Record<string, { fps: number; pivot: number[] }>)[name];
  if (!frames || !info) return null;
  const sprite = new Sprite(frames[0]);
  sprite.anchor.set(info.pivot[0] / frames[0].width, info.pivot[1] / frames[0].height);
  return {
    sprite,
    tick(time) {
      sprite.texture = frames[Math.floor(time * info.fps) % frames.length];
    },
  };
}
