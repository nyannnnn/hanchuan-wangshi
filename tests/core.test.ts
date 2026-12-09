import { describe, expect, it } from 'vitest';
import {
  BACKUP_KEY, OFFLINE_CAP_SECONDS, Rng, SAVE_KEY, SAVE_VERSION, SaveError, applyOffline, clampElapsed,
  createInitialState, createLoop, exportSave, importSave, loadGame, migrate, saveGame, startAutosave,
  type StorageLike,
} from '../src/core';

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const T0 = 1_700_000_000_000;

describe('rng', () => {
  it('is deterministic per seed and resumable from state', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
    const resumed = new Rng(a.state);
    expect(resumed.next()).toBe(a.next());
  });
  it('stays in range', () => {
    const r = new Rng(1);
    for (let i = 0; i < 1000; i++) {
      const v = r.int(3, 5);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(5);
    }
  });
});

describe('save/load', () => {
  it('round-trips and writes a backup of the previous save', () => {
    const st = fakeStorage();
    const s = createInitialState(T0, 7);
    s.money = 100;
    saveGame(s, st, T0 + 1000);
    expect(st.data.has(BACKUP_KEY)).toBe(false);
    s.money = 250;
    saveGame(s, st, T0 + 2000);
    expect(JSON.parse(st.data.get(BACKUP_KEY)!).money).toBe(100);
    const loaded = loadGame(st)!;
    expect(loaded.source).toBe('save');
    expect(loaded.state.money).toBe(250);
    expect(loaded.state.clock.lastSeenAt).toBe(T0 + 2000);
  });

  it('falls back to the backup when the main save is corrupt', () => {
    const st = fakeStorage();
    const s = createInitialState(T0, 7);
    s.money = 100;
    saveGame(s, st, T0);
    s.money = 200;
    saveGame(s, st, T0);
    st.data.set(SAVE_KEY, '{"version":1,"mon'); // truncated write
    const loaded = loadGame(st)!;
    expect(loaded.source).toBe('backup');
    expect(loaded.state.money).toBe(100);
  });

  it('does not overwrite a good backup with a corrupt save', () => {
    const st = fakeStorage();
    const s = createInitialState(T0, 7);
    saveGame(s, st, T0);
    saveGame(s, st, T0); // backup is now good
    const good = st.data.get(BACKUP_KEY);
    st.data.set(SAVE_KEY, 'garbage');
    saveGame(s, st, T0);
    expect(st.data.get(BACKUP_KEY)).toBe(good);
  });

  it('returns null when nothing usable exists', () => {
    expect(loadGame(fakeStorage())).toBeNull();
    const st = fakeStorage();
    st.data.set(SAVE_KEY, '[]');
    st.data.set(BACKUP_KEY, '{"version":1}');
    expect(loadGame(st)).toBeNull();
  });
});

describe('migrations', () => {
  it('runs each step in order up to the target version', () => {
    const old = { ...createInitialState(T0, 1), version: 1 } as unknown as Record<string, unknown>;
    const migrations = {
      1: (s: Record<string, unknown>) => ({ ...s, money: (s.money as number) + 10 }),
      2: (s: Record<string, unknown>) => ({ ...s, fame: (s.fame as number) + 5 }),
    };
    const out = migrate(old, migrations, 3);
    expect(out.version).toBe(3);
    expect(out.money).toBe(10);
    expect(out.fame).toBe(5);
  });
  it('rejects newer, unknown and malformed saves', () => {
    const s = createInitialState(T0, 1);
    expect(() => migrate({ ...s, version: SAVE_VERSION + 1 })).toThrow(SaveError);
    expect(() => migrate({ ...s, version: 0 })).toThrow(SaveError);
    expect(() => migrate({ version: SAVE_VERSION })).toThrow(SaveError);
    expect(() => migrate(null)).toThrow(SaveError);
  });
});

describe('export/import', () => {
  it('round-trips, including Chinese names and stray whitespace', () => {
    const s = createInitialState(T0, 9);
    s.player.name = '老王';
    s.money = 12345;
    const code = exportSave(s);
    expect(code.startsWith('HCWS1.')).toBe(true);
    expect(importSave(`  ${code.slice(0, 20)}\n${code.slice(20)} `)).toEqual(s);
  });
  it('rejects damaged or foreign codes', () => {
    const code = exportSave(createInitialState(T0, 9));
    expect(() => importSave(code.slice(0, -4))).toThrow(SaveError);
    expect(() => importSave('hello')).toThrow(SaveError);
    expect(() => importSave(code.replace('HCWS1', 'XXXX'))).toThrow(SaveError);
  });
});

describe('offline progress', () => {
  const rates = { incomePerSec: 10, heatDecayPerSec: 0.01 };

  it('credits elapsed time at 100%', () => {
    const s = createInitialState(T0, 1);
    s.heat = 50;
    const sum = applyOffline(s, T0 + 600_000, rates, new Rng(1));
    expect(sum.creditedSeconds).toBe(600);
    expect(s.money).toBe(6000);
    expect(s.stats.totalMoneyEarned).toBe(6000);
    expect(sum.heatBefore).toBe(50);
    expect(s.heat).toBeCloseTo(44);
    expect(sum.capped).toBe(false);
    expect(s.clock.lastSeenAt).toBe(T0 + 600_000);
  });

  it('clamps to the 8-hour cap', () => {
    const s = createInitialState(T0, 1);
    const sum = applyOffline(s, T0 + 30 * 24 * 3600_000, rates, new Rng(1));
    expect(sum.creditedSeconds).toBe(OFFLINE_CAP_SECONDS);
    expect(sum.capped).toBe(true);
    expect(s.money).toBe(10 * OFFLINE_CAP_SECONDS);
  });

  it('gains nothing when the clock moves backwards, and resets the window', () => {
    const s = createInitialState(T0, 1);
    const sum = applyOffline(s, T0 - 3600_000, rates, new Rng(1));
    expect(sum.creditedSeconds).toBe(0);
    expect(s.money).toBe(0);
    expect(s.clock.lastSeenAt).toBe(T0 - 3600_000);
  });

  it('never takes heat below 0 and handles junk input', () => {
    const s = createInitialState(T0, 1);
    s.heat = 1;
    applyOffline(s, T0 + 3600_000, rates, new Rng(1));
    expect(s.heat).toBe(0);
    expect(clampElapsed(NaN)).toBe(0);
    expect(clampElapsed(Infinity)).toBe(0);
    expect(clampElapsed(-5)).toBe(0);
  });

  it('runs the counterattack hook with the credited time', () => {
    const s = createInitialState(T0, 1);
    let seen = -1;
    const sum = applyOffline(
      s, T0 + 1000_000,
      { ...rates, counterattacks: (_s, secs) => ((seen = secs), ['x']) },
      new Rng(1),
    );
    expect(seen).toBe(1000);
    expect(sum.counterattacks).toEqual(['x']);
  });
});

describe('loop and autosave', () => {
  it('steps at a fixed rate and drops oversized gaps', () => {
    let cb: ((t: number) => void) | null = null;
    const steps: number[] = [];
    const loop = createLoop({
      step: (dt) => steps.push(dt),
      stepMs: 100,
      maxFrameMs: 1000,
      schedule: (f) => ((cb = f), 1),
      cancel: () => {},
    });
    loop.start();
    const t = performance.now();
    cb!(t + 250);
    expect(steps).toHaveLength(2);
    cb!(t + 250 + 60_000); // long stall: only maxFrameMs simulated
    expect(steps.length).toBe(2 + 10);
    loop.stop();
    expect(loop.running).toBe(false);
  });

  it('autosaves on the timer and when hidden, and cleans up', () => {
    let saves = 0;
    let timerCb: () => void = () => {};
    const listeners: Record<string, () => void> = {};
    const doc = {
      visibilityState: 'visible' as DocumentVisibilityState,
      addEventListener: (n: string, f: () => void) => void (listeners[n] = f),
      removeEventListener: (n: string) => void delete listeners[n],
    };
    const win = { addEventListener: (n: string, f: () => void) => void (listeners[n] = f), removeEventListener: (n: string) => void delete listeners[n] };
    const stop = startAutosave({
      save: () => void saves++,
      documentTarget: doc as never,
      windowTarget: win as never,
      setInterval: (cb) => ((timerCb = cb), 1),
      clearInterval: () => {},
    });
    timerCb();
    expect(saves).toBe(1);
    listeners.visibilitychange();
    expect(saves).toBe(1); // still visible
    doc.visibilityState = 'hidden';
    listeners.visibilitychange();
    expect(saves).toBe(2);
    listeners.pagehide();
    expect(saves).toBe(3);
    stop();
    expect(Object.keys(listeners)).toHaveLength(0);
  });
});
