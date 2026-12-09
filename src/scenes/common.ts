// Shared Pixi helpers for the hub and map scenes: textures, snow, particle bursts, text.
import { Assets, Container, Graphics, NineSliceSprite, Sprite, Text, Texture, type TextStyleOptions } from 'pixi.js';
import manifest from '../../assets/manifest.json';
import type { AssetManifest } from '../types';
import { VIRTUAL_H, VIRTUAL_W } from '../core/stage';
import { preloadHubFx } from './hubfx';

// Vite resolves each PNG to a base-relative URL; keys look like "/assets/buildings/x.png".
const urls = import.meta.glob('/assets/**/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const entries = (manifest as AssetManifest).assets;
const cache = new Map<string, Texture>();

/** Palette colours used by the placeholder scenes (Resurrect-64-like darks plus warm lights). */
export const COLORS = {
  sky: 0x1a1a2e, skyLow: 0x2a2440, far: 0x232a44, near: 0x2d3350, road: 0x1c1f2e, roadLine: 0x3a3f5a,
  snow: 0xdfe6f0, amber: 0xe0a030, amberDark: 0x8a5a1a, teal: 0x3aa6a0, red: 0xd04040, grey: 0x3a3f55,
  paper: 0xe8dcb8, ink: 0x0e0e1a, wood: 0x3a2a1e,
};

/** Loads a manifest texture by id (nearest-neighbor). Falls back to a plain white texture if the file is missing. */
export async function loadAsset(id: string): Promise<Texture> {
  const hit = cache.get(id);
  if (hit) return hit;
  const entry = entries.find((e) => e.id === id);
  const url = entry ? urls[`/assets/${entry.path}`] : undefined;
  if (!url) return Texture.WHITE;
  const tex = (await Assets.load(url)) as Texture;
  tex.source.scaleMode = 'nearest';
  cache.set(id, tex);
  return tex;
}

/** Base-relative URL of a manifest image (for HTML scenes), or null if the id or file is missing. */
export function assetUrl(id: string): string | null {
  const entry = entries.find((e) => e.id === id);
  return (entry && urls[`/assets/${entry.path}`]) || null;
}

export function hasAsset(id: string): boolean {
  return entries.some((e) => e.id === id);
}

/** Pixel label: Pixi Text at a whole-pixel size with a dark outline so it reads on any background. */
export function label(text: string, size = 15, fill = 0xf2e6c4, extra: Partial<TextStyleOptions> = {}): Text {
  const tx = new Text({
    text,
    style: {
      fontFamily: '"Fusion Pixel", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif',
      fontSize: size,
      fontWeight: '700',
      fill,
      stroke: { color: COLORS.ink, width: 3, join: 'round' },
      ...extra,
    },
  });
  tx.roundPixels = true;
  return tx;
}

export function rect(g: Graphics, x: number, y: number, w: number, h: number, color: number, alpha = 1): Graphics {
  return g.rect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)).fill({ color, alpha });
}

/** 1-px pixel border (drawn as four rects so it stays crisp). */
/** The 9-slice frames of tools/draw_ui.py, used by Pixi scenes so signboards match the HTML UI. Load once before building a scene. */
export type FrameKind = 'wood' | 'paper' | 'plate' | 'gold' | 'well';
export async function preloadFrames(): Promise<void> {
  await Promise.all((['wood', 'paper', 'plate', 'gold', 'well'] as FrameKind[]).map((k) => loadAsset(`ui_panel_${k}`)));
  await preloadHubFx();
}
/** A framed panel of `w` x `h` virtual px (frame drawn at 2x like the CSS ones), with an optional fill behind the transparent centre. */
export function panelFrame(kind: FrameKind, x: number, y: number, w: number, h: number, fill = 0x14101c, fillAlpha = 0.85): Container {
  const c = new Container();
  const tex = cache.get(`ui_panel_${kind}`);
  const bg = new Graphics();
  rect(bg, 4, 4, w - 8, h - 8, fill, fillAlpha);
  c.addChild(bg);
  if (tex) {
    const n = new NineSliceSprite({ texture: tex, leftWidth: 4, topHeight: 4, rightWidth: 4, bottomHeight: 4, width: Math.round(w / 2), height: Math.round(h / 2) });
    n.scale.set(2);
    c.addChild(n);
  }
  c.position.set(Math.round(x), Math.round(y));
  return c;
}

export function border(g: Graphics, x: number, y: number, w: number, h: number, color: number, thick = 2): Graphics {
  rect(g, x, y, w, thick, color);
  rect(g, x, y + h - thick, w, thick, color);
  rect(g, x, y, thick, h, color);
  rect(g, x + w - thick, y, thick, h, color);
  return g;
}

// --- snow --------------------------------------------------------------------

interface Flake { s: Sprite; vy: number; vx: number; phase: number }

export interface Snow {
  layer: Container;
  update(dt: number): void;
}

export function createSnow(count = 50, height = VIRTUAL_H): Snow {
  const layer = new Container();
  const flakes: Flake[] = [];
  for (let i = 0; i < count; i++) {
    const s = new Sprite(Texture.WHITE);
    const size = i % 4 === 0 ? 2 : 1;
    s.width = size;
    s.height = size;
    s.alpha = size === 2 ? 0.85 : 0.5;
    s.x = Math.random() * VIRTUAL_W;
    s.y = Math.random() * height;
    layer.addChild(s);
    flakes.push({ s, vy: 14 + Math.random() * 20 + size * 8, vx: -4 - Math.random() * 6, phase: Math.random() * 6.28 });
  }
  let time = 0;
  return {
    layer,
    update(dt) {
      time += dt;
      for (const f of flakes) {
        f.s.y += f.vy * dt;
        f.s.x += (f.vx + Math.sin(time + f.phase) * 4) * dt;
        if (f.s.y > height) {
          f.s.y = -2;
          f.s.x = Math.random() * VIRTUAL_W;
        }
        if (f.s.x < -2) f.s.x = VIRTUAL_W;
        f.s.x = Math.round(f.s.x);
        f.s.y = Math.round(f.s.y);
      }
    },
  };
}

// --- particle burst (purchase juice) ------------------------------------------

interface Spark { s: Sprite; vx: number; vy: number; life: number }

export interface Bursts {
  layer: Container;
  burst(x: number, y: number, color: number, n?: number): void;
  update(dt: number): void;
}

export function createBursts(): Bursts {
  const layer = new Container();
  const live: Spark[] = [];
  return {
    layer,
    burst(x, y, color, n = 14) {
      for (let i = 0; i < n; i++) {
        const s = new Sprite(Texture.WHITE);
        s.tint = color;
        s.width = s.height = i % 3 === 0 ? 3 : 2;
        s.x = Math.round(x);
        s.y = Math.round(y);
        const a = Math.random() * Math.PI * 2;
        const sp = 40 + Math.random() * 90;
        layer.addChild(s);
        live.push({ s, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 50, life: 0.5 + Math.random() * 0.3 });
      }
      while (live.length > 120) live.shift()?.s.destroy();
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i];
        p.life -= dt;
        p.vy += 260 * dt;
        p.s.x = Math.round(p.s.x + p.vx * dt);
        p.s.y = Math.round(p.s.y + p.vy * dt);
        p.s.alpha = Math.max(0, p.life * 2);
        if (p.life <= 0) {
          p.s.destroy();
          live.splice(i, 1);
        }
      }
    },
  };
}
