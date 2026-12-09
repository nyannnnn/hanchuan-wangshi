"""Palette swaps and part swaps (data/rig/variants.json). Everything stays inside Resurrect 64."""
import json

import numpy as np
from PIL import Image

from . import DATA, ROOT
from palette import PALETTE, snap  # noqa: E402


def _hex(h: str):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.uint8)


def load_variants() -> dict:
    return json.loads((DATA / "variants.json").read_text(encoding="utf8"))["variants"]


def apply_palette(rgba: np.ndarray, spec: dict) -> np.ndarray:
    """spec: {remap:[{from,to}], tint:[{color,k}]}. remap swaps exact colours; tint blends every colour toward
    `color` by k and snaps back to the palette. All results are palette colours."""
    out = rgba.copy()
    opaque = out[..., 3] > 0
    for r in spec.get("remap", []):
        src, dst = _hex(r["from"]), _hex(r["to"])
        m = opaque & (out[..., :3] == src).all(axis=-1)
        out[m, :3] = dst
    for t in spec.get("tint", []):
        col, k = _hex(t["color"]).astype(float), float(t["k"])
        blended = (out[..., :3].astype(float) * (1 - k) + col * k).round().astype(np.uint8)
        snapped = snap(blended)
        out[opaque, :3] = snapped[opaque]
    return out


def apply_variant(parts: dict, variant: dict, rig: dict) -> dict:
    """Return a new parts dict with the variant's palette (optionally limited to some parts) and part swaps applied."""
    out = {}
    pal = variant.get("palette", {})
    only = pal.get("parts")
    for pid, p in parts.items():
        img = apply_palette(p["rgba"], pal) if pal and (only is None or pid in only) else p["rgba"].copy()
        out[pid] = {**p, "rgba": img, "fill": p["fill"].copy()}
    for sw in variant.get("swap", []):
        pid = sw["part"]
        w, h = rig["size"]
        base = np.zeros((h, w, 4), dtype=np.uint8) if sw.get("replace", True) else out[pid]["rgba"].copy()
        if sw.get("replace", True):
            out[pid]["fill"] = np.zeros((h, w), dtype=bool)
        src = np.array(Image.open(ROOT / sw["image"]).convert("RGBA"))
        x, y = sw["at"]
        sh, sw_ = src.shape[:2]
        ys, xs = slice(max(0, y), min(h, y + sh)), slice(max(0, x), min(w, x + sw_))
        piece = src[ys.start - y: ys.stop - y, xs.start - x: xs.stop - x]
        region = base[ys, xs]
        m = piece[..., 3] > 0
        region[m] = piece[m]
        base[ys, xs] = region
        out[pid]["rgba"] = base
    return out
