// Battle simulator: pure, deterministic, seeded. No DOM, no Pixi, no clock. It turns two squads and a seed
// into a list of timed events; view.ts plays them back, and sweeps, power checks, tests and the balance tool
// call it directly. Formulas: docs/PLAN.md > Battle system. Constants: data/battle.json, data/skills.json.
//
// Gauge rule (not in the plan, chosen here): a unit's gauge fills at (1 + 身法 / agilityScale) / baseInterval
// per second (agilityScale 50, baseInterval 2 s: 身法 0 acts every 2.0 s, 身法 50 every 1.0 s). At 1 it acts.
import { Rng } from '../core/rng';
import type { LookSpec, SkillDef, Stats } from '../types';
import type { GameData } from '../systems/data';

export type Side = 'ally' | 'enemy';
export type Row = 'front' | 'back';

/** Everything the sim needs to know about a fighter. Build them with squads.ts. */
export interface BattleUnit {
  /** Unique within a battle (a 兄弟 id, or "e0".."e5" for enemies). */
  id: string;
  name: string;
  side: Side;
  role: string;
  row: Row;
  /** Position inside its row, 0-based (for the view's staggered formation). */
  slot: number;
  level: number;
  /** Final stats (gear, loyalty and growth already applied). */
  stats: Stats;
  /** Era boss: powers up once at 50% HP. */
  boss?: boolean;
  /** Overrides the role's 绝技 (story 兄弟 have their own). */
  ultimateId?: string;
  /** Gacha passive: heals this share of damage dealt. */
  lifesteal?: number;
  /** Gacha passive: starting gauge (0..1), so the unit acts sooner. */
  firstStrikeGauge?: number;
  /** Gear affix: share of extra energy gained from hits dealt (0.1 = +10%). */
  energyGain?: number;
  /** View-only sprite tint for gacha recruits (0xffffff = none). */
  tint?: number;
  /** View-only colour variant id of the role sheet (data/palettes.json). */
  palette?: string;
  /** View-only S20 look: headwear, accessories, weapon, build. */
  look?: LookSpec;
  /** S18 synergy: flat crit chance added on top of 身法. */
  critBonus?: number;
  /** S18 synergy: opening shield (share of max HP) that lasts `seconds`. */
  startShield?: { share: number; seconds: number };
  /** S18 synergy: energy at the opening bell. */
  startEnergy?: number;
  /** S18: how many heads this unit counts as for role synergies (gacha recruits at 稀有+ count 2). Default 1. */
  roleWeight?: number;
  /** S18 enemy traits (data/enemies.json > traits): flanker, bruiser, sniper. */
  traits?: string[];
}

export type BattleEvent =
  | { t: number; kind: 'start'; units: BattleUnitView[] }
  | { t: number; kind: 'attack'; actor: string; target: string; skillId?: string }
  | { t: number; kind: 'skill'; actor: string; skillId: string; ultimate: boolean; targets: string[] }
  | {
      t: number; kind: 'hit'; actor: string; target: string; skillId?: string; damage: number; crit: boolean;
      blocked: boolean; absorbed: number; hp: number; actorEnergy: number; targetEnergy: number;
      /** Splash from a 横扫 enemy: a secondary hit with no wind-up of its own. */
      splash?: boolean;
      /** Attacker's hp after lifesteal, when it healed. */
      actorHp?: number;
      /** S20: one blow of an area 绝技: all its hits land together instead of one after another. */
      aoe?: boolean;
      /** S20: the target carried a bounty mark / the blow executed a weakened target. */
      marked?: boolean;
      executed?: boolean;
    }
  | { t: number; kind: 'effect'; actor: string; effect: string; targets: string[]; duration: number; value: number }
  /** S20: damage over time (bleed) or reflected damage (counter stance); no wind-up, no energy. */
  | { t: number; kind: 'tick'; actor: string; target: string; damage: number; hp: number; source: 'bleed' | 'counter' }
  | { t: number; kind: 'heal'; actor: string; target: string; amount: number; hp: number }
  /** S20: an energy change that is not part of a hit (drain, refunds). */
  | { t: number; kind: 'energy'; unit: string; energy: number }
  | { t: number; kind: 'skipped'; unit: string }
  | { t: number; kind: 'ultimate_ready'; unit: string }
  | { t: number; kind: 'phase'; unit: string }
  | { t: number; kind: 'ko'; unit: string }
  | { t: number; kind: 'end'; winner: Side | 'draw'; duration: number };

/** Snapshot of a unit for the 'start' event. */
export interface BattleUnitView {
  id: string; name: string; side: Side; role: string; row: Row; slot: number; level: number; boss: boolean;
  maxHp: number; stats: Stats;
  /** View-only hints copied from BattleUnit. */
  tint?: number; palette?: string; look?: LookSpec;
  /** Enemy traits, for the view's markers. */
  traits?: string[];
}

export interface BattleConfig {
  seed: number;
  allies: BattleUnit[];
  enemies: BattleUnit[];
  /** Fire allies' 绝技 as soon as they are ready (the "auto 绝技" toggle). Enemies always auto-fire. */
  autoUltimate?: boolean;
}

export interface BattleResult {
  winner: Side | 'draw';
  duration: number;
  events: BattleEvent[];
  /** Ids still standing per side. */
  survivors: { ally: string[]; enemy: string[] };
}

interface Fighter {
  def: BattleUnit;
  hp: number;
  maxHp: number;
  attack: number;
  agility: number;
  gauge: number;
  energy: number;
  cooldown: number;
  alive: boolean;
  phase2: boolean;
  shield: number;
  shieldUntil: number;
  tauntUntil: number;
  stunUntil: number;
  slowUntil: number;
  slowValue: number;
  skipNext: boolean;
  atkBuffUntil: number;
  atkBuffValue: number;
  critBuffUntil: number;
  critBuffValue: number;
  ready: boolean;
  /** S20: energy needed relative to the standard bar (guns charge slower: 1.6 = 60% more). */
  charge: number;
  hasteUntil: number;
  hasteValue: number;
  /** Next N hits are guaranteed crits (参谋's plan). */
  sureCrits: number;
  bleed: { until: number; next: number; perTick: number; tick: number; by: string } | null;
  counterUntil: number;
  counterReflect: number;
  counterReduce: number;
}

/** Ultimate effect kinds the S20 rework added; each is handled in castSpecial. */
const SPECIAL_KINDS = new Set(['aoe_damage', 'bleed', 'execute', 'bounty', 'plan_allies', 'heal_allies', 'energy_drain', 'counter_stance', 'cleanse', 'knockback', 'volley', 'pierce']);

export class Battle {
  readonly events: BattleEvent[] = [];
  time = 0;
  winner: Side | 'draw' | null = null;
  private readonly rng: Rng;
  private readonly fighters: Fighter[];
  private readonly blockUntil: Record<Side, number> = { ally: 0, enemy: 0 };
  /** Ally ult damage reduction per side (share of damage removed, until a time). */
  private readonly reduceUntil: Record<Side, number> = { ally: 0, enemy: 0 };
  private readonly reduceValue: Record<Side, number> = { ally: 0, enemy: 0 };
  private pending: BattleEvent[] = [];
  /** S20 bounty mark per side of the MARKER (ally = an ally ult marked an enemy). */
  private readonly marks: Record<Side, { id: string; until: number; bonus: number; refund: number } | null> = { ally: null, enemy: null };

  constructor(private readonly cfg: BattleConfig, private readonly data: GameData) {
    this.rng = new Rng(cfg.seed);
    this.fighters = [
      ...cfg.allies.map((u) => ({ ...u, side: 'ally' as const })),
      ...cfg.enemies.map((u) => ({ ...u, side: 'enemy' as const })),
    ].map((def) => {
      const maxHp = data.battle.hp.perVitality * def.stats.vitality + data.battle.hp.perLevel * def.level;
      return {
        def, hp: maxHp, maxHp, attack: def.stats.attack, agility: def.stats.agility, gauge: def.firstStrikeGauge ?? 0,
        energy: Math.min(data.battle.energyMax - 1, def.startEnergy ?? 0),
        cooldown: 0, alive: true, phase2: false, shield: def.startShield ? Math.round(def.startShield.share * maxHp) : 0,
        shieldUntil: def.startShield ? def.startShield.seconds : 0, tauntUntil: 0, stunUntil: 0, slowUntil: 0,
        slowValue: 0, skipNext: false, atkBuffUntil: 0, atkBuffValue: 0, critBuffUntil: 0, critBuffValue: 0, ready: false,
        charge: this.chargeOf(def), hasteUntil: 0, hasteValue: 0, sureCrits: 0, bleed: null, counterUntil: 0, counterReflect: 0, counterReduce: 0,
      };
    });
    this.emit({
      t: 0, kind: 'start',
      units: this.fighters.map((f) => ({
        id: f.def.id, name: f.def.name, side: f.def.side, role: f.def.role, row: f.def.row, slot: f.def.slot,
        level: f.def.level, boss: !!f.def.boss, maxHp: f.maxHp, stats: f.def.stats,
        ...(f.def.tint !== undefined ? { tint: f.def.tint } : {}), ...(f.def.palette ? { palette: f.def.palette } : {}), ...(f.def.look ? { look: f.def.look } : {}),
        ...(f.def.traits?.length ? { traits: f.def.traits } : {}),
      })),
    });
  }

  /** Energy-bar charge factor of a unit's 绝技 (1 = standard; a gun's `charge` makes the bar fill slower). */
  private chargeOf(def: BattleUnit): number {
    const id = def.ultimateId ?? this.data.roles.roles.find((r) => r.id === def.role)?.ultimate;
    const s = id ? this.data.skills.skills.find((k) => k.id === id) : undefined;
    return s?.charge ?? 1;
  }

  get over(): boolean {
    return this.winner !== null;
  }

  /** Current HP and energy, for the view's bars. */
  status(id: string): { hp: number; maxHp: number; energy: number; alive: boolean; ready: boolean } | null {
    const f = this.byId(id);
    return f ? { hp: f.hp, maxHp: f.maxHp, energy: f.energy, alive: f.alive, ready: f.ready } : null;
  }

  /** Player taps a portrait. Returns false if that 绝技 is not ready (or the unit is dead or stunned). */
  fireUltimate(unitId: string): boolean {
    const f = this.byId(unitId);
    if (!f || this.over || !f.alive || !f.ready || this.time < f.stunUntil) return false;
    this.castUltimate(f);
    this.checkEnd();
    return true;
  }

  /** Advances by one fixed step and returns the events it produced. */
  step(): BattleEvent[] {
    this.pending = [];
    if (this.over) return this.pending;
    const dt = this.data.battle.stepSeconds;
    this.time = round(this.time + dt);
    for (const f of this.fighters) {
      if (!f.alive || this.over) continue;
      if (this.time >= f.shieldUntil) f.shield = 0;
      f.cooldown = Math.max(0, f.cooldown - dt);
      if (this.time < f.stunUntil) continue;
      this.tickBleed(f);
      if (!f.alive || this.over) continue;
      const slow = this.time < f.slowUntil ? 1 - f.slowValue : 1;
      const phase = f.phase2 ? this.data.battle.bossPhase.gaugeMultiplier : 1;
      const haste = this.time < f.hasteUntil ? 1 + f.hasteValue : 1;
      f.gauge += ((1 + f.agility / this.data.battle.gauge.agilityScale) / this.data.battle.gauge.baseIntervalSeconds) * slow * phase * haste * dt;
      if (f.ready && (f.def.side === 'enemy' || this.cfg.autoUltimate)) this.castUltimate(f);
      if (this.over || !f.alive) continue;
      if (f.gauge >= 1) {
        f.gauge -= 1;
        this.act(f);
      }
    }
    if (!this.over && this.time >= this.data.battle.maxSeconds) this.finish('draw');
    return this.pending;
  }

  // --- internals -------------------------------------------------------------------------------

  private emit(e: BattleEvent): void {
    this.events.push(e);
    this.pending.push(e);
  }

  private byId(id: string): Fighter | undefined {
    return this.fighters.find((f) => f.def.id === id);
  }

  private foes(f: Fighter): Fighter[] {
    return this.fighters.filter((o) => o.alive && o.def.side !== f.def.side);
  }

  private skill(id: string): SkillDef {
    return this.data.skills.skills.find((s) => s.id === id) as SkillDef;
  }

  private roleDef(role: string) {
    return this.data.roles.roles.find((r) => r.id === role)!;
  }

  private isRanged(f: Fighter): boolean {
    return this.roleDef(f.def.role).preferredRow === 'back';
  }

  /** Melee hits the front row first (taunt overrides everything); ranged roles pick anyone. */
  private pickTarget(f: Fighter, forceAny = false, onlyBack = false): Fighter | null {
    const foes = this.foes(f);
    if (foes.length === 0) return null;
    const taunting = foes.filter((o) => this.time < o.tauntUntil);
    if (taunting.length) return this.rng.pick(taunting);
    const mark = this.marks[f.def.side];
    if (mark && this.time < mark.until) {
      const m = foes.find((o) => o.def.id === mark.id);
      if (m) return m; // S20: the bounty mark pulls every ally's attacks
    }
    if (onlyBack) {
      const back = foes.filter((o) => o.def.row === 'back');
      if (back.length) return this.rng.pick(back);
    }
    if (!forceAny && !onlyBack && f.def.traits?.length) {
      // S18 enemy traits (a taunt above still overrides them)
      if (f.def.traits.includes('sniper')) return foes.reduce((lo, o) => (o.hp < lo.hp ? o : lo), foes[0]);
      if (f.def.traits.includes('flanker')) {
        const back = foes.filter((o) => o.def.row === 'back');
        if (back.length) return this.rng.pick(back);
      }
    }
    if (forceAny || this.isRanged(f)) return this.rng.pick(foes);
    const front = foes.filter((o) => o.def.row === 'front');
    return this.rng.pick(front.length ? front : foes);
  }

  private act(f: Fighter): void {
    if (f.skipNext) {
      f.skipNext = false;
      this.emit({ t: this.time, kind: 'skipped', unit: f.def.id });
      return;
    }
    const role = this.roleDef(f.def.role);
    const active = this.skill(role.activeSkill);
    if (f.cooldown <= 0 && active) {
      this.castActive(f, active);
    } else {
      const target = this.pickTarget(f);
      if (target) {
        this.emit({ t: this.time, kind: 'attack', actor: f.def.id, target: target.def.id });
        this.hit(f, target, this.data.battle.basicMSkill);
        if (f.def.traits?.includes('bruiser') && target.def.row === 'front') {
          // 横扫: the rest of the front row eats a share of the blow
          const split = this.data.enemies.traitParams.bruiserSplit;
          for (const o of this.foes(f)) if (o !== target && o.def.row === 'front') this.hit(f, o, this.data.battle.basicMSkill * split, undefined, true);
        }
      }
    }
    this.checkEnd();
  }

  private castActive(f: Fighter, s: SkillDef): void {
    f.cooldown = s.cooldown;
    const foes = this.foes(f);
    const e = s.effect;
    if (s.hits > 0) {
      const target = this.pickTarget(f, false, e.kind === 'dash');
      if (!target) return;
      this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: false, targets: [target.def.id] });
      this.emit({ t: this.time, kind: 'attack', actor: f.def.id, target: target.def.id, skillId: s.id });
      for (let i = 0; i < s.hits && target.alive; i++) this.hit(f, target, s.mSkill, s.id);
      return;
    }
    switch (e.kind) {
      case 'taunt_shield': {
        f.tauntUntil = this.time + e.duration;
        f.shieldUntil = this.time + e.duration;
        f.shield = Math.round(e.value * f.maxHp);
        this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: false, targets: [f.def.id] });
        this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: e.kind, targets: [f.def.id], duration: e.duration, value: e.value });
        break;
      }
      case 'slow_gauge': {
        for (const o of foes) {
          o.slowUntil = this.time + e.duration;
          o.slowValue = e.value;
        }
        this.skillWithEffect(f, s, foes);
        break;
      }
      case 'skip_turn': {
        const target = foes.length ? this.rng.pick(foes) : null;
        if (!target) return;
        target.skipNext = true;
        this.skillWithEffect(f, s, [target]);
        break;
      }
    }
  }

  private skillWithEffect(f: Fighter, s: SkillDef, targets: Fighter[]): void {
    const ids = targets.map((t) => t.def.id);
    this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: s.kind === 'ultimate', targets: ids });
    this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: s.effect.kind, targets: ids, duration: s.effect.duration, value: s.effect.value });
  }

  private castUltimate(f: Fighter): void {
    const s = this.skill(f.def.ultimateId ?? this.roleDef(f.def.role).ultimate);
    f.energy = 0;
    f.ready = false;
    const allies = this.fighters.filter((o) => o.alive && o.def.side === f.def.side);
    const e = s.effect;
    if (SPECIAL_KINDS.has(e.kind)) {
      this.castSpecial(f, s, allies);
    } else if (s.hits > 0) {
      // 绝技 with several hits scatter over random enemies; a single heavy hit picks a normal target
      const first = this.pickTarget(f, s.hits > 1);
      if (!first) return;
      this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: true, targets: [first.def.id] });
      let target: Fighter | null = first;
      for (let i = 0; i < s.hits && target; i++) {
        this.emit({ t: this.time, kind: 'attack', actor: f.def.id, target: target.def.id, skillId: s.id });
        this.hit(f, target, s.mSkill, s.id);
        if (e.kind === 'stun' && target.alive) {
          target.stunUntil = this.time + e.duration;
          this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: 'stun', targets: [target.def.id], duration: e.duration, value: e.value });
        }
        target = s.hits > 1 ? this.pickTarget(f, true) : target;
      }
    } else if (e.kind === 'block_allies') {
      this.blockUntil[f.def.side] = this.time + e.duration;
      this.skillWithEffect(f, s, allies);
    } else if (e.kind === 'reduce_damage_allies') {
      // S20: replaces the full block: a share of every hit on the team is removed, and reduced hits give no energy
      this.reduceUntil[f.def.side] = this.time + e.duration;
      this.reduceValue[f.def.side] = e.value;
      this.skillWithEffect(f, s, allies);
    } else if (e.kind === 'buff_attack_allies') {
      for (const a of allies) {
        a.atkBuffUntil = this.time + e.duration;
        a.atkBuffValue = e.value;
      }
      this.skillWithEffect(f, s, allies);
    } else if (e.kind === 'buff_crit_allies') {
      for (const a of allies) {
        a.critBuffUntil = this.time + e.duration;
        a.critBuffValue = e.value;
      }
      this.skillWithEffect(f, s, allies);
    }
    this.checkEnd();
  }

  // --- S20 special 绝技 kinds (data/skills.json > effect.kind, extra numbers in effect.params) -------------------------

  private tickBleed(f: Fighter): void {
    const b = f.bleed;
    if (!b || !f.alive) return;
    if (this.time >= b.until) { f.bleed = null; return; }
    if (this.time < b.next) return;
    b.next = round(b.next + b.tick);
    f.hp = Math.max(0, f.hp - b.perTick);
    this.emit({ t: this.time, kind: 'tick', actor: b.by, target: f.def.id, damage: b.perTick, hp: f.hp, source: 'bleed' });
    if (f.hp <= 0) { this.kill(f); this.checkEnd(); }
  }

  private pickFoes(foes: Fighter[], row: unknown): Fighter[] {
    if (row === 'front' || row === 'back') {
      const rows = foes.filter((o) => o.def.row === row);
      return rows.length ? rows : foes; // an empty row: the blow takes whoever is left
    }
    return foes;
  }

  private castSpecial(f: Fighter, s: SkillDef, allies: Fighter[]): void {
    const e = s.effect;
    const p = e.params ?? {};
    const num = (k: string, d: number): number => (typeof p[k] === 'number' ? (p[k] as number) : d);
    const foes = this.foes(f);
    const ids = (l: Fighter[]) => l.map((x) => x.def.id);
    switch (e.kind) {
      case 'aoe_damage': {
        const targets = this.pickFoes(foes, p.row);
        if (!targets.length) return;
        this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: true, targets: ids(targets) });
        this.emit({ t: this.time, kind: 'attack', actor: f.def.id, target: targets[0].def.id, skillId: s.id });
        for (const o of targets) {
          this.hit(f, o, s.mSkill, s.id, false, { aoe: true });
          if (o.alive && num('stun', 0) > 0) o.stunUntil = Math.max(o.stunUntil, this.time + num('stun', 0));
          if (o.alive && num('push', 0) > 0) o.gauge -= num('push', 0); // knocked back: its next action comes later
        }
        const live = targets.filter((o) => o.alive);
        if (live.length && num('stun', 0) > 0) this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: 'stun', targets: ids(live), duration: num('stun', 0), value: 0 });
        // S21 extras: bleed on every survivor, a short team damage reduction, and energy drain
        if (live.length && num('bleed', 0) > 0) {
          for (const o of live) this.applyBleed(f, o, num('bleed', 0), num('bleedSeconds', 4), num('tick', 0.5), false);
          this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: 'bleed', targets: ids(live), duration: num('bleedSeconds', 4), value: num('bleed', 0) });
        }
        if (num('reduce', 0) > 0) {
          this.reduceUntil[f.def.side] = this.time + num('reduceSeconds', 4);
          this.reduceValue[f.def.side] = num('reduce', 0);
          this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: 'reduce_damage_allies', targets: ids(allies), duration: num('reduceSeconds', 4), value: num('reduce', 0) });
        }
        if (num('drain', 0) > 0) this.drainEnergy(f, foes, num('drain', 0), num('gain', 0));
        break;
      }
      case 'volley': {
        // a rapid volley: every shot picks a random enemy, shots at weakened enemies hit harder
        const first = this.pickTarget(f, true);
        if (!first) return;
        const thr = num('threshold', 0.4);
        this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: true, targets: [first.def.id] });
        this.emit({ t: this.time, kind: 'attack', actor: f.def.id, target: first.def.id, skillId: s.id });
        let target: Fighter | null = first;
        for (let i = 0; i < Math.max(1, s.hits) && target; i++) {
          const weak = target.hp / target.maxHp <= thr;
          this.hit(f, target, s.mSkill, s.id, false, { mult: weak ? num('mult', 1) : undefined, executed: weak });
          target = this.pickTarget(f, true);
        }
        break;
      }
      case 'pierce': {
        // one shot down the busiest lane: everything standing in it is hit, front first, and thrown back
        if (!foes.length) return;
        const lanes = new Map<number, Fighter[]>();
        for (const o of foes) lanes.set(o.def.slot, [...(lanes.get(o.def.slot) ?? []), o]);
        const lane = [...lanes.values()].reduce((best, l) => (l.length > best.length || (l.length === best.length && l.reduce((a, o) => a + o.def.stats.attack, 0) > best.reduce((a, o) => a + o.def.stats.attack, 0)) ? l : best));
        const line = [...lane].sort((a, b) => (a.def.row === b.def.row ? 0 : a.def.row === 'front' ? -1 : 1));
        this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: true, targets: ids(line) });
        this.emit({ t: this.time, kind: 'attack', actor: f.def.id, target: line[0].def.id, skillId: s.id });
        line.forEach((o, i) => {
          this.hit(f, o, s.mSkill * Math.pow(num('falloff', 1), i), s.id, false, { aoe: true });
          if (o.alive && e.value > 0) o.gauge -= e.value;
        });
        break;
      }
      case 'bleed': {
        const target = this.pickTarget(f);
        if (!target) return;
        this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: true, targets: [target.def.id] });
        this.emit({ t: this.time, kind: 'attack', actor: f.def.id, target: target.def.id, skillId: s.id });
        const stack = num('stack', 0) > 0;
        for (let i = 0; i < Math.max(1, s.hits) && target.alive; i++) {
          this.hit(f, target, s.mSkill, s.id);
          if (stack && target.alive) this.applyBleed(f, target, e.value, e.duration, num('tick', 0.5), true, num('stack', 0));
        }
        if (target.alive) {
          if (!stack) this.applyBleed(f, target, e.value, e.duration, num('tick', 0.5), false);
          this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: 'bleed', targets: [target.def.id], duration: e.duration, value: e.value });
        }
        break;
      }
      case 'execute': {
        if (!foes.length) return;
        const thr = num('threshold', 0.4);
        const target = foes.reduce((lo, o) => (o.hp / o.maxHp < lo.hp / lo.maxHp ? o : lo), foes[0]);
        this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: true, targets: [target.def.id] });
        this.emit({ t: this.time, kind: 'attack', actor: f.def.id, target: target.def.id, skillId: s.id });
        for (let i = 0; i < Math.max(1, s.hits) && target.alive; i++) {
          const weak = target.hp / target.maxHp <= thr;
          this.hit(f, target, s.mSkill, s.id, false, { mult: weak ? num('mult', 1) : undefined, executed: weak });
        }
        break;
      }
      case 'bounty': {
        if (!foes.length) return;
        this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: true, targets: ids(foes) });
        this.emit({ t: this.time, kind: 'attack', actor: f.def.id, target: foes[0].def.id, skillId: s.id });
        // the strongest enemy (武力) is marked before the coins land, so it eats the bonus too
        const strongest = foes.reduce((hi, o) => (o.def.stats.attack > hi.def.stats.attack ? o : hi), foes[0]);
        this.marks[f.def.side] = { id: strongest.def.id, until: this.time + e.duration, bonus: e.value, refund: num('refund', 0) };
        for (const o of foes) this.hit(f, o, s.mSkill, s.id, false, { aoe: true });
        if (strongest.alive) this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: 'mark_target', targets: [strongest.def.id], duration: e.duration, value: e.value });
        if (num('crit', 0) > 0) {
          for (const a of allies) { a.critBuffUntil = this.time + num('critSeconds', 5); a.critBuffValue = num('crit', 0); }
          this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: 'buff_crit_allies', targets: ids(allies), duration: num('critSeconds', 5), value: num('crit', 0) });
        }
        if (num('drain', 0) > 0) this.drainEnergy(f, foes, num('drain', 0), 0);
        break;
      }
      case 'plan_allies': {
        for (const a of allies) {
          a.atkBuffUntil = this.time + e.duration;
          a.atkBuffValue = e.value;
          a.hasteUntil = this.time + e.duration;
          a.hasteValue = num('haste', 0);
          a.sureCrits = num('sureCrits', 1);
        }
        this.skillWithEffect(f, s, allies);
        break;
      }
      case 'heal_allies': {
        this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: true, targets: ids(allies) });
        for (const a of allies) {
          const amount = Math.max(1, Math.round(e.value * a.maxHp + num('wisScale', 0) * f.def.stats.wisdom));
          a.hp = Math.min(a.maxHp, a.hp + amount);
          if (p.cleanse) { a.stunUntil = 0; a.slowUntil = 0; a.skipNext = false; a.bleed = null; }
          this.emit({ t: this.time, kind: 'heal', actor: f.def.id, target: a.def.id, amount, hp: a.hp });
        }
        if (p.cleanse) this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: 'cleanse', targets: ids(allies), duration: 0, value: 0 });
        break;
      }
      case 'cleanse': {
        for (const a of allies) { a.stunUntil = 0; a.slowUntil = 0; a.skipNext = false; a.bleed = null; }
        this.skillWithEffect(f, s, allies);
        break;
      }
      case 'energy_drain': {
        if (!foes.length) return;
        this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: true, targets: ids(foes) });
        this.drainEnergy(f, foes, e.value, num('gain', 0));
        if (num('slow', 0) > 0) {
          for (const o of foes) { o.slowUntil = this.time + e.duration; o.slowValue = num('slow', 0); }
          this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: 'slow_gauge', targets: ids(foes), duration: e.duration, value: num('slow', 0) });
        }
        break;
      }
      case 'counter_stance': {
        f.counterUntil = this.time + e.duration;
        f.counterReflect = e.value;
        f.counterReduce = num('reduce', 0);
        f.tauntUntil = f.counterUntil; // the stance draws every blow to the caster
        if (s.mSkill > 0 || num('push', 0) > 0) {
          // S21: the stance opens with a shove: the row is hit (if the 绝技 deals damage) and thrown back
          const row = this.pickFoes(foes, p.row);
          if (row.length) {
            this.emit({ t: this.time, kind: 'skill', actor: f.def.id, skillId: s.id, ultimate: true, targets: ids(row) });
            this.emit({ t: this.time, kind: 'attack', actor: f.def.id, target: row[0].def.id, skillId: s.id });
            for (const o of row) {
              if (s.mSkill > 0) this.hit(f, o, s.mSkill, s.id, false, { aoe: true });
              if (o.alive) o.gauge -= num('push', 0);
            }
            this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: e.kind, targets: [f.def.id], duration: e.duration, value: e.value });
            break;
          }
        }
        this.skillWithEffect(f, s, [f]);
        break;
      }
      case 'knockback': {
        const targets = this.pickFoes(foes, p.row);
        for (const o of targets) o.gauge -= e.value;
        this.skillWithEffect(f, s, targets);
        break;
      }
    }
  }

  /** Starts (or, with `stack`, adds to) a bleed: `share` of the caster's 武力 per second, softened by the target's 体魄. */
  private applyBleed(f: Fighter, target: Fighter, share: number, seconds: number, tick: number, stacking: boolean, maxStacks = 1): void {
    const one = Math.max(1, Math.round(((f.attack * share * 100) / (100 + target.def.stats.vitality)) * tick));
    const cur = target.bleed;
    const perTick = stacking && cur ? Math.min(one * Math.max(1, maxStacks), cur.perTick + one) : one;
    target.bleed = { until: this.time + seconds, next: cur ? cur.next : round(this.time + tick), perTick, tick, by: f.def.id };
  }

  /** Takes up to `amount` energy from each enemy; `gain` of the total goes to the caster's team (bar units). */
  private drainEnergy(f: Fighter, foes: Fighter[], amount: number, gain: number): void {
    let total = 0;
    const hit: Fighter[] = [];
    for (const o of foes) {
      const d = Math.min(o.energy, amount);
      if (d <= 0) continue;
      o.energy -= d;
      total += d;
      if (o.energy < this.data.battle.energyMax) o.ready = false;
      hit.push(o);
      this.emit({ t: this.time, kind: 'energy', unit: o.def.id, energy: o.energy });
    }
    if (hit.length) this.emit({ t: this.time, kind: 'effect', actor: f.def.id, effect: 'energy_drain', targets: hit.map((o) => o.def.id), duration: 0, value: amount });
    if (gain > 0 && total > 0) {
      const mine = this.fighters.filter((a) => a.alive && a.def.side === f.def.side && a !== f);
      for (const a of mine) {
        this.gainEnergy(a, (total * gain) / Math.max(1, mine.length), true);
        this.emit({ t: this.time, kind: 'energy', unit: a.def.id, energy: a.energy });
      }
    }
  }

  /** damage = 武力 × m_skill × 100 / (100 + 体魄_target) × U(0.9, 1.1) × c */
  private hit(actor: Fighter, target: Fighter, mSkill: number, skillId?: string, splash = false, opt: { aoe?: boolean; mult?: number; executed?: boolean } = {}): void {
    if (!target.alive) return;
    const b = this.data.battle;
    const sure = actor.sureCrits > 0 && !splash;
    if (sure) actor.sureCrits -= 1;
    const crit = this.rng.chance(this.critChance(actor)) || sure;
    const variance = this.rng.range(b.damageVariance.min, b.damageVariance.max);
    const attack = actor.attack * (this.time < actor.atkBuffUntil ? 1 + actor.atkBuffValue : 1) * (actor.phase2 ? b.bossPhase.attackMultiplier : 1);
    let damage = (attack * mSkill * 100) / (100 + target.def.stats.vitality) * variance * (crit ? b.crit.multiplier : 1) * (b.damageScale ?? 1);
    if (target.def.row === 'back') damage *= b.backRowDamageMultiplier;
    const mark = this.marks[actor.def.side];
    const marked = !!mark && this.time < mark.until && mark.id === target.def.id;
    if (marked) damage *= 1 + mark.bonus; // S20: bounty mark
    if (opt.mult) damage *= opt.mult;
    if (this.time < target.counterUntil) damage *= 1 - target.counterReduce;
    damage = Math.max(1, Math.round(damage));
    const blocked = this.time < this.blockUntil[target.def.side];
    const reduced = !blocked && this.time < this.reduceUntil[target.def.side];
    if (reduced) damage = Math.max(1, Math.round(damage * (1 - this.reduceValue[target.def.side])));
    let absorbed = 0;
    if (blocked) {
      damage = 0;
    } else if (target.shield > 0) {
      absorbed = Math.min(target.shield, damage);
      target.shield -= absorbed;
      damage -= absorbed;
    }
    target.hp = Math.max(0, target.hp - damage);
    let actorHp: number | undefined;
    if (actor.def.lifesteal && damage > 0 && actor.alive) {
      actor.hp = Math.min(actor.maxHp, actor.hp + Math.round(damage * actor.def.lifesteal));
      actorHp = actor.hp;
    }
    this.gainEnergy(actor, b.energyGain.dealt * (1 + (actor.def.energyGain ?? 0)));
    // S20: energy from a hit taken scales with the share of max HP it removed; hits softened by an ally 绝技 give none
    if (!blocked && !reduced) {
      const r = b.energyGain.received;
      this.gainEnergy(target, Math.min(r.max, Math.max(r.min, ((damage + absorbed) / target.maxHp) * r.perHpShare)));
    }
    this.emit({
      t: this.time, kind: 'hit', actor: actor.def.id, target: target.def.id, skillId, damage, crit, blocked, absorbed,
      hp: target.hp, actorEnergy: actor.energy, targetEnergy: target.energy, ...(actorHp !== undefined ? { actorHp } : {}), ...(splash ? { splash: true } : {}),
      ...(opt.aoe ? { aoe: true } : {}), ...(marked ? { marked: true } : {}), ...(opt.executed ? { executed: true } : {}),
    });
    // S20 counter stance: the target throws a share of the blow back at the attacker
    if (this.time < target.counterUntil && target.counterReflect > 0 && damage > 0 && actor.alive && !splash && actor !== target) {
      const back = Math.max(1, Math.round(damage * target.counterReflect));
      actor.hp = Math.max(0, actor.hp - back);
      this.emit({ t: this.time, kind: 'tick', actor: target.def.id, target: actor.def.id, damage: back, hp: actor.hp, source: 'counter' });
      if (actor.hp <= 0) this.kill(actor);
    }
    if (target.hp <= 0) {
      this.kill(target);
      if (marked && mark.refund > 0) { // killing the bounty target pays the team's energy back
        for (const a of this.fighters) if (a.alive && a.def.side === actor.def.side) this.gainEnergy(a, mark.refund, true);
        this.emit({ t: this.time, kind: 'effect', actor: actor.def.id, effect: 'mark_kill', targets: [target.def.id], duration: 0, value: mark.refund });
        this.marks[actor.def.side] = null;
      }
    } else if (target.def.boss && !target.phase2 && target.hp <= b.bossPhaseHpShare * target.maxHp) {
      target.phase2 = true;
      this.emit({ t: this.time, kind: 'phase', unit: target.def.id });
    }
  }

  /** Crit chance = 5% + 身法 × perAgility percentage points, capped at 50%; 绝技 buffs add on top (max 100%). */
  private critChance(f: Fighter): number {
    const c = this.data.battle.crit;
    return critChance(f.agility, c, (this.time < f.critBuffUntil ? f.critBuffValue : 0) + (f.def.critBonus ?? 0));
  }

  private kill(f: Fighter): void {
    f.alive = false;
    f.ready = false;
    f.bleed = null;
    this.emit({ t: this.time, kind: 'ko', unit: f.def.id });
  }

  /** `raw` skips the 绝技 charge factor (refunds and drains are in bar units). */
  private gainEnergy(f: Fighter, amount: number, raw = false): void {
    if (!f.alive) return;
    f.energy = Math.min(this.data.battle.energyMax, f.energy + (raw ? amount : amount / f.charge));
    if (f.energy >= this.data.battle.energyMax && !f.ready) {
      f.ready = true;
      this.emit({ t: this.time, kind: 'ultimate_ready', unit: f.def.id });
    }
  }

  private checkEnd(): void {
    if (this.over) return;
    const allies = this.fighters.some((f) => f.alive && f.def.side === 'ally');
    const enemies = this.fighters.some((f) => f.alive && f.def.side === 'enemy');
    if (!allies || !enemies) this.finish(allies ? 'ally' : enemies ? 'enemy' : 'draw');
  }

  private finish(winner: Side | 'draw'): void {
    this.winner = winner;
    this.emit({ t: this.time, kind: 'end', winner, duration: this.time });
  }

  survivors(): { ally: string[]; enemy: string[] } {
    const alive = (side: Side) => this.fighters.filter((f) => f.alive && f.def.side === side).map((f) => f.def.id);
    return { ally: alive('ally'), enemy: alive('enemy') };
  }
}

/** Crit chance with an optional flat bonus: min(cap, base + 身法 × perAgility / 100) + bonus, at most 1. */
export function critChance(agility: number, crit: { base: number; perAgility: number; cap: number }, bonus = 0): number {
  return Math.min(1, Math.min(crit.cap, crit.base + agility * crit.perAgility) + bonus);
}

/** damage = 武力 × m_skill × 100 / (100 + 体魄_target) × variance × crit multiplier (pure helper, no RNG). */
export function damageFormula(attack: number, mSkill: number, targetVitality: number, variance: number, crit: boolean, critMultiplier: number): number {
  return ((attack * mSkill * 100) / (100 + targetVitality)) * variance * (crit ? critMultiplier : 1);
}

export interface Tap {
  /** Battle time in seconds at which the player taps the portrait. */
  t: number;
  unitId: string;
}

/** Runs a whole battle. `taps` are the player's 绝技 taps; with autoUltimate they are rarely needed. */
export function runBattle(cfg: BattleConfig, data: GameData, taps: Tap[] = []): BattleResult {
  const battle = new Battle(cfg, data);
  const queue = [...taps].sort((a, b) => a.t - b.t);
  while (!battle.over) {
    while (queue.length && queue[0].t <= battle.time + data.battle.stepSeconds && !battle.over) {
      battle.fireUltimate((queue.shift() as Tap).unitId);
    }
    battle.step();
  }
  return {
    winner: battle.winner as Side | 'draw', duration: battle.time, events: battle.events, survivors: battle.survivors(),
  };
}

function round(x: number): number {
  return Math.round(x * 1e6) / 1e6; // keeps t exact over thousands of 0.05 s steps
}
