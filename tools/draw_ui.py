#!/usr/bin/env python3
"""Draws the S19 9-slice pixel UI frames into assets/ui/ (palette-locked to Resurrect 64) and registers them in the manifest.

One system for every panel, card, modal, toast and button. Each frame is a 12x12 tile: a 4 px border that CSS slices
(`border-image-slice: 4`, shown at 2x so one art pixel = 2 CSS px) and a transparent centre; the page supplies the fill colour.
Buttons are 12x14 with a 6 px bottom lip (slice 4 4 6 4) and a pressed variant (`_p`) with the lip folded flat.
Run: python3 tools/draw_ui.py   (also writes docs/s19/ui-preview.png)
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from palette import PALETTE  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets/ui"
T = None  # transparent


def hx(s: str) -> tuple[int, int, int, int]:
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), 255)


def locked(c):
    if c is None:
        return (0, 0, 0, 0)
    assert any(tuple(p) == c[:3] for p in PALETTE), f"{c} not in Resurrect 64"
    return c


INK = hx("2e222f")


def panel(outer, light, mid, inner, shade, stud=None) -> np.ndarray:
    """Square 12x12 signboard/notice tile: ink outline, bevel, band, inner line; notched corners and an optional corner rivet."""
    a = np.zeros((12, 12, 4), dtype=np.uint8)
    n = 12
    for y in range(n):
        for x in range(n):
            d = min(x, y, n - 1 - x, n - 1 - y)
            if d > 3:
                continue
            tl = min(x, y) <= min(n - 1 - x, n - 1 - y)  # nearer the top-left sides
            cols = (outer, light if tl else shade, mid, inner)
            a[y, x] = locked(cols[d])
    # notched corners: the very corner pixel is cut, the next two get the outline
    for cx, cy in ((0, 0), (11, 0), (0, 11), (11, 11)):
        a[cy, cx] = locked(T)
    for (x, y) in ((1, 0), (0, 1), (10, 0), (11, 1), (0, 10), (1, 11), (11, 10), (10, 11)):
        a[y, x] = locked(outer)
    # the diagonal step inside the notch: keep the bevel readable
    for (x, y, c) in ((1, 1, outer), (10, 1, outer), (1, 10, outer), (10, 10, outer)):
        a[y, x] = locked(c)
    if stud:
        for (x, y) in ((2, 2), (9, 2), (2, 9), (9, 9)):
            a[y, x] = locked(stud)
    return a


def button(face, hi, lo, edge, lip_c, pressed=False) -> np.ndarray:
    """12 wide x 14 tall; top 4 / sides 4 / bottom 6 (slice 4 4 6 4). Pressed: the lip is flat and the face drops 2 art px."""
    w, h = 12, 14
    a = np.zeros((h, w, 4), dtype=np.uint8)
    def put(x, y, c):
        a[y, x] = locked(c)
    if not pressed:
        for y in range(h):
            for x in range(w):
                # face rectangle: y 0..11 (outline at 0), lip rows 12..13
                if y <= 11:
                    d = min(x, y, w - 1 - x, 11 - y)
                    if d == 0:
                        put(x, y, edge)
                    elif d == 1:
                        put(x, y, hi if (y == 1 or x == 1) else lo)
                    else:
                        put(x, y, face)
                elif y == 12:
                    put(x, y, lip_c)
                elif y == 13:
                    put(x, y, edge)
        for cx, cy in ((0, 0), (11, 0)):
            a[cy, cx] = locked(T)
        # lip sides: outline continues
        for y in (12,):
            put(0, y, edge)
            put(w - 1, y, edge)
        put(0, 13, T)
        put(w - 1, 13, T)
    else:
        # pressed: face drops 2 rows; the lip rows are transparent above a single edge line
        for y in range(2, 13):
            for x in range(w):
                yy = y - 2
                d = min(x, yy, w - 1 - x, 10 - yy)
                if d == 0:
                    put(x, y, edge)
                elif d == 1:
                    put(x, y, lo)
                else:
                    put(x, y, face)
        for cx, cy in ((0, 2), (11, 2)):
            a[cy, cx] = locked(T)
        for x in range(1, w - 1):
            put(x, 13, edge)
    return a


def save(name: str, arr: np.ndarray) -> None:
    Image.fromarray(arr, "RGBA").save(OUT / f"{name}.png")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    # --- panels (face colour is supplied by CSS to match `inner`'s neighbour) ---
    save("ui_panel_wood", panel(INK, hx("ab947a"), hx("966c6c"), hx("3e3546"), hx("694f62"), stud=hx("fbb954")))
    save("ui_panel_paper", panel(INK, hx("fdcbb0"), hx("ab947a"), hx("966c6c"), hx("7f708a"), stud=hx("694f62")))
    save("ui_panel_plate", panel(INK, hx("9babb2"), hx("484a77"), hx("323353"), hx("323353"), stud=hx("9babb2")))
    save("ui_panel_gold", panel(INK, hx("fbb954"), hx("f79617"), hx("9e4539"), hx("753c54"), stud=hx("fbff86")))
    save("ui_panel_well", panel(INK, hx("323353"), hx("2e222f"), hx("2e222f"), hx("45293f")))
    # --- buttons ---
    kinds = {
        "plain": (hx("484a77"), hx("7f708a"), hx("323353"), hx("2e222f"), hx("2e222f")),
        "primary": (hx("f79617"), hx("fbb954"), hx("cd683d"), hx("2e222f"), hx("9e4539")),
        "danger": (hx("b33831"), hx("ea4f36"), hx("831c5d"), hx("2e222f"), hx("6e2727")),
        "paper": (hx("c7dcd0"), hx("ffffff"), hx("9babb2"), hx("2e222f"), hx("7f708a")),
    }
    # the plain paper button reads as a tan tab, not a cool grey one
    kinds["paper"] = (hx("ab947a"), hx("fdcbb0"), hx("966c6c"), hx("2e222f"), hx("694f62"))
    for k, (face, hi, lo, edge, lip) in kinds.items():
        save(f"ui_btn_{k}", button(face, hi, lo, edge, lip))
        save(f"ui_btn_{k}_p", button(face, hi, lo, edge, lip, pressed=True))
    # --- manifest ---
    mp = ROOT / "assets/manifest.json"
    m = json.loads(mp.read_text())
    keep = [e for e in m["assets"] if not e["id"].startswith("ui_panel_") and not e["id"].startswith("ui_btn_")]
    names = [p.stem for p in sorted(OUT.glob("ui_panel_*.png"))] + [p.stem for p in sorted(OUT.glob("ui_btn_*.png"))]
    for nme in names:
        im = Image.open(OUT / f"{nme}.png")
        keep.append({"id": nme, "type": "ui_frame", "path": f"ui/{nme}.png", "width": im.width, "height": im.height, "frames": 1,
                     "status": "final", "promptKey": "ui_s19", "license": "Original (drawn by tools/draw_ui.py, Resurrect 64)", "source": "tools/draw_ui.py"})
    m["assets"] = keep
    mp.write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n")
    # --- preview sheet at 4x ---
    sheet = Image.new("RGBA", (14 * 4 * len(names) + 8, 14 * 4 + 16), (26, 26, 46, 255))
    for i, nme in enumerate(names):
        im = Image.open(OUT / f"{nme}.png").resize((Image.open(OUT / f"{nme}.png").width * 4, Image.open(OUT / f"{nme}.png").height * 4), Image.NEAREST)
        sheet.alpha_composite(im, (8 + i * 14 * 4, 8))
    (ROOT / "docs/s19").mkdir(parents=True, exist_ok=True)
    sheet.save(ROOT / "docs/s19/ui-preview.png")
    print("wrote", len(names), "frames")


if __name__ == "__main__":
    main()
