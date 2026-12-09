// 地盘 city map: 6 districts with their turf nodes, drawn as a pixel map (360x640 virtual). Tap a node to open it.
import { Container, Graphics, Rectangle } from 'pixi.js';
import { VIRTUAL_H, VIRTUAL_W } from '../core/stage';
import { canAttack, currentEraNumber, districtEra } from '../systems';
import type { TurfNodeDef } from '../types';
import type { Game } from '../ui/game';
import { t } from '../ui/i18n';
import { playSfx } from '../ui/sound';
import { COLORS, border, createSnow, label, rect } from './common';

export type NodeStatus = 'owned' | 'pending' | 'open' | 'locked';

export interface MapScene {
  root: Container;
  update(dt: number): void;
  refresh(): void;
  select(nodeId: string | null): void;
  setVisible(v: boolean): void;
}

const COLS = 2;
const PAD = 8;
const GAP = 8;
const DIST_W = (VIRTUAL_W - PAD * 2 - GAP) / COLS; // 168
const HIT = 46; // tap target in virtual px (>= 44)

export function nodeStatus(game: Game, node: TurfNodeDef): NodeStatus {
  const s = game.state;
  if (s.pendingDefense.includes(node.id)) return 'pending';
  if (s.turf[node.id]?.owned) return 'owned';
  return canAttack(s, node.id, game.data).ok ? 'open' : 'locked';
}

const ERA_TINT = [0x262c44, 0x3a2640, 0x2c3a3a];

export function createMap(game: Game, onNode: (nodeId: string) => void, viewH = VIRTUAL_H): MapScene {
  const DIST_H = Math.floor((viewH - PAD * 2 - GAP * 2) / 3);
  const root = new Container();
  const back = new Graphics();
  const snow = createSnow(36, viewH);
  const dynamic = new Container();
  const hit = new Container();
  root.addChild(back, dynamic, snow.layer, hit);

  rect(back, 0, 0, VIRTUAL_W, viewH, COLORS.sky);
  // roads between districts (snowy lanes)
  rect(back, PAD + DIST_W, 0, GAP, viewH, COLORS.roadLine, 0.7);
  for (let r = 1; r < 3; r++) rect(back, 0, PAD + r * (DIST_H + GAP) - GAP, VIRTUAL_W, GAP, COLORS.roadLine, 0.7);

  hit.eventMode = 'static';
  hit.hitArea = new Rectangle(0, 0, VIRTUAL_W, viewH);

  // node centres (virtual px), filled during rebuild so taps can find the nearest node
  const centres: { id: string; x: number; y: number }[] = [];
  let selected: string | null = null;
  let sig = '';
  let time = 0;
  const pulses: { g: Graphics; kind: NodeStatus }[] = [];
  const nodeGfx = new Map<string, Graphics>();

  function signature(): string {
    const s = game.state;
    return [
      currentEraNumber(s, game.data),
      game.data.turf.nodes.map((n) => nodeStatus(game, n)[0]).join(''),
      selected,
    ].join('|');
  }

  function rebuild(): void {
    sig = signature();
    dynamic.removeChildren().forEach((c) => c.destroy({ children: true }));
    centres.length = 0;
    pulses.length = 0;
    nodeGfx.clear();
    const { data, state } = game;
    const eraNow = currentEraNumber(state, data);
    const districts = [...data.turf.districts].sort((a, b) => a.order - b.order);
    districts.forEach((d, di) => {
      const col = di % COLS;
      const row = Math.floor(di / COLS);
      const x = PAD + col * (DIST_W + GAP);
      const y = PAD + row * (DIST_H + GAP);
      const open = districtEra(data, d.id) <= eraNow;
      const g = new Graphics();
      rect(g, x, y, DIST_W, DIST_H, open ? ERA_TINT[(d.era - 1) % 3] : 0x1d2030);
      // faint building blocks inside the district
      for (let k = 0; k < 6; k++) {
        const bx = x + 6 + ((k * 53 + di * 17) % (DIST_W - 36));
        const by = y + DIST_H - 30 - ((k * 31 + di * 11) % 40);
        rect(g, bx, by, 22, 22, 0x000000, 0.18);
      }
      border(g, x, y, DIST_W, DIST_H, open ? COLORS.paper : COLORS.grey, 2);
      dynamic.addChild(g);
      const name = label(d.name, 15, open ? COLORS.paper : 0x8a90a8);
      name.x = x + 8;
      name.y = y + 6;
      dynamic.addChild(name);
      if (!open) {
        const lock = label(t('turf.districtLocked'), 15, 0x8a90a8);
        lock.anchor.set(1, 0);
        lock.x = x + DIST_W - 8;
        lock.y = y + 6;
        dynamic.addChild(lock);
      }
      const nodes = data.turf.nodes.filter((n) => n.district === d.id).sort((a, b) => a.index - b.index);
      const path = new Graphics();
      const pts: { x: number; y: number; n: TurfNodeDef }[] = nodes.map((n, i) => {
        const rowIdx = i < 3 ? 0 : 1;
        const inRow = rowIdx === 0 ? Math.min(3, nodes.length) : nodes.length - 3;
        const slot = rowIdx === 0 ? i : i - 3;
        const span = DIST_W - 24;
        const cx = x + 12 + (span / inRow) * (slot + 0.5);
        const cy = y + Math.round(DIST_H * (rowIdx === 0 ? 0.42 : 0.75));
        return { x: Math.round(cx), y: cy, n };
      });
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const steps = 10;
        for (let s = 1; s < steps; s++) {
          rect(path, a.x + ((b.x - a.x) * s) / steps - 1, a.y + ((b.y - a.y) * s) / steps - 1, 3, 3, COLORS.roadLine);
        }
      }
      dynamic.addChild(path);
      for (const p of pts) {
        const st = nodeStatus(game, p.n);
        const size = p.n.eraBoss ? 30 : 24;
        const fill = st === 'owned' ? COLORS.amber : st === 'pending' ? COLORS.red : st === 'open' ? COLORS.teal : COLORS.grey;
        const ng = new Graphics();
        rect(ng, p.x - size / 2, p.y - size / 2, size, size, fill);
        border(ng, p.x - size / 2, p.y - size / 2, size, size, p.n.eraBoss ? COLORS.red : COLORS.ink, 2);
        if (p.n.eraBoss) rect(ng, p.x - 3, p.y - 3, 6, 6, COLORS.ink);
        dynamic.addChild(ng);
        pulses.push({ g: ng, kind: st });
        nodeGfx.set(p.n.id, ng);
        const idxText = label(String(p.n.index), 12, st === 'locked' ? 0x8a90a8 : 0x0e0e1a, { stroke: { color: 0x000000, width: 0 } });
        idxText.anchor.set(0.5);
        idxText.x = p.x;
        idxText.y = p.y;
        if (!p.n.eraBoss) dynamic.addChild(idxText);
        if (selected === p.n.id) {
          const ring = new Graphics();
          border(ring, p.x - size / 2 - 5, p.y - size / 2 - 5, size + 10, size + 10, 0xffffff, 2);
          dynamic.addChild(ring);
        }
        centres.push({ id: p.n.id, x: p.x, y: p.y });
      }
    });
  }

  hit.on('pointertap', (e) => {
    const { x, y } = e.global;
    let best: { id: string; d: number } | null = null;
    for (const c of centres) {
      if (Math.abs(c.x - x) <= HIT / 2 && Math.abs(c.y - y) <= HIT / 2) {
        const d = Math.hypot(c.x - x, c.y - y);
        if (!best || d < best.d) best = { id: c.id, d };
      }
    }
    if (best) {
      playSfx('click');
      // press feedback: the node square dips 2 px for ~2 frames
      const g = nodeGfx.get(best.id);
      if (g) {
        g.y += 2;
        window.setTimeout(() => (g.y -= 2), 70);
      }
      onNode(best.id);
    }
  });

  rebuild();

  return {
    root,
    update(dt) {
      time += dt;
      snow.update(dt);
      for (const p of pulses) {
        if (p.kind === 'open') p.g.alpha = 0.8 + Math.sin(time * 4) * 0.2;
        else if (p.kind === 'pending') p.g.alpha = Math.sin(time * 9) > 0 ? 1 : 0.5;
      }
    },
    refresh() {
      if (signature() !== sig) rebuild();
    },
    select(id) {
      selected = id;
      rebuild();
    },
    setVisible(v) {
      root.visible = v;
    },
  };
}
