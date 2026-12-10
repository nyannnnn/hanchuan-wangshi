import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../assets/manifest.json';
import { MUSIC_IDS, SFX_IDS, type AssetManifest, type AudioEntry, type BattleSfx, type SfxName } from '../src/types';

const root = join(import.meta.dirname, '..');
const audio = (manifest as AssetManifest).audio ?? [];

// Every hook name the code plays. Typed as a Record so that adding a name to SfxName or BattleSfx
// without a sound here is a compile error (npm run build type-checks tests/).
const HOOKS: Record<SfxName | BattleSfx, true> = {
  click: true, coin: true, buy: true, error: true, open: true, close: true, hit: true, win: true, lose: true,
  hit_heavy: true, crit: true, whoosh: true, bass_hit: true, skill: true, ko: true, victory: true, defeat: true,
  ready: true, phase: true, gun_boom: true, gun_cock: true, coin_rain: true, crackle: true, heal: true, plan: true,
  pistol_shot: true, rifle_boom: true, bolt_action: true, shell_clink: true, slam_heavy: true, blink: true, claw_slash: true, crack_big: true,
};

describe('audio manifest', () => {
  it('has one entry per sound id the code uses, with the right kind', () => {
    for (const id of Object.keys(HOOKS)) {
      expect(audio.find((a) => a.kind === 'sfx' && a.id === id), `sfx ${id}`).toBeDefined();
    }
    for (const id of MUSIC_IDS) {
      expect(audio.find((a) => a.kind === 'music' && a.id === id), `music ${id}`).toBeDefined();
    }
    expect(SFX_IDS.length).toBe(Object.keys(HOOKS).length);
  });

  it('points at files that exist and records status, licence and source for each', () => {
    for (const a of audio as AudioEntry[]) {
      expect(a.type).toBe('audio');
      expect(['placeholder', 'final']).toContain(a.status);
      expect(a.license.length).toBeGreaterThan(0);
      expect(a.source.length).toBeGreaterThan(0);
      expect(existsSync(join(root, 'assets', a.path)), a.path).toBe(true);
    }
  });

  it('keeps the total audio under 3 MB (the PWA precaches it)', () => {
    const total = audio.reduce((sum, a) => sum + statSync(join(root, 'assets', a.path)).size, 0);
    expect(total).toBeLessThan(3 * 1024 * 1024);
  });

  it('loops the music tracks and plays sound effects once', () => {
    for (const a of audio as AudioEntry[]) {
      if (a.kind === 'sfx') expect(a.loop).toBe(false);
    }
    expect((audio as AudioEntry[]).find((a) => a.id === 'victory_sting')?.loop).toBe(false);
    expect((audio as AudioEntry[]).find((a) => a.id === 'battle')?.loop).toBe(true);
  });
});
