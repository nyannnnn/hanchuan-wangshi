#!/usr/bin/env python3
"""Import the CC0 PVFX emote sprite sheets used by the character view into assets/vfx/ (S17).

Each emote's lit grid sheet is cut into frames, laid out in one row, snapped to Resurrect 64 with
pixelize.quantize() and written to assets/vfx/emote_<id>.png. A line per emote is merged into the
manifest. Usage: python3 tools/import_emotes.py
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from pixelize import quantize  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "third_party/pvfx-foundry-thirteen-spritesheets/effects/emotes"
OUT = ROOT / "assets/vfx"
EMOTES = ["alert-exclaim", "anger-vein", "gloom-cloud", "happy-sparkles", "heart-break", "heart-pop",
          "lightbulb-idea", "music-notes", "question-mark", "shock-lines", "sweat-drop", "thinking-dots"]


def main() -> None:
    manifest_path = ROOT / "assets/manifest.json"
    manifest = json.loads(manifest_path.read_text())
    entries = [a for a in manifest["assets"] if not a["id"].startswith("vfx_emote_")]
    info = {}
    for name in EMOTES:
        base = SRC / name / "lit" / "grid"
        m = json.loads((base / "manifest.json").read_text())
        w, h = m["source_size"]
        sheet = np.array(Image.open(base / "sprite-sheet.png").convert("RGBA"))
        cols = sheet.shape[1] // w
        n = len(m["frames"])
        strip = np.zeros((h, w * n, 4), dtype=np.uint8)
        for i in range(n):
            r, c = divmod(i, cols)
            strip[:, i * w:(i + 1) * w] = quantize(sheet[r * h:(r + 1) * h, c * w:(c + 1) * w])
        eid = f"vfx_emote_{name.replace('-', '_')}"
        Image.fromarray(strip, "RGBA").save(OUT / f"emote_{name}.png")
        fps = round(1000 / m["frames"][0]["duration"]["numerator_ms"])
        info[name] = {"id": eid, "frames": n, "fps": fps, "loop": m["loop_mode"] == "loop", "w": w, "h": h, "pivot": m["pivot"]}
        entries.append({"id": eid, "type": "vfx", "path": f"vfx/emote_{name}.png", "width": w, "height": h,
                        "frames": n, "status": "final", "promptKey": "vfx_emote"})
    manifest["assets"] = entries
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
    (OUT / "emotes.json").write_text(json.dumps(info, indent=1) + "\n")
    print(f"imported {len(info)} emotes")


if __name__ == "__main__":
    main()
