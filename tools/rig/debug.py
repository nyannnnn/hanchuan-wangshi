"""Debug images: mask overlay on the still (nudge the JSON by hand) and a 4x contact sheet of every frame."""
import numpy as np
from PIL import Image, ImageDraw

from .template import poly_mask

COLORS = [(255, 80, 80), (80, 255, 80), (80, 160, 255), (255, 255, 80), (255, 80, 255), (80, 255, 255),
          (255, 160, 60), (170, 120, 255), (120, 255, 160), (255, 120, 170)]


def overlay(rgba: np.ndarray, rig: dict, k: int = 10) -> Image.Image:
    """Still enlarged k times with every part's polygon outline, pivot and name drawn on top."""
    h, w = rgba.shape[:2]
    base = Image.new("RGBA", (w * k, h * k), (38, 38, 52, 255))
    still = Image.fromarray(rgba, "RGBA").resize((w * k, h * k), Image.NEAREST)
    base.paste(still, (0, 0), still)
    d = ImageDraw.Draw(base)
    for i, p in enumerate(rig["parts"]):
        col = COLORS[i % len(COLORS)]
        pts = [(x * k, y * k) for x, y in p["poly"]]
        if len({tuple(q) for q in p["poly"]}) >= 3:
            d.line(pts + [pts[0]], fill=col, width=2)
            cx = sum(x for x, _ in pts) / len(pts)
            cy = sum(y for _, y in pts) / len(pts)
            d.text((cx - 14, cy - 5), p["id"].replace("_", " "), fill=col)
        px, py = p["pivot"][0] * k, p["pivot"][1] * k
        d.ellipse([px - 4, py - 4, px + 4, py + 4], outline=col, width=2)
    return base


def contact_sheet(frames, layout, scale: int = 4, cols_max: int = 6) -> Image.Image:
    """Rows = animations, every frame at `scale`x on a dark checker-free background, labelled."""
    h, w = frames[0].shape[:2]
    label_h = 14
    pad = 4
    cols = max(c for _, _, c in layout)
    cols = min(cols, cols_max)
    cell_w, cell_h = w * scale + pad, h * scale + label_h + pad
    W, H = cell_w * cols + pad, cell_h * len(layout) + pad
    sheet = Image.new("RGBA", (W, H), (30, 30, 44, 255))
    d = ImageDraw.Draw(sheet)
    for row, (name, start, count) in enumerate(layout):
        for i in range(count):
            x, y = pad + i * cell_w, pad + row * cell_h
            d.rectangle([x, y + label_h, x + w * scale - 1, y + label_h + h * scale - 1], fill=(52, 52, 72, 255))
            fr = Image.fromarray(frames[start + i], "RGBA").resize((w * scale, h * scale), Image.NEAREST)
            sheet.paste(fr, (x, y + label_h), fr)
            d.text((x + 2, y + 1), f"{name} {i}", fill=(255, 220, 120, 255))
    return sheet
