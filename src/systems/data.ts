// Bundles every data file so systems can take a `GameData` argument (tests pass fixtures or tweaked values).
import battle from '../../data/battle.json';
import businesses from '../../data/businesses.json';
import economy from '../../data/economy.json';
import enemies from '../../data/enemies.json';
import eras from '../../data/eras.json';
import events from '../../data/events.json';
import achievements from '../../data/achievements.json';
import gacha from '../../data/gacha.json';
import gear from '../../data/gear.json';
import barks from '../../data/barks.json';
import nicknames from '../../data/nicknames.json';
import palettes from '../../data/palettes.json';
import goals from '../../data/goals.json';
import heat from '../../data/heat.json';
import hustle from '../../data/hustle.json';
import loyalty from '../../data/loyalty.json';
import jobs from '../../data/jobs.json';
import looks from '../../data/looks.json';
import patronsMeta from '../../data/patrons.json';
import resources from '../../data/resources.json';
import rewards from '../../data/rewards.json';
import roles from '../../data/roles.json';
import skills from '../../data/skills.json';
import start from '../../data/start.json';
import storyBrothers from '../../data/story/brothers.json';
import storyEffects from '../../data/story/effects.json';
import storyPatrons from '../../data/story/patrons.json';
import storySkills from '../../data/story/skills.json';
import synergies from '../../data/synergies.json';
import systems from '../../data/systems.json';
import turf from '../../data/turf.json';
import type {
  AchievementsFile, BattleFile, BrothersFile, BusinessesFile, EconomyFile, EnemiesFile, ErasFile, EventsFile, BarksFile, GachaFile, GearFile, NicknamesFile, PalettesFile, GoalsFile, HeatFile, HustleFile, JobsFile, LoyaltyFile, LooksFile,
  PatronDef, PatronsFile, ResourcesFile, RewardsFile, RolesFile, SkillsFile, StartFile, StoryEffectsFile, SynergiesFile, SystemsFile, TurfFile,
} from '../types';

export interface GameData {
  achievements: AchievementsFile;
  /** Generic per-role barks for the character view (data/barks.json). */
  barks: BarksFile;
  battle: BattleFile;
  businesses: BusinessesFile;
  economy: EconomyFile;
  enemies: EnemiesFile;
  eras: ErasFile;
  events: EventsFile;
  gacha: GachaFile;
  gear: GearFile;
  goals: GoalsFile;
  heat: HeatFile;
  /** Hub active play: tap, walkers, brawls, night market (data/hustle.json). */
  hustle: HustleFile;
  loyalty: LoyaltyFile;
  /** S20: jobs, specialties and slots (data/jobs.json). */
  jobs: JobsFile;
  /** S20: character looks (hats, accessories, weapons) as pixel art text plus the pools they are drawn from. */
  looks: LooksFile;
  /** Generic 外号 for plain recruits (data/nicknames.json). */
  nicknames: NicknamesFile;
  /** Hair/coat colour variants of the unit sheets (data/palettes.json). */
  palettes: PalettesFile;
  patronsMeta: PatronsFile;
  /** Patron entries (data/story/patrons.json). */
  patrons: PatronDef[];
  resources: ResourcesFile;
  /** S20: extra 好烟 sources, the 夜市摊 stall, 突破 sources (data/rewards.json). */
  rewards: RewardsFile;
  roles: RolesFile;
  skills: SkillsFile;
  /** New-game start state (data/start.json). */
  start: StartFile;
  /** Story 兄弟 and other speakers (data/story/brothers.json). */
  storyBrothers: BrothersFile;
  /** Flag-keyed story effects such as income modifiers (data/story/effects.json). Optional for test fixtures. */
  storyEffects?: StoryEffectsFile;
  /** Role synergies (data/synergies.json). */
  synergies: SynergiesFile;
  systems: SystemsFile;
  turf: TurfFile;
}

export const defaultData: GameData = {
  achievements: achievements as AchievementsFile, barks: barks as BarksFile, battle, businesses, economy, enemies, eras, events: events as EventsFile,
  gacha: gacha as GachaFile, gear: gear as unknown as GearFile, goals: goals as GoalsFile, heat, hustle: hustle as unknown as HustleFile, loyalty, jobs: jobs as unknown as JobsFile, looks: looks as unknown as LooksFile, nicknames, palettes: palettes as PalettesFile, patronsMeta,
  patrons: (storyPatrons as { patrons: PatronDef[] }).patrons, resources, rewards: rewards as RewardsFile, roles,
  // generic skills first, then the story characters' own 绝技 (data/story/skills.json)
  skills: { ...skills, skills: [...(skills.skills as unknown as SkillsFile['skills']), ...(storySkills as SkillsFile).skills] },
  start, storyBrothers, storyEffects: storyEffects as StoryEffectsFile, synergies: synergies as SynergiesFile, systems, turf,
};

/** Outcome of a player action. */
export type Result = { ok: true } | { ok: false; reason: string };
export const OK: Result = { ok: true };
export const fail = (reason: string): Result => ({ ok: false, reason });
