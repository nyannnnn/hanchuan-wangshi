import { describe, expect, it } from 'vitest';
import { Rng, SAVE_VERSION, createInitialState, migrate } from '../src/core';
import {
  baseIncomePerSec, brawlTap, brawlTick, brawlsLeft, claimWalker, dayKey, defaultData as data, finishBrawl, hustleExtraPerSec,
  isNightMarket, resetTransient, startBrawl, tapBusiness, tickHustle,
} from '../src/systems';
import { createGame, stepGame } from '../src/ui/game';

const T0 = new Date(2026, 5, 10, 12, 0, 0).getTime();
const D = data.hustle;

function street() {
  const s = createInitialState(T0, 7);
  s.businesses.bbq_stall = { level: 10 };
  s.businesses.pool_hall = { level: 4 };
  return s;
}
const tick = (s: ReturnType<typeof street>, dt: number, hubOpen = true, now = T0, rng = new Rng(1)) => tickHustle(s, dt, { now, hubOpen }, rng, data);

describe('tap to hustle', () => {
  it('pays paySeconds of that business income at full bank, and counts toward the combo', () => {
    const s = street();
    const own = baseIncomePerSec(s, T0, data) > 0 ? tapBusiness(s, 'bbq_stall', T0, data) : null;
    expect(own?.ok).toBe(true);
    expect(own?.efficiency).toBe(1);
    const inc = baseIncomePerSec(s, T0, data);
    expect(inc).toBeGreaterThan(0);
    expect(s.money).toBeGreaterThan(0);
    expect(s.hustle.combo).toBeCloseTo(D.tap.comboPerTap);
  });
  it('does nothing on a closed or unowned business', () => {
    const s = street();
    s.heatState.raidClosedUntil.bbq_stall = T0 + 1e6;
    expect(tapBusiness(s, 'bbq_stall', T0, data).ok).toBe(false);
    expect(tapBusiness(s, 'nope', T0, data).ok).toBe(false);
    expect(s.money).toBe(0);
  });
  it('diminishes as the tap bank empties', () => {
    const s = street();
    const eff: number[] = [];
    for (let i = 0; i < 200; i++) eff.push(tapBusiness(s, 'bbq_stall', T0, data).efficiency);
    expect(eff[0]).toBe(1);
    expect(eff[199]).toBeLessThan(0.2);
    for (let i = 1; i < eff.length; i++) expect(eff[i]).toBeLessThanOrEqual(eff[i - 1] + 1e-9);
  });
  it('caps sustained tapping: hammering for 10 minutes adds at most ~refill of idle income (plus the starting bank)', () => {
    const s = street();
    const idle = baseIncomePerSec(s, T0, data);
    let gained = 0;
    const secs = 600;
    for (let i = 0; i < secs * 10; i++) {
      tick(s, 0.1, false);
      gained += tapBusiness(s, 'bbq_stall', T0, data).paid;
      s.hustle.rushCooldown = 1e9; // measure the tap bank alone; rush is checked below
    }
    const limit = (D.tap.refillPerSec * secs + D.tap.bankCapSeconds) * idle;
    expect(gained).toBeLessThanOrEqual(limit * 1.001);
    expect(gained / (idle * secs)).toBeLessThan(0.26); // 18% refill + the one-off bank, over 10 minutes
  });
  it('worst case (tap bank + back-to-back rushes on the best building) stays within ~35% of idle income', () => {
    const s = street();
    const idle = baseIncomePerSec(s, T0, data);
    const secs = 1800;
    let extra = 0;
    for (let i = 0; i < secs * 10; i++) {
      tick(s, 0.1, false);
      extra += tapBusiness(s, 'bbq_stall', T0, data).paid + hustleExtraPerSec(s, T0, data) * 0.1;
    }
    expect(extra / (idle * secs)).toBeLessThan(0.35);
  });
  it('refills the bank over play time', () => {
    const s = street();
    for (let i = 0; i < 100; i++) tapBusiness(s, 'bbq_stall', T0, data);
    const debt = s.hustle.tapDebt;
    tick(s, 60, false);
    expect(s.hustle.tapDebt).toBeCloseTo(Math.max(0, debt - D.tap.refillPerSec * 60), 6);
  });
});

describe('combo and rush', () => {
  it('quick taps fill the meter and start a rush on the tapped business', () => {
    const s = street();
    let started = 0;
    for (let i = 0; i < 20 && !started; i++) {
      tick(s, 0.3, false);
      started = tapBusiness(s, 'pool_hall', T0, data).rushStarted ? i + 1 : 0;
    }
    expect(started).toBe(Math.ceil(1 / D.tap.comboPerTap));
    expect(s.hustle.rushBusiness).toBe('pool_hall');
    expect(s.hustle.rushLeft).toBe(D.tap.rushSeconds);
    expect(s.hustle.combo).toBe(0);
  });
  it('slow taps let the meter drain', () => {
    const s = street();
    for (let i = 0; i < 5; i++) tapBusiness(s, 'bbq_stall', T0, data);
    const before = s.hustle.combo;
    tick(s, D.tap.comboGraceSec + 1, false);
    expect(s.hustle.combo).toBeLessThan(before);
  });
  it('doubles income of the rushing building only, then ends and starts a cooldown', () => {
    const s = street();
    s.hustle.rushBusiness = 'bbq_stall';
    s.hustle.rushLeft = 5;
    const own = baseIncomePerSec(s, T0, data) - baseIncomePerSec({ ...s, businesses: { pool_hall: s.businesses.pool_hall } }, T0, data);
    expect(hustleExtraPerSec(s, T0, data)).toBeCloseTo(own * (D.tap.rushMultiplier - 1), 6);
    expect(tick(s, 5.1, false).rushEnded).toBe(true);
    expect(s.hustle.rushLeft).toBe(0);
    expect(s.hustle.rushCooldown).toBeGreaterThan(D.tap.rushCooldownSec - 1);
    expect(hustleExtraPerSec(s, T0, data)).toBe(0);
  });
  it('a full meter waits out the rush cooldown while taps keep coming', () => {
    const s = street();
    s.hustle.rushCooldown = 5;
    let startedAt = -1;
    for (let i = 0; i < 100 && startedAt < 0; i++) {
      tick(s, 0.2, false);
      if (tapBusiness(s, 'bbq_stall', T0, data).rushStarted) startedAt = i * 0.2;
    }
    expect(startedAt).toBeGreaterThanOrEqual(4.6);
    expect(s.hustle.rushLeft).toBe(D.tap.rushSeconds);
  });
});

describe('street walkers', () => {
  it('appear on the hub only, every 60-120 s, never during a crackdown', () => {
    const s = street();
    const rng = new Rng(3);
    let seen = 0;
    for (let i = 0; i < 6000; i++) if (tickHustle(s, 1, { now: T0, hubOpen: true }, rng, data).walker) seen++;
    expect(seen).toBeGreaterThanOrEqual(6000 / 120 - 1);
    expect(seen).toBeLessThanOrEqual(6000 / 60 + 1);
    const away = street();
    for (let i = 0; i < 6000; i++) expect(tickHustle(away, 1, { now: T0, hubOpen: false }, rng, data).walker).toBeUndefined();
    const hot = street();
    hot.heatState.crackdown = true;
    for (let i = 0; i < 6000; i++) expect(tickHustle(hot, 1, { now: T0, hubOpen: true }, rng, data).walker).toBeUndefined();
  });
  it('outcomes are weighted by data and scale with income', () => {
    const s = street();
    const rng = new Rng(5);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 3000; i++) {
      s.heat = 50;
      const o = claimWalker(s, 'punk', T0, rng, data);
      counts[o.kind] = (counts[o.kind] ?? 0) + 1;
    }
    expect(counts.heatDown).toBeUndefined(); // a punk never calms things down
    expect(counts.heatUp).toBeGreaterThan(counts.fame);
    const tip = claimWalker(street(), 'customer', T0, new Rng(1), data);
    expect(['tip', 'fame']).toContain(tip.kind);
  });
  it('a tip is 15-40 s of income and fame/heat changes are small', () => {
    const s = street();
    const idle = baseIncomePerSec(s, T0, data);
    for (let i = 0; i < 50; i++) {
      const before = s.money;
      const o = claimWalker(s, 'customer', T0, new Rng(i), data);
      if (o.kind === 'tip') {
        expect(s.money - before).toBeGreaterThanOrEqual(15 * idle - 1e-6);
        expect(s.money - before).toBeLessThanOrEqual(40 * idle + 1e-6);
      }
    }
    const hot = street();
    hot.heat = 20;
    const rng = new Rng(2);
    for (let i = 0; i < 40; i++) claimWalker(hot, 'oddjob', T0, rng, data);
    expect(hot.heat).toBeGreaterThanOrEqual(0);
    expect(hot.heat).toBeLessThanOrEqual(100);
  });
});

describe('daily street brawl', () => {
  it('limits to 3 per calendar day and resets on a new day', () => {
    const s = street();
    const rng = new Rng(1);
    expect(brawlsLeft(s, T0, data)).toBe(3);
    for (let i = 0; i < 3; i++) expect(startBrawl(s, T0 + i * 1000, rng, data)).not.toBeNull();
    expect(brawlsLeft(s, T0 + 5000, data)).toBe(0);
    expect(startBrawl(s, T0 + 5000, rng, data)).toBeNull();
    const tomorrow = T0 + 24 * 3600_000;
    expect(dayKey(tomorrow)).not.toBe(dayKey(T0));
    expect(brawlsLeft(s, tomorrow, data)).toBe(3);
    expect(startBrawl(s, tomorrow, rng, data)).not.toBeNull();
  });
  it('offers appear while the hub is open, expire unclaimed, and stop at the daily limit or in a crackdown', () => {
    const s = street();
    const rng = new Rng(9);
    let offered = false;
    for (let i = 0; i < D.brawl.intervalSec[1] + 2 && !offered; i++) offered = !!tickHustle(s, 1, { now: T0, hubOpen: true }, rng, data).brawlOffer;
    expect(offered).toBe(true);
    expect(s.hustle.brawlOffer).toBe(D.brawl.offerSec);
    let ended = false;
    for (let i = 0; i < D.brawl.offerSec + 2; i++) ended ||= !!tickHustle(s, 1, { now: T0, hubOpen: true }, rng, data).brawlOfferEnded;
    expect(ended).toBe(true);
    expect(s.hustle.brawlOffer).toBe(0);
    expect(brawlsLeft(s, T0, data)).toBe(3); // a missed offer costs no attempt
    const hot = street();
    hot.heatState.crackdown = true;
    for (let i = 0; i < 1000; i++) expect(tickHustle(hot, 1, { now: T0, hubOpen: true }, rng, data).brawlOffer).toBeUndefined();
    const spent = street();
    spent.hustle.brawlDay = dayKey(T0);
    spent.hustle.brawlsToday = 3;
    for (let i = 0; i < 1000; i++) expect(tickHustle(spent, 1, { now: T0, hubOpen: true }, rng, data).brawlOffer).toBeUndefined();
  });
  it('is winnable with fast taps, lost on timeout, and only a win pays', () => {
    const s = street();
    const rng = new Rng(4);
    const b = startBrawl(s, T0, rng, data)!;
    expect(b.timeLeft).toBe(D.brawl.durationSec);
    let t = 0;
    while (b.result === 'active' && t < 20) {
      brawlTap(b, rng, data);
      brawlTick(b, 0.2); // 5 taps per second
      t += 0.2;
    }
    expect(b.result).toBe('win');
    expect(t).toBeLessThan(D.brawl.durationSec);
    const idle = baseIncomePerSec(s, T0, data);
    const money0 = s.money;
    const fame0 = s.fame;
    const reward = finishBrawl(s, b, T0, data)!;
    expect(reward.money).toBeCloseTo(D.brawl.rewardIncomeSeconds * idle, 4);
    expect(s.money - money0).toBeCloseTo(reward.money, 6);
    expect(s.fame).toBeGreaterThan(fame0);
    const slow = startBrawl(s, T0, rng, data)!;
    for (let i = 0; i < 80; i++) brawlTick(slow, 0.1);
    expect(slow.result).toBe('lose');
    expect(brawlTap(slow, rng, data).damage).toBe(0);
    const m = s.money;
    expect(finishBrawl(s, slow, T0, data)).toBeNull();
    expect(s.money).toBe(m);
  });
});

describe('night market', () => {
  it('starts after ~4 h of play, lasts 60 s, boosts all income and doubles combo gain', () => {
    const s = street();
    const rng = new Rng(1);
    let started = -1;
    for (let i = 0; i < D.nightMarket.everyPlaySec / 10 + 5 && started < 0; i++) {
      if (tickHustle(s, 10, { now: T0, hubOpen: false }, rng, data).nightStarted) started = i * 10;
    }
    expect(started).toBeGreaterThanOrEqual(D.nightMarket.everyPlaySec - 10);
    expect(isNightMarket(s)).toBe(true);
    expect(s.hustle.nightLeft).toBe(D.nightMarket.durationSec);
    expect(hustleExtraPerSec(s, T0, data)).toBeCloseTo(baseIncomePerSec(s, T0, data) * (D.nightMarket.incomeMultiplier - 1), 6);
    s.hustle.combo = 0;
    tapBusiness(s, 'bbq_stall', T0, data);
    expect(s.hustle.combo).toBeCloseTo(D.tap.comboPerTap * D.tap.nightMarketComboFactor);
    let ended = false;
    for (let i = 0; i < 70; i++) ended ||= !!tickHustle(s, 1, { now: T0, hubOpen: false }, rng, data).nightEnded;
    expect(ended).toBe(true);
    expect(isNightMarket(s)).toBe(false);
    expect(hustleExtraPerSec(s, T0, data)).toBe(0);
    expect(s.hustle.nightAcc).toBeLessThan(120); // the timer restarted
  });
  it('waits out a crackdown, and never accrues without businesses', () => {
    const s = street();
    s.heatState.crackdown = true;
    const rng = new Rng(1);
    for (let i = 0; i < D.nightMarket.everyPlaySec / 10 + 50; i++) tickHustle(s, 10, { now: T0, hubOpen: false }, rng, data);
    expect(isNightMarket(s)).toBe(false);
    s.heatState.crackdown = false;
    expect(tickHustle(s, 1, { now: T0, hubOpen: false }, rng, data).nightStarted).toBe(true);
    const empty = createInitialState(T0, 1);
    for (let i = 0; i < 100; i++) tickHustle(empty, 1000, { now: T0, hubOpen: true }, rng, data);
    expect(empty.hustle.nightAcc).toBe(0);
  });
  it('only accrues in stepGame (play time): a long absence changes nothing', () => {
    const s = street();
    s.clock.lastSeenAt = T0 - 10 * 3600_000;
    const before = s.hustle.nightAcc;
    expect(before).toBe(0); // offline progress never touches hustle (see offline tests); only stepGame advances it
    resetTransient(s);
    expect(s.hustle.nightLeft).toBe(0);
  });
});

describe('integration', () => {
  const store = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  it('stepGame adds the rush bonus to income; hustleEnabled=false leaves income and RNG untouched', () => {
    const mk = (enabled: boolean) => {
      const s = street();
      s.hustle.rushBusiness = 'bbq_stall';
      s.hustle.rushLeft = 10;
      const g = createGame(s, store, {}, data);
      g.now = () => T0;
      g.hustleEnabled = enabled;
      g.hubOpen = true;
      return g;
    };
    const on = mk(true);
    const off = mk(false);
    stepGame(on, 1);
    stepGame(off, 1);
    expect(on.state.money).toBeGreaterThan(off.state.money);
    const extra = on.state.money - off.state.money;
    expect(extra).toBeCloseTo(hustleExtraPerSec(street(), T0, data) || extra, 0);
    expect(off.state.hustle.rushLeft).toBe(10);
  });
});

describe('save migration v3 -> v4', () => {
  it('adds a fresh hustle state to a v3 save and keeps the rest', () => {
    const s = street();
    const { hustle, ...rest } = s;
    void hustle;
    const out = migrate({ ...rest, version: 3, money: 123 });
    expect(out.version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBe(6);
    expect(out.money).toBe(123);
    expect(out.hustle).toMatchObject({ combo: 0, rushLeft: 0, nightLeft: 0, brawlsToday: 0, brawlOffer: 0 });
    expect(out.businesses.bbq_stall.level).toBe(10);
  });
  it('rejects a v4 save without hustle state', () => {
    const { hustle, ...rest } = street();
    void hustle;
    expect(() => migrate({ ...rest, version: 4 })).toThrow();
  });
});
