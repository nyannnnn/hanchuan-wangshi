"""Body templates (data/rig/bodies/*.json) and the auto-fit of a template to a still."""
import copy
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from . import DATA


def load_body(name: str) -> dict:
    """Resolve `extends` / `scale` / `overrides`. Returns {size, ref, parts[]} with parts in draw order (back to front)."""
    raw = json.loads((DATA / "bodies" / f"{name}.json").read_text(encoding="utf8"))
    if "extends" not in raw:
        return copy.deepcopy(raw)
    body = load_body(raw["extends"])
    sx, sy = raw.get("scale", [1, 1])
    for p in body["parts"]:
        p["poly"] = [[round(x * sx, 2), round(y * sy, 2)] for x, y in p["poly"]]
        p["pivot"] = [round(p["pivot"][0] * sx, 2), round(p["pivot"][1] * sy, 2)]
    for pid, o in raw.get("overrides", {}).items():
        part = next(p for p in body["parts"] if p["id"] == pid)
        part.update(o)
    body["size"] = raw.get("size", body["size"])
    body["ref"] = raw.get("ref", body["ref"])
    return body


def poly_mask(poly, size) -> np.ndarray:
    """Boolean (h, w) mask of a polygon in frame pixels (edges included)."""
    w, h = size
    img = Image.new("L", (w, h), 0)
    if len({tuple(p) for p in poly}) >= 3:
        ImageDraw.Draw(img).polygon([tuple(p) for p in poly], fill=1, outline=1)
    return np.array(img, dtype=bool)


def silhouette(rgba: np.ndarray) -> np.ndarray:
    return rgba[..., 3] > 0


def main_component(mask: np.ndarray) -> np.ndarray:
    """The biggest 8-connected blob of `mask`."""
    labels, n = label_components(mask)
    if n == 0:
        return mask
    sizes = np.bincount(labels.ravel())[1:]
    return labels == (1 + int(sizes.argmax()))


def label_components(mask: np.ndarray):
    h, w = mask.shape
    labels = np.zeros((h, w), dtype=np.int32)
    n = 0
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not labels[y, x]:
                n += 1
                stack = [(y, x)]
                labels[y, x] = n
                while stack:
                    cy, cx = stack.pop()
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not labels[ny, nx]:
                                labels[ny, nx] = n
                                stack.append((ny, nx))
    return labels, n


def detect_neck(body_mask: np.ndarray) -> int:
    """Head = the top cluster: rows from the top until the width jumps to shoulder width.
    The result is clamped to 18-32 % of the figure height; fine tuning is by hand in data/rig/units/<id>.json."""
    rows = np.nonzero(body_mask.any(axis=1))[0]
    top, bottom = int(rows[0]), int(rows[-1])
    height = bottom - top + 1
    widths = body_mask.sum(axis=1)
    head_rows = widths[top + 1: top + max(3, int(height * 0.12))]
    head_w = float(np.median(head_rows[head_rows > 0])) if (head_rows > 0).any() else 1.0
    neck = top + int(height * 0.3)
    for y in range(top + int(height * 0.12), top + int(height * 0.4)):
        if widths[y] > 1.8 * head_w:
            neck = y
            break
    return int(np.clip(neck, top + height * 0.18, top + height * 0.32))


def fit_body(body: dict, rgba: np.ndarray) -> dict:
    """Rescale the template's polygons and pivots onto the silhouette of `rgba` (stray specks ignored):
    x maps the template's ref bbox onto the still's bbox; y is piecewise (top -> neck -> feet) so the head keeps its own scale."""
    sil = main_component(silhouette(rgba))
    ys, xs = np.nonzero(sil)
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    rx0, ry0, rx1, ry1 = body["ref"]["bbox"]
    rneck = body["ref"]["neck_y"]
    neck = detect_neck(sil)
    ky_head = (neck - y0) / max(1, rneck - ry0)
    ky_body = (y1 - neck) / max(1, ry1 - rneck)
    kx = (x1 - x0) / max(1, rx1 - rx0)

    def fx(x):
        return round(x0 + (x - rx0) * kx, 2)

    def fy(y):
        return round(y0 + (y - ry0) * ky_head if y <= rneck else neck + (y - rneck) * ky_body, 2)

    out = copy.deepcopy(body)
    for p in out["parts"]:
        p["poly"] = [[fx(x), fy(y)] for x, y in p["poly"]]
        p["pivot"] = [fx(p["pivot"][0]), fy(p["pivot"][1])]
    out["fit"] = {"bbox": [x0, y0, x1, y1], "neck_y": neck}
    return out
