// The prototype's content files, typed (data/brawl/*.json).
import tune from '../../data/brawl/config.json';
import enemies from '../../data/brawl/enemies.json';
import rooms from '../../data/brawl/rooms.json';
import boss from '../../data/brawl/boss.json';
import perks from '../../data/brawl/perks.json';
import roles from '../../data/brawl/roles.json';
import type { BrawlData } from '../types';

export const brawlData: BrawlData = { tune, enemies, rooms, boss, perks, roles } as unknown as BrawlData;
