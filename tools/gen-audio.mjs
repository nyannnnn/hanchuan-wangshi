#!/usr/bin/env node
// Procedural PLACEHOLDER audio: short SFX and simple looping music, written as MP3 into assets/audio/.
// No samples are used here, so there is nothing to license. Real sounds replace these later.
// Each file's manifest entry is updated (status "placeholder", source "tools/gen-audio.mjs").
// The one real track (battle) is not made here; see the note in assets/manifest.json.
//
// Needs ffmpeg with libmp3lame on PATH. Usage: npm run audio
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const RATE = 32000;
const TWO_PI = Math.PI * 2;

// ---- primitives -----------------------------------------------------------

/** Deterministic noise (LCG), so the same run gives the same files. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296 * 2 - 1;
  };
}

/** Renders `dur` seconds from fn(t, n) where n is a noise sample in [-1, 1). */
function render(dur, fn, seed = 1) {
  const n = Math.round(dur * RATE);
  const out = new Float32Array(n);
  const noise = rng(seed);
  for (let i = 0; i < n; i += 1) out[i] = fn(i / RATE, noise());
  return out;
}

/** Oscillator with a phase accumulator, so frequency sweeps stay clean. */
function osc(shape, freqAt) {
  let phase = 0;
  return (t, dt) => {
    phase += (TWO_PI * freqAt(t)) * dt;
    const p = phase % TWO_PI;
    if (shape === 'sine') return Math.sin(p);
    if (shape === 'square') return Math.sign(Math.sin(p)) * 0.8;
    if (shape === 'tri') return (2 / Math.PI) * Math.asin(Math.sin(p));
    return ((p / Math.PI) - 1); // saw
  };
}

/** Plays a function of time: fn(t) returns the sample (no noise). */
function tone(dur, shape, freqAt, envAt = () => 1) {
  const o = osc(shape, freqAt);
  let last = 0;
  return render(dur, (t) => {
    const dt = 1 / RATE;
    last = o(t, dt);
    return last * envAt(t);
  });
}

/** Adds layers sample by sample. Each layer is a Float32Array; shorter ones are padded. */
function mix(...layers) {
  const len = Math.max(...layers.map((l) => l.length));
  const out = new Float32Array(len);
  for (const l of layers) for (let i = 0; i < l.length; i += 1) out[i] += l[i];
  return out;
}

/** Places a sound at an offset (seconds) inside a buffer. */
function place(buffer, sound, at) {
  const start = Math.round(at * RATE);
  for (let i = 0; i < sound.length && start + i < buffer.length; i += 1) buffer[start + i] += sound[i];
}

/** Exponential decay envelope. */
const decay = (k) => (t) => Math.exp(-t * k);

/** Simple one-pole lowpass with a time-varying cutoff (Hz). */
function lowpass(x, cutoffAt) {
  const out = new Float32Array(x.length);
  let y = 0;
  for (let i = 0; i < x.length; i += 1) {
    const fc = cutoffAt(i / RATE);
    const a = 1 - Math.exp((-TWO_PI * fc) / RATE);
    y += a * (x[i] - y);
    out[i] = y;
  }
  return out;
}

function highpass(x) {
  const out = new Float32Array(x.length);
  let prev = 0;
  let prevIn = 0;
  for (let i = 0; i < x.length; i += 1) {
    out[i] = 0.92 * (prev + x[i] - prevIn);
    prev = out[i];
    prevIn = x[i];
  }
  return out;
}

function scale(x, k) {
  for (let i = 0; i < x.length; i += 1) x[i] *= k;
  return x;
}

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---- sound effects (short, one per hook name) -----------------------------

/** Notes played back to back: [midi, seconds]. */
function arpeggio(notes, shape, k = 6) {
  const total = notes.reduce((s, [, d]) => s + d, 0);
  const buf = new Float32Array(Math.round(total * RATE));
  let at = 0;
  for (const [m, d] of notes) {
    place(buf, tone(d, shape, () => mtof(m), decay(k)), at);
    at += d;
  }
  return buf;
}

const SFX = {
  click: () => tone(0.045, 'square', () => 1400, decay(90)),
  coin: () => mix(
    tone(0.08, 'square', () => 988, decay(14)),
    (() => { const b = new Float32Array(Math.round(0.3 * RATE)); place(b, tone(0.22, 'square', () => 1319, decay(10)), 0.08); return b; })(),
  ),
  buy: () => mix(
    tone(0.28, 'square', (t) => 400 + 1400 * (t / 0.28), decay(7)),
    scale(render(0.28, (t, n) => n * decay(12)(t), 3), 0.25),
  ),
  error: () => tone(0.25, 'square', (t) => 170 - 40 * (t / 0.25), decay(6)),
  open: () => scale(lowpass(render(0.18, (t, n) => n * Math.min(1, t / 0.03) * decay(9)(t), 4), (t) => 300 + 2800 * (t / 0.18)), 1.6),
  close: () => scale(lowpass(render(0.18, (t, n) => n * Math.min(1, t / 0.02) * decay(9)(t), 5), (t) => 3000 - 2700 * (t / 0.18)), 1.6),
  hit: () => mix(
    scale(render(0.12, (t, n) => n * decay(45)(t), 6), 0.7),
    tone(0.12, 'sine', (t) => 180 - 80 * (t / 0.12), decay(25)),
  ),
  hit_heavy: () => mix(
    scale(render(0.25, (t, n) => n * decay(25)(t), 7), 0.8),
    tone(0.25, 'sine', (t) => 120 - 80 * (t / 0.25), decay(12)),
  ),
  crit: () => mix(
    scale(render(0.3, (t, n) => n * decay(22)(t), 8), 0.8),
    tone(0.3, 'sine', (t) => 110 - 60 * (t / 0.3), decay(11)),
    tone(0.3, 'sine', () => 1800, decay(20)),
  ),
  whoosh: () => scale(lowpass(render(0.3, (t, n) => n * Math.sin(Math.PI * (t / 0.3)), 9), (t) => 400 + 2100 * (t / 0.3)), 1.8),
  bass_hit: () => mix(
    tone(0.45, 'sine', (t) => 70 - 35 * (t / 0.45), decay(7)),
    scale(render(0.45, (t, n) => n * decay(60)(t), 10), 0.4),
  ),
  skill: () => tone(0.4, 'tri', (t) => (300 + 900 * (t / 0.4)) * (1 + 0.02 * Math.sin(TWO_PI * 28 * t)), (t) => Math.sin(Math.PI * (t / 0.4)) * 0.6),
  ko: () => mix(
    tone(0.6, 'sine', (t) => 600 * Math.exp(-t * 4.5) + 70, decay(4)),
    scale(render(0.6, (t, n) => n * decay(8)(t), 11), 0.3),
  ),
  victory: () => arpeggio([[72, 0.14], [76, 0.14], [79, 0.14], [84, 0.4]], 'square', 5),
  defeat: () => arpeggio([[67, 0.2], [63, 0.2], [62, 0.2], [60, 0.45]], 'tri', 4),
  ready: () => arpeggio([[80, 0.07], [83, 0.12]], 'square', 12),
  phase: () => arpeggio([[77, 0.08], [81, 0.12]], 'square', 10),
  win: () => arpeggio([[72, 0.1], [79, 0.1], [84, 0.3]], 'square', 6),
  lose: () => arpeggio([[64, 0.16], [59, 0.16], [52, 0.35]], 'tri', 5),
};

// ---- music (simple loops) -------------------------------------------------

/**
 * A loop is `bars` bars of 4 beats. Notes that run past the end wrap to the start, so the loop is seamless.
 * chords: one [semitone offsets] array per bar, relative to root (MIDI).
 */
function music(spec) {
  const beat = 60 / spec.bpm;
  const loopLen = spec.bars * 4 * beat;
  const N = Math.round(loopLen * RATE);
  const buf = new Float32Array(N);
  const noise = rng(spec.seed);
  const add = (sound, at) => {
    const start = Math.round(at * RATE);
    for (let i = 0; i < sound.length; i += 1) buf[(start + i) % N] += sound[i];
  };
  const rnd = rng(spec.seed * 7 + 3);
  const pick = (arr) => arr[Math.floor(((rnd() + 1) / 2) * arr.length) % arr.length];

  for (let bar = 0; bar < spec.bars; bar += 1) {
    const at0 = bar * 4 * beat;
    const chord = spec.chords[bar % spec.chords.length];
    const root = spec.root + chord[0];

    // pad: three detuned triangles, one bar long
    if (spec.pad) {
      for (const off of chord) {
        for (const det of [-0.004, 0.004]) {
          const f = mtof(spec.root + off) * (1 + det);
          add(scale(tone(4 * beat, 'tri', () => f, (t) => Math.min(1, t / 0.4) * Math.exp(-t * 0.2)), 0.05), at0);
        }
      }
    }
    // bass: root on every beat, or on 8ths when busy
    const step = spec.busy ? beat / 2 : beat;
    for (let s = 0; s < 4 * beat / step; s += 1) {
      const f = mtof(root - 12);
      add(scale(tone(step * 0.9, 'saw', () => f, decay(3)), 0.18), at0 + s * step);
    }
    // drums
    if (spec.drums) {
      for (let b = 0; b < 4; b += 1) {
        const at = at0 + b * beat;
        if (b === 0 || (spec.drums === 'heavy' && b === 2)) {
          add(tone(0.16, 'sine', (t) => 110 - 65 * Math.min(1, t / 0.15), decay(16)), at);
        }
        if (b === 1 || b === 3) {
          add(scale(render(0.14, (t, n) => n * decay(24)(t), 13 + bar * 4 + b), 0.35), at);
        }
        if (spec.drums === 'heavy') {
          for (const eighth of [0, 0.5]) {
            add(scale(highpass(render(0.04, (t, n) => n * decay(110)(t), 17 + bar + b)), 0.12), at + eighth * beat);
          }
        }
      }
    }
    // lead: a short phrase; a triangle with vibrato reads as erhu, a square as suona
    if (spec.lead) {
      for (let s = 0; s < 4; s += 1) {
        if (rnd() < 0.35) continue;
        const m = root + 12 + pick(spec.lead.notes);
        const d = beat * (rnd() < 0.5 ? 1 : 2);
        const f = mtof(m);
        add(scale(tone(d, spec.lead.shape, (t) => f * (1 + 0.012 * Math.sin(TWO_PI * 5.5 * t)), decay(1.6)), 0.12), at0 + s * beat);
      }
    }
  }
  // cassette hiss
  for (let i = 0; i < N; i += 1) buf[i] += noise() * 0.004;
  return buf;
}

const PENT_MINOR = [0, 3, 5, 7, 10];
const PENT_MAJOR = [0, 2, 4, 7, 9];
const ERHU = (notes) => ({ notes, shape: 'tri' });
const SUONA = (notes) => ({ notes, shape: 'square' });

const MUSIC = {
  title: { bpm: 78, bars: 8, root: 57, chords: [[0, 3, 7], [-4, 0, 3], [-9, -5, -2], [-2, 2, 5]], pad: true, drums: 'light', lead: ERHU(PENT_MINOR), seed: 21 },
  hub_era1: { bpm: 96, bars: 8, root: 52, chords: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]], pad: true, drums: 'light', lead: ERHU(PENT_MAJOR), seed: 31 },
  hub_era2: { bpm: 100, bars: 8, root: 50, chords: [[0, 3, 7], [5, 8, 12], [-2, 1, 5], [0, 3, 7]], pad: false, drums: 'light', lead: SUONA(PENT_MINOR), seed: 41 },
  hub_era3: { bpm: 108, bars: 8, root: 47, chords: [[0, 3, 7], [-2, 2, 5], [3, 7, 10], [-4, 0, 3]], pad: true, drums: 'heavy', busy: true, lead: ERHU(PENT_MINOR), seed: 51 },
  boss: { bpm: 122, bars: 8, root: 40, chords: [[0, 3, 6], [1, 4, 7], [-4, 0, 3], [0, 3, 6]], pad: false, drums: 'heavy', busy: true, lead: SUONA(PENT_MINOR), seed: 61 },
  tension: { bpm: 70, bars: 8, root: 48, chords: [[0, 1, 7], [0, 1, 7], [-1, 0, 6], [0, 1, 7]], pad: true, drums: null, lead: null, seed: 71 },
  sadness: { bpm: 64, bars: 8, root: 57, chords: [[0, 3, 7], [-4, 0, 3], [-2, 2, 5], [-4, 0, 4]], pad: true, drums: null, lead: ERHU(PENT_MINOR), seed: 81 },
};

/** One-shot stinger, not a loop. */
function victorySting() {
  const beat = 60 / 120;
  const n = Math.round(2.6 * RATE);
  const buf = new Float32Array(n);
  const chords = [[60, 64, 67], [65, 69, 72], [67, 71, 74, 79]];
  chords.forEach((c, i) => {
    for (const m of c) {
      place(buf, scale(tone(0.9, 'square', () => mtof(m), (t) => Math.exp(-t * 3.5) * Math.min(1, t / 0.02)), 0.06), i * 2 * beat);
    }
  });
  place(buf, scale(render(0.6, (t, nz) => nz * decay(10)(t), 91), 0.2), 0);
  return buf;
}

// ---- writing --------------------------------------------------------------

/** Encodes Float32 mono samples as MP3 (64 kbps). Normalizes RMS, limits peaks. */
function encode(samples, { rms, peak }, outPath) {
  let sum = 0;
  let max = 0;
  for (const v of samples) {
    sum += v * v;
    max = Math.max(max, Math.abs(v));
  }
  const cur = Math.sqrt(sum / samples.length) || 1e-9;
  const gain = Math.min(rms / cur, peak / (max || 1e-9));
  const raw = Buffer.alloc(samples.length * 4);
  for (let i = 0; i < samples.length; i += 1) raw.writeFloatLE(Math.max(-1, Math.min(1, samples[i] * gain)), i * 4);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', 'pipe:0',
    '-codec:a', 'libmp3lame', '-b:a', '64k', outPath], { input: raw });
  return samples.length / RATE;
}

const outSfx = join(root, 'assets/audio/sfx');
const outMusic = join(root, 'assets/audio/music');
mkdirSync(outSfx, { recursive: true });
mkdirSync(outMusic, { recursive: true });

const manifestPath = join(root, 'assets/manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const kept = (manifest.audio ?? []).filter((a) => a.source !== 'tools/gen-audio.mjs');
const generated = [];

for (const [id, make] of Object.entries(SFX)) {
  const rel = `audio/sfx/${id}.mp3`;
  const secs = encode(make(), { rms: 0.16, peak: 0.8 }, join(root, 'assets', rel));
  generated.push({ id, type: 'audio', kind: 'sfx', path: rel, seconds: Number(secs.toFixed(2)), loop: false, status: 'placeholder', license: 'Original (generated by tools/gen-audio.mjs, no third-party source)', source: 'tools/gen-audio.mjs' });
}
for (const [id, spec] of Object.entries(MUSIC)) {
  const rel = `audio/music/${id}.mp3`;
  const secs = encode(music(spec), { rms: 0.12, peak: 0.8 }, join(root, 'assets', rel));
  generated.push({ id, type: 'audio', kind: 'music', path: rel, seconds: Number(secs.toFixed(2)), loop: true, status: 'placeholder', license: 'Original (generated by tools/gen-audio.mjs, no third-party source)', source: 'tools/gen-audio.mjs' });
}
{
  const rel = 'audio/music/victory_sting.mp3';
  const secs = encode(victorySting(), { rms: 0.12, peak: 0.8 }, join(root, 'assets', rel));
  generated.push({ id: 'victory_sting', type: 'audio', kind: 'music', path: rel, seconds: Number(secs.toFixed(2)), loop: false, status: 'placeholder', license: 'Original (generated by tools/gen-audio.mjs, no third-party source)', source: 'tools/gen-audio.mjs' });
}

manifest.audio = [...kept, ...generated].sort((a, b) => (a.kind + a.id).localeCompare(b.kind + b.id));
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`wrote ${generated.length} placeholder files; manifest.audio has ${manifest.audio.length} entries`);
