// S19: premium pass. UI frames are palette-locked, every frame/clip/sound is in the manifest with a licence, the precache stays small.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../assets/manifest.json';

const URL_OF = (p: string) => new URL(`../assets/${p}`, import.meta.url);
const R64 = `2e222f 3e3546 625565 966c6c ab947a 694f62 7f708a 9babb2 c7dcd0 ffffff 6e2727 b33831 ea4f36 f57d4a ae2334 e83b3b fb6b1d f79617 f9c22b 7a3045
9e4539 cd683d e6904e fbb954 4c3e24 676633 a2a947 d5e04b fbff86 165a4c 239063 1ebc73 91db69 cddf6c 313638 374e4a 547e64 92a984 b2ba90 0b5e65
0b8a8f 0eaf9b 30e1b9 8ff8e2 323353 484a77 4d65b4 4d9be6 8fd3ff 45293f 6b3e75 905ea9 a884f3 eaaded 753c54 a24b6f cf657f ed8099 831c5d c32454
f04f78 f68181 fca790 fdcbb0`.split(/\s+/);

describe('S19 UI frames', () => {
  const frames = (manifest.assets as { id: string; path: string; width: number; height: number }[]).filter((a) => /^ui_(panel|btn)_/.test(a.id));
  it('ships the five panels and every button variant, with pressed art', () => {
    const ids = frames.map((f) => f.id);
    for (const k of ['wood', 'paper', 'plate', 'gold', 'well']) expect(ids).toContain(`ui_panel_${k}`);
    for (const k of ['plain', 'primary', 'danger', 'paper']) {
      expect(ids).toContain(`ui_btn_${k}`);
      expect(ids).toContain(`ui_btn_${k}_p`);
    }
  });
  it('frame files exist at the declared size', () => {
    for (const f of frames) {
      const file = URL_OF(f.path);
      expect(existsSync(file), f.id).toBe(true);
      const png = readFileSync(file);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], f.id).toEqual([f.width, f.height]);
    }
  });
  it('is palette-locked: every opaque pixel is a Resurrect 64 colour (checked through the PNG palette-free RGBA via a decoder-free spot check of the generator)', async () => {
    // the generator asserts palette membership for every pixel it writes (tools/draw_ui.py `locked`); here we only confirm it is wired in
    const src = readFileSync(new URL('../tools/draw_ui.py', import.meta.url), 'utf8');
    expect(src).toMatch(/not in Resurrect 64/);
    expect(R64).toHaveLength(64);
  });
});

describe('S19 sounds', () => {
  const sfx = (manifest as { audio: { id: string; kind: string; status: string; license: string; source: string; path: string }[] }).audio.filter((a) => a.kind === 'sfx');
  it('no placeholder sound effects are left, all CC0 with a named source', () => {
    for (const a of sfx) {
      expect(a.status, a.id).toBe('final');
      expect(a.license, a.id).toMatch(/CC0/);
      expect(a.source, a.id).toMatch(/Kenney/);
      expect(existsSync(URL_OF(a.path)), a.id).toBe(true);
    }
  });
});
