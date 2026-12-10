// Types for S20 character variety (data/looks.json, src/systems/looks.ts).
import type { DataNote } from './content';

/** What a unit wears and carries. Everything is an id into data/looks.json > art, so it is cheap to store and send around. */
export interface LookSpec {
  /** Headwear art id ('none' = the sheet's own hat only). */
  head: string;
  /** Face, neck and torso accessories. */
  acc: string[];
  /** Torso extra of the outerwear (collar, stripe, zip, shoulder). */
  extra?: string;
  /** Hand weapon art id, only for sheets that do not already hold one. */
  weapon?: string;
  /** Colour variant id of data/palettes.json (outerwear colours, or the rival gang's). */
  palette: string;
  /** A broader build (drawn 12% wider). */
  heavy: boolean;
}

export interface LookArt {
  slot: 'head' | 'neck' | 'torso' | 'weapon' | 'proj';
  /** The art pixel that sits on the anchor point. */
  pivot: [number, number];
  rows: string[];
  /** repeat down the torso (stripes) */
  tile?: boolean;
}

export interface LookOuter { id: string; palette: string; extra?: string }

export interface LooksFile extends DataNote {
  palette: Record<string, string>;
  art: Record<string, LookArt>;
  pools: {
    head: string[];
    acc: string[];
    outer: LookOuter[];
    heavyChance: number;
    weapons: Record<string, string[]>;
    enemyWeapons: Record<string, string[]>;
    gangPalettes: string[];
    enemyHead: string[];
    enemyAcc: string[];
  };
  gacha: Record<string, { head: string; acc: string[]; outer?: string; heavy?: boolean }>;
  /** Roles whose sheet already holds a weapon in its hand. */
  roleBaked: string[];
}
