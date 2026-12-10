// Types for S20 jobs (data/jobs.json, src/systems/jobs.ts).
import type { DataNote } from './content';

export type JobId = 'manager' | 'guard' | 'collector' | 'planner' | 'runner';

export interface JobSlots {
  /** Slots per owned business / turf node, or a global base plus one more for every `perNodes` owned nodes. */
  per?: 'business' | 'node';
  n?: number;
  base?: number;
  perNodes?: number;
}

export interface JobDef {
  /** Role id that does this job best. */
  specialty: string;
  slots: JobSlots;
  /** manager / collector: share of income added at full strength */
  bonus?: number;
  /** guard: share added to the node's defence power, and the multiple of the heat a guard burns off per hour */
  defense?: number;
  heatMult?: number;
  /** planner: hours added to the offline cap and the share by which random-event outcomes improve, capped at eventMax */
  offlineHours?: number;
  eventBonus?: number;
  eventMax?: number;
  /** runner: favors finish this much sooner and pay this much more, both capped at max */
  favorSpeed?: number;
  favorPay?: number;
  max?: number;
}

export interface JobsFile extends DataNote {
  offSpecialty: number;
  kindFactor: { recruit: number; story: number; gacha: number; gachaPerStar: number };
  jobs: Record<JobId, JobDef>;
}
