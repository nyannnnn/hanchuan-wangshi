// Loads the battle's textures from assets/manifest.json (placeholders today, real art later with the same ids).
import { Assets, Rectangle, Texture } from 'pixi.js';
import manifest from '../../assets/manifest.json';
import type { AssetEntry, AssetManifest } from '../types';
import { loadPvfx, type PvfxSet } from './fx/pvfx';

// Vite turns each PNG into a base-relative, cache-friendly URL; keys look like "/assets/units/x.png".
const urls = import.meta.glob('/assets/**/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const entries = (manifest as AssetManifest).assets;
// Atlas JSON of rigged units and bosses (tools/rig); keys look like "/assets/units/unit_daShou_a.json".
const atlases = import.meta.glob('/assets/{units,bosses}/*.json', { import: 'default', eager: true }) as Record<
  string,
  { meta?: { rig?: { anims?: Record<string, SheetAnim>; anchors?: unknown } } }
>;

/** One named animation inside a rigged sheet (written by tools/rig into the atlas meta). */
export interface SheetAnim {
  start: number;
  count: number;
  fps: number;
  loop: boolean;
  /** index (within the animation) of the frame where the blow lands, if any */
  hit: number | null;
}

export interface Sheet {
  frames: Texture[];
  width: number;
  height: number;
  /** idle / walk / attack / hit / ko / skill; absent for placeholder sheets, which keep the old tinted look */
  anims?: Record<string, SheetAnim>;
  /** S20: per-frame head/neck/torso/hand anchors for the look sprites (meta.rig.anchors) */
  anchors?: unknown;
}

export interface BattleAssets {
  /** unit sheet per role id (falls back to the generic body) */
  unit(role: string): Sheet;
  boss: Sheet;
  /** far, mid, near */
  backdrop: Texture[];
  /** hit-spark frames (vfx_spark_a) */
  spark: Texture[];
  /** CC0 PVFX clips (impacts, smears, dust, auras) */
  pvfx: PvfxSet;
  portraitUrl: string;
  storyPortrait: Texture;
}

function find(id: string): AssetEntry | undefined {
  return entries.find((a) => a.id === id);
}

/** One Sheet object per manifest entry for the whole session. The recolour and silhouette caches key on the Sheet,
 *  and their canvases sit in Pixi's global texture cache, so a fresh Sheet per battle leaked a set of canvases every fight. */
const sheetCache = new Map<string, Promise<Sheet>>();

function load(entry: AssetEntry): Promise<Sheet> {
  let hit = sheetCache.get(entry.id);
  if (!hit) {
    hit = loadUncached(entry);
    sheetCache.set(entry.id, hit);
    hit.catch(() => sheetCache.delete(entry.id));
  }
  return hit;
}

async function loadUncached(entry: AssetEntry): Promise<Sheet> {
  const tex = (await Assets.load(urls[`/assets/${entry.path}`])) as Texture;
  tex.source.scaleMode = 'nearest';
  const frames: Texture[] = [];
  for (let i = 0; i < entry.frames; i++) {
    frames.push(new Texture({ source: tex.source, frame: new Rectangle(i * entry.width, 0, entry.width, entry.height) }));
  }
  const anims = atlases[`/assets/${entry.path.replace(/\.png$/, '.json')}`]?.meta?.rig?.anims;
  const anchors = atlases[`/assets/${entry.path.replace(/\.png$/, '.json')}`]?.meta?.rig?.anchors;
  return { frames, width: entry.width, height: entry.height, ...(anims ? { anims } : {}), ...(anchors ? { anchors } : {}) };
}

/** Loads one rigged unit sheet by manifest id (character view); undefined if the id is not in the manifest. */
export async function loadSheetById(id: string): Promise<Sheet | undefined> {
  const e = find(id);
  return e ? load(e) : undefined;
}

function required(id: string): AssetEntry {
  const e = find(id);
  if (!e) throw new Error(`asset ${id} missing from manifest`);
  return e;
}

/** `district` picks the backdrop layers; unknown districts use the first district's art. */
export async function loadBattleAssets(roles: string[], district: string): Promise<BattleAssets> {
  const unitSheets = new Map<string, Sheet>();
  const generic = await load(required('unit_dingMen_a'));
  for (const r of new Set(roles)) {
    const e = find(`unit_${r}_a`);
    unitSheets.set(r, e ? await load(e) : generic);
  }
  const boss = await load(required('boss_generic_a'));
  const spark = await load(required('vfx_spark_a'));
  const layers: Texture[] = [];
  for (const layer of ['far', 'mid', 'near']) {
    const e = find(`bg_battle_${district}_${layer}`) ?? required(`bg_battle_laochang_${layer}`);
    layers.push((await load(e)).frames[0]);
  }
  const portrait = required('portrait_card_generic_a');
  const story = await load(required('portrait_story_char00_neutral'));
  return {
    unit: (role) => unitSheets.get(role) ?? generic,
    boss,
    spark: spark.frames,
    pvfx: await loadPvfx(),
    backdrop: layers,
    portraitUrl: urls[`/assets/${portrait.path}`],
    storyPortrait: story.frames[0],
  };
}

const silCache = new WeakMap<Sheet, Texture[]>();

/** Every frame of a sheet as a flat white silhouette (same frame rectangles). Rim light, afterimages and ghosts tint it. */
export function silhouettes(sheet: Sheet): Texture[] {
  const hit = silCache.get(sheet);
  if (hit) return hit;
  const src = sheet.frames[0].source;
  const res = src.resource as CanvasImageSource;
  const c = document.createElement('canvas');
  c.width = src.pixelWidth;
  c.height = src.pixelHeight;
  const g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.drawImage(res, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const on = img.data[i + 3] > 24;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = on ? 255 : 0;
  }
  g.putImageData(img, 0, 0);
  const tex = Texture.from(c);
  tex.source.scaleMode = 'nearest';
  const out = sheet.frames.map((f) => new Texture({ source: tex.source, frame: f.frame.clone() }));
  silCache.set(sheet, out);
  return out;
}
