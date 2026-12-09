// Bundles every data file so systems can take a `GameData` argument (tests pass fixtures or tweaked values).
import battle from '../../data/battle.json';
import businesses from '../../data/businesses.json';
import economy from '../../data/economy.json';
import enemies from '../../data/enemies.json';
import eras from '../../data/eras.json';
import events from '../../data/events.json';
import gear from '../../data/gear.json';
import heat from '../../data/heat.json';
import loyalty from '../../data/loyalty.json';
import patronsMeta from '../../data/patrons.json';
import resources from '../../data/resources.json';
import roles from '../../data/roles.json';
import skills from '../../data/skills.json';
import start from '../../data/start.json';
import storyBrothers from '../../data/story/brothers.json';
import systems from '../../data/systems.json';
import turf from '../../data/turf.json';
import type {
  BattleFile, BrothersFile, BusinessesFile, EconomyFile, EnemiesFile, ErasFile, EventsFile, GearFile, HeatFile, LoyaltyFile,
  PatronDef, PatronsFile, ResourcesFile, RolesFile, SkillsFile, StartFile, SystemsFile, TurfFile,
} from '../types';

export interface GameData {
  battle: BattleFile;
  businesses: BusinessesFile;
  economy: EconomyFile;
  enemies: EnemiesFile;
  eras: ErasFile;
  events: EventsFile;
  gear: GearFile;
  heat: HeatFile;
  loyalty: LoyaltyFile;
  patronsMeta: PatronsFile;
  /** Patron entries (from data/story/patrons.json once the story content exists). */
  patrons: PatronDef[];
  resources: ResourcesFile;
  roles: RolesFile;
  skills: SkillsFile;
  /** New-game start state (data/start.json). */
  start: StartFile;
  /** Story 兄弟 and other speakers (data/story/brothers.json). */
  storyBrothers: BrothersFile;
  systems: SystemsFile;
  turf: TurfFile;
}

export const defaultData: GameData = {
  battle, businesses, economy, enemies, eras, events: events as EventsFile, gear, heat, loyalty, patronsMeta,
  patrons: [], resources, roles, skills, start, storyBrothers, systems, turf,
};

/** Outcome of a player action. */
export type Result = { ok: true } | { ok: false; reason: string };
export const OK: Result = { ok: true };
export const fail = (reason: string): Result => ({ ok: false, reason });
