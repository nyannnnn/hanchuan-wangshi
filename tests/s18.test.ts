// S18: squad formation (save v7), role synergies, enemy traits and their targeting, sim determinism.
import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, createInitialState, migrate } from '../src/core';
import type { BrotherState, Stats } from '../src/types';
import {
  activeSynergies, applySynergies, defaultData as D, getFormation, placeSquad, roleWeight, setFormation, slotRow, swapSlots, type GameData,
} from '../src/systems';
import { Battle, buildAllies, buildEnemySquad, enemyTraitsOf, runBattle, type BattleEvent, type BattleUnit } from '../src/battle';

const st = (attack = 10, vitality = 10, agility = 10, wisdom = 10): Stats => ({ attack, vitality, agility, wisdom });
let n = 0;
function unit(side: 'ally' | 'enemy', role: string, over: Partial<BattleUnit> = {}): BattleUnit {
  return { id: `${side[0]}${n++}`, name: role, side, role, row: 'front', slot: 0, level: 1, stats: st(), ...over };
}
const withBattle = (patch: Partial<GameData['battle']>): GameData => ({ ...D, battle: { ...D.battle, ...patch } });
const FLAT = withBattle({ damageVariance: { min: 1, max: 1 }, crit: { base: 0, perAgility: 0, cap: 0, multiplier: 1.5 } });
const hits = (events: BattleEvent[]) => events.filter((e): e is Extract<BattleEvent, { kind: 'hit' }> => e.kind === 'hit');
const bro = (id: string, role: string, over: Partial<BrotherState> = {}): BrotherState => ({
  id, kind: 'recruit', role, baseStats: st(), breakthroughs: [], level: 1, loyalty: 50, assignment: { kind: 'squad' }, gear: {}, ...over,
});

describe('formation placement', () => {
  const squad = [bro('player', 'daShou'), bro('a', 'junShi'), bro('b', 'dingMen'), bro('c', 'shenShou'), bro('d', 'zhangFang')];

  it('seats the protagonist front-centre, back roles behind, nobody twice', () => {
    const slots = placeSquad(squad, undefined, D.roles);
    expect(slots[1]).toBe('player');
    expect(slots.slice(3).sort()).toEqual(['a', 'd']);
    expect(new Set(slots.filter(Boolean)).size).toBe(5);
    expect(slots.slice(0, 3).every((id) => id !== null)).toBe(true);
  });

  it('keeps saved seats, drops people who left the squad and seats newcomers in a free slot', () => {
    const saved = ['b', 'player', null, 'ghost', 'a'];
    const slots = placeSquad(squad.filter((b) => b.id !== 'd'), saved, D.roles);
    expect(slots[0]).toBe('b');
    expect(slots[1]).toBe('player');
    expect(slots[4]).toBe('a');
    expect(slots).not.toContain('ghost');
    expect(slots[2]).toBe('c'); // the newcomer takes the free front slot
    expect(slots[3]).toBeNull();
  });

  it('swapSlots swaps with an empty slot too, and the row follows the slot', () => {
    expect(swapSlots(['a', 'b', null, null, null], 0, 2)).toEqual([null, 'b', 'a', null, null]);
    expect([0, 1, 2, 3, 4].map(slotRow)).toEqual(['front', 'front', 'front', 'back', 'back']);
  });

  it('buildAllies follows a saved formation: rows and slots come from it', () => {
    const slots = ['b', 'c', 'player', 'a', 'd'];
    const units = buildAllies(squad, D, slots);
    const by = (id: string) => units.find((u) => u.id === id)!;
    expect(by('player')).toMatchObject({ row: 'front', slot: 2 });
    expect(by('b')).toMatchObject({ row: 'front', slot: 0 });
    expect(by('a')).toMatchObject({ row: 'back', slot: 0 });
    // putting the protagonist in the back moves him there for the sim as well as the view
    const back = buildAllies(squad, D, ['b', 'c', 'a', 'player', 'd']);
    expect(back.find((u) => u.id === 'player')).toMatchObject({ row: 'back', slot: 0 });
  });

  it('getFormation reads the squad, setFormation saves a normalised copy', () => {
    const s = createInitialState(1);
    s.brothers = squad.map((b) => ({ ...b }));
    expect(getFormation(s, D)[1]).toBe('player');
    setFormation(s, ['c', 'player', 'b', 'a', 'd'], D);
    expect(s.formation).toEqual(['c', 'player', 'b', 'a', 'd']);
    s.brothers[1].assignment = { kind: 'idle' }; // 'a' leaves the squad
    expect(getFormation(s, D)).not.toContain('a');
  });
});

describe('save v6 -> v7', () => {
  it('adds a formation that seats today\'s squad, protagonist front-centre', () => {
    const v7 = createInitialState(1);
    const { formation: _f, ...rest } = v7 as unknown as Record<string, unknown>;
    const old = {
      ...rest, version: 6,
      brothers: [
        { id: 'a', kind: 'recruit', role: 'junShi', assignment: { kind: 'squad' } },
        { id: 'player', kind: 'story', role: 'daShou', assignment: { kind: 'squad' } },
        { id: 'z', kind: 'recruit', role: 'daShou', assignment: { kind: 'idle' } },
      ],
    };
    const out = migrate(old);
    expect(SAVE_VERSION).toBe(8);
    expect(out.version).toBe(SAVE_VERSION);
    expect(out.formation).toHaveLength(5);
    expect(out.formation[1]).toBe('player');
    expect(out.formation[3]).toBe('a');
    expect(out.formation).not.toContain('z'); // benched brothers stay off the board
  });
});

describe('role synergies (data/synergies.json)', () => {
  const m = (role: string, row: 'front' | 'back', roleWeight = 1) => ({ role, row, roleWeight });
  const ids = (members: ReturnType<typeof m>[]) => activeSynergies(members, D).map((s) => s.id);

  it('2 快刀 give the crit synergy, 1 do not', () => {
    expect(ids([m('shenShou', 'front'), m('shenShou', 'back')])).toContain('twin_blades');
    expect(ids([m('shenShou', 'front'), m('daShou', 'front')])).not.toContain('twin_blades');
  });

  it('a gacha recruit at 稀有 or better counts double for its role, a 精良 one does not', () => {
    const rare = bro('g1', 'shenShou', { kind: 'gacha', gacha: { recruitId: 'x', rarity: 'rare', stars: 1 } });
    const fine = bro('g2', 'shenShou', { kind: 'gacha', gacha: { recruitId: 'x', rarity: 'fine', stars: 1 } });
    expect(roleWeight(rare, D)).toBe(2);
    expect(roleWeight(fine, D)).toBe(1);
    expect(ids([m('shenShou', 'front', roleWeight(rare, D))])).toContain('twin_blades');
    expect(ids([m('shenShou', 'front', roleWeight(fine, D))])).not.toContain('twin_blades');
  });

  it('胖子 in front + 参谋 in back shields the 参谋; the wrong rows do nothing', () => {
    expect(ids([m('dingMen', 'front'), m('junShi', 'back')])).toContain('iron_wall');
    expect(ids([m('dingMen', 'back'), m('junShi', 'back')])).not.toContain('iron_wall');
    expect(ids([m('dingMen', 'front'), m('junShi', 'front')])).not.toContain('iron_wall');
    const allies = [unit('ally', 'dingMen'), unit('ally', 'junShi', { row: 'back' })];
    const out = applySynergies(allies, D);
    const def = D.synergies.synergies.find((s) => s.id === 'iron_wall')!.effect;
    if (def.kind !== 'startShield') throw new Error('data changed');
    expect(out[1].startShield).toEqual({ share: def.value, seconds: def.seconds });
    expect(out[0].startShield).toBeUndefined();
  });

  it('3+ different roles give every ally a small all-stat bonus; applying never changes the inputs', () => {
    const allies = [unit('ally', 'daShou'), unit('ally', 'junShi', { row: 'back' }), unit('ally', 'zhangFang', { row: 'back' })];
    const before = JSON.stringify(allies);
    const out = applySynergies(allies, D);
    expect(JSON.stringify(allies)).toBe(before);
    const e = D.synergies.synergies.find((s) => s.id === 'all_sorts')!.effect;
    if (e.kind !== 'statPct') throw new Error('data changed');
    expect(out[0].stats.attack).toBeCloseTo(10 * (1 + e.value));
    expect(out[0].stats.wisdom).toBeCloseTo(10 * (1 + e.value));
    expect(applySynergies([allies[0]], D)[0].stats).toEqual(allies[0].stats); // one role: nothing
  });

  it('critBonus raises the crit chance, startEnergy fills the gauge and startShield absorbs the first hits', () => {
    const noCrit = withBattle({ damageVariance: { min: 1, max: 1 }, crit: { base: 0, perAgility: 0, cap: 0, multiplier: 2 } });
    const a = unit('ally', 'shenShou', { stats: st(10, 1000, 0, 0), critBonus: 1 });
    const e = unit('enemy', 'dingMen', { stats: st(0, 1000, 0, 0) });
    const r = runBattle({ seed: 2, allies: [a], enemies: [e] }, { ...noCrit, battle: { ...noCrit.battle, maxSeconds: 6 } });
    const mine = hits(r.events).filter((h) => h.actor === a.id);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((h) => h.crit)).toBe(true);

    const b = new Battle({ seed: 1, allies: [unit('ally', 'daShou', { startEnergy: 40 })], enemies: [unit('enemy', 'dingMen')] }, D);
    expect(b.status(b.events[0].kind === 'start' ? b.events[0].units[0].id : '')!.energy).toBe(40);

    const tank = unit('ally', 'junShi', { row: 'back', stats: st(1, 100, 0, 0), startShield: { share: 0.5, seconds: 10 } });
    const foe = unit('enemy', 'daShou', { stats: st(60, 10, 30, 0) });
    const first = hits(runBattle({ seed: 3, allies: [tank], enemies: [foe] }, FLAT).events).find((h) => h.target === tank.id)!;
    expect(first.absorbed).toBeGreaterThan(0);
  });
});

describe('enemy traits', () => {
  const dummy = (over: Partial<BattleUnit> = {}) => unit('ally', 'zhangFang', { stats: st(1, 100000, 0, 0), ...over });

  it('a sniper hits the lowest-HP ally every time', () => {
    const weak = dummy({ stats: st(1, 20, 0, 0) });
    const tough = dummy({ stats: st(1, 200, 0, 0) });
    const sniper = unit('enemy', 'daShou', { traits: ['sniper'], stats: st(5, 1000, 30, 0) });
    const r = runBattle({ seed: 4, allies: [tough, weak], enemies: [sniper] }, withBattle({ ...FLAT.battle, maxSeconds: 8 }));
    const targets = hits(r.events).filter((h) => h.actor === sniper.id && !h.splash);
    expect(targets.length).toBeGreaterThan(2);
    expect(targets.every((h) => h.target === weak.id)).toBe(true);
  });

  it('a flanker goes for the back row first, then the front once the back is gone', () => {
    const f = dummy({ row: 'front' });
    const bk = dummy({ row: 'back', stats: st(1, 100000, 0, 0) });
    const flanker = unit('enemy', 'daShou', { traits: ['flanker'], stats: st(5, 100000, 40, 0) });
    const r = runBattle({ seed: 5, allies: [f, bk], enemies: [flanker] }, withBattle({ ...FLAT.battle, maxSeconds: 8 }));
    const basic = hits(r.events).filter((h) => h.actor === flanker.id && !h.skillId);
    expect(basic.length).toBeGreaterThan(2);
    expect(basic.every((h) => h.target === bk.id)).toBe(true);
    // without the trait the same fight spends its blows on the front row
    const plain = unit('enemy', 'daShou', { stats: st(5, 100000, 40, 0) });
    const r2 = runBattle({ seed: 5, allies: [f, bk], enemies: [plain] }, withBattle({ ...FLAT.battle, maxSeconds: 8 }));
    expect(hits(r2.events).filter((h) => h.actor === plain.id && !h.skillId).every((h) => h.target === f.id)).toBe(true);
  });

  it('a 胖子 taunt overrides the traits', () => {
    const tank = unit('ally', 'dingMen', { stats: st(1, 100000, 60, 0) });
    const weak = dummy({ stats: st(1, 20, 0, 0), row: 'back' });
    const sniper = unit('enemy', 'daShou', { traits: ['sniper'], stats: st(5, 1000, 30, 0) });
    const r = runBattle({ seed: 6, allies: [tank, weak], enemies: [sniper] }, withBattle({ ...FLAT.battle, maxSeconds: 3 }));
    const taunt = r.events.find((e) => e.kind === 'effect' && e.effect === 'taunt_shield') as { t: number } | undefined;
    expect(taunt).toBeDefined();
    const after = hits(r.events).filter((h) => h.actor === sniper.id && h.t > taunt!.t + 0.001 && h.t < taunt!.t + 2);
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((h) => h.target === tank.id)).toBe(true);
  });

  it('a bruiser splashes the rest of the front row for the data share; the back row is spared', () => {
    const sturdy = { stats: st(1, 100, 0, 0) };
    const [f1, f2, bk] = [dummy({ row: 'front', slot: 0, ...sturdy }), dummy({ row: 'front', slot: 1, ...sturdy }), dummy({ row: 'back', ...sturdy })];
    const bruiser = unit('enemy', 'daShou', { traits: ['bruiser'], stats: st(100, 100000, 40, 0) });
    const r = runBattle({ seed: 7, allies: [f1, f2, bk], enemies: [bruiser] }, withBattle({ ...FLAT.battle, maxSeconds: 6 }));
    const hs = hits(r.events).filter((h) => h.actor === bruiser.id);
    const main = hs.find((h) => !h.splash && !h.skillId)!;
    const sp = hs.filter((h) => h.splash && h.t === main.t);
    expect(sp).toHaveLength(1); // the other front unit only
    expect(sp[0].target).not.toBe(main.target);
    expect(sp[0].target).not.toBe(bk.id);
    expect(Math.abs(sp[0].damage - main.damage * D.enemies.traitParams.bruiserSplit)).toBeLessThanOrEqual(1);
    expect(hs.some((h) => h.splash && h.target === bk.id)).toBe(false);
  });

  it('every trait in the enemy data is defined, with an icon that exists, and bosses fight without traits', () => {
    const defs = new Set(D.enemies.traits.map((t) => t.id));
    for (const t of D.enemies.enemyTypes) for (const id of t.traits ?? []) expect(defs.has(id)).toBe(true);
    for (const node of D.turf.nodes) {
      const squad = buildEnemySquad(node, D);
      for (const u of squad) if (u.boss) expect(u.traits).toBeUndefined();
      const listed = enemyTraitsOf(node, D);
      expect(listed.reduce((s, x) => s + x.count, 0)).toBe(squad.reduce((s, u) => s + (u.traits?.length ?? 0), 0));
    }
    expect(D.turf.nodes.some((node) => enemyTraitsOf(node, D).length > 0)).toBe(true);
  });
});

describe('determinism', () => {
  it('the same seed gives the same event stream with traits, synergies and a saved formation', () => {
    const squad = [bro('player', 'daShou'), bro('a', 'junShi'), bro('b', 'dingMen'), bro('c', 'shenShou'), bro('d', 'shenShou')];
    for (const b of squad) b.baseStats = st(30, 30, 20, 15);
    const node = D.turf.nodes.find((x) => enemyTraitsOf(x, D).length > 1) ?? D.turf.nodes[10];
    const cfg = () => ({ seed: 99, allies: buildAllies(squad, D, ['c', 'player', 'b', 'a', 'd']), enemies: buildEnemySquad(node, D), autoUltimate: true });
    const a = runBattle(cfg(), D);
    const b = runBattle(cfg(), D);
    expect(JSON.stringify(a.events)).toBe(JSON.stringify(b.events));
    expect(a.events.some((e) => e.kind === 'hit')).toBe(true);
  });
});

describe('battle HUD labels and CC0 effect assets', () => {
  const r = (x: number, y: number, w = 30, h = 12) => ({ x0: x, y0: y, x1: x + w, y1: y + h });
  const body = (x: number, y: number) => ({ x0: x - 20, y0: y - 64, x1: x + 20, y1: y });

  it('two labels that would stack never both show: the boss, then the one fighting, wins', async () => {
    const { visibleLabels } = await import('../src/battle/labels');
    const a = { id: 'a', boss: false, focus: false, y: 320, label: r(200, 250), body: body(210, 320) };
    const b = { id: 'b', boss: false, focus: false, y: 330, label: r(205, 252), body: body(400, 330) };
    expect([...visibleLabels([a, b])]).toHaveLength(1);
    expect([...visibleLabels([a, { ...b, focus: true }])]).toEqual(['b']);
    expect([...visibleLabels([{ ...a, boss: true }, { ...b, focus: true }])]).toEqual(['a']);
  });

  it('a label sitting on another unit\'s body fades, unless that unit is in the middle of the fight', async () => {
    const { visibleLabels } = await import('../src/battle/labels');
    const front = { id: 'f', boss: false, focus: false, y: 322, label: r(100, 240), body: body(130, 322) };
    const behind = { id: 'g', boss: false, focus: false, y: 366, label: r(115, 292), body: body(130, 366) };
    expect(visibleLabels([front, behind]).has('g')).toBe(false); // its label is over f's torso
    expect(visibleLabels([front, behind]).has('f')).toBe(true);
    expect(visibleLabels([front, { ...behind, focus: true }]).has('g')).toBe(true);
  });

  it('every imported PVFX clip is in the manifest as CC0 with a source, its file and size agree, and none is a magic family', async () => {
    const { default: manifest } = await import('../assets/manifest.json');
    const { default: info } = await import('../assets/vfx/pvfx.json');
    const { readFileSync, existsSync } = await import('node:fs');
    const entries = (manifest as { assets: { id: string; path: string; width: number; height: number; frames: number; license?: string; source?: string }[] }).assets;
    for (const [name, c] of Object.entries(info as Record<string, { id: string; frames: number; w: number; h: number; ms: number }>)) {
      const e = entries.find((x) => x.id === c.id)!;
      expect(e, name).toBeDefined();
      expect(e.license).toMatch(/CC0/);
      expect(e.source).toMatch(/CC0 Pixel VFX Studio/);
      expect([e.width, e.height, e.frames]).toEqual([c.w, c.h, c.frames]);
      const file = new URL(`../assets/${e.path}`, import.meta.url);
      expect(existsSync(file)).toBe(true);
      const png = readFileSync(file);
      expect(png.readUInt32BE(16)).toBe(c.w * c.frames); // PNG IHDR width
      expect(png.readUInt32BE(20)).toBe(c.h);
      expect(c.ms).toBeGreaterThan(0);
    }
    // S18 imported the first 19; S20 added the 绝技 clips (explosions, telegraphs, status marks, heal and buff arrows); S21 the recruits' gun, slam, shadow and firecracker clips
    expect(Object.keys(info).sort()).toEqual([
      'aoe_cross_warn', 'aoe_line_warn', 'axe_smear', 'barrel_explosion', 'berserk', 'big_explosion', 'bleeding',
      'blood_slash', 'blood_splat', 'boss_roar_wave', 'buff_arrow', 'bullet_impact', 'bullet_tracer', 'cluster_bomb',
      'coin_pickup', 'combo_flash', 'confused', 'crater_impact', 'crit_hit', 'dodge_roll_whoosh', 'dust_puff', 'firework_burst',
      'ground_crack_warn', 'ground_slam', 'gunpowder_smoke', 'haste', 'heal_plus', 'knockback_trail', 'landing_dust',
      'lantern_glow', 'laser_sightline', 'level_up', 'lock_on_reticle', 'loot_beam', 'metal_clang', 'muzzle_flash',
      'power_up_aura', 'punch_hit', 'quickdraw_slash', 'railgun_shot', 'regen_aura', 'rock_shatter', 'shadow_claw',
      'shadow_step', 'shield_bash', 'shockwave_ring', 'shotgun_blast', 'shrapnel_blast', 'shuriken_flight', 'shuriken_impact',
      'skid_dust', 'small_explosion', 'smoke_bomb', 'smoke_screen', 'speed_lines', 'star_burst_pickup', 'target_mark',
      'treasure_glint', 'uppercut', 'wood_splinter',
    ]);
  });

  it('the HUD badge icons and trait icons used by the new data exist in the manifest', async () => {
    const { default: manifest } = await import('../assets/manifest.json');
    const ids = new Set((manifest as { assets: { id: string }[] }).assets.map((a) => a.id));
    for (const s of D.synergies.synergies) expect(ids.has(s.icon), s.id).toBe(true);
    for (const t of D.enemies.traits) expect(ids.has(t.icon), t.id).toBe(true);
  });
});
