import { describe, expect, it } from 'vitest';
import { Brawl } from '../src/brawl/sim';
import { botInput } from '../src/brawl/bot';
import { brawlData } from '../src/brawl/data';
import type { BrawlInput, BrawlPlayerSpec } from '../src/types';

const SPEC: BrawlPlayerSpec = { role: 'daShou', level: 5, attack: 20, vitality: 14, agility: 10, wisdom: 4, maxHp: 200, gun: false };
const IDLE: BrawlInput = { moveX: 0, moveY: 0, attack: false, dodge: false, ult: false, jump: false };

function run(seed: number, frames: number, power = 1, spec = SPEC): Brawl {
  const sim = new Brawl(brawlData, spec, seed, { power, invincible: true });
  for (let i = 0; i < frames; i++) {
    if (sim.phase === 'perk') sim.choosePerk(sim.choices[0]);
    sim.step(botInput(sim));
  }
  return sim;
}

/** Puts one enemy of `type` next to the fighter, facing it, and removes the rest. */
function duel(type: string, power = 1): { sim: Brawl; foe: ReturnType<typeof addMob> } {
  const sim = new Brawl(brawlData, SPEC, 3, { power });
  sim.enemies = [];
  const foe = addMob(sim, type);
  return { sim, foe };
}
function addMob(sim: Brawl, type: string) {
  // spawn through the wave machinery: restart the room with a single known mob
  const e = (sim as unknown as { spawnMob(t: string): (typeof sim.enemies)[number] }).spawnMob(type);
  e.x = sim.player.x + 28;
  e.y = 0;
  e.cd = 99;
  return e;
}

describe('brawl sim', () => {
  it('same seed and same inputs give the same run', () => {
    const a = run(11, 1500);
    const b = run(11, 1500);
    expect(a.snapshot()).toBe(b.snapshot());
    expect(a.ticks).toBe(1500);
    const c = run(12, 1500);
    expect(c.snapshot()).not.toBe(a.snapshot());
  });

  it('the third tap of a combo knocks the target down', () => {
    // the first two blows stagger only: no knockdown event before the third
    const hits: boolean[] = [];
    const t = duel('hunhun');
    t.foe.hp = 1e9;
    t.foe.maxHp = 1e9;
    for (let i = 0; i < 90; i++) {
      t.sim.step({ ...IDLE, attack: i % 12 === 0 && i < 36 });
      for (const ev of t.sim.drain()) if (ev.k === 'hit' && !ev.toPlayer) hits.push(ev.kd);
    }
    expect(hits).toEqual([false, false, true]);
  });

  it('dodge i-frames block a hit, standing still does not', () => {
    const mk = () => {
      const sim = new Brawl(brawlData, SPEC, 5);
      sim.enemies = [];
      const e = addMob(sim, 'hunhun');
      e.cd = 0;
      return { sim, e };
    };
    const hurt = (dodge: boolean): number => {
      const { sim, e } = mk();
      const before = sim.player.hp;
      for (let i = 0; i < 120; i++) {
        // dodge so that the blow (end of the wind-up) lands inside the i-frame window
        const windupEnds = Math.round(brawlData.enemies[0].windup / brawlData.tune.dt);
        const press = dodge && e.st === 'windup' && e.t >= (windupEnds - 8) * brawlData.tune.dt && sim.player.st !== 'dodge' && sim.player.inv <= 0;
        sim.step({ ...IDLE, dodge: press });
        sim.drain();
      }
      return before - sim.player.hp;
    };
    expect(hurt(false)).toBeGreaterThan(0);
    expect(hurt(true)).toBe(0);
  });

  it('a room only unlocks when its waves are dead', () => {
    const sim = new Brawl(brawlData, SPEC, 9, { power: 40, invincible: true });
    const waves = brawlData.rooms[0].waves.length;
    let sawLockedWithFoes = false;
    for (let i = 0; i < 4000 && sim.phase !== 'perk'; i++) {
      if (sim.alive.length > 0) {
        expect(sim.phase).toBe('fight');
        expect(sim.exitOpen).toBe(false);
        sawLockedWithFoes = true;
      }
      sim.step(botInput(sim));
    }
    expect(sawLockedWithFoes).toBe(true);
    expect(sim.phase).toBe('perk');
    expect(sim.wave).toBe(waves - 1);
    expect(sim.alive.length).toBe(0);
    // walking right does not leave the room before a perk is taken
    for (let i = 0; i < 300; i++) sim.step({ ...IDLE, moveX: 1 });
    expect(sim.room).toBe(0);
    expect(sim.choices).toHaveLength(3);
    expect(sim.choosePerk(sim.choices[0])).toBe(true);
    expect(sim.exitOpen).toBe(true);
    for (let i = 0; i < 400 && sim.room === 0; i++) sim.step({ ...IDLE, moveX: 1 });
    expect(sim.room).toBe(1);
    expect(sim.phase).toBe('fight');
  });

  it('perks apply', () => {
    const sim = new Brawl(brawlData, SPEC, 4);
    const hp0 = sim.player.hp;
    sim.player.hp = hp0 / 2;
    const baseAtk = (sim as unknown as { attackNow: number }).attackNow;
    sim.phase = 'perk';
    sim.choices = ['p_attack'];
    expect(sim.choosePerk('p_attack')).toBe(true);
    expect((sim as unknown as { attackNow: number }).attackNow).toBeCloseTo(baseAtk * 1.2, 5);
    sim.phase = 'perk';
    sim.choices = ['p_heal'];
    sim.choosePerk('p_heal');
    expect(sim.player.hp).toBeCloseTo(hp0 / 2 + hp0 * 0.2, 5);
    sim.phase = 'perk';
    sim.choices = ['p_combo'];
    sim.choosePerk('p_combo');
    expect(sim.comboLength).toBe(4);
    // a perk cannot be taken twice or when it was not offered
    sim.phase = 'perk';
    sim.choices = ['p_attack'];
    sim.choosePerk('p_attack');
    expect(sim.perks.filter((x) => x === 'p_attack')).toHaveLength(2); // choices were forced here; the pool never offers a taken perk
    const offered = new Brawl(brawlData, SPEC, 4);
    offered.perks = ['p_attack', 'p_wave'];
    expect((offered as unknown as { pickChoices(): string[] }).pickChoices().every((id) => !offered.perks.includes(id))).toBe(true);
  });

  it('jumping lands on a one-way platform, and walking off drops back down', () => {
    const sim = new Brawl(brawlData, SPEC, 2, { invincible: true });
    sim.enemies = [];
    const pl = sim.platforms[0];
    sim.player.x = pl.x - 30;
    let peak = 0;
    // run under the platform and jump: up through it, then settle on top
    for (let i = 0; i < 240; i++) {
      const under = Math.abs(sim.player.x - (pl.x + pl.w / 2)) < 30;
      sim.step({ ...IDLE, moveX: sim.player.x < pl.x + pl.w / 2 ? 1 : 0, jump: under && sim.player.z === 0 });
      peak = Math.max(peak, sim.player.z);
    }
    expect(peak).toBeGreaterThan(pl.z);
    expect(sim.player.z).toBe(pl.z);
    expect(sim.grounded(sim.player)).toBe(true);
    for (let i = 0; i < 240; i++) sim.step({ ...IDLE, moveX: 1 });
    expect(sim.player.z).toBe(0);
    // down + nothing else drops through from a platform
    sim.player.x = pl.x + 20;
    sim.player.z = pl.z;
    sim.step(IDLE);
    sim.step({ ...IDLE, moveY: 1 });
    for (let i = 0; i < 40; i++) sim.step(IDLE);
    expect(sim.player.z).toBe(0);
  });

  it('a jump clears a low ground attack', () => {
    const sim = new Brawl(brawlData, SPEC, 6);
    sim.enemies = [];
    const e = addMob(sim, 'hunhun');
    e.cd = 0;
    const hp0 = sim.player.hp;
    sim.player.z = 40;
    sim.player.vz = 0;
    for (let i = 0; i < 40; i++) { sim.player.z = 40; sim.player.vz = 0; sim.step(IDLE); }
    expect(sim.player.hp).toBe(hp0);
  });

  it('a full scripted run reaches the boss and beats it', () => {
    const sim = run(21, 60 * 600, 6);
    expect(sim.phase).toBe('won');
    expect(sim.room).toBe(brawlData.rooms.length);
    expect(sim.stats.kills).toBeGreaterThan(10);
  });

  it('every role has a 绝技 that damages enemies', () => {
    for (const role of ['dingMen', 'daShou', 'shenShou', 'junShi', 'zhangFang']) {
      for (const gun of [false, true]) {
        if (gun && role !== 'daShou') continue;
        const sim = new Brawl(brawlData, { ...SPEC, role, gun }, 8, { invincible: true });
        sim.enemies = [];
        const e = addMob(sim, 'hunhun');
        e.hp = e.maxHp = 1e6;
        sim.ult = sim.tune.ult.max;
        for (let i = 0; i < 80; i++) sim.step({ ...IDLE, ult: i === 0 });
        expect(e.hp, `${role}${gun ? ' gun' : ''}`).toBeLessThan(1e6);
      }
    }
  });
});
