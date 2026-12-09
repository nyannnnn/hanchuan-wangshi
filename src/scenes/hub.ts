// 街区 hub: a side-scrolling pixel street of the player's businesses (360x640 virtual, tap a building).
import { Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { VIRTUAL_H, VIRTUAL_W } from '../core/stage';
import { isOpen, ownedSlots, visualStage, type GameData } from '../systems';
import type { Game } from '../ui/game';
import { t } from '../ui/i18n';
import { toast } from '../ui/dom';
import { playSfx } from '../ui/sound';
import { COLORS, border, createBursts, createSnow, hasAsset, label, loadAsset, rect } from './common';
import { createHustleView, type HustleView } from './hustleView';

const SLOT_W = 112;
const MARGIN = 36;
const LOCKED_EXTRA = 2;

export interface HubHandlers {
  onBuilding(businessId: string): void;
  onEmptySlot(): void;
}

export interface HubScene {
  root: Container;
  /** Per frame. */
  update(dt: number): void;
  /** Rebuild the street if buildings or their state changed. */
  refresh(): void;
  /** Called after an upgrade/build for the flash + particle burst. */
  celebrate(businessId: string): void;
  setVisible(v: boolean): void;
  /** Active-play layer (task S14): tap coins, combo, walkers, brawls, night market. */
  hustle: HustleView;
}

const TINTS = [0xffffff, 0xffd9a0, 0xa0d8ff, 0xc9ffb0, 0xffb0c0, 0xe0b0ff, 0xfff0a0, 0xb0fff0];
function tintFor(id: string): number {
  let hsh = 0;
  for (let i = 0; i < id.length; i++) hsh = (hsh * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[hsh % TINTS.length];
}

/** Placeholder art: building_<id>_stage<n> if it exists in the manifest, else the generic placeholder. */
async function buildingTexture(id: string, stage: number): Promise<Texture> {
  const want = `building_${id}_stage${Math.min(4, stage + 1)}`;
  return loadAsset(hasAsset(want) ? want : hasAsset(`building_${id}_stage1`) ? `building_${id}_stage1` : 'building_bbq_stage1');
}

type SlotKind = { kind: 'built'; id: string } | { kind: 'free' } | { kind: 'locked' };

function slotList(game: Game): SlotKind[] {
  const { state, data } = game;
  const built = Object.keys(state.businesses);
  const total = Math.max(ownedSlots(state, data), built.length);
  const slots: SlotKind[] = built.map((id) => ({ kind: 'built', id }));
  for (let i = built.length; i < total; i++) slots.push({ kind: 'free' });
  for (let i = 0; i < LOCKED_EXTRA; i++) slots.push({ kind: 'locked' });
  return slots;
}

function signature(game: Game, data: GameData): string {
  const { state } = game;
  const now = game.now();
  const parts = Object.entries(state.businesses).map(([id, b]) => `${id}:${b.level}:${isOpen(state, id, now) ? 1 : 0}`);
  return `${ownedSlots(state, data)}|${parts.join(',')}`;
}

export function createHub(game: Game, handlers: HubHandlers, viewH = VIRTUAL_H): HubScene {
  const GROUND_Y = viewH - 190; // building feet
  const root = new Container();
  const sky = new Graphics();
  const far = new Container();
  const world = new Container();
  const lights = new Container();
  const barrels: Graphics[] = [];
  const snow = createSnow(46, viewH);
  const bursts = createBursts();
  const slotsLayer = new Container();
  const hit = new Container();
  const squashes = new Map<Sprite, { t: number; bx: number; by: number }>();
  const hustle = createHustleView(game, { viewH, groundY: GROUND_Y, sprite: (id) => sprites.get(id), worldX: () => world.x });
  root.addChild(sky, far, world, lights, hustle.back, snow.layer, bursts.layer, hit, hustle.front);
  world.addChild(slotsLayer);

  // --- static backdrop (screen space) ---
  rect(sky, 0, 0, VIRTUAL_W, viewH, COLORS.sky);
  rect(sky, 0, 200, VIRTUAL_W, 90, COLORS.skyLow, 0.35);
  rect(sky, 0, 290, VIRTUAL_W, 90, COLORS.skyLow, 0.6);
  rect(sky, 0, 380, VIRTUAL_W, 80, COLORS.skyLow, 0.95);
  // cold moon with a pixel halo
  rect(sky, 262, 62, 36, 36, 0xdfe6f0, 0.08);
  rect(sky, 268, 56, 24, 48, 0xdfe6f0, 0.08);
  rect(sky, 268, 68, 24, 24, 0xdfe6f0, 0.9);
  rect(sky, 274, 62, 12, 36, 0xdfe6f0, 0.9);
  rect(sky, 276, 72, 6, 6, 0xb8c2d8);
  // far skyline silhouettes (parallax 0.3), deterministic heights
  const skyline = new Graphics();
  const farW = VIRTUAL_W * 3;
  let fx = 0;
  let seed = 7;
  while (fx < farW) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    const w = 22 + (seed % 30);
    const hgt = 70 + ((seed >> 8) % 120);
    const base = GROUND_Y - 24;
    rect(skyline, fx, base - hgt, w, hgt, COLORS.far);
    if (seed % 3 === 0) rect(skyline, fx + 4, base - hgt - 22, 5, 22, COLORS.far); // factory chimney
    for (let wy = base - hgt + 8; wy < base - 8; wy += 14) {
      if ((seed >> (wy % 7)) & 1) rect(skyline, fx + 5, wy, 3, 4, COLORS.amberDark);
    }
    fx += w + 3;
  }
  far.addChild(skyline);
  // ground
  const ground = new Graphics();
  rect(ground, 0, GROUND_Y - 24, VIRTUAL_W * 4, 24, COLORS.far); // back wall / fence line
  rect(ground, 0, GROUND_Y, VIRTUAL_W * 4, 56, COLORS.near); // sidewalk
  rect(ground, 0, GROUND_Y, VIRTUAL_W * 4, 4, 0xdfe6f0, 0.35); // snow on the kerb
  rect(ground, 0, GROUND_Y + 56, VIRTUAL_W * 4, 4, COLORS.ink);
  rect(ground, 0, GROUND_Y + 60, VIRTUAL_W * 4, viewH - GROUND_Y - 60, COLORS.road);
  for (let x = 0; x < VIRTUAL_W * 4; x += 56) rect(ground, x, GROUND_Y + 128, 30, 3, COLORS.roadLine);
  for (let x = 20; x < VIRTUAL_W * 4; x += 150) rect(ground, x, GROUND_Y + 170 + ((x * 7) % 30), 34, 5, 0xffb040, 0.1); // puddles reflecting the lamps
  world.addChildAt(ground, 0);

  // --- scrolling ---
  let scroll = 0;
  let worldW = VIRTUAL_W;
  let dragging = false;
  let dragMoved = 0;
  let startX = 0;
  let startScroll = 0;
  const hitArea = new Graphics();
  rect(hitArea, 0, 0, VIRTUAL_W, viewH, 0x000000, 0.001);
  hit.addChild(hitArea);
  hit.eventMode = 'static';
  hit.hitArea = new Rectangle(0, 0, VIRTUAL_W, viewH);
  const applyScroll = () => {
    const min = Math.min(0, VIRTUAL_W - worldW);
    scroll = Math.max(min, Math.min(0, scroll));
    world.x = Math.round(scroll);
    lights.x = world.x;
    far.x = Math.round(scroll * 0.3);
  };
  hit.on('pointerdown', (e) => {
    dragging = true;
    dragMoved = 0;
    startX = e.global.x;
    startScroll = scroll;
  });
  hit.on('globalpointermove', (e) => {
    if (!dragging) return;
    const dx = e.global.x - startX;
    dragMoved = Math.max(dragMoved, Math.abs(dx));
    scroll = startScroll + dx;
    applyScroll();
  });
  const endDrag = () => {
    dragging = false;
  };
  hit.on('pointerup', endDrag);
  hit.on('pointerupoutside', endDrag);
  // tap resolution happens here (not on the slot sprites) so a drag never opens a building
  hit.on('pointertap', (e) => {
    if (dragMoved > 6) return;
    const x = e.global.x - world.x;
    const y = e.global.y;
    const idx = Math.floor((x - MARGIN) / SLOT_W);
    if (y < GROUND_Y - 150 || y > GROUND_Y + 60 || idx < 0 || idx >= slotKinds.length) return;
    const slot = slotKinds[idx];
    if (slot.kind === 'built') {
      const sp = sprites.get(slot.id);
      if (y < GROUND_Y + 2) {
        // building body: hustle tap (coins, squash). The upgrade sheet opens from the signboard below it.
        if (sp) {
          const q = squashes.get(sp);
          squashes.set(sp, { t: 0.14, bx: q?.bx ?? sp.scale.x, by: q?.by ?? sp.scale.y });
        }
        hustle.tapBusiness(slot.id, e.global.x, e.global.y);
        return;
      }
      playSfx('click');
      // press feedback: the signboard's building dips 2 px and flashes white for ~2 frames
      if (sp) {
        const y0 = sp.y;
        sp.y = y0 + 2;
        sp.tint = 0xffffff;
        window.setTimeout(() => {
          sp.y = y0;
          sp.tint = tintFor(slot.id);
        }, 70);
      }
      handlers.onBuilding(slot.id);
    } else if (slot.kind === 'free') {
      playSfx('click');
      handlers.onEmptySlot();
    } else {
      playSfx('click');
      toast(t('hub.lockedSlotHint'));
    }
  });

  // --- slots ---
  let slotKinds: SlotKind[] = [];
  let sig = '';
  const sprites = new Map<string, Sprite>();
  let token = 0;
  let pendingCelebrate: string | null = null;

  async function rebuild(): Promise<void> {
    const my = ++token;
    const { state, data } = game;
    slotKinds = slotList(game);
    barrels.length = 0;
    sig = signature(game, data);
    worldW = MARGIN * 2 + slotKinds.length * SLOT_W;
    applyScroll();
    const container = new Container();
    const lamp = new Graphics();
    const newSprites = new Map<string, Sprite>();
    for (let i = 0; i < slotKinds.length; i++) {
      const slot = slotKinds[i];
      const cx = MARGIN + i * SLOT_W + SLOT_W / 2;
      if (slot.kind === 'built') {
        const lvl = state.businesses[slot.id].level;
        const tex = await buildingTexture(slot.id, visualStage(lvl, data));
        if (my !== token) return; // a newer rebuild started
        const s = new Sprite(tex);
        s.anchor.set(0.5, 1);
        s.width = 96;
        s.height = 112;
        s.x = cx;
        s.y = GROUND_Y;
        s.tint = tintFor(slot.id);
        const open = isOpen(state, slot.id, game.now());
        if (!open) s.alpha = 0.45;
        container.addChild(s);
        newSprites.set(slot.id, s);
        const def = data.businesses.businesses.find((b) => b.id === slot.id);
        const plate = new Graphics();
        rect(plate, cx - 50, GROUND_Y + 4, 100, 48, 0x14101c, 0.62);
        border(plate, cx - 50, GROUND_Y + 4, 100, 48, COLORS.amberDark, 2);
        rect(plate, cx - 50, GROUND_Y + 50, 100, 2, COLORS.amber);
        container.addChild(plate);
        const name = label(def?.name ?? slot.id, 15);
        name.anchor.set(0.5, 0);
        name.x = cx;
        name.y = GROUND_Y + 8;
        const lv = label(t('hub.level', { n: lvl }), 15, COLORS.amber);
        lv.anchor.set(0.5, 0);
        lv.x = cx;
        lv.y = GROUND_Y + 28;
        container.addChild(name, lv);
        if (!open) {
          const shut = label(t('hub.closed'), 18, 0xff6060);
          shut.anchor.set(0.5, 0.5);
          shut.x = cx;
          shut.y = GROUND_Y - 56;
          container.addChild(shut);
        }
        // warm light spill from open shops
        if (open) rect(lamp, cx - 30, GROUND_Y - 8, 60, 14, COLORS.amber, 0.16);
      } else {
        const g = new Graphics();
        const w = 84;
        const x = cx - w / 2;
        const y = GROUND_Y - 84;
        if (slot.kind === 'free') {
          rect(g, x, y, w, 84, 0x000000, 0.25);
          border(g, x, y, w, 84, COLORS.amber, 2);
          rect(g, cx - 12, GROUND_Y - 46, 24, 4, COLORS.amber);
          rect(g, cx - 2, GROUND_Y - 56, 4, 24, COLORS.amber);
        } else {
          rect(g, x, y, w, 84, 0x000000, 0.35);
          border(g, x, y, w, 84, COLORS.grey, 2);
          rect(g, cx - 8, GROUND_Y - 44, 16, 14, COLORS.grey); // padlock body
          border(g, cx - 5, GROUND_Y - 56, 10, 14, COLORS.grey, 2);
        }
        container.addChild(g);
        const tx = label(t(slot.kind === 'free' ? 'hub.emptySlot' : 'hub.lockedSlot'), 15, slot.kind === 'free' ? COLORS.amber : 0x8a90a8);
        tx.anchor.set(0.5, 0);
        tx.x = cx;
        tx.y = GROUND_Y + 8;
        container.addChild(tx);
      }
      // street lamp every other slot
      if (i % 2 === 0) {
        const lx = MARGIN + i * SLOT_W + SLOT_W - 4;
        rect(lamp, lx, GROUND_Y - 120, 3, 120, COLORS.ink);
        rect(lamp, lx - 8, GROUND_Y - 124, 14, 5, COLORS.ink);
        rect(lamp, lx - 6, GROUND_Y - 119, 10, 3, 0xffd070);
        rect(lamp, lx - 18, GROUND_Y - 116, 38, 90, 0xffb040, 0.06);
        rect(lamp, lx - 10, GROUND_Y - 112, 22, 50, 0xffb040, 0.07);
      }
    }
    container.addChild(lamp);
    // fire barrels on the pavement
    for (let i = 0; i < slotKinds.length; i += 3) {
      const bx = MARGIN + i * SLOT_W + SLOT_W + 6;
      const bar = new Graphics();
      rect(bar, bx, GROUND_Y + 66, 14, 18, 0x5a3a2a);
      border(bar, bx, GROUND_Y + 66, 14, 18, COLORS.ink, 2);
      rect(bar, bx + 3, GROUND_Y + 58, 8, 8, 0xe06020);
      rect(bar, bx + 5, GROUND_Y + 54, 4, 6, 0xffd070);
      rect(bar, bx - 16, GROUND_Y + 46, 46, 44, 0xff9030, 0.1);
      container.addChild(bar);
      barrels.push(bar);
    }
    slotsLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    slotsLayer.addChild(container);
    sprites.clear();
    for (const [k, v] of newSprites) sprites.set(k, v);
    // ground must cover the whole world
    ground.width = Math.max(VIRTUAL_W * 4, worldW);
    if (pendingCelebrate && sprites.has(pendingCelebrate)) {
      const id = pendingCelebrate;
      pendingCelebrate = null;
      celebrateNow(id);
    }
  }

  function celebrateNow(id: string): void {
    const s = sprites.get(id);
    const x = s ? s.x + world.x : VIRTUAL_W / 2;
    const y = s ? s.y - 60 : GROUND_Y - 60;
    bursts.burst(x, y, COLORS.amber, 18);
    bursts.burst(x, y, 0xffffff, 8);
    if (s) {
      s.tint = 0xffffff; // white flash for a moment
      window.setTimeout(() => (s.tint = tintFor(id)), 90);
    }
  }

  void rebuild();
  let time = 0;

  return {
    root,
    update(dt) {
      time += dt;
      snow.update(dt);
      bursts.update(dt);
      // open shops breathe slightly (light flicker)
      barrels.forEach((b, i) => (b.alpha = 0.82 + Math.sin(time * 9 + i * 2) * 0.12 + Math.sin(time * 23 + i) * 0.06));
      for (const s of sprites.values()) if (s.alpha > 0.9) s.alpha = 0.94 + Math.sin(time * 3 + s.x) * 0.06;
      for (const [sp, q] of squashes) {
        q.t -= dt;
        if (q.t <= 0 || sp.destroyed) {
          if (!sp.destroyed) sp.scale.set(q.bx, q.by);
          squashes.delete(sp);
          continue;
        }
        const k = Math.sin((q.t / 0.14) * Math.PI); // press squash: wide and short, then spring back
        sp.scale.set(q.bx * (1 + 0.07 * k), q.by * (1 - 0.1 * k));
      }
      hustle.update(dt);
    },
    hustle,
    refresh() {
      if (signature(game, game.data) !== sig) void rebuild();
    },
    celebrate(id) {
      if (sprites.has(id) && signature(game, game.data) === sig) celebrateNow(id);
      else pendingCelebrate = id; // the building is still being drawn
    },
    setVisible(v) {
      root.visible = v;
    },
  };
}
