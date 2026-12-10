// VFX recipes (data/fx) only use ops, colours and skills that exist; quality halves particle counts.
import { describe, expect, it } from 'vitest';
import { FX_OPS, FX_RECIPES, withRoleFallbacks } from '../src/battle/fx/recipes';
import { PALETTE, colorOf } from '../src/battle/fx/palette';
import { fxQuality } from '../src/battle/fx/quality';
import { defaultData } from '../src/systems/data';

const ULTS = defaultData.skills.skills.filter((s) => s.kind === 'ultimate');

describe('fx recipes', () => {
  it('every role ultimate has a recipe', () => {
    const all = withRoleFallbacks(FX_RECIPES, defaultData.skills.skills, defaultData.roles.roles);
    for (const u of ULTS) expect(all[u.id], u.id).toBeTruthy();
  });

  it('only use known ops, known skills and palette colours', () => {
    for (const r of Object.values(FX_RECIPES)) {
      expect(defaultData.skills.skills.some((s) => s.id === r.id), r.id).toBe(true);
      for (const op of [...(r.cast ?? []), ...(r.attack ?? []), ...(r.hit ?? [])]) {
        expect((FX_OPS as readonly string[]).includes(op.op), `${r.id}: ${op.op}`).toBe(true);
        const cols = [op.color, ...(Array.isArray(op.colors) ? op.colors : [])].filter((c) => typeof c === 'string') as string[];
        for (const c of cols) expect(PALETTE.includes(colorOf(c, -1)), `${r.id}: colour ${c}`).toBe(true);
      }
    }
  });

  it('timings are sane', () => {
    for (const r of Object.values(FX_RECIPES)) {
      for (const [k, v] of Object.entries(r.timing ?? {})) if (typeof v === 'number') expect(v, `${r.id}.${k}`).toBeGreaterThanOrEqual(0);
      expect(r.timing?.windup ?? 0).toBeLessThan(r.id === 'sig_liehu' ? 1.7 : 1.3); // the guns telegraph for a full second; the rifle holds its breath longer
    }
  });
});

describe('fx quality', () => {
  it('defaults to high, 低 halves counts, unknown values fall back to high', () => {
    fxQuality.set(undefined);
    expect(fxQuality.mult).toBe(1);
    fxQuality.set('low');
    expect(fxQuality.low).toBe(true);
    expect(fxQuality.mult).toBe(0.5);
    fxQuality.set('high');
    expect(fxQuality.low).toBe(false);
  });
});
