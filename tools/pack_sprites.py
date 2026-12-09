#!/usr/bin/env python3
"""Pack pixelized frames into a horizontal sprite strip plus a PixiJS spritesheet atlas.

The strip layout matches assets/manifest.json (frames left to right, each width x height).

  python3 tools/pack_sprites.py --id unit_dingMen_a f0.png f1.png f2.png f3.png \
      --anim idle=0-1 --anim attack=2-3
  python3 tools/pack_sprites.py --id unit_dingMen_a --dir out/dingMen_a/      # frames = sorted *.png in the folder

tools/rig packs through pack_entry() below (it also creates or resizes the manifest entry).

Writes assets/<path> and assets/<path without .png>.json, and sets the manifest status (default: final).
Frames must already be exactly width x height (run tools/pixelize.py first) and palette-locked.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from palette import PALETTE  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PALETTE_SET = {tuple(int(v) for v in c) for c in PALETTE}


def check_frame(img: Image.Image, w: int, h: int, name: str) -> None:
    if img.size != (w, h):
        raise SystemExit(f"{name}: is {img.size[0]}x{img.size[1]}, manifest wants {w}x{h}")
    a = np.array(img.convert("RGBA"))
    opaque = a[a[..., 3] > 0]
    if len(opaque) and (opaque[:, 3] != 255).any():
        raise SystemExit(f"{name}: has partial transparency (run pixelize.py)")
    colors = {tuple(int(v) for v in c[:3]) for c in np.unique(opaque, axis=0)}
    bad = colors - PALETTE_SET
    if bad:
        raise SystemExit(f"{name}: {len(bad)} colors outside Resurrect 64 (run pixelize.py)")


def build_atlas(entry: dict, anims: dict, image_name: str, meta_extra: dict | None = None) -> dict:
    w, h, n = entry["width"], entry["height"], entry["frames"]
    atlas = {
        "frames": {
            f"{entry['id']}_{i}": {
                "frame": {"x": i * w, "y": 0, "w": w, "h": h},
                "sourceSize": {"w": w, "h": h},
                "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h},
                "rotated": False,
                "trimmed": False,
            }
            for i in range(n)
        },
        "meta": {"image": image_name, "format": "RGBA8888", "size": {"w": w * n, "h": h}, "scale": "1"},
    }
    if anims:
        atlas["animations"] = {k: [f"{entry['id']}_{i}" for i in v] for k, v in anims.items()}
    if meta_extra:
        atlas["meta"].update(meta_extra)  # PixiJS ignores unknown meta keys; tools/rig stores fps and hit frames here
    return atlas


def pack_entry(assets: Path, entry: dict, images: list, anims: dict, meta_extra: dict | None = None,
               status: str = "final") -> Path:
    """Write the sheet PNG + atlas JSON for `entry` (frames = len(images)) and upsert the entry in manifest.json."""
    entry = {**entry, "frames": len(images), "status": status}
    w, h, n = entry["width"], entry["height"], entry["frames"]
    sheet = Image.new("RGBA", (w * n, h), (0, 0, 0, 0))
    for i, img in enumerate(images):
        img = img.convert("RGBA")
        check_frame(img, w, h, f"{entry['id']} frame {i}")
        sheet.paste(img, (i * w, 0))
    png = assets / entry["path"]
    png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(png)
    png.with_suffix(".json").write_text(json.dumps(build_atlas(entry, anims, png.name, meta_extra), indent=2) + "\n", encoding="utf8")
    manifest_path = assets / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf8"))
    if any(e["id"] == entry["id"] for e in manifest["assets"]):
        manifest["assets"] = [entry if e["id"] == entry["id"] else e for e in manifest["assets"]]
    else:
        manifest["assets"].append(entry)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    return png


def parse_anim(text: str):
    name, rng = text.split("=")
    lo, _, hi = rng.partition("-")
    lo, hi = int(lo), int(hi or lo)
    return name, list(range(lo, hi + 1))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("frames", nargs="*")
    ap.add_argument("--id", required=True, help="manifest id")
    ap.add_argument("--dir", help="folder of frame PNGs (sorted by name)")
    ap.add_argument("--anim", action="append", default=[], help="name=first-last, for example idle=0-3 (repeatable)")
    ap.add_argument("--status", default="final", choices=["generated", "cleaned", "final"])
    ap.add_argument("--assets", default=str(ROOT / "assets"), help="assets folder (default: ./assets)")
    a = ap.parse_args(argv)

    assets = Path(a.assets)
    manifest_path = assets / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf8"))
    entry = next((e for e in manifest["assets"] if e["id"] == a.id), None)
    if not entry:
        ap.error(f"id {a.id!r} not in manifest")

    files = [Path(f) for f in a.frames] + (sorted(Path(a.dir).glob("*.png")) if a.dir else [])
    if len(files) != entry["frames"]:
        ap.error(f"manifest wants {entry['frames']} frames, got {len(files)}")
    w, h, n = entry["width"], entry["height"], entry["frames"]
    sheet = Image.new("RGBA", (w * n, h), (0, 0, 0, 0))
    for i, f in enumerate(files):
        img = Image.open(f).convert("RGBA")
        check_frame(img, w, h, str(f))
        sheet.paste(img, (i * w, 0))

    anims = dict(parse_anim(t) for t in a.anim)
    for name, idx in anims.items():
        if max(idx) >= n:
            ap.error(f"animation {name!r} uses a frame outside 0-{n - 1}")

    png = assets / entry["path"]
    png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(png)
    atlas_path = png.with_suffix(".json")
    atlas_path.write_text(json.dumps(build_atlas(entry, anims, png.name), indent=2) + "\n", encoding="utf8")
    manifest["assets"] = [{**e, "status": a.status} if e["id"] == a.id else e for e in manifest["assets"]]
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print(f"packed {n} frames -> {png} + {atlas_path.name} (manifest: {a.status})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
