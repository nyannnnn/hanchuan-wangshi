#!/usr/bin/env python3
"""Writes per-frame attachment points (head, neck, torso, hand) into every assets/units|bosses/<id>.json (meta.rig.anchors).

The runtime draws hats, glasses, chains and weapons as small procedural sprites on these points, so every look follows
the same animation without baking one sheet per look. Frames come out in sheet order (data/rig/anims.json), like the PNG.
Usage: python3 -m tools.rig.anchors
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # tools/ (palette.py)
from . import DATA, ROOT  # noqa: E402
from .build import anim_layout, load_anims  # noqa: E402
from .render import part_matrices  # noqa: E402


def center(part):
    xs = [p[0] for p in part["poly"]]
    ys = [p[1] for p in part["poly"]]
    return ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, max(xs) - min(xs), max(ys) - min(ys), min(ys))


def tx(m, x, y):
    v = m @ np.array([x, y, 1.0])
    return round(float(v[0]), 1), round(float(v[1]), 1)


def deg(m):
    return round(math.degrees(math.atan2(m[1][0], m[0][0])))


def anchors_for(rig, anims):
    by = {p["id"]: p for p in rig["parts"]}
    head, torso = by["head"], by["torso"]
    wp = by.get("weapon") or by["arm_front_lower"]
    hcx, hcy, hw, hh, htop = center(head)
    tcx, tcy, tw, th, _ = center(torso)
    out = {"head": [], "neck": [], "torso": [], "hand": []}
    for name, _, _ in anim_layout(anims):
        for pose in anims["anims"][name]:
            m = part_matrices(rig, pose)
            hx, hy = tx(m["head"], hcx, hcy)
            nx, ny = tx(m["head"], *head["pivot"])
            qx, qy = tx(m["torso"], tcx, tcy)
            px, py = tx(m[wp["id"]], *wp["pivot"])
            out["head"].append([hx, hy, deg(m["head"])])
            out["neck"].append([nx, ny, deg(m["head"])])
            out["torso"].append([qx, qy, deg(m["torso"])])
            out["hand"].append([px, py, deg(m[wp["id"]])])
    out["headSize"] = [round(hw), round(hh)]
    out["torsoSize"] = [round(tw), round(th)]
    return out


def main() -> None:
    anims = load_anims()
    n = 0
    for js in sorted((ROOT / "assets").glob("*/unit_*.json")) + sorted((ROOT / "assets").glob("bosses/boss_*.json")):
        rig_file = DATA / "units" / js.name
        if not rig_file.exists():
            continue
        rig = json.loads(rig_file.read_text(encoding="utf8"))
        meta = json.loads(js.read_text(encoding="utf8"))
        meta["meta"]["rig"]["anchors"] = anchors_for(rig, anims)
        js.write_text(json.dumps(meta, separators=(",", ":")) + "\n", encoding="utf8")
        n += 1
    print("anchors written for", n, "sheets")


if __name__ == "__main__":
    main()
