// Small code-drawn pixel figures for street walkers and brawlers (task S14). Generic people only.
import { Container, Graphics } from 'pixi.js';

export interface FolkLook {
  coat: number;
  pants: number;
  skin: number;
  hair: number;
  /** Hat colour, or null for bare hair. */
  hat: number | null;
  accent: number;
  /** Carries a bag in the near hand. */
  bag?: boolean;
  /** Spiky hair (punk). */
  spiky?: boolean;
}

export const FOLK_LOOKS: Record<string, FolkLook> = {
  customer: { coat: 0x3f6fb5, pants: 0x2b2d42, skin: 0xe0b090, hair: 0x2a1a14, hat: 0x8a3a3a, accent: 0xe8dcb8 },
  oddjob: { coat: 0x5a7a3a, pants: 0x4a3a2a, skin: 0xd8a47e, hair: 0x3a2a1a, hat: 0xb89a50, accent: 0xc8b070, bag: true },
  punk: { coat: 0x2a2a38, pants: 0x3a3a52, skin: 0xe0b090, hair: 0xd04040, hat: null, accent: 0xd04040, spiky: true },
  hero: { coat: 0x4a5a3a, pants: 0x2f3347, skin: 0xe0b090, hair: 0x1a1a22, hat: null, accent: 0xe0a030 },
};

const S = 2; // each drawn unit is 2 virtual pixels
export const FOLK_W = 12 * S;
export const FOLK_H = 24 * S;
const INK = 0x0e0e1a;

function draw(g: Graphics, look: FolkLook, leg: 0 | 1, mono: number | null): void {
  const c = (color: number) => (mono ?? color);
  const u = (x: number, y: number, w: number, h: number, color: number) => g.rect(x * S, y * S, w * S, h * S).fill(c(color));
  // outline first: every part grown by one unit (drawn in ink), so the figure keeps a dark rim on any background
  const parts: [number, number, number, number][] = [
    [3, 1, 6, 6], [2, 7, 8, 9], [0, 8 + leg, 2, 7], [10, 8 + (1 - leg), 2, 7], [3, 16, 3, 8 - leg], [6, 16, 3, 8 - (1 - leg)],
  ];
  if (mono === null) for (const [x, y, w, h] of parts) u(x - 0.5, y - 0.5, w + 1, h + 1, INK);
  // legs
  u(3, 16, 3, 8 - leg, look.pants);
  u(6, 16, 3, 8 - (1 - leg), look.pants);
  // arms
  u(0, 8 + leg, 2, 7, look.coat);
  u(10, 8 + (1 - leg), 2, 7, look.coat);
  // torso, belt
  u(2, 7, 8, 9, look.coat);
  u(2, 13, 8, 1, look.accent);
  // head
  u(3, 1, 6, 6, look.skin);
  if (look.hat !== null) {
    u(2, 0, 8, 3, look.hat);
    u(2, 3, 2, 1, look.hat);
  } else if (look.spiky) {
    u(3, 1, 6, 2, look.hair);
    u(4, -1, 1, 2, look.hair);
    u(6, -2, 1, 3, look.hair);
    u(8, -1, 1, 2, look.hair);
  } else u(3, 1, 6, 2, look.hair);
  if (mono === null) {
    u(4, 4, 1, 1, INK);
    u(7, 4, 1, 1, INK);
  }
  if (look.bag) u(10, 13 + (1 - leg), 3, 4, mono ?? 0x7a5230);
}

export interface Folk {
  root: Container;
  /** Advance the walk cycle. */
  step(dt: number, walking?: boolean): void;
  /** White silhouette for `sec` seconds (hit flash). */
  flash(sec: number): void;
  /** Face left (-1) or right (1). */
  face(dir: 1 | -1): void;
}

/** A figure standing on its feet at (0, 0) of `root`, with a two-step walk cycle and a white hit flash. */
export function makeFolk(kind: string): Folk {
  const look = FOLK_LOOKS[kind] ?? FOLK_LOOKS.customer;
  const root = new Container();
  const body = new Container();
  const a = new Graphics();
  const b = new Graphics();
  const w = new Graphics();
  draw(a, look, 0, null);
  draw(b, look, 1, null);
  draw(w, look, 0, 0xffffff);
  b.visible = false;
  w.visible = false;
  body.addChild(a, b, w);
  body.pivot.set(FOLK_W / 2, FOLK_H);
  root.addChild(body);
  let t = 0;
  let flashLeft = 0;
  return {
    root,
    step(dt, walking = true) {
      t += dt;
      const f = walking ? Math.floor(t / 0.18) % 2 === 1 : false;
      if (flashLeft > 0) {
        flashLeft -= dt;
        a.visible = b.visible = false;
        w.visible = true;
      } else {
        w.visible = false;
        a.visible = !f;
        b.visible = f;
      }
      body.y = walking && f ? -2 : 0; // little bob
    },
    flash(sec) {
      flashLeft = sec;
    },
    face(dir) {
      body.scale.x = dir;
    },
  };
}
