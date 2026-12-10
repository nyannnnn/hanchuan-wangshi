#!/usr/bin/env python3
"""Import the CC0 PVFX Foundry sprite sheets used by the battle (S18) into assets/vfx/.

Each effect's lit grid sheet is cut into frames, laid out in one row, snapped to Resurrect 64 with
pixelize.quantize() and written to assets/vfx/fx_<name>.png. A manifest entry (with source and licence)
and a line in assets/vfx/pvfx.json (frame time, loop, pivot) are written for each. third_party/ is never
bundled: the build only globs assets/. Only effects listed in EFFECTS are imported. Usage: python3 tools/import_pvfx.py
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from pixelize import quantize  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "third_party/pvfx-foundry-thirteen-spritesheets/effects"
OUT = ROOT / "assets/vfx"
LICENSE = "CC0 1.0 (public domain dedication)"
SOURCE = "CC0 Pixel VFX Studio, PVFX Foundry 1.3 (https://pvfx.deimos.studio), effects/{family}/{name}, lit grid sheet; frames cut, laid in one row, snapped to Resurrect 64 (tools/import_pvfx.py)"

# Grounded street look: impacts, melee smears, movement and dust, status auras. No magic families.
EFFECTS = [
    "impacts/punch-hit", "impacts/crit-hit", "impacts/shockwave-ring", "impacts/ground-slam",
    "melee/axe-smear", "melee/uppercut", "melee/quickdraw-slash",
    "movement/speed-lines", "movement/knockback-trail", "movement/skid-dust",
    "smoke/landing-dust", "smoke/dust-puff",
    "status/power-up-aura", "status/berserk",
    # S19 hub: coin and level-up feedback, combo flash, lantern glow for the night market
    "ui/coin-pickup", "ui/combo-flash", "ui/level-up", "ui/star-burst-pickup", "ambient/lantern-glow",
    # S20 绝技 recipes: explosions and gunpowder, telegraphs (sightline, reticle, warn lines), status marks, heal and buff arrows
    "explosions/firework-burst", "explosions/small-explosion", "explosions/shrapnel-blast", "explosions/big-explosion",
    "smoke/gunpowder-smoke", "smoke/smoke-bomb", "smoke/smoke-screen",
    "status/target-mark", "status/haste", "status/confused", "status/bleeding",
    "telegraphs/lock-on-reticle", "telegraphs/aoe-line-warn", "telegraphs/aoe-cross-warn", "telegraphs/laser-sightline",
    "telegraphs/boss-roar-wave", "telegraphs/ground-crack-warn",
    "ui/buff-arrow", "ui/heal-plus", "ui/treasure-glint", "holy/regen-aura",
    "impacts/metal-clang", "impacts/wood-splinter", "impacts/blood-splat",
    "projectiles/shuriken-flight", "projectiles/shuriken-impact",
    # S21 recruit signatures: guns (muzzle flash, tracer, shotgun and rail shots), ground slam and shatter, firecracker blasts, shadow steps and claws, coin beam
    "scifi/muzzle-flash", "scifi/bullet-impact", "scifi/bullet-tracer", "scifi/shotgun-blast", "scifi/railgun-shot",
    "impacts/crater-impact", "impacts/rock-shatter", "explosions/barrel-explosion", "explosions/cluster-bomb",
    "movement/dodge-roll-whoosh", "shadow/shadow-step", "melee/shadow-claw", "shadow/blood-slash", "melee/shield-bash", "ui/loot-beam",
]


def main() -> None:
    manifest_path = ROOT / "assets/manifest.json"
    manifest = json.loads(manifest_path.read_text())
    entries = [a for a in manifest["assets"] if not a["id"].startswith("vfx_pvfx_")]
    info = {}
    for eff in EFFECTS:
        family, name = eff.split("/")
        base = SRC / family / name / "lit" / "grid"
        m = json.loads((base / "manifest.json").read_text())
        w, h = m["source_size"]
        sheet = np.array(Image.open(base / "sprite-sheet.png").convert("RGBA"))
        cols = sheet.shape[1] // w
        n = len(m["frames"])
        strip = np.zeros((h, w * n, 4), dtype=np.uint8)
        for i in range(n):
            r, c = divmod(i, cols)
            strip[:, i * w:(i + 1) * w] = quantize(sheet[r * h:(r + 1) * h, c * w:(c + 1) * w])
        key = name.replace("-", "_")
        eid = f"vfx_pvfx_{key}"
        Image.fromarray(strip, "RGBA").save(OUT / f"fx_{name}.png")
        ms = m["frames"][0]["duration"]["numerator_ms"]
        info[key] = {"id": eid, "frames": n, "ms": ms, "loop": m["loop_mode"] == "loop", "w": w, "h": h, "pivot": m["pivot"]}
        entries.append({"id": eid, "type": "vfx", "path": f"vfx/fx_{name}.png", "width": w, "height": h, "frames": n,
                        "status": "final", "promptKey": "vfx_pvfx", "license": LICENSE, "source": SOURCE.format(family=family, name=name)})
    manifest["assets"] = entries
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
    (OUT / "pvfx.json").write_text(json.dumps(info, indent=1) + "\n")
    print(f"imported {len(info)} effects")


if __name__ == "__main__":
    main()
