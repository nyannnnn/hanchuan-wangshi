// P1 brawler sim: pure and deterministic (seeded RNG, fixed timestep, no DOM, no Pixi). The view reads `player`, `enemies`,
// `projectiles`, `zones` and drains `events`; the controls only produce BrawlInput frames.
// World space (side-scrolling platformer): x across the room (0..room.w), z is height above the ground (jumps, platforms, knock-ups).
// `y` is unused (always 0) and kept so the event shapes stay small.
import { Rng } from '../core/rng';
import { damageFormula } from '../battle/sim';
import type {
  BrawlBossDef, BrawlData, BrawlEnemyDef, BrawlInput, BrawlPerkDef, BrawlPerkKind, BrawlPlayerSpec, BrawlRoleDef, ComboStep,
} from '../types';

export type FState = 'idle' | 'walk' | 'attack' | 'windup' | 'strike' | 'recover' | 'hit' | 'down' | 'getup' | 'dodge' | 'skill' | 'ko' | 'roar';
export type Phase = 'fight' | 'cleared' | 'perk' | 'walk' | 'won' | 'lost';
export type UltKind = 'slam' | 'rush' | 'dash' | 'volley' | 'coins' | 'gun';

export interface Fighter {
  id: number;
  kind: 'player' | 'mob' | 'boss';
  /** enemy type id ('player' for the fighter) */
  type: string;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  face: 1 | -1;
  hp: number;
  maxHp: number;
  st: FState;
  /** seconds in the current state */
  t: number;
  /** invulnerable for this many more seconds */
  inv: number;
  /** ids already hit by the current swing / skill */
  hitIds: number[];
  // player
  step: number;
  nextStep: number;
  chain: number;
  ult: UltKind | '';
  // enemy
  cd: number;
  move: '' | 'attack' | 'charge' | 'pound' | 'roar';
  kdCd: number;
  summoned: boolean;
  /** walked in from the edge once: from then on it stays inside the room */
  entered: boolean;
  /** how long ago this one died (for removal) */
  deadT: number;
}

export interface Projectile {
  id: number;
  kind: 'bottle' | 'bolt';
  from: 'enemy' | 'player';
  x: number; y: number; z: number;
  /** bottle: landing point and flight time; bolt: velocity and range left */
  tx: number; ty: number;
  t: number; T: number;
  vx: number;
  range: number;
  dmg: number;
  radius: number;
  startX: number; startY: number;
}

export interface Zone { x: number; y: number; life: number; next: number; r: number }

export type BrawlEvent =
  | { k: 'hit'; id: number; src: number; dmg: number; crit: boolean; heavy: boolean; kd: boolean; x: number; y: number; z: number; face: number; toPlayer: boolean; weak: boolean }
  | { k: 'swing'; id: number; step: number; final: boolean }
  | { k: 'windup'; id: number; move: string; x: number; y: number; radius: number; face: number }
  | { k: 'strike'; id: number; move: string; x: number; y: number; face: number }
  | { k: 'throw'; id: number; x: number; y: number; tx: number; ty: number; T: number }
  | { k: 'land'; x: number; y: number }
  | { k: 'ult'; kind: UltKind; x: number; y: number; face: number }
  | { k: 'pulse'; kind: string; x: number; y: number; face: number; radius: number }
  | { k: 'dodge'; x: number; y: number; face: number }
  | { k: 'ko'; id: number; boss: boolean; x: number; y: number }
  | { k: 'heal'; amount: number; x: number; y: number }
  | { k: 'wave'; room: number; wave: number }
  | { k: 'roomClear'; room: number }
  | { k: 'room'; room: number }
  | { k: 'perk'; choices: string[] }
  | { k: 'summon'; n: number }
  | { k: 'won' }
  | { k: 'lost' };

export interface BrawlOptions {
  /** start in this room (0-based; rooms.length is the boss room) */
  startRoom?: number;
  /** spawn this many extra mobs at the start (frame-time checks) */
  stress?: number;
  /** the fighter cannot die (screenshots, perf runs) */
  invincible?: boolean;
  /** the owner's `?easy=1`: more HP for the fighter, softer enemy hits */
  easy?: boolean;
  /** multiplies the fighter's damage (scripted runs) */
  power?: number;
}

const NO_INPUT: BrawlInput = { moveX: 0, moveY: 0, attack: false, dodge: false, ult: false, jump: false };

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export class Brawl {
  readonly data: BrawlData;
  readonly rng: Rng;
  readonly spec: BrawlPlayerSpec;
  readonly role: BrawlRoleDef;
  readonly opts: BrawlOptions;
  readonly player: Fighter;
  enemies: Fighter[] = [];
  projectiles: Projectile[] = [];
  zones: Zone[] = [];
  events: BrawlEvent[] = [];
  phase: Phase = 'fight';
  time = 0;
  ticks = 0;
  room = 0;
  wave = 0;
  /** 绝技 gauge, 0..tune.ult.max */
  ult = 0;
  perks: string[] = [];
  choices: string[] = [];
  /** the 「走」 arrow is open */
  get exitOpen(): boolean { return this.phase === 'walk'; }
  readonly stats = { kills: 0, damageDealt: 0, damageTaken: 0, combo: 0 };
  /** health of the one-hit reference (what `hitsToKill` multiplies) and the fighter's own base hit */
  readonly refHit: number;
  private readonly refVit: number;
  private nextId = 1;
  private spawnTimer = -1;
  private clearT = 0;
  private endT = -1;
  private buffered = 0;
  private dodgeCd = 0;
  private dropT = 0;
  private spawnSide = 0;
  private trailT = 0;
  private bossDown = false;
  private ultAt = 0;

  constructor(data: BrawlData, spec: BrawlPlayerSpec, seed: number, opts: BrawlOptions = {}) {
    this.data = data;
    this.spec = spec;
    this.opts = opts;
    this.rng = new Rng(seed);
    this.role = data.roles.find((r) => r.id === spec.role) ?? data.roles[0];
    const tn = data.tune;
    this.refVit = spec.attack * tn.enemyVitRatio;
    this.refHit = damageFormula(spec.attack, 1, this.refVit, 1, false, 1);
    const maxHp = Math.max(40, spec.maxHp * tn.player.hpScale * this.role.hpMul * (opts.easy ? tn.easy.hpMul : 1));
    this.player = this.makeFighter('player', 'player', maxHp, 40, tn.room.yMax / 2);
    this.room = clamp(opts.startRoom ?? 0, 0, data.rooms.length);
    this.spawnWave();
    for (let i = 0; i < (opts.stress ?? 0); i++) this.spawnMob(data.enemies[i % data.enemies.length].id);
  }

  // --- helpers -------------------------------------------------------------------------------------------------

  get tune() { return this.data.tune; }
  get isBossRoom(): boolean { return this.room >= this.data.rooms.length; }
  get roomCount(): number { return this.data.rooms.length + 1; }
  get boss(): Fighter | undefined { return this.enemies.find((e) => e.kind === 'boss'); }
  get alive(): Fighter[] { return this.enemies.filter((e) => e.st !== 'ko'); }
  get steps(): ComboStep[] {
    const c = this.tune.combo;
    const extra = Math.round(this.perkSum('combo_plus'));
    return extra > 0 ? [c[0], c[1], ...Array<ComboStep>(extra).fill(c[1]), c[2]] : c;
  }
  get comboLength(): number { return this.steps.length; }

  perkSum(kind: BrawlPerkKind): number {
    let s = 0;
    for (const id of this.perks) {
      const p = this.data.perks.find((x) => x.id === id);
      if (p && p.kind === kind) s += p.value;
    }
    return s;
  }

  private emit(e: BrawlEvent): void { this.events.push(e); }

  /** Takes the events since the last call. */
  drain(): BrawlEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  private makeFighter(kind: Fighter['kind'], type: string, maxHp: number, x: number, y: number): Fighter {
    return {
      id: this.nextId++, kind, type, x, y, z: 0, vx: 0, vy: 0, vz: 0, face: 1, hp: maxHp, maxHp, st: 'idle', t: 0, inv: 0, hitIds: [],
      step: 0, nextStep: 0, chain: 0, ult: '', cd: 0.8, move: '', kdCd: 0, summoned: false, entered: kind === 'player', deadT: 0,
    };
  }

  private enemyDef(id: string): BrawlEnemyDef {
    return this.data.enemies.find((e) => e.id === id) ?? this.data.enemies[0];
  }

  private spawnMob(typeId: string, near?: Fighter): Fighter {
    const def = this.enemyDef(typeId);
    const w = this.tune.room.w;
    const right = near ? near.x < w / 2 : (this.spawnSide++ % 2 === 0) !== (this.rng.next() < 0.2);
    const y = 0;
    const e = this.makeFighter('mob', typeId, def.hitsToKill * this.refHit, right ? w + 22 : -22, y);
    if (near) { e.x = near.x + (right ? 36 : -36); e.y = near.y; }
    e.face = right ? -1 : 1;
    e.cd = this.rng.range(0.4, 1.2);
    this.enemies.push(e);
    return e;
  }

  private spawnBoss(): void {
    const b: BrawlBossDef = this.data.boss;
    const e = this.makeFighter('boss', b.id, b.hitsToKill * this.refHit, this.tune.room.w + 30, this.tune.room.yMax / 2);
    e.face = -1;
    e.cd = 1.4;
    this.enemies.push(e);
  }

  private spawnWave(): void {
    this.emit({ k: 'wave', room: this.room, wave: this.wave });
    if (this.isBossRoom) {
      this.spawnBoss();
      return;
    }
    for (const g of this.data.rooms[this.room].waves[this.wave].enemies) for (let i = 0; i < g.n; i++) this.spawnMob(g.type);
  }

  // --- the step ------------------------------------------------------------------------------------------------

  /** One fixed step (tune.dt). Does nothing while a perk is being picked or the run is over. */
  step(input: BrawlInput = NO_INPUT): void {
    if (this.phase === 'perk' || this.phase === 'won' || this.phase === 'lost') return;
    const dt = this.tune.dt;
    this.time += dt;
    this.ticks++;
    this.buffered = input.attack ? this.tune.player.buffer : Math.max(0, this.buffered - dt);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.dropT = Math.max(0, this.dropT - dt);
    this.stepPlayer(input, dt);
    for (const e of this.enemies) this.stepEnemy(e, dt);
    this.separate();
    this.stepProjectiles(dt);
    this.stepZones(dt);
    this.enemies = this.enemies.filter((e) => e.st !== 'ko' || e.deadT < 1.4);
    this.stepFlow(dt);
  }

  private stepFlow(dt: number): void {
    const p = this.player;
    if (p.st === 'ko') {
      this.endT = this.endT < 0 ? 1.1 : this.endT - dt;
      if (this.endT <= 0 && this.phase !== 'lost') {
        this.phase = 'lost';
        this.emit({ k: 'lost' });
      }
      return;
    }
    if (this.bossDown) {
      this.endT -= dt;
      if (this.endT <= 0) {
        this.phase = 'won';
        this.emit({ k: 'won' });
      }
      return;
    }
    if (this.phase === 'fight') {
      if (this.alive.length === 0) {
        if (this.wave + 1 < (this.isBossRoom ? 1 : this.data.rooms[this.room].waves.length)) {
          if (this.spawnTimer < 0) this.spawnTimer = this.tune.spawnDelay;
          this.spawnTimer -= dt;
          if (this.spawnTimer <= 0) {
            this.spawnTimer = -1;
            this.wave++;
            this.spawnWave();
          }
        } else {
          this.phase = 'cleared';
          this.clearT = this.tune.clearBanner;
          this.emit({ k: 'roomClear', room: this.room });
        }
      }
    } else if (this.phase === 'cleared') {
      this.clearT -= dt;
      if (this.clearT <= 0) {
        this.choices = this.pickChoices();
        this.phase = 'perk';
        this.emit({ k: 'perk', choices: this.choices });
      }
    } else if (this.phase === 'walk') {
      if (p.x >= this.tune.room.exitX) this.advanceRoom();
    }
  }

  private pickChoices(): string[] {
    const pool = this.data.perks.filter((x) => !this.perks.includes(x.id));
    const out: string[] = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(this.rng.int(0, pool.length - 1), 1)[0].id);
    return out;
  }

  /** Applies a perk offered in the current choices and opens the 「走」 arrow. */
  choosePerk(id: string): boolean {
    if (this.phase !== 'perk' || !this.choices.includes(id)) return false;
    const def: BrawlPerkDef | undefined = this.data.perks.find((x) => x.id === id);
    if (!def) return false;
    this.perks.push(id);
    if (def.kind === 'heal_now') this.heal(def.value * this.player.maxHp);
    this.choices = [];
    this.phase = 'walk';
    return true;
  }

  private advanceRoom(): void {
    this.room++;
    this.wave = 0;
    this.enemies = [];
    this.projectiles = [];
    this.zones = [];
    const p = this.player;
    p.x = this.tune.room.marginX + 4;
    p.st = 'idle';
    this.phase = 'fight';
    this.emit({ k: 'room', room: this.room });
    this.spawnWave();
  }

  private heal(amount: number): void {
    const p = this.player;
    const a = Math.min(amount, p.maxHp - p.hp);
    if (a <= 0) return;
    p.hp += a;
    this.emit({ k: 'heal', amount: a, x: p.x, y: p.y, });
  }

  // --- physics -------------------------------------------------------------------------------------------------

  /** Platforms of the current room (one-way: land from above, jump up through). */
  get platforms(): { x: number; w: number; z: number }[] {
    return this.isBossRoom ? this.data.boss.platforms : this.data.rooms[this.room].platforms;
  }

  /** Height of the highest surface under the fighter that it is not below. Only the fighter itself stands on platforms. */
  floorUnder(f: Fighter, fromZ: number): number {
    if (f.kind !== 'player' || this.dropT > 0) return 0;
    let best = 0;
    for (const pl of this.platforms) if (f.x >= pl.x - 4 && f.x <= pl.x + pl.w + 4 && fromZ >= pl.z - 2 && pl.z > best) best = pl.z;
    return best;
  }

  grounded(f: Fighter): boolean {
    return f.z <= this.floorUnder(f, f.z) + 0.01 && f.vz <= 0;
  }

  private integrate(f: Fighter, dt: number, friction = 0): void {
    f.x += f.vx * dt;
    const prevZ = f.z;
    const fl = this.floorUnder(f, prevZ);
    if (f.z > fl + 0.01 || f.vz > 0) {
      f.z += f.vz * dt;
      f.vz -= this.tune.knock.gravity * dt;
      const fl2 = this.floorUnder(f, prevZ);
      if (f.z <= fl2 && f.vz <= 0) { f.z = fl2; f.vz = 0; }
    } else f.z = fl;
    if (friction) f.vx *= Math.max(0, 1 - friction * dt);
    if (f.kind === 'player') f.x = clamp(f.x, this.tune.room.marginX, this.tune.room.w - this.tune.room.marginX + 4);
    else {
      const w = this.tune.room.w;
      if (!f.entered && f.x > 16 && f.x < w - 16) f.entered = true;
      f.x = f.entered && f.st !== 'ko' ? clamp(f.x, 14, w - 14) : clamp(f.x, -40, w + 40);
    }
  }

  private separate(): void {
    const m = this.enemies.filter((e) => e.st !== 'ko' && e.st !== 'down' && e.z === 0);
    for (let i = 0; i < m.length; i++) {
      for (let j = i + 1; j < m.length; j++) {
        const a = m[i];
        const b = m[j];
        const dx = b.x - a.x;
        const dy = Math.abs(b.z - a.z) > 20 ? 99 : 0;
        if (Math.abs(dx) < 16 && Math.abs(dy) < 6) {
          const push = (16 - Math.abs(dx)) * 0.25;
          const s = dx === 0 ? (a.id < b.id ? 1 : -1) : Math.sign(dx);
          a.x -= s * push;
          b.x += s * push;
        }
      }
    }
  }

  // --- player --------------------------------------------------------------------------------------------------

  private get speedMul(): number {
    return this.role.speedMul * (1 + Math.min(0.25, this.spec.agility * 0.003)) * this.tune.player.baseSpeed;
  }

  private get critChance(): number {
    return this.tune.player.baseCrit + this.spec.agility * this.tune.player.critPerAgility + this.perkSum('crit_boost');
  }

  private get critMult(): number {
    return this.perkSum('crit_boost') > 0 ? 2 : this.tune.player.critMult;
  }

  private get attackNow(): number {
    return this.spec.attack * this.role.atkMul * (1 + this.perkSum('attack_pct')) * (this.opts.power ?? 1);
  }

  private stepPlayer(input: BrawlInput, dt: number): void {
    const p = this.player;
    const tn = this.tune;
    p.t += dt;
    p.inv = Math.max(0, p.inv - dt);
    if (p.chain > 0) {
      p.chain -= dt;
      if (p.chain <= 0) p.nextStep = 0;
    }
    if (p.st === 'ko') {
      this.integrate(p, dt, 5);
      return;
    }
    const mx = clamp(input.moveX, -1, 1);
    const my = clamp(input.moveY, -1, 1);
    const free = p.st === 'idle' || p.st === 'walk';
    const steps = this.steps;

    if (p.st === 'hit') {
      this.integrate(p, dt, 8);
      if (p.t >= tn.player.stagger) { p.st = 'idle'; p.t = 0; }
      return;
    }
    if (p.st === 'down') {
      this.integrate(p, dt, this.grounded(p) ? 9 : 0.5);
      if (this.grounded(p) && p.t >= tn.knock.down) { p.st = 'getup'; p.t = 0; p.inv = Math.max(p.inv, tn.knock.getup + 0.2); }
      return;
    }
    if (p.st === 'getup') {
      if (p.t >= tn.knock.getup) { p.st = 'idle'; p.t = 0; }
      return;
    }

    // abilities that can start from a free state (or cancel the recovery of a swing)
    const canAct = free || (p.st === 'attack' && p.t >= this.swingEnd(p.step) - steps[Math.min(p.step, steps.length - 1)].recover * 0.5);
    if (input.ult && this.ult >= tn.ult.max && (free || p.st === 'attack' || p.st === 'dodge')) {
      this.startUlt();
    } else if (input.dodge && this.dodgeCd <= 0 && (free || p.st === 'attack')) {
      this.startDodge(mx, my);
    } else if (this.buffered > 0 && (canAct || (p.st === 'idle' && p.chain > 0))) {
      if (p.st === 'attack' && p.step + 1 >= steps.length) {
        // the finisher cannot be cancelled into another swing until it ends
      } else {
        this.startSwing(p.st === 'attack' ? p.step + 1 : p.chain > 0 ? p.nextStep : 0);
      }
    }

    switch (p.st) {
      case 'idle':
      case 'walk': {
        const sp = tn.player.speed * this.speedMul;
        p.vx = mx * sp;
        p.vy = 0;
        if (input.jump && this.grounded(p)) p.vz = tn.player.jump;
        else if (my > 0.6 && p.z > 0 && this.grounded(p)) this.dropT = 0.25;
        if (mx !== 0) p.face = mx > 0 ? 1 : -1;
        p.st = mx !== 0 || my !== 0 ? 'walk' : 'idle';
        this.integrate(p, dt);
        break;
      }
      case 'attack': {
        const s = steps[Math.min(p.step, steps.length - 1)];
        // a short lunge into the swing
        p.vx = p.t < s.startup + s.active ? p.face * 46 : 0;
        p.vy = 0;
        this.integrate(p, dt);
        if (p.t >= s.startup && p.t < s.startup + s.active) this.playerStrike(s, p.step === steps.length - 1);
        if (p.t >= s.startup + s.active + s.recover) {
          p.st = 'idle';
          p.t = 0;
          p.chain = p.step + 1 < steps.length ? tn.chainWindow : 0;
          p.nextStep = p.step + 1 < steps.length ? p.step + 1 : 0;
        }
        break;
      }
      case 'dodge': {
        this.integrate(p, dt);
        this.trailT -= dt;
        if (this.perkSum('dodge_trail') > 0 && this.trailT <= 0 && this.zones.length < 14) {
          this.trailT = 0.05;
          this.zones.push({ x: p.x, y: p.z, life: 1.1, next: 0.1, r: 20 });
        }
        if (p.t >= tn.dodge.dur) { p.st = 'idle'; p.t = 0; p.vx = p.vy = 0; }
        break;
      }
      case 'skill':
        this.stepSkill(dt);
        break;
      default:
        break;
    }
  }

  private swingEnd(step: number): number {
    const s = this.steps[Math.min(step, this.steps.length - 1)];
    return s.startup + s.active + s.recover;
  }

  private startSwing(step: number): void {
    const p = this.player;
    p.st = 'attack';
    p.t = 0;
    p.step = step;
    p.hitIds = [];
    p.chain = 0;
    this.buffered = 0;
    const final = step === this.steps.length - 1;
    this.emit({ k: 'swing', id: p.id, step, final });
  }

  private startDodge(mx: number, my: number): void {
    const p = this.player;
    const d = this.tune.dodge;
    p.st = 'dodge';
    p.t = 0;
    p.inv = Math.max(p.inv, d.inv);
    this.dodgeCd = d.cd;
    const len = Math.hypot(mx, my);
    const dx = len > 0.2 ? mx / len : p.face;
    const dy = len > 0.2 ? my / len : 0;
    if (dx !== 0) p.face = dx > 0 ? 1 : -1;
    p.vx = dx * d.speed;
    p.vy = 0;
    void dy;
    p.chain = 0;
    p.nextStep = 0;
    this.trailT = 0;
    this.emit({ k: 'dodge', x: p.x, y: p.y, face: p.face });
  }

  /** Damage of a hit by the fighter: (attack x multiplier x 100 / (100 + enemy vitality)) x variance, crit x critMult. */
  private rollDamage(mult: number): { dmg: number; crit: boolean } {
    const crit = this.rng.chance(this.critChance);
    const variance = this.rng.range(0.93, 1.07);
    return { dmg: damageFormula(this.attackNow, mult, this.refVit, variance, crit, this.critMult), crit };
  }

  private inFront(p: Fighter, e: Fighter, reach: number, tol = this.tune.depthTol): boolean {
    return (e.x - p.x) * p.face >= -8 && Math.abs(e.x - p.x) <= reach + 8 && Math.abs(e.z - p.z) <= 30 && tol >= 0;
  }

  private playerStrike(s: ComboStep, final: boolean): void {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.st === 'ko' || p.hitIds.includes(e.id) || !this.inFront(p, e, s.reach)) continue;
      p.hitIds.push(e.id);
      const r = this.rollDamage(s.mult);
      this.hurtEnemy(e, r.dmg, { crit: r.crit, kd: s.kd, push: s.push, dir: p.face, heavy: final || r.crit, gain: true });
    }
    if (final && p.hitIds.length > 0 && this.perkSum('finisher_wave') > 0 && !p.hitIds.includes(-1)) {
      p.hitIds.push(-1);
      const w = this.perkSum('finisher_wave');
      this.emit({ k: 'pulse', kind: 'wave', x: p.x + p.face * 14, y: p.y, face: p.face, radius: 56 });
      for (const e of this.enemies) {
        if (e.st === 'ko' || p.hitIds.includes(e.id)) continue;
        if (Math.abs(e.x - p.x) <= 62 && Math.abs(e.z - p.z) <= 30) {
          const r = this.rollDamage(w);
          this.hurtEnemy(e, r.dmg, { crit: r.crit, kd: false, push: 90, dir: Math.sign(e.x - p.x) || p.face, heavy: false, gain: false });
        }
      }
    }
  }

  // --- 绝技 ----------------------------------------------------------------------------------------------------

  private startUlt(): void {
    const p = this.player;
    const kind: UltKind = this.spec.gun ? 'gun' : this.role.ult;
    p.st = 'skill';
    p.t = 0;
    p.ult = kind;
    p.hitIds = [];
    p.vx = p.vy = 0;
    p.chain = 0;
    p.nextStep = 0;
    this.ult = 0;
    this.ultAt = 0;
    const dur = this.ultDuration(kind);
    p.inv = Math.max(p.inv, dur + 0.05);
    this.emit({ k: 'ult', kind, x: p.x, y: p.y, face: p.face });
  }

  ultDuration(kind: UltKind): number {
    return { slam: 0.62, rush: 0.85, dash: 0.55, volley: 0.75, coins: 0.9, gun: 0.7 }[kind];
  }

  private crossed(from: number, to: number, at: number): boolean {
    return from < at && to >= at;
  }

  private stepSkill(dt: number): void {
    const p = this.player;
    const kind = p.ult as UltKind;
    const prev = this.ultAt;
    const now = p.t;
    this.ultAt = now;
    const um = this.role.ultMul;
    const hitAll = (cond: (e: Fighter) => boolean, mult: number, o: { kd: boolean; push: number; heavy: boolean }) => {
      for (const e of this.enemies) {
        if (e.st === 'ko' || !cond(e)) continue;
        const r = this.rollDamage(mult);
        this.hurtEnemy(e, r.dmg, { crit: r.crit, kd: o.kd, push: o.push, dir: Math.sign(e.x - p.x) || p.face, heavy: o.heavy, gain: false });
      }
    };
    p.vx = p.vy = 0;
    switch (kind) {
      case 'slam':
        if (this.crossed(prev, now, 0.33)) {
          this.emit({ k: 'pulse', kind: 'slam', x: p.x, y: p.y, face: p.face, radius: 84 });
          hitAll((e) => Math.abs(e.x - p.x) <= 86 && Math.abs(e.z - p.z) <= 40, um, { kd: true, push: 200, heavy: true });
        }
        break;
      case 'rush': {
        if (now >= 0.1 && now < 0.8) {
          p.vx = p.face * 110;
          const idx = Math.floor((now - 0.1) / 0.1);
          const last = Math.floor((prev - 0.1) / 0.1);
          if (prev < 0.1 || idx > last) {
            const final = idx >= 6;
            this.emit({ k: 'pulse', kind: 'rush', x: p.x + p.face * 22, y: p.y, face: p.face, radius: 30 });
            p.hitIds = [];
            hitAll((e) => this.inFront(p, e, 50, 16), final ? um * 1.8 : um, { kd: final, push: final ? 220 : 40, heavy: final });
          }
        }
        break;
      }
      case 'dash': {
        if (now >= 0.1 && now < 0.3) {
          p.vx = p.face * 800;
          hitAll((e) => !p.hitIds.includes(e.id) && Math.abs(e.z - p.z) <= 26 && (e.x - p.x) * p.face >= -14 && (e.x - p.x) * p.face <= 40 && (p.hitIds.push(e.id), true), um, { kd: false, push: 70, heavy: true });
        }
        if (this.crossed(prev, now, 0.32)) {
          this.emit({ k: 'pulse', kind: 'dash', x: p.x, y: p.y, face: p.face, radius: 40 });
          hitAll((e) => Math.abs(e.x - p.x) <= 44 && Math.abs(e.z - p.z) <= 30, um * 0.6, { kd: true, push: 160, heavy: true });
        }
        break;
      }
      case 'volley': {
        for (let i = 0; i < 5; i++) {
          if (this.crossed(prev, now, 0.3 + i * 0.06)) {
            const oz = (i - 2) * 7;
            this.projectiles.push({
              id: this.nextId++, kind: 'bolt', from: 'player', x: p.x + p.face * 16, y: 0, z: p.z + 28 + oz,
              tx: 0, ty: 0, t: 0, T: 0, vx: p.face * 360, range: 300, dmg: um, radius: 12, startX: p.x, startY: p.y,
            });
          }
        }
        break;
      }
      case 'coins': {
        for (const [i, at] of [0.3, 0.5, 0.7].entries()) {
          if (this.crossed(prev, now, at)) {
            this.emit({ k: 'pulse', kind: 'coins', x: p.x, y: p.y, face: p.face, radius: 72 });
            hitAll((e) => Math.abs(e.x - p.x) <= 74 && Math.abs(e.z - p.z) <= 40, um, { kd: i === 2, push: i === 2 ? 170 : 40, heavy: i === 2 });
            this.heal(p.maxHp * 0.03);
          }
        }
        break;
      }
      case 'gun':
        if (this.crossed(prev, now, 0.36)) {
          this.emit({ k: 'pulse', kind: 'gun', x: p.x + p.face * 24, y: p.y, face: p.face, radius: 400 });
          hitAll((e) => (e.x - p.x) * p.face > 0 && Math.abs(e.z - p.z) <= 26, 4.2, { kd: true, push: 180, heavy: true });
        }
        break;
    }
    this.integrate(p, dt);
    if (p.t >= this.ultDuration(kind)) { p.st = 'idle'; p.t = 0; p.vx = p.vy = 0; p.ult = ''; }
  }

  // --- hits ----------------------------------------------------------------------------------------------------

  private hurtEnemy(e: Fighter, dmg: number, o: { crit: boolean; kd: boolean; push: number; dir: number; heavy: boolean; gain: boolean; weak?: boolean }): void {
    if (e.st === 'ko' || e.st === 'down' || e.st === 'getup' || e.inv > 0) return;
    const p = this.player;
    this.stats.damageDealt += dmg;
    e.hp -= dmg;
    if (o.gain) {
      this.ult = Math.min(this.tune.ult.max, this.ult + this.tune.ult.perHit * (1 + this.perkSum('ult_charge')));
      this.stats.combo++;
      const ls = this.perkSum('lifesteal');
      if (ls > 0) this.heal(ls * p.maxHp);
    }
    let kd = o.kd;
    const armored = e.kind === 'boss' && (e.st === 'windup' || e.st === 'strike' || e.st === 'roar');
    if (e.kind === 'boss') {
      if (kd && e.kdCd > 0) kd = false;
      if (kd) e.kdCd = this.data.boss.downCooldown;
    }
    const dead = e.hp <= 0;
    this.emit({ k: 'hit', id: e.id, src: p.id, dmg, crit: o.crit, heavy: o.heavy || dead, kd: kd || dead, x: e.x, y: e.y, z: e.z, face: o.dir, toPlayer: false, weak: !!o.weak });
    if (dead) {
      e.hp = 0;
      this.killEnemy(e, o.dir);
      return;
    }
    if (o.weak || armored) return;
    e.move = '';
    e.hitIds = [];
    if (kd) {
      e.st = 'down';
      e.t = 0;
      e.vz = this.tune.knock.vz;
      e.vx = o.dir * this.tune.knock.vx * (o.push / 190 + 0.3);
    } else {
      e.st = 'hit';
      e.t = 0;
      e.vx = o.dir * o.push;
      e.cd = Math.max(e.cd, 0.5);
    }
  }

  private killEnemy(e: Fighter, dir: number): void {
    e.st = 'ko';
    e.t = 0;
    e.deadT = 0;
    e.vz = 130;
    e.vx = dir * 120;
    this.stats.kills++;
    this.emit({ k: 'ko', id: e.id, boss: e.kind === 'boss', x: e.x, y: e.y });
    if (e.kind === 'boss') {
      this.bossDown = true;
      this.endT = 1.5;
      for (const o of this.enemies) if (o.st !== 'ko') { o.hp = 0; o.st = 'ko'; o.t = 0; o.deadT = 0; o.vz = 90; o.vx = dir * 60; }
    }
  }

  private hurtPlayer(pct: number, fromX: number, kd: boolean, push = 90): boolean {
    const p = this.player;
    if (p.inv > 0 || p.st === 'down' || p.st === 'getup' || p.st === 'ko') return false;
    const dmg = pct * p.maxHp * (this.opts.easy ? this.tune.easy.dmgMul / this.tune.easy.hpMul : 1);
    this.stats.damageTaken += dmg;
    p.hp -= dmg;
    if (this.opts.invincible && p.hp < 1) p.hp = 1;
    this.ult = Math.min(this.tune.ult.max, this.ult + this.tune.ult.perHurt * (1 + this.perkSum('ult_charge')));
    const dir = Math.sign(p.x - fromX) || -p.face;
    this.emit({ k: 'hit', id: p.id, src: 0, dmg, crit: false, heavy: kd, kd, x: p.x, y: p.y, z: p.z, face: dir, toPlayer: true, weak: false });
    p.chain = 0;
    p.nextStep = 0;
    p.hitIds = [];
    this.buffered = 0;
    if (p.hp <= 0) {
      p.hp = 0;
      p.st = 'ko';
      p.t = 0;
      p.vz = 110;
      p.vx = dir * 90;
      this.emit({ k: 'ko', id: p.id, boss: false, x: p.x, y: p.y });
      return true;
    }
    p.inv = this.tune.player.hurtInv;
    if (kd) {
      p.st = 'down';
      p.t = 0;
      p.vz = this.tune.knock.vz * 0.8;
      p.vx = dir * 110;
    } else {
      p.st = 'hit';
      p.t = 0;
      p.vx = dir * push;
    }
    return true;
  }

  // --- enemies -------------------------------------------------------------------------------------------------

  private attackers(): number {
    return this.enemies.filter((e) => e.kind === 'mob' && (e.st === 'windup' || e.st === 'strike') && this.enemyDef(e.type).ai !== 'thrower').length;
  }

  private stepEnemy(e: Fighter, dt: number): void {
    e.t += dt;
    e.cd -= dt;
    e.inv = Math.max(0, e.inv - dt);
    e.kdCd = Math.max(0, e.kdCd - dt);
    const tn = this.tune;
    switch (e.st) {
      case 'ko':
        e.deadT += dt;
        this.integrate(e, dt, 4);
        return;
      case 'hit':
        this.integrate(e, dt, 9);
        if (e.t >= (e.kind === 'boss' ? 0.16 : tn.knock.stagger)) { e.st = 'idle'; e.t = 0; }
        return;
      case 'down':
        this.integrate(e, dt, e.z > 0 ? 0.6 : 10);
        if (e.z === 0 && e.t >= tn.knock.down) { e.st = 'getup'; e.t = 0; e.inv = tn.knock.getup + 0.15; }
        return;
      case 'getup':
        if (e.t >= tn.knock.getup) { e.st = 'idle'; e.t = 0; e.cd = Math.max(e.cd, 0.4); }
        return;
      default:
        break;
    }
    if (e.kind === 'boss') this.stepBoss(e, dt);
    else this.stepMob(e, dt);
  }

  private stepMob(e: Fighter, dt: number): void {
    const def = this.enemyDef(e.type);
    const p = this.player;
    const tn = this.tune;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const adx = Math.abs(dx);
    const dead = p.st === 'ko';
    switch (e.st) {
      case 'windup':
        e.vx = e.vy = 0;
        if (e.t >= def.windup) {
          e.st = 'strike';
          e.t = 0;
          e.hitIds = [];
          this.emit({ k: 'strike', id: e.id, move: def.ai, x: e.x, y: e.y, face: e.face });
          if (def.ai === 'thrower') this.throwBottle(e, def);
          if (def.ai === 'lunge' && def.lunge) e.vx = e.face * def.lunge.speed;
        }
        return;
      case 'strike': {
        if (def.ai === 'thrower') {
          if (e.t >= 0.12) { e.st = 'recover'; e.t = 0; }
          return;
        }
        if (def.ai === 'lunge' && def.lunge) {
          this.integrate(e, dt);
          if (e.hitIds.length === 0 && Math.abs(p.x - e.x) <= 24 && p.z - e.z <= 22 && !dead && this.hurtPlayer(def.dmgPct, e.x, false, 120)) e.hitIds.push(0);
          if (e.t >= def.lunge.dur) { e.st = 'recover'; e.t = 0; e.vx = 0; }
          return;
        }
        if (e.hitIds.length === 0) {
          e.hitIds.push(0);
          if ((p.x - e.x) * e.face >= -6 && adx <= def.reach + 10 && p.z - e.z <= 22 && !dead) this.hurtPlayer(def.dmgPct, e.x, false, 90);
        }
        if (e.t >= 0.14) { e.st = 'recover'; e.t = 0; }
        return;
      }
      case 'recover':
        this.integrate(e, dt, 12);
        if (e.t >= def.recover) {
          e.st = 'idle';
          e.t = 0;
          e.cd = this.rng.range(def.cooldown[0], def.cooldown[1]);
        }
        return;
      default:
        break;
    }
    // idle / walk: choose
    if (!e.entered) return this.walkIn(e, def.speed * 1.5, dt);
    if (dead) { e.st = 'idle'; return; }
    e.face = dx >= 0 ? 1 : -1;
    const sp = def.speed;
    let tx = e.x;
    let ty = p.y;
    let move = true;
    if (def.ai === 'thrower') {
      const [lo, hi] = def.keepAway ?? [130, 190];
      const away = e.x <= p.x ? -1 : 1;
      if (adx < lo) tx = e.x + away * 80;
      else if (adx > hi) tx = p.x - e.face * (hi - 10);
      else move = Math.abs(dy) > 22;
      // a thrower hemmed in against a wall just throws
      const cornered = (away < 0 && e.x < 24) || (away > 0 && e.x > tn.room.w - 24);
      if (e.cd <= 0 && adx >= lo - 20 && (adx <= hi + 40 || cornered)) {
        e.st = 'windup'; e.t = 0; e.move = 'attack';
        this.emit({ k: 'windup', id: e.id, move: 'throw', x: e.x, y: e.y, radius: 0, face: e.face });
        return;
      }
      if (cornered && adx < lo) { tx = e.x; }
    } else {
      const range = def.ai === 'lunge' ? 100 : def.reach - 4;
      const inRange = adx <= range && p.z - e.z <= 22;
      const tokens = this.attackers() < tn.maxAttackers;
      if (inRange && e.cd <= 0 && tokens && (def.ai !== 'lunge' || adx >= 40)) {
        e.st = 'windup'; e.t = 0; e.move = 'attack';
        this.emit({ k: 'windup', id: e.id, move: def.ai, x: e.x, y: e.y, radius: 0, face: e.face });
        return;
      }
      if (!tokens && adx < 78) move = Math.abs(dy) > 12;
      tx = def.ai === 'lunge' ? p.x - e.face * 70 : p.x - e.face * (range * 0.8);
      if (adx < (def.ai === 'lunge' ? 60 : range * 0.85) && Math.abs(dy) <= 5) move = false;
      if (def.ai === 'lunge' && adx < 60) tx = e.x - e.face * 40; // back off to get run-up room
    }
    if (move) {
      const ddx = tx - e.x;
      const ddy = 0 * ty;
      const len = Math.hypot(ddx, ddy) || 1;
      const s = Math.min(sp, len * 6);
      e.vx = (ddx / len) * s;
      e.vy = (ddy / len) * s * 0.7;
      e.st = 'walk';
    } else {
      e.vx = e.vy = 0;
      e.st = 'idle';
    }
    this.integrate(e, dt);
  }

  /** A fresh arrival walks in from the edge before it starts fighting. */
  private walkIn(e: Fighter, speed: number, dt: number): void {
    const w = this.tune.room.w;
    e.face = e.x < w / 2 ? 1 : -1;
    e.vx = e.face * speed;
    e.vy = 0;
    e.st = 'walk';
    this.integrate(e, dt);
  }

  private throwBottle(e: Fighter, def: BrawlEnemyDef): void {
    const p = this.player;
    const T = def.throwFlight ?? 0.85;
    // leads the target a little in the direction it is moving
    const tx = clamp(p.x + p.vx * 0.25, 10, this.tune.room.w - 10);
    const ty = 0;
    this.projectiles.push({
      id: this.nextId++, kind: 'bottle', from: 'enemy', x: e.x, y: e.y, z: 36, tx, ty, t: 0, T, vx: 0, range: 0, dmg: def.dmgPct, radius: def.throwRadius ?? 16,
      startX: e.x, startY: e.y,
    });
    this.emit({ k: 'throw', id: e.id, x: e.x, y: e.y, tx, ty, T });
  }

  private stepBoss(e: Fighter, dt: number): void {
    const b = this.data.boss;
    const p = this.player;
    const tn = this.tune;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const adx = Math.abs(dx);
    const dead = p.st === 'ko';
    switch (e.st) {
      case 'roar':
        e.vx = e.vy = 0;
        if (e.t >= b.moves.summon.roar) {
          e.st = 'idle'; e.t = 0; e.move = ''; e.cd = 0.8;
        }
        return;
      case 'windup': {
        const mv = e.move === 'charge' ? b.moves.charge : b.moves.pound;
        e.vx = e.vy = 0;
        if (e.t >= mv.windup) {
          e.st = 'strike';
          e.t = 0;
          e.hitIds = [];
          this.emit({ k: 'strike', id: e.id, move: e.move, x: e.x, y: e.y, face: e.face });
          if (e.move === 'charge') e.vx = e.face * b.moves.charge.speed;
          if (e.move === 'pound') {
            const r = b.moves.pound.radius;
            this.emit({ k: 'pulse', kind: 'pound', x: e.x, y: e.y, face: e.face, radius: r });
            if (!dead && Math.abs(p.x - e.x) <= r && p.z <= 16) this.hurtPlayer(b.moves.pound.dmgPct, e.x, true);
          }
        }
        return;
      }
      case 'strike':
        if (e.move === 'charge') {
          this.integrate(e, dt);
          if (e.hitIds.length === 0 && !dead && Math.abs(p.x - e.x) <= 28 && p.z <= 22 && this.hurtPlayer(b.moves.charge.dmgPct, e.x, true, 140)) e.hitIds.push(0);
          if (e.t >= b.moves.charge.dur || e.x <= 12 || e.x >= tn.room.w - 12) { e.st = 'recover'; e.t = 0; e.vx = 0; }
        } else if (e.t >= 0.2) {
          e.st = 'recover';
          e.t = 0;
        }
        return;
      case 'recover': {
        const rec = e.move === 'charge' ? b.moves.charge.recover : b.moves.pound.recover;
        this.integrate(e, dt, 12);
        if (e.t >= rec) { e.st = 'idle'; e.t = 0; e.move = ''; e.cd = this.rng.range(b.cooldown[0], b.cooldown[1]); }
        return;
      }
      default:
        break;
    }
    if (!e.entered) return this.walkIn(e, b.speed * 1.5, dt);
    if (dead) { e.st = 'idle'; return; }
    e.face = dx >= 0 ? 1 : -1;
    if (!e.summoned && e.hp <= e.maxHp * b.moves.summon.at) {
      e.summoned = true;
      e.st = 'roar';
      e.t = 0;
      e.move = 'roar';
      e.vx = e.vy = 0;
      this.emit({ k: 'windup', id: e.id, move: 'roar', x: e.x, y: e.y, radius: 0, face: e.face });
      for (let i = 0; i < b.moves.summon.adds.n; i++) this.spawnMob(b.moves.summon.adds.type, e);
      this.emit({ k: 'summon', n: b.moves.summon.adds.n });
      return;
    }
    if (e.cd <= 0) {
      const far = adx > 130;
      const near = adx < 80 && Math.abs(dy) < 28;
      if (far || (!near && this.rng.chance(0.45))) {
        e.move = 'charge';
        e.st = 'windup';
        e.t = 0;
        this.emit({ k: 'windup', id: e.id, move: 'charge', x: e.x, y: e.y, radius: 0, face: e.face });
        return;
      }
      if (near) {
        e.move = 'pound';
        e.st = 'windup';
        e.t = 0;
        this.emit({ k: 'windup', id: e.id, move: 'pound', x: e.x, y: e.y, radius: b.moves.pound.radius, face: e.face });
        return;
      }
    }
    // walk toward the fighter; line up the lane before a charge
    const ddx = p.x - e.face * 50 - e.x;
    const ddy = p.y - e.y;
    const len = Math.hypot(ddx, ddy) || 1;
    if (adx > 54 || Math.abs(dy) > 8) {
      e.vx = (ddx / len) * b.speed;
      e.vy = (ddy / len) * b.speed * 0.7;
      e.st = 'walk';
    } else {
      e.vx = e.vy = 0;
      e.st = 'idle';
    }
    this.integrate(e, dt);
  }

  // --- projectiles and zones -----------------------------------------------------------------------------------

  private stepProjectiles(dt: number): void {
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const q = this.projectiles[i];
      if (q.kind === 'bottle') {
        q.t += dt;
        const k = Math.min(1, q.t / q.T);
        q.x = q.startX + (q.tx - q.startX) * k;
        q.y = q.startY + (q.ty - q.startY) * k;
        q.z = 36 * (1 - k) + 46 * Math.sin(Math.PI * k);
        if (k >= 1) {
          this.emit({ k: 'land', x: q.tx, y: q.ty });
          if (p.st !== 'ko' && Math.abs(p.x - q.tx) <= q.radius && p.z <= 8) this.hurtPlayer(q.dmg, q.tx - 1, false, 80);
          this.projectiles.splice(i, 1);
        }
      } else {
        const step = q.vx * dt;
        q.x += step;
        q.range -= Math.abs(step);
        let hit = false;
        for (const e of this.enemies) {
          if (e.st === 'ko' || e.st === 'down' || e.st === 'getup') continue;
          if (Math.abs(e.x - q.x) <= 12 && q.z >= e.z - 6 && q.z <= e.z + 58) {
            const r = this.rollDamage(q.dmg);
            this.hurtEnemy(e, r.dmg, { crit: r.crit, kd: false, push: 90, dir: Math.sign(q.vx), heavy: false, gain: false });
            hit = true;
            break;
          }
        }
        if (hit || q.range <= 0 || q.x < -30 || q.x > this.tune.room.w + 30) this.projectiles.splice(i, 1);
      }
    }
  }

  private stepZones(dt: number): void {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.life -= dt;
      z.next -= dt;
      if (z.next <= 0) {
        z.next = 0.3;
        for (const e of this.enemies) {
          if (e.st === 'ko' || e.st === 'down' || e.st === 'getup' || e.z > 8) continue;
          if (Math.abs(e.x - z.x) <= z.r && Math.abs(e.z - z.y) <= 14) {
            const r = this.rollDamage(this.perkSum('dodge_trail'));
            this.hurtEnemy(e, r.dmg, { crit: false, kd: false, push: 0, dir: 1, heavy: false, gain: false, weak: true });
          }
        }
      }
      if (z.life <= 0) this.zones.splice(i, 1);
    }
  }

  // --- debug / tests -------------------------------------------------------------------------------------------

  /** A compact deterministic fingerprint of the run state (used by tests to compare two runs). */
  snapshot(): string {
    const r = (v: number) => Math.round(v * 100) / 100;
    const f = (x: Fighter) => [x.id, x.type, r(x.x), r(x.y), r(x.z), r(x.hp), x.st].join(':');
    return [this.ticks, this.phase, this.room, this.wave, r(this.ult), f(this.player), ...this.enemies.map(f), this.perks.join(',')].join('|');
  }
}
