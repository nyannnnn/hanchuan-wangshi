#!/usr/bin/env python3
"""Rig one still into a full set of battle animations.

  npm run rig -- --id unit_daShou_a --still docs/style-lock/ref_unit_brawler.png --body standard
  npm run rig -- --id unit_daShou_a --debug            # re-cut from the saved 48x64 still and write overlay + contact sheet

What it does: pixelize the still to the frame size (kept in data/rig/stills/<id>.png), fit the body template to it and
save the part masks as data/rig/units/<id>.json (edit that file by hand to nudge a polygon, re-run to apply; --refit
overwrites it), cut the parts, render every frame of data/rig/anims.json, pack assets/units/<id>.png + .json and update the
manifest. --variants enemy_e1,bat (or all) also builds palette/part swaps. Debug images go to tools/rig/preview/.
"""
import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from . import DATA, ROOT
from .build import (anim_layout, atlas_meta, build_frames, check_locked, get_rig, load_anims, prepare_still,
                    rig_path)
from .debug import contact_sheet, overlay
from .template import load_body
from .variants import load_variants


def entry_for(unit_id: str, size, existing: dict | None) -> dict:
    kind = "boss" if unit_id.startswith("boss_") else "unit"
    folder = "bosses" if kind == "boss" else "units"
    base = existing or {"id": unit_id, "type": kind, "path": f"{folder}/{unit_id}.png",
                        "promptKey": f"{kind}_generic_{unit_id.split('_')[1]}"}
    return {**base, "width": size[0], "height": size[1]}


def main(argv=None) -> int:
    import json
    import pack_sprites
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--id", required=True, help="manifest id, for example unit_daShou_a or boss_generic_a")
    ap.add_argument("--still", help="the generated still (any size, magenta/flat background); omit to reuse data/rig/stills/<id>.png")
    ap.add_argument("--body", default=None, help="body template in data/rig/bodies/ (standard, heavy, boss)")
    ap.add_argument("--refit", action="store_true", help="re-run the auto-fit and overwrite data/rig/units/<id>.json")
    ap.add_argument("--variants", default="", help="comma list of names from data/rig/variants.json, or 'all'")
    ap.add_argument("--debug", action="store_true", help="write the mask overlay and contact sheet to tools/rig/preview/")
    ap.add_argument("--status", default="cleaned", choices=["generated", "cleaned", "final"])
    ap.add_argument("--assets", default=str(ROOT / "assets"))
    a = ap.parse_args(argv)

    anims = load_anims()
    saved = DATA / "stills" / f"{a.id}.png"
    rig_file = rig_path(a.id)
    body_name = a.body
    if not body_name:
        if not rig_file.exists():
            ap.error("--body is required the first time (standard, heavy or boss)")
        body_name = json.loads(rig_file.read_text(encoding="utf8"))["body"]
    body = load_body(body_name)
    size = tuple(body["size"])
    if a.still:
        rgba = prepare_still(Path(a.still), size)
        saved.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(rgba, "RGBA").save(saved)
    elif saved.exists():
        rgba = np.array(Image.open(saved).convert("RGBA"))
    else:
        ap.error(f"no still: pass --still or put one at {saved}")
    rig = get_rig(a.id, body_name, rgba, refit=a.refit)

    assets = Path(a.assets)
    manifest = json.loads((assets / "manifest.json").read_text(encoding="utf8"))
    existing = next((e for e in manifest["assets"] if e["id"] == a.id), None)

    jobs = [(a.id, None)]
    names = list(load_variants()) if a.variants == "all" else [v for v in a.variants.split(",") if v]
    variants = load_variants()
    for n in names:
        if n not in variants:
            ap.error(f"unknown variant {n!r}; have {', '.join(variants)}")
        if variants[n].get("suffix") != a.id.rsplit("_", 1)[-1]:
            jobs.append((a.id.rsplit("_", 1)[0] + "_" + variants[n]["suffix"], variants[n]))

    meta = atlas_meta(anims)
    layout = anim_layout(anims)
    for uid, variant in jobs:
        frames, _ = build_frames(rig, rgba, anims, variant)
        for i, f in enumerate(frames):
            bad = check_locked(f)
            if bad:
                raise SystemExit(f"{uid} frame {i}: {', '.join(bad)}")
        ent = entry_for(uid, size, existing if uid == a.id else next((e for e in manifest["assets"] if e["id"] == uid), None))
        png = pack_sprites.pack_entry(assets, ent, [Image.fromarray(f, "RGBA") for f in frames],
                                      {k: list(range(s, s + c)) for k, s, c in layout}, meta, a.status)
        print(f"{uid}: {len(frames)} frames -> {png}")
        if a.debug:
            prev = Path(__file__).resolve().parent / "preview"
            prev.mkdir(exist_ok=True)
            contact_sheet(frames, layout).save(prev / f"contact_{uid}.png")
            print(f"  contact sheet -> {prev / f'contact_{uid}.png'}")
    if a.debug:
        prev = Path(__file__).resolve().parent / "preview"
        overlay(rgba, rig).save(prev / f"masks_{a.id}.png")
        print(f"  mask overlay -> {prev / f'masks_{a.id}.png'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
