// Loads the battle's textures from assets/manifest.json (placeholders today, real art later with the same ids).
import { Assets, Rectangle, Texture } from 'pixi.js';
import manifest from '../../assets/manifest.json';
import type { AssetEntry, AssetManifest } from '../types';

// Vite turns each PNG into a base-relative, cache-friendly URL; keys look like "/assets/units/x.png".
const urls = import.meta.glob('/assets/**/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const entries = (manifest as AssetManifest).assets;
// Atlas JSON of rigged units and bosses (tools/rig); keys look like "/assets/units/unit_daShou_a.json".
const atlases = import.meta.glob('/assets/{units,bosses}/*.json', { import: 'default', eager: true }) as Record<
  string,
  { meta?: { rig?: { anims?: Record<string, SheetAnim> } } }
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
}

export interface BattleAssets {
  /** unit sheet per role id (falls back to the generic body) */
  unit(role: string): Sheet;
  boss: Sheet;
  /** far, mid, near */
  backdrop: Texture[];
  portraitUrl: string;
  storyPortrait: Texture;
}

function find(id: string): AssetEntry | undefined {
  return entries.find((a) => a.id === id);
}

async function load(entry: AssetEntry): Promise<Sheet> {
  const tex = (await Assets.load(urls[`/assets/${entry.path}`])) as Texture;
  tex.source.scaleMode = 'nearest';
  const frames: Texture[] = [];
  for (let i = 0; i < entry.frames; i++) {
    frames.push(new Texture({ source: tex.source, frame: new Rectangle(i * entry.width, 0, entry.width, entry.height) }));
  }
  const anims = atlases[`/assets/${entry.path.replace(/\.png$/, '.json')}`]?.meta?.rig?.anims;
  return { frames, width: entry.width, height: entry.height, ...(anims ? { anims } : {}) };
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
    backdrop: layers,
    portraitUrl: urls[`/assets/${portrait.path}`],
    storyPortrait: story.frames[0],
  };
}
