import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import zh from '../i18n/zh.json';
import { createInitialState, exportSave, importSave } from '../src/core';
import { launchBattle } from '../src/ui/battleLauncher';
import { createGame, incomeAt, stepGame } from '../src/ui/game';
import { formatRate } from '../src/ui/names';
import { failText } from '../src/ui/dom';
import { defaultData, recruit, squadMembers } from '../src/systems';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}
const uiFiles = [...files('src/ui'), ...files('src/scenes')];

function has(path: string): boolean {
  let cur: unknown = zh;
  for (const k of path.split('.')) cur = (cur as Record<string, unknown> | undefined)?.[k];
  return typeof cur === 'string';
}

function fakeStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe('UI strings', () => {
  it('every i18n key used in src/ui and src/scenes exists in zh.json', () => {
    const groups = Object.keys(zh);
    const missing: string[] = [];
    for (const f of uiFiles) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/'((?:[a-zA-Z]+)(?:\.[a-zA-Z0-9]+)+)'/g)) {
        const key = m[1];
        if (groups.includes(key.split('.')[0]) && !has(key)) missing.push(`${f}: ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('dynamic keys resolve: tabs, gear slots, stats, role blurbs, effect labels, node kinds', () => {
    for (const id of ['hub', 'brothers', 'turf', 'jianghu', 'settings']) expect(has(`tabs.${id}`)).toBe(true);
    for (const s of defaultData.gear.slots) expect(has(`brothers.slots.${s}`)).toBe(true);
    for (const s of defaultData.roles.stats) expect(has(`brothers.stat.${s.id}`)).toBe(true);
    for (const r of defaultData.roles.roles) expect(has(`brothers.roleDesc.${r.id}`)).toBe(true);
    for (const k of ['money', 'heat', 'loyalty', 'reputation']) expect(has(`events.effects.${k}`)).toBe(true);
    for (const k of ['turf.kindStreet', 'turf.kindVenue', 'turf.kindMarket']) expect(has(k)).toBe(true);
  });

  it('no hard-coded Chinese in UI code (comments are fine)', () => {
    const offenders: string[] = [];
    for (const f of uiFiles) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
      if (/[一-鿿]/.test(code)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });

  it('every systems failure reason the UI can hit has a Chinese message', () => {
    expect(failText('not enough money')).toBe(zh.reason['not enough money']);
    expect(failText('some unknown reason')).not.toBe('some unknown reason');
  });
});

describe('rate display', () => {
  it('keeps one decimal below 100 and truncates', () => {
    expect(formatRate(0.5)).toBe('¥0.5');
    expect(formatRate(3.75)).toBe('¥3.7');
    expect(formatRate(7)).toBe('¥7');
    expect(formatRate(0)).toBe('¥0');
    expect(formatRate(12345)).toBe('¥1.23万');
  });
});

describe('game runtime and battle launcher', () => {
  function richGame() {
    const s = createInitialState(1_000_000, 42);
    const game = createGame(s, fakeStore());
    s.money = 100_000;
    for (const n of defaultData.turf.nodes.slice(0, 2)) s.turf[n.id] = { owned: true, cleared: true };
    game.withRng((rng) => {
      for (const role of ['dingMen', 'daShou', 'shenShou']) recruit(s, role, rng, defaultData);
    });
    s.brothers.forEach((b) => (b.assignment = { kind: 'squad' }));
    s.money = 100_000;
    return game;
  }

  it('a step earns money from businesses and turf and advances play time', () => {
    const game = richGame();
    game.state.businesses.bbq_stall = { level: 5 };
    expect(incomeAt(game.state, game.data, game.now())).toBeGreaterThan(0);
    const before = game.state.money;
    stepGame(game, 1);
    expect(game.state.money).toBeGreaterThan(before);
    expect(game.state.clock.playSeconds).toBe(1);
  });

  it('launching a fight on the next node resolves, applies consequences and reports', async () => {
    const game = richGame();
    const node = defaultData.turf.nodes[2];
    const report = await launchBattle({} as HTMLElement, game, { nodeId: node.id, mode: 'fight' });
    expect(report.nodeId).toBe(node.id);
    expect(game.state.stats.battlesWon + (report.won ? 0 : 1)).toBeGreaterThanOrEqual(1);
    expect(game.state.heat).toBeGreaterThan(0); // every battle raises heat
    if (report.won) expect(game.state.turf[node.id]?.owned).toBe(true);
  });

  it('a sweep on a cleared node pays out or is refused when the squad is too weak', async () => {
    const game = richGame();
    const report = await launchBattle({} as HTMLElement, game, { nodeId: defaultData.turf.nodes[0].id, mode: 'sweep' });
    if (report.won) expect(report.money).toBeGreaterThan(0);
    else expect(report.money).toBe(0);
    expect(squadMembers(game.state).length).toBe(3);
  });
});

describe('save import safety', () => {
  it('garbage is rejected and a real export round-trips', () => {
    expect(() => importSave('garbage')).toThrow();
    expect(() => importSave('HCWS1.00000000.AAAA')).toThrow();
    const s = createInitialState(5, 1);
    s.money = 1234;
    expect(importSave(exportSave(s)).money).toBe(1234);
  });
});
