#!/usr/bin/env python3
"""Builds the layered result/impact sounds from the CC0 Kenney packs in third_party/ (S19): win, victory, lose, defeat, bass_hit.

Each sound is 2-4 Kenney clips mixed with ffmpeg (delays, pitch, low-pass), then written as mono 32 kHz 64 kbps MP3 to assets/audio/sfx like the
other effects, and its manifest entry switched to `final` with the source files named. third_party/ is never bundled.
Usage: python3 tools/make_sfx.py
"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TP = ROOT / "third_party"
OUT = ROOT / "assets/audio/sfx"
IFACE = TP / "kenney_interface-sounds/Audio"
IMPACT = TP / "kenney_impact-sounds/Audio"
RPG = TP / "kenney_rpg-audio/Audio"

# name -> (list of (file, delay_ms, pitch_ratio, volume), final fade-out s, lowpass Hz or 0)
RECIPES = {
    "win": ([(IFACE / "confirmation_001.ogg", 0, 1.0, 0.9), (IFACE / "confirmation_003.ogg", 140, 1.0, 0.8), (RPG / "handleCoins2.ogg", 260, 1.0, 0.8)], 0.15, 0),
    "victory": ([(IFACE / "pluck_001.ogg", 0, 1.0, 0.8), (IFACE / "pluck_002.ogg", 130, 1.26, 0.8), (IFACE / "confirmation_002.ogg", 260, 1.0, 0.8),
                 (IFACE / "confirmation_004.ogg", 420, 1.0, 0.9), (RPG / "handleCoins.ogg", 520, 1.0, 0.7)], 0.25, 0),
    "lose": ([(IMPACT / "impactSoft_heavy_001.ogg", 0, 0.8, 1.0), (IFACE / "bong_001.ogg", 60, 0.8, 0.8)], 0.15, 3200),
    "defeat": ([(IMPACT / "impactPlate_heavy_001.ogg", 0, 0.75, 1.0), (IMPACT / "impactBell_heavy_002.ogg", 90, 0.6, 0.8), (IFACE / "bong_001.ogg", 320, 0.6, 0.7)], 0.4, 2600),
    "bass_hit": ([(IMPACT / "impactBell_heavy_000.ogg", 0, 0.5, 1.0), (IMPACT / "impactPunch_heavy_003.ogg", 0, 0.6, 1.0)], 0.3, 900),
}


def build(name: str) -> float:
    layers, fade, lp = RECIPES[name]
    args = ["ffmpeg", "-y", "-loglevel", "error"]
    for f, *_ in layers:
        args += ["-i", str(f)]
    parts = []
    for i, (_, delay, pitch, vol) in enumerate(layers):
        chain = f"[{i}:a]aformat=sample_rates=44100:channel_layouts=mono"
        if pitch != 1.0:
            chain += f",asetrate={int(44100 * pitch)},aresample=44100"
        chain += f",adelay={delay}:all=1,volume={vol}[l{i}]"
        parts.append(chain)
    mix = "".join(f"[l{i}]" for i in range(len(layers)))
    post = f"{mix}amix=inputs={len(layers)}:normalize=0,alimiter=limit=0.9"
    if lp:
        post += f",lowpass=f={lp}"
    post += f",afade=t=out:st=0:d={fade}[o]"  # placeholder st, replaced below with the real duration
    # first pass without fade to learn the duration
    tmp = OUT / f"_{name}.wav"
    subprocess.run(args + ["-filter_complex", ";".join(parts) + ";" + post.split(",afade")[0] + "[o]", "-map", "[o]", str(tmp)], check=True)
    dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(tmp)]).decode())
    dur = min(dur, 0.7 if name == "bass_hit" else 1.6)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp), "-t", f"{dur:.3f}", "-af", f"afade=t=out:st={max(0, dur - fade):.3f}:d={fade},loudnorm=I=-16:TP=-2:LRA=7",
                    "-ac", "1", "-ar", "32000", "-b:a", "64k", str(OUT / f"{name}.mp3")], check=True)
    tmp.unlink()
    return round(dur, 2)


def main() -> None:
    mp = ROOT / "assets/manifest.json"
    m = json.loads(mp.read_text())
    for name, (layers, _, _) in RECIPES.items():
        dur = build(name)
        for a in m["audio"]:
            if a["id"] == name:
                a["status"] = "final"
                a["seconds"] = dur
                a["license"] = "CC0 1.0"
                a["source"] = "Kenney (kenney.nl), layered with ffmpeg (tools/make_sfx.py): " + " + ".join(f.name for f, *_ in layers)
        print(name, dur, "s")
    mp.write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
