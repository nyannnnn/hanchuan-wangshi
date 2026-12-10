#!/usr/bin/env python3
"""Builds the layered result/impact sounds from the CC0 Kenney packs in third_party/ (S19): win, victory, lose, defeat, bass_hit.

Each sound is 2-4 Kenney clips mixed with ffmpeg (delays, pitch, low-pass), then written as mono 32 kHz 64 kbps MP3 to assets/audio/sfx like the
other effects, and its manifest entry switched to `final` with the source files named. third_party/ is never bundled.
Usage: python3 tools/make_sfx.py
"""
import json
import subprocess
import sys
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
    # S20 绝技 sounds
    "gun_boom": ([(OUT / "_noise.wav", 0, 1.0, 0.8), (IMPACT / "impactMetal_heavy_000.ogg", 0, 0.55, 1.0), (IMPACT / "impactBell_heavy_000.ogg", 15, 0.35, 1.0),
                  (IMPACT / "impactPunch_heavy_003.ogg", 0, 0.5, 1.0)], 0.5, 3200),
    "gun_cock": ([(RPG / "metalLatch.ogg", 0, 1.0, 1.0), (RPG / "metalClick.ogg", 170, 0.9, 0.9)], 0.1, 0),
    "coin_rain": ([(RPG / "handleCoins.ogg", 0, 1.0, 0.9), (RPG / "handleCoins2.ogg", 130, 1.15, 0.8), (RPG / "handleCoins.ogg", 270, 0.9, 0.8), (RPG / "handleCoins2.ogg", 400, 1.0, 0.7)], 0.3, 0),
    "crackle": ([(IMPACT / "impactGeneric_light_000.ogg", 0, 1.3, 0.9), (IMPACT / "impactGeneric_light_001.ogg", 55, 1.5, 0.9), (IMPACT / "impactGeneric_light_002.ogg", 105, 1.2, 0.9),
                 (IMPACT / "impactGeneric_light_003.ogg", 170, 1.6, 0.8), (IMPACT / "impactMetal_light_001.ogg", 230, 1.4, 0.7)], 0.2, 0),
    "heal": ([(IFACE / "pluck_001.ogg", 0, 1.2, 0.8), (IFACE / "confirmation_003.ogg", 100, 1.25, 0.8)], 0.25, 0),
    # S21 recruit signatures: guns, slam, blink, claws, big firecrackers
    "pistol_shot": ([(OUT / "_noise.wav", 0, 1.6, 0.7), (IMPACT / "impactMetal_light_001.ogg", 0, 1.1, 1.0), (IMPACT / "impactPunch_medium_001.ogg", 0, 0.9, 0.9)], 0.08, 4200),
    "rifle_boom": ([(OUT / "_noise.wav", 0, 0.6, 1.0), (IMPACT / "impactMetal_heavy_001.ogg", 0, 0.4, 1.0), (IMPACT / "impactBell_heavy_000.ogg", 10, 0.3, 1.0),
                    (IMPACT / "impactPunch_heavy_000.ogg", 0, 0.4, 1.0), (IMPACT / "impactPlate_heavy_001.ogg", 120, 0.45, 0.8)], 0.7, 2400),
    "bolt_action": ([(RPG / "metalLatch.ogg", 0, 0.8, 1.0), (RPG / "metalClick.ogg", 150, 0.8, 0.9), (RPG / "metalLatch.ogg", 330, 1.15, 1.0), (RPG / "metalClick.ogg", 470, 1.0, 0.8)], 0.1, 0),
    "shell_clink": ([(IMPACT / "impactMetal_light_000.ogg", 0, 2.0, 0.8), (IMPACT / "impactMetal_light_002.ogg", 90, 2.4, 0.7), (IMPACT / "impactMetal_light_003.ogg", 190, 2.1, 0.6)], 0.1, 0),
    "slam_heavy": ([(IMPACT / "impactPlate_heavy_000.ogg", 0, 0.5, 1.0), (IMPACT / "impactPunch_heavy_001.ogg", 0, 0.45, 1.0), (IMPACT / "impactBell_heavy_001.ogg", 0, 0.35, 0.9), (OUT / "_noise.wav", 20, 0.5, 0.6)], 0.4, 1500),
    "blink": ([(RPG / "cloth3.ogg", 0, 1.5, 1.0), (RPG / "clothBelt2.ogg", 40, 1.8, 0.8), (RPG / "knifeSlice.ogg", 120, 1.0, 0.6)], 0.15, 0),
    "claw_slash": ([(RPG / "knifeSlice2.ogg", 0, 1.1, 1.0), (RPG / "knifeSlice.ogg", 90, 1.3, 0.9), (RPG / "drawKnife2.ogg", 200, 1.2, 0.7)], 0.15, 0),
    "crack_big": ([(IMPACT / "impactGeneric_light_000.ogg", 0, 1.1, 1.0), (IMPACT / "impactGeneric_light_001.ogg", 40, 1.3, 1.0), (IMPACT / "impactGeneric_light_002.ogg", 85, 1.0, 1.0), (IMPACT / "impactGeneric_light_003.ogg", 125, 1.4, 1.0),
                   (IMPACT / "impactPunch_heavy_002.ogg", 160, 0.7, 1.0), (IMPACT / "impactGeneric_light_004.ogg", 210, 1.2, 0.9), (IMPACT / "impactMetal_light_001.ogg", 260, 1.5, 0.8)], 0.25, 0),
    "plan": ([(IFACE / "confirmation_001.ogg", 0, 0.9, 0.9), (IFACE / "pluck_002.ogg", 160, 1.0, 0.8), (RPG / "bookFlip2.ogg", 20, 1.0, 0.7)], 0.2, 0),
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
    # a burst of pink noise stands in for the muzzle crack of the gun sound
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anoisesrc=d=0.35:c=pink:a=0.9:r=44100", "-af", "afade=t=out:st=0.02:d=0.3,lowpass=f=2600", str(OUT / "_noise.wav")], check=True)
    mp = ROOT / "assets/manifest.json"
    m = json.loads(mp.read_text())
    only = sys.argv[1:]  # `python3 tools/make_sfx.py pistol_shot ...` rebuilds just those (re-encoding the rest changes their bytes)
    for name, (layers, _, _) in RECIPES.items():
        if only and name not in only:
            continue
        dur = build(name)
        if not any(a["id"] == name for a in m["audio"]):
            m["audio"].append({"id": name, "type": "audio", "kind": "sfx", "path": f"audio/sfx/{name}.mp3", "seconds": dur, "loop": False, "status": "final"})
        for a in m["audio"]:
            if a["id"] == name:
                a["status"] = "final"
                a["seconds"] = dur
                a["license"] = "CC0 1.0"
                a["source"] = "Kenney (kenney.nl), layered with ffmpeg (tools/make_sfx.py): " + " + ".join(f.name for f, *_ in layers)
        print(name, dur, "s")
    mp.write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n")
    (OUT / "_noise.wav").unlink(missing_ok=True)


if __name__ == "__main__":
    main()
