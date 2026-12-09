import { describe, expect, it } from 'vitest';
import { createNewGame, defaultData, incomeOf, storyIncomeMultiplier, StoryRunner, validateChapter } from '../src/systems';
import type { GameData } from '../src/systems';
import type { ChapterFile } from '../src/types';

const T0 = 1_700_000_000_000;
const withMods = (mods: { flag: string; businessId: string; mult: number; untilEra: number }[]): GameData => ({
  ...defaultData,
  storyEffects: { incomeModifiers: mods },
});

describe('story income modifier', () => {
  const biz = defaultData.businesses.businesses[0].id;

  it('multiplies income only while its flag is set and the era is within range', () => {
    const data = withMods([{ flag: 'test_flag', businessId: biz, mult: 1.5, untilEra: 1 }]);
    const st = createNewGame(T0, '甲', 0, data, 1);
    st.businesses[biz] = { level: 3 };
    const base = incomeOf(st, biz, T0, data);
    expect(storyIncomeMultiplier(st, biz, data)).toBe(1);
    st.flags.test_flag = true;
    expect(incomeOf(st, biz, T0, data)).toBeCloseTo(base * 1.5);
    // past untilEra: clear every era-1 boss node so era 2 starts
    for (const n of data.turf.nodes) if (n.eraBoss) { st.turf[n.id] = { owned: true, cleared: true }; break; }
    expect(storyIncomeMultiplier(st, biz, data)).toBe(1);
  });

  it('modifiers on the same business stack and leave other businesses alone', () => {
    const other = defaultData.businesses.businesses[1].id;
    const data = withMods([
      { flag: 'a', businessId: biz, mult: 2, untilEra: 3 },
      { flag: 'b', businessId: biz, mult: 0.5, untilEra: 3 },
      { flag: 'a', businessId: other, mult: 3, untilEra: 3 },
    ]);
    const st = createNewGame(T0, '甲', 0, data, 1);
    st.flags.a = true;
    st.flags.b = true;
    expect(storyIncomeMultiplier(st, biz, data)).toBeCloseTo(1);
    st.flags.b = false;
    expect(storyIncomeMultiplier(st, biz, data)).toBe(2);
    expect(storyIncomeMultiplier(st, 'no_such_business', data)).toBe(1);
  });

  it('every shipped modifier names a real business, a positive multiplier and a valid era', () => {
    const mods = defaultData.storyEffects?.incomeModifiers ?? [];
    for (const m of mods) {
      expect(defaultData.businesses.businesses.some((b) => b.id === m.businessId), m.businessId).toBe(true);
      expect(m.mult).toBeGreaterThan(0);
      expect(m.untilEra).toBeGreaterThanOrEqual(1);
      expect(m.untilEra).toBeLessThanOrEqual(defaultData.eras.eras.length);
    }
  });
});

describe('story give: patron favor', () => {
  const patron = defaultData.patrons[0].id;
  const play = (ch: ChapterFile) => {
    const st = createNewGame(T0, '甲', 0, defaultData, 1);
    const r = new StoryRunner(st, defaultData, ch);
    for (let i = 0; i < 20 && r.next().kind !== 'end'; i++);
    return st;
  };

  it('adds and removes favor within the patron limits', () => {
    const up = play({ id: 't', gate: {}, commands: [{ op: 'give', patron, favor: 10 }, { op: 'end' }] });
    expect(up.patrons[patron].favor).toBeGreaterThan(0);
    const down = play({ id: 't', gate: {}, commands: [{ op: 'give', patron, favor: -9999 }, { op: 'end' }] });
    expect(down.patrons[patron].favor).toBe(defaultData.patronsMeta.favorMin);
  });

  it('validation rejects an unknown patron or a patron without favor', () => {
    expect(validateChapter({ id: 't', gate: {}, commands: [{ op: 'give', patron: 'nobody', favor: 1 }] }, defaultData)).not.toEqual([]);
    expect(validateChapter({ id: 't', gate: {}, commands: [{ op: 'give', patron }] }, defaultData)).not.toEqual([]);
  });
});
