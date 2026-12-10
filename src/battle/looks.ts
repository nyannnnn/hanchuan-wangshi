// S20: draws a unit's look (hat, accessories, weapon, outerwear extra) as small pixel sprites riding on the sheet's per-frame
// anchors (meta.rig.anchors, written by tools/rig/anchors.py), so every look moves exactly like the body and no sheet is baked
// per look. Art is text in data/looks.json; each art becomes one Texture, cached for the whole session.
import { Container, Sprite, Texture } from 'pixi.js';
import looksFile from '../../data/looks.json';
import type { LookArt, LookSpec, LooksFile } from '../types';
import type { Sheet } from './assets';

const L = looksFile as unknown as LooksFile;
const texCache = new Map<string, Texture | null>();

/** Texture of one art id (null for 'none' or unknown ids). Built once per session. */
export function artTexture(id: string): Texture | null {
  if (texCache.has(id)) return texCache.get(id) ?? null;
  const art: LookArt | undefined = L.art[id];
  if (!art || typeof document === 'undefined') {
    texCache.set(id, null);
    return null;
  }
  const w = Math.max(...art.rows.map((r) => r.length));
  const h = art.rows.length;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  art.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const hex = L.palette[row[x]];
      if (!hex) continue;
      g.fillStyle = `#${hex}`;
      g.fillRect(x, y, 1, 1);
    }
  });
  const tex = Texture.from(c);
  tex.source.scaleMode = 'nearest';
  texCache.set(id, tex);
  return tex;
}

export const artDef = (id: string): LookArt | undefined => L.art[id];

type Anchor = [number, number, number];
export interface SheetAnchors { head: Anchor[]; neck: Anchor[]; torso: Anchor[]; hand: Anchor[]; headSize: [number, number]; torsoSize: [number, number] }

/** Angle at which a weapon drawn pointing right rests in the grip (matches the baked bat of the rig: up and forward). */
const WEAPON_REST_DEG = -28;

interface Piece { sprite: Sprite; art: LookArt; anchor: 'head' | 'neck' | 'torso' | 'hand'; rotate: boolean }

export class LookRig {
  private readonly pieces: Piece[] = [];
  private readonly anchors: SheetAnchors | undefined;

  constructor(readonly body: Container, sheet: Sheet, readonly look: LookSpec) {
    this.anchors = sheet.anchors as SheetAnchors | undefined;
    if (!this.anchors) return;
    const add = (id: string | undefined, anchor: Piece['anchor'], rotate: boolean) => {
      if (!id) return;
      const art = L.art[id];
      const tex = artTexture(id);
      if (!art || !tex) return;
      const s = new Sprite(tex);
      s.anchor.set(0, 0);
      s.pivot.set(art.pivot[0], art.pivot[1]);
      body.addChild(s);
      this.pieces.push({ sprite: s, art, anchor, rotate });
    };
    add(look.extra, L.art[look.extra ?? '']?.slot === 'torso' ? 'torso' : 'neck', false);
    if (look.weapon) add(look.weapon, 'hand', true);
    for (const a of look.acc) add(a, L.art[a]?.slot === 'neck' ? 'neck' : L.art[a]?.slot === 'torso' ? 'torso' : 'head', false);
    add(look.head === 'none' ? undefined : look.head, 'head', false);
  }

  get active(): boolean { return this.pieces.length > 0; }

  /** Moves every piece to its anchor for sheet frame `i` (frame pixels: 48 wide, feet at the bottom edge). */
  setFrame(i: number, frameW: number, frameH: number): void {
    const a = this.anchors;
    if (!a) return;
    for (const p of this.pieces) {
      const pt = a[p.anchor][i] ?? a[p.anchor][0];
      const x = pt[0];
      const y = pt[1];
      p.sprite.position.set(Math.round(x - frameW / 2), Math.round(y - frameH));
      const rest = p.anchor === 'hand' ? WEAPON_REST_DEG : 0;
      p.sprite.rotation = p.rotate || Math.abs(pt[2]) >= 10 ? ((rest + pt[2]) * Math.PI) / 180 : 0;
    }
  }
}
