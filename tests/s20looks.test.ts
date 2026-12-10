// S20: character variety. Looks are derived from ids (stable), hand-picked for gacha recruits, and enemies wear their gang's colours.
import { describe, expect, it } from 'vitest';
import { defaultData as D, lookForBrother, lookForEnemy } from '../src/systems';
import { buildEnemySquad } from '../src/battle';
import { artDef } from '../src/battle/looks';
import type { BrotherState } from '../src/types';

const bro = (id: string, role: string, o: Partial<BrotherState> = {}): BrotherState => ({
  id, kind: 'recruit', role, baseStats: { attack: 1, vitality: 1, agility: 1, wisdom: 1 }, breakthroughs: [], level: 1, loyalty: 50, assignment: { kind: 'idle' }, gear: {}, ...o,
});

describe('looks', () => {
  it('every art id used by pools and hand-picked looks exists, and the palettes they name exist', () => {
    const L = D.looks;
    const arts = [...L.pools.head, ...L.pools.acc, ...L.pools.enemyHead, ...L.pools.enemyAcc, ...Object.values(L.pools.weapons).flat(), ...Object.values(L.pools.enemyWeapons).flat(),
      ...Object.values(L.gacha).flatMap((g) => [g.head, ...g.acc]), ...L.pools.outer.flatMap((o) => (o.extra ? [o.extra] : []))].filter((a) => a !== 'none');
    for (const a of arts) expect(artDef(a), a).toBeDefined();
    const pals = new Set(D.palettes.variants.map((v) => v.id));
    for (const o of L.pools.outer) expect(pals.has(o.palette), o.palette).toBe(true);
    for (const g of L.pools.gangPalettes) expect(pals.has(g), g).toBe(true);
    for (const [id, art] of Object.entries(L.art)) for (const row of art.rows) expect([...row].every((c) => c === '.' || c in L.palette), id).toBe(true);
  });
  it('a brother always has the same look; recruits vary; story brothers and the hero keep their sheet', () => {
    const a = bro('xd_1', 'dingMen');
    expect(lookForBrother(a, D)).toEqual(lookForBrother({ ...a }, D));
    const heads = new Set(Array.from({ length: 80 }, (_, i) => lookForBrother(bro(`xd_${i}`, 'dingMen'), D).head));
    expect(heads.size).toBeGreaterThan(5);
    expect(lookForBrother(bro('player', 'daShou', { kind: 'story' }), D)).toMatchObject({ head: 'none', acc: [], palette: 'base', heavy: false });
    expect(lookForBrother(bro('char01', 'daShou', { kind: 'story' }), D).weapon).toBeUndefined();
  });
  it('a saved look seed overrides the id', () => {
    const base = lookForBrother(bro('xd_5', 'shenShou'), D);
    const seeded = Array.from({ length: 30 }, (_, k) => lookForBrother(bro('xd_5', 'shenShou', { look: k }), D).head);
    expect(new Set(seeded).size).toBeGreaterThan(2);
    expect(base).toEqual(lookForBrother(bro('xd_5', 'shenShou', { look: undefined }), D));
  });
  it('weapons only go on sheets that do not already hold one', () => {
    for (const role of D.looks.roleBaked) for (let i = 0; i < 20; i++) expect(lookForBrother(bro(`x${i}`, role), D).weapon).toBeUndefined();
    const w = new Set(Array.from({ length: 60 }, (_, i) => lookForBrother(bro(`x${i}`, 'junShi'), D).weapon));
    expect([...w].sort()).toEqual(['bottle', 'firecrackers', 'lime']);
  });
  it('gacha recruits wear their hand-picked look', () => {
    const g = bro('g1', 'daShou', { kind: 'gacha', gacha: { recruitId: 'hamajing', rarity: 'fine', stars: 1 } });
    expect(lookForBrother(g, D)).toMatchObject({ head: 'slick', acc: ['shades'], palette: 'leather' });
    expect(lookForBrother({ ...g, gacha: { recruitId: 'tiedan', rarity: 'common', stars: 1 } }, D).heavy).toBe(true);
    for (const r of D.gacha.recruits) expect(D.looks.gacha[r.id], r.id).toBeDefined();
  });
  it('enemies wear the rival gangs\' dark palettes, varied by type and slot', () => {
    const gang = new Set(D.looks.pools.gangPalettes);
    const looks = Array.from({ length: 40 }, (_, i) => lookForEnemy(`e1_hunhun`, 'shenShou', i, D));
    for (const l of looks) expect(gang.has(l.palette)).toBe(true);
    expect(new Set(looks.map((l) => l.palette)).size).toBeGreaterThan(1);
    const node = D.turf.nodes[3];
    const squad = buildEnemySquad(node, D);
    expect(squad.every((u) => u.look && u.palette && gang.has(u.palette))).toBe(true);
    const boss = buildEnemySquad(D.turf.nodes.find((n) => n.eraBoss)!, D).find((u) => u.boss)!;
    expect(boss.look).toBeUndefined();
  });
});
