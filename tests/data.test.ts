import { describe, expect, it } from 'vitest';
import resourcesJson from '../data/resources.json';
import erasJson from '../data/eras.json';
import businessesJson from '../data/businesses.json';
import rolesJson from '../data/roles.json';
import { roleTitle } from '../src/systems/roles';
import skillsJson from '../data/skills.json';
import gearJson from '../data/gear.json';
import turfJson from '../data/turf.json';
import heatJson from '../data/heat.json';
import loyaltyJson from '../data/loyalty.json';
import enemiesJson from '../data/enemies.json';
import patronsJson from '../data/patrons.json';
import battleJson from '../data/battle.json';
import economyJson from '../data/economy.json';
import eventsJson from '../data/events.json';
import type {
  BattleFile, BusinessesFile, EventsFile, EconomyFile, EnemiesFile, ErasFile, GearFile,
  HeatFile, LoyaltyFile, PatronsFile, ResourcesFile, RolesFile, SkillsFile, TurfFile,
} from '../src/types';

// Typed bindings: tsc checks each file's shape against its interface.
const resources: ResourcesFile = resourcesJson;
const eras: ErasFile = erasJson;
const businesses: BusinessesFile = businessesJson;
const roles: RolesFile = rolesJson;
const skills = skillsJson as unknown as SkillsFile;
const gear = gearJson as unknown as GearFile;
const turf: TurfFile = turfJson;
const heat: HeatFile = heatJson;
const loyalty: LoyaltyFile = loyaltyJson;
const enemies: EnemiesFile = enemiesJson;
const patrons: PatronsFile = patronsJson;
const battle: BattleFile = battleJson;
const economy: EconomyFile = economyJson;
const events = eventsJson as EventsFile;

const ids = (list: { id: string }[]) => list.map((x) => x.id);
const unique = (xs: string[]) => new Set(xs).size === xs.length;

describe('systems data', () => {
  it('has the 5 resources and 5 reputation ranks', () => {
    expect(resources.resources).toHaveLength(5);
    expect(resources.reputationRanks.map((r) => r.name)).toEqual([
      '无名小卒', '小有名气', '一方大哥', '江湖人物', '寒川一霸',
    ]);
  });

  it('has 3 eras with 5 businesses each, 15 in total', () => {
    expect(eras.eras.map((e) => e.costMultiplier)).toEqual([1, 10, 4]);
    expect(businesses.businesses).toHaveLength(15);
    for (const era of [1, 2, 3]) {
      expect(businesses.businesses.filter((b) => b.era === era)).toHaveLength(5);
    }
    expect(businesses.maxLevel).toBe(20);
  });

  it('has unique business ids and positive costs and incomes', () => {
    expect(unique(ids(businesses.businesses))).toBe(true);
    for (const b of businesses.businesses) {
      expect(b.baseCost).toBeGreaterThan(0);
      expect(b.baseIncome).toBeGreaterThan(0);
    }
  });

  it('has 5 roles, each pointing at real skills', () => {
    expect(roles.roles.map((r) => r.name)).toEqual(['胖子', '打手', '快刀', '参谋', '会计']);
    const skillIds = new Set(ids(skills.skills));
    for (const r of roles.roles) {
      expect(skillIds.has(r.activeSkill)).toBe(true);
      expect(skillIds.has(r.ultimate)).toBe(true);
    }
    expect(roles.stats.map((s) => s.name)).toEqual(['武力', '体魄', '身法', '智谋']);
    expect(roles.levelCap).toBe(30);
    expect(roles.breakthroughs.map((b) => b.level)).toEqual([10, 20]);
  });

  it('has 5 active skills and 3 绝技 per role (the first is the role default), plus gacha variants and signatures', () => {
    const base = skills.skills.filter((s) => !s.variantOf);
    expect(unique(ids(skills.skills))).toBe(true);
    const roleIds = new Set(ids(roles.roles));
    for (const s of skills.skills) {
      expect(roleIds.has(s.role)).toBe(true);
    }
    expect(base.filter((s) => s.kind === 'active')).toHaveLength(5);
    for (const r of roles.roles) {
      expect(r.ultimates).toHaveLength(3);
      expect(r.ultimates[0]).toBe(r.ultimate);
      for (const u of r.ultimates) expect(skills.skills.find((s) => s.id === u)?.role, u).toBe(r.id);
    }
    for (const v of skills.skills.filter((s) => s.variantOf)) {
      const b = base.find((s) => s.id === v.variantOf);
      expect(b, v.id).toBeDefined();
      expect(v.role).toBe(b?.role);
      expect(v.kind).toBe('ultimate');
    }
  });

  it('has 3 gear slots and 4 gear tiers', () => {
    expect(gear.slots).toHaveLength(3);
    expect(gear.tiers.map((t) => t.tier)).toEqual([1, 2, 3, 4]);
  });

  it('has 6 districts with 4–6 nodes each, and era bosses at the end of each era', () => {
    expect(turf.districts).toHaveLength(6);
    const districtIds = new Set(ids(turf.districts));
    for (const d of turf.districts) {
      const nodes = turf.nodes.filter((n) => n.district === d.id);
      expect(nodes.length).toBeGreaterThanOrEqual(4);
      expect(nodes.length).toBeLessThanOrEqual(6);
    }
    for (const n of turf.nodes) {
      expect(districtIds.has(n.district)).toBe(true);
    }
    expect(unique(ids(turf.nodes))).toBe(true);
    // Node index k runs 1..N with no gaps, so P0 × 1.08^k is well defined.
    expect(turf.nodes.map((n) => n.index)).toEqual(turf.nodes.map((_, i) => i + 1));
    expect(turf.nodes.filter((n) => n.eraBoss).map((n) => n.index)).toEqual([10, 20, 30]);
  });

  it('district eras line up with the eras table', () => {
    for (const era of eras.eras) {
      expect([...era.districts].sort()).toEqual(
        turf.districts.filter((d) => d.era === era.era).map((d) => d.id).sort(),
      );
    }
  });

  it('has heat, loyalty and patron values in the plan ranges', () => {
    expect(heat.raidThreshold).toBe(75);
    expect(heat.crackdownThreshold).toBe(100);
    expect(heat.crackdownEndBelow).toBe(50);
    expect(heat.raidClosesHours).toBe(2);
    expect(loyalty.highThreshold).toBe(80);
    expect(loyalty.highStatBonus).toBe(0.1);
    expect(loyalty.lowThreshold).toBe(30);
    expect(loyalty.lowOutputMultiplier).toBe(0.5);
    expect(patrons.patrons).toEqual([]);
    expect(patrons.favorMax).toBe(100);
  });

  it('has 12 enemy types (4 per era), each reusing a real role kit', () => {
    expect(enemies.enemyTypes).toHaveLength(12);
    const roleIds = new Set(ids(roles.roles));
    for (const e of enemies.enemyTypes) {
      expect(roleIds.has(e.roleKit)).toBe(true);
    }
    for (const era of [1, 2, 3]) {
      expect(enemies.enemyTypes.filter((e) => e.era === era)).toHaveLength(4);
    }
  });

  it('has the battle format and formula constants from the plan', () => {
    expect(battle.squadMax).toBe(5);
    expect(battle.enemiesMax).toBe(6);
    expect(battle.formation).toEqual({ front: 3, back: 2 });
    expect(battle.sweepPowerRatio).toBe(1.2);
    expect(battle.crit.cap).toBe(0.5);
    expect(battle.crit.multiplier).toBe(1.5);
    expect(battle.hp).toEqual({ perVitality: 10, perLevel: 5 });
  });

  it('has the economy constants from the plan', () => {
    expect(economy.businessUpgradeGrowth).toBe(1.5);
    expect(economy.brotherLevelUpGrowth).toBe(1.45);
    expect(economy.brotherLevelUpBaseCost).toBe(100);
    expect(economy.nodePowerGrowth).toBe(1.08); // rewards and passive income
    expect(economy.enemyGrowthByEra).toEqual([1.167, 1.05, 1.01]);
    expect(economy.bossPowerFactor).toBe(1.2);
    expect(economy.offlineCapHours).toBe(8);
    expect(economy.managerBonus).toEqual({ large: 0.5, small: 0.15 });
  });

  it('has 30 random street events with 1–2 choices each', () => {
    expect(events.events).toHaveLength(30);
    expect(unique(ids(events.events))).toBe(true);
    const businessIds = new Set(ids(businesses.businesses));
    for (const e of events.events) {
      expect(e.title.length).toBeGreaterThan(0);
      expect(e.text.length).toBeGreaterThan(0);
      expect(e.minEra).toBeGreaterThanOrEqual(1);
      expect(e.weight).toBeGreaterThan(0);
      expect(e.choices.length).toBeGreaterThanOrEqual(1);
      expect(e.choices.length).toBeLessThanOrEqual(2);
      if (e.requires?.businessId) expect(businessIds.has(e.requires.businessId), e.id).toBe(true);
    }
  });

  it('gives every choice at least one effect, using only valid kinds and numbers', () => {
    const validKinds = new Set(['money', 'heat', 'loyalty', 'fame']);
    for (const e of events.events) {
      expect(unique(e.choices.map((c) => c.id)), e.id).toBe(true);
      for (const c of e.choices) {
        expect(c.effects.length, `${e.id}: "${c.text}" has no effect`).toBeGreaterThanOrEqual(1);
        for (const fx of c.effects) {
          expect(validKinds.has(fx.kind), `${e.id}: bad effect kind ${fx.kind}`).toBe(true);
          expect(Number.isFinite(fx.amount), `${e.id}: ${fx.kind} is not a number`).toBe(true);
          expect(fx.amount).not.toBe(0);
        }
      }
    }
  });

  it('keeps event effects modest (starting values)', () => {
    const limit: Record<string, number> = { money: 600, heat: 5, loyalty: 6, fame: 4 };
    for (const e of events.events) {
      for (const c of e.choices) {
        for (const fx of c.effects) expect(Math.abs(fx.amount), `${e.id} ${fx.kind}`).toBeLessThanOrEqual(limit[fx.kind]);
      }
    }
  });
});

describe('role era titles', () => {
  it('roles switch to company titles in era 3 and keep street names before', () => {
    const fat = roles.roles.find((r) => r.id === 'dingMen')!;
    expect(roleTitle(fat, 1)).toBe('胖子');
    expect(roleTitle(fat, 2)).toBe('胖子');
    expect(roleTitle(fat, 3)).toBe('保安部长');
  });
});
