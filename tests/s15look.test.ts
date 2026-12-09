// S15 render-side logic that has no Pixi in it: formation, aura colours, motion profiles, squash snapping.
import { describe, expect, it } from 'vitest';
import { defaultData as D } from '../src/systems/data';
import manifest from '../assets/manifest.json';
import { PLAYER_SCALE, PLAYER_UNIT_ID, formation, type FormationUnit } from '../src/battle/formation';
import { quantScale } from '../src/battle/squash';
import { FX_RECIPES, withRoleFallbacks } from '../src/battle/fx/recipes';
import { PALETTE } from '../src/battle/fx/palette';
import { motionProfile, recipeColour, roleAuraColors } from '../src/battle/fx/auraStyle';

const ally = (id: string, row: 'front' | 'back', slot: number): FormationUnit => ({ id, side: 'ally', row, slot });
const foe = (id: string, row: 'front' | 'back', slot: number): FormationUnit => ({ id, side: 'enemy', row, slot });

describe('formation (view only)', () => {
  const squads: [string, FormationUnit[]][] = [
    ['hero in front', [ally('a', 'front', 0), ally(PLAYER_UNIT_ID, 'front', 1), ally('b', 'front', 2), ally('c', 'back', 0), ally('d', 'back', 1)]],
    ['hero in back', [ally('a', 'front', 0), ally('b', 'front', 1), ally('c', 'front', 2), ally(PLAYER_UNIT_ID, 'back', 0), ally('d', 'back', 1)]],
    ['hero alone', [ally(PLAYER_UNIT_ID, 'front', 0)]],
  ];
  for (const [name, units] of squads) {
    it(`protagonist is front-centre and nobody overlaps: ${name}`, () => {
      const f = formation([...units, foe('e0', 'front', 0)]);
      const hero = f.get(PLAYER_UNIT_ID);
      expect(hero).toMatchObject({ y: 366, row: 'front' });
      const allies = units.map((u) => f.get(u.id)!);
      expect(Math.max(...allies.map((s) => s.x))).toBe(hero!.x); // closest to the enemy
      expect(new Set(allies.map((s) => `${s.x},${s.y}`)).size).toBe(units.length);
    });
  }

  it('without the protagonist the classic staggered layout is kept', () => {
    const f = formation([ally('a', 'front', 0), ally('b', 'front', 1), ally('c', 'front', 2), ally('d', 'back', 0), foe('e', 'back', 2)]);
    expect(f.get('a')).toMatchObject({ x: 150, y: 322 });
    expect(f.get('b')).toMatchObject({ x: 130, y: 366 });
    expect(f.get('c')).toMatchObject({ x: 110, y: 410 });
    expect(f.get('d')).toMatchObject({ x: 76, y: 344 });
    expect(f.get('e')).toMatchObject({ x: 324, y: 410 });
  });

  it('the protagonist scale repeats a source pixel evenly (9/8) and squash snaps to whole pixels', () => {
    expect(PLAYER_SCALE).toBe(1.125);
    expect(48 * PLAYER_SCALE).toBe(54);
    expect(64 * PLAYER_SCALE).toBe(72);
    for (const w of [0.8, 0.88, 0.94, 1, 1.12, 1.2, 1.25]) {
      for (const size of [48, 64, 80]) expect(Number.isInteger(Math.round(size * quantScale(size, w) * 1e6) / 1e6)).toBe(true);
    }
    expect(quantScale(64, 0.001) * 64).toBe(1);
  });
});

describe('fx recipes resolve for every skill', () => {
  const all = withRoleFallbacks(FX_RECIPES, D.skills.skills, D.roles.roles);
  const ults = D.skills.skills.filter((s) => s.kind === 'ultimate');

  it('every ultimate has a recipe, a motion profile and a role aura colour from the palette', () => {
    expect(ults.length).toBeGreaterThan(0);
    for (const u of ults) {
      expect(all[u.id], u.id).toBeTruthy();
      expect(motionProfile(u, all[u.id]).trail, u.id).toBe(true);
      const c = u.role ? roleAuraColors(u.role, all, D.roles.roles) : undefined;
      if (c) expect(PALETTE.includes(c.core), `${u.id} ${c.core.toString(16)}`).toBe(true);
    }
  });

  it('every role resolves aura colours, even if its recipe has no colour', () => {
    for (const r of D.roles.roles) {
      const c = roleAuraColors(r.id, all, D.roles.roles);
      expect(PALETTE.includes(c.core), r.id).toBe(true);
    }
    expect(PALETTE.includes(roleAuraColors('unknown_role', {}, []).core)).toBe(true);
  });

  it('every skill (any kind) gets a sane motion profile', () => {
    for (const s of D.skills.skills) {
      const m = motionProfile(s, all[s.id]);
      for (const v of [m.squash.x, m.squash.y, m.stretch.x, m.stretch.y]) expect(v).toBeGreaterThan(0.6);
      expect(m.squash.y).toBeLessThan(1);
      expect(m.streaks).toBeGreaterThan(0);
    }
    expect(motionProfile(undefined).squash.y).toBeLessThan(1);
  });

  it('an explicit aura colour in a recipe wins, and a bad one is ignored', () => {
    expect(recipeColour({ id: 'x', aura: { color: 'red' }, cast: [{ op: 'flash', color: 'ice' }] })).toBe(0xe83b3b);
    expect(recipeColour({ id: 'x', aura: { color: 'nope' } })).toBeUndefined();
    expect(recipeColour({ id: 'x', cast: [{ op: 'flash', color: 'white' }, { op: 'ring', color: 'gold' }] })).toBe(0xf9c22b);
  });

  it('the hit-spark sheet the hit effects use is in the manifest', () => {
    const e = (manifest as { assets: { id: string; frames: number; status: string }[] }).assets.find((a) => a.id === 'vfx_spark_a');
    expect(e?.frames).toBeGreaterThan(1);
  });
});
