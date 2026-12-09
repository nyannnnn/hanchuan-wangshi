#!/usr/bin/env python3
"""Turn a high-resolution AI image into clean, palette-locked pixel art.

Steps: remove background -> detect the fake-pixel grid -> collapse each grid cell to one pixel ->
snap to Resurrect 64 -> trim -> fit to the target size with nearest/mode sampling -> save RGBA PNG.

Examples:
  python3 tools/pixelize.py raw/brawler.png --size 48x64 -o out/unit_daShou_a_f0.png
  python3 tools/pixelize.py raw/street.png --size 360x640 --fit cover --no-bg-removal -o assets/backgrounds/bg_story_s07.png
  python3 tools/pixelize.py raw/brawler.png --id unit_daShou_a   # size and output path come from assets/manifest.json
                                                                 # (single-frame entries only; use pack_sprites.py for strips)
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from palette import PALETTE, snap_indices  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


# --------------------------------------------------------------------------- background

def remove_background(rgba: np.ndarray, key=None, tol=40.0) -> np.ndarray:
    """Make the background transparent. Uses existing transparency if the image has any;
    otherwise flood-fills from the border over pixels close to the key color (default: median of the corners)."""
    out = rgba.copy()
    if (out[..., 3] < 250).mean() > 0.01:  # already has real transparency
        out[..., 3] = np.where(out[..., 3] >= 128, 255, 0)
        return out
    rgb = out[..., :3].astype(np.float64)
    if key is None:
        corners = np.array([rgb[0, 0], rgb[0, -1], rgb[-1, 0], rgb[-1, -1]])
        key = np.median(corners, axis=0)
    close = np.sqrt(((rgb - np.asarray(key, dtype=np.float64)) ** 2).sum(axis=2)) <= tol
    reach = np.zeros_like(close)
    reach[0, :] = close[0, :]
    reach[-1, :] = close[-1, :]
    reach[:, 0] = close[:, 0]
    reach[:, -1] = close[:, -1]
    while True:  # propagate inward through connected key-colored pixels
        grown = reach.copy()
        grown[1:, :] |= reach[:-1, :]
        grown[:-1, :] |= reach[1:, :]
        grown[:, 1:] |= reach[:, :-1]
        grown[:, :-1] |= reach[:, 1:]
        grown &= close
        if (grown == reach).all():
            break
        reach = grown
    out[reach, 3] = 0
    out[~reach, 3] = 255
    return out


# --------------------------------------------------------------------------- grid detection

def _axis_period(edge: np.ndarray, max_period: int, min_frac=0.8):
    """Find the fake-pixel period along one axis. `edge[i]` is the color change from pixel i to i+3.

    Real cell borders carry most of the edge energy, so a period p fits when >= min_frac of the energy sits on
    one phase (+-1 px; each blurred border is first collapsed to its centroid). Divisors of the true period fit too, multiples don't (edges at
    the odd borders fall off their grid), so the largest tight-fitting p is the cell size. Returns (p, offset) or None."""
    n = len(edge)
    # collapse each cluster of strong columns (a blurred border) to one point at its centroid
    strong = edge >= 0.15 * edge.max() if edge.max() > 0 else edge > 0
    idx = np.nonzero(strong)[0]
    if len(idx) == 0:
        return None
    groups = np.split(idx, np.nonzero(np.diff(idx) > 2)[0] + 1)
    pos = np.array([np.average(g, weights=edge[g]) + 2 for g in groups])  # border position, pixel coordinates
    edge = np.array([edge[g].sum() for g in groups])
    total = edge.sum()
    if len(pos) < 4:  # too few borders to tell a grid from an accident
        return None

    def phase_of(p):  # circular mean of the border phase = grid offset (float)
        ang = 2 * np.pi * (pos % p) / p
        return (np.arctan2((edge * np.sin(ang)).sum(), (edge * np.cos(ang)).sum()) % (2 * np.pi)) * p / (2 * np.pi)

    fitting = []
    for p in range(4, max_period + 1):
        if n < p * 6:
            break
        ph = phase_of(p)
        dist = np.abs(((pos - ph + p / 2) % p) - p / 2)  # px from each border to the nearest grid line
        tol = max(1.0, 0.1 * p) if p >= 8 else 0.0
        on = dist <= tol
        if edge[on].sum() / total >= min_frac and on.mean() >= min_frac:
            fitting.append((p, (edge * dist).sum() / total, ph))
    if not fitting:
        return None
    # a wrong period near a multiple of the true one fits loosely: keep only those about as tight as the best
    rmin = min(f[1] for f in fitting)
    p, _, ph = max((f for f in fitting if f[1] <= rmin + 0.5), key=lambda f: f[0])
    return p, int(round(ph)) % p


def detect_grid(rgb: np.ndarray, mask=None, max_period=48):
    """Returns (cell_w, cell_h, off_x, off_y) of the fake-pixel grid, or None if the image has no clear grid."""
    f = rgb.astype(np.float64)
    m = mask if mask is not None else np.ones(f.shape[:2], dtype=bool)

    def profile(axis):
        # 3 px baseline so blurred borders register fully; weak differences (noise, soft shading) are dropped
        g = np.abs(np.take(f, range(3, f.shape[axis]), axis=axis) - np.take(f, range(0, f.shape[axis] - 3), axis=axis))
        g = g.sum(axis=2)
        ok = np.take(m, range(3, m.shape[axis]), axis=axis) & np.take(m, range(0, m.shape[axis] - 3), axis=axis)
        g = np.where(ok & (g >= 30), g, 0)
        return g.sum(axis=1 - axis)

    col, row = profile(1), profile(0)
    px, py = _axis_period(col, max_period), _axis_period(row, max_period)
    if not px or not py:
        return None
    return px[0], py[0], px[1], py[1]


def collapse_grid(rgba: np.ndarray, grid) -> np.ndarray:
    """One pixel per grid cell, sampled as the per-channel median of the cell's central area."""
    cw, ch, ox, oy = grid
    h, w = rgba.shape[:2]
    nx, ny = (w - ox) // cw, (h - oy) // ch
    out = np.zeros((ny, nx, 4), dtype=np.uint8)
    mx, my = max(0, cw // 4), max(0, ch // 4)
    for j in range(ny):
        y0 = oy + j * ch
        for i in range(nx):
            x0 = ox + i * cw
            cell = rgba[y0 + my:y0 + ch - my, x0 + mx:x0 + cw - mx].reshape(-1, 4)
            out[j, i, :3] = np.median(cell[:, :3], axis=0)
            out[j, i, 3] = 255 if (cell[:, 3] >= 128).mean() >= 0.5 else 0
    return out


# --------------------------------------------------------------------------- resizing / palette

def quantize(rgba: np.ndarray) -> np.ndarray:
    """Snap opaque pixels to Resurrect 64 and force alpha to 0/255."""
    out = np.zeros_like(rgba)
    opaque = rgba[..., 3] >= 128
    if opaque.any():
        idx = snap_indices(np.ascontiguousarray(rgba[..., :3]))
        out[..., :3] = PALETTE[idx]
    out[..., 3] = np.where(opaque, 255, 0)
    out[~opaque, :3] = 0
    return out


def trim(rgba: np.ndarray) -> np.ndarray:
    ys, xs = np.nonzero(rgba[..., 3])
    if len(ys) == 0:
        return rgba
    return rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def resize_mode(rgba: np.ndarray, tw: int, th: int) -> np.ndarray:
    """Resize palette-locked pixel art without inventing colors: each output pixel takes the most common
    color (transparent counts as a color) in its source block; upscaling is plain nearest-neighbor."""
    h, w = rgba.shape[:2]
    if (w, h) == (tw, th):
        return rgba.copy()
    pal = np.concatenate([PALETTE, np.zeros((1, 3), dtype=np.uint8)])  # index 64 = transparent
    lut = {tuple(c): i for i, c in enumerate(PALETTE)}
    idx = np.full((h, w), 64, dtype=np.int32)
    op = rgba[..., 3] > 0
    ys, xs = np.nonzero(op)
    idx[ys, xs] = [lut.get(tuple(rgba[y, x, :3]), 0) for y, x in zip(ys, xs)]
    xe = np.linspace(0, w, tw + 1)
    ye = np.linspace(0, h, th + 1)
    out = np.zeros((th, tw, 4), dtype=np.uint8)
    for j in range(th):
        y0, y1 = int(ye[j]), max(int(ye[j]) + 1, int(np.ceil(ye[j + 1])))
        for i in range(tw):
            x0, x1 = int(xe[i]), max(int(xe[i]) + 1, int(np.ceil(xe[i + 1])))
            block = idx[y0:y1, x0:x1].ravel()
            counts = np.bincount(block, minlength=65)
            # transparent only wins when it is the clear majority, so thin outlines survive
            k = 64 if (counts[64] > 0.5 * block.size or not counts[:64].any()) else int(counts[:64].argmax())
            if k < 64:
                out[j, i, :3] = pal[k]
                out[j, i, 3] = 255
    return out


def resize_smooth(rgba: np.ndarray, tw: int, th: int) -> np.ndarray:
    """For large images without a pixel grid (backdrops, photos): area-average down, then snap to the palette."""
    im = Image.fromarray(rgba, "RGBA")
    small = im.resize((tw, th), Image.BOX if tw < rgba.shape[1] else Image.NEAREST)
    return quantize(np.array(small))


def fit_to_canvas(rgba: np.ndarray, tw: int, th: int, fit="contain", anchor="bottom",
                  resizer=resize_mode) -> np.ndarray:
    h, w = rgba.shape[:2]
    if fit == "stretch":
        return resizer(rgba, tw, th)
    scale = max(tw / w, th / h) if fit == "cover" else min(tw / w, th / h)
    if fit == "none":
        scale = 1.0
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    scaled = resizer(rgba, nw, nh)
    canvas = np.zeros((th, tw, 4), dtype=np.uint8)
    # place (cropping around the center when larger than the canvas, e.g. fit=cover)
    sx, sy = max(0, (nw - tw) // 2), max(0, (nh - th) // 2)
    cw, chh = min(nw, tw), min(nh, th)
    dx = (tw - cw) // 2
    dy = {"bottom": th - chh, "center": (th - chh) // 2, "top": 0}[anchor]
    canvas[dy:dy + chh, dx:dx + cw] = scaled[sy:sy + chh, sx:sx + cw]
    return canvas


# --------------------------------------------------------------------------- pipeline

def pixelize(img: Image.Image, size, *, remove_bg=True, key=None, tol=40.0, grid="auto", fit="contain",
             anchor="bottom", do_trim=True, report=None) -> Image.Image:
    rgba = np.array(img.convert("RGBA"))
    if remove_bg:
        rgba = remove_background(rgba, key, tol)
    g = None
    if grid == "auto":
        g = detect_grid(rgba[..., :3], rgba[..., 3] > 0)
    elif grid != "none":
        cw = int(grid)
        g = (cw, cw, 0, 0)
    if report is not None:
        report["grid"] = g
        report["source"] = rgba.shape[1::-1]
    if g:
        rgba = collapse_grid(rgba, g)
    if g or max(rgba.shape[:2]) <= 2 * max(size):  # small enough to snap first and resize with color voting
        rgba = quantize(rgba)
        resizer = resize_mode
    else:  # big gridless image: average down first, snap afterwards
        resizer = resize_smooth
    if do_trim:
        rgba = trim(rgba)
    out = fit_to_canvas(rgba, size[0], size[1], fit, anchor, resizer)
    return Image.fromarray(out, "RGBA")


def _size(text: str):
    w, h = text.lower().split("x")
    return int(w), int(h)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input")
    ap.add_argument("-o", "--output")
    ap.add_argument("--size", type=_size, help="target WxH, for example 48x64")
    ap.add_argument("--id", help="manifest id: take size and output path from assets/manifest.json (frames must be 1)")
    ap.add_argument("--no-bg-removal", action="store_true", help="keep the background (backdrops)")
    ap.add_argument("--bg", help="background key color as #rrggbb (default: median of the 4 corners)")
    ap.add_argument("--tol", type=float, default=40.0, help="background color tolerance (RGB distance)")
    ap.add_argument("--grid", default="auto", help="'auto', 'none', or a fixed cell size in px")
    ap.add_argument("--fit", choices=["contain", "cover", "stretch", "none"], default="contain")
    ap.add_argument("--anchor", choices=["bottom", "center", "top"], default="bottom")
    ap.add_argument("--no-trim", action="store_true")
    a = ap.parse_args(argv)

    size, out = a.size, a.output
    entry = None
    if a.id:
        manifest_path = ROOT / "assets" / "manifest.json"
        manifest = json.loads(manifest_path.read_text(encoding="utf8"))
        entry = next((e for e in manifest["assets"] if e["id"] == a.id), None)
        if not entry:
            ap.error(f"id {a.id!r} not in manifest")
        if entry["frames"] != 1:
            ap.error("entry has several frames: pixelize each frame, then run tools/pack_sprites.py")
        size = size or (entry["width"], entry["height"])
        out = out or str(ROOT / "assets" / entry["path"])
        if entry["type"] == "bg_story":  # bg_battle parallax layers keep transparency
            a.no_bg_removal, a.fit = True, "cover"
        if entry["type"] in ("portrait_card", "portrait_story", "icon", "ui_frame", "vfx"):
            a.anchor = "center"
    if not size or not out:
        ap.error("need --size and -o (or --id)")

    key = tuple(int(a.bg.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)) if a.bg else None
    rep = {}
    img = pixelize(Image.open(a.input), size, remove_bg=not a.no_bg_removal, key=key, tol=a.tol, grid=a.grid,
                   fit=a.fit, anchor=a.anchor, do_trim=not a.no_trim, report=rep)
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    img.save(out)
    if entry:
        manifest_path.write_text(
            json.dumps({**manifest, "assets": [{**e, "status": "cleaned"} if e["id"] == a.id else e
                                               for e in manifest["assets"]]}, ensure_ascii=False, indent=2) + "\n",
            encoding="utf8")
    print(f"{a.input} {rep['source']} grid={rep['grid']} -> {out} {size[0]}x{size[1]}"
          + (" (manifest: cleaned)" if entry else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
