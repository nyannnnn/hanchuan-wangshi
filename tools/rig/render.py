"""Pose a cut rig: forward kinematics with integer offsets and 5-degree rotations, nearest-neighbour sampling only."""
import math

import numpy as np

from palette import PALETTE

SNAP_DEG = 5
GHOST = [tuple(int(v) for v in PALETTE[i]) for i in (7, 8)]  # 9babb2, c7dcd0: smear colours, both in Resurrect 64
OUTLINE_FALLBACK = tuple(int(v) for v in PALETTE[0])


def _mat(dx=0.0, dy=0.0, deg=0.0, pivot=(0.0, 0.0)):
    a = math.radians(round(deg / SNAP_DEG) * SNAP_DEG)
    c, s = math.cos(a), math.sin(a)
    px, py = pivot
    return np.array([[c, -s, px - c * px + s * py + dx], [s, c, py - s * px - c * py + dy], [0, 0, 1]])


def part_matrices(rig: dict, pose: dict) -> dict:
    """Rest-frame -> posed-frame 3x3 matrix per part id. Child = parent_matrix @ local."""
    bx, by = pose.get("body", [0, 0])
    out = {}
    by_id = {p["id"]: p for p in rig["parts"]}

    def get(pid):
        if pid in out:
            return out[pid]
        p = by_id[pid]
        t = pose.get("parts", {}).get(pid, [0, 0, 0])
        dx, dy, deg = (list(t) + [0, 0, 0])[:3]
        local = _mat(dx, dy, deg, p["pivot"])
        m = local if not p.get("parent") else get(p["parent"]) @ local
        out[pid] = m
        return m

    for p in rig["parts"]:
        get(p["id"])
    shift = _mat(bx, by)
    return {k: shift @ v for k, v in out.items()}


def warp(arr: np.ndarray, m: np.ndarray, out_shape) -> np.ndarray:
    """Nearest-neighbour resample of `arr` (h,w[,c]) through matrix `m`. Whole-pixel matrices copy exactly."""
    h, w = out_shape
    inv = np.linalg.inv(m)
    ys, xs = np.mgrid[0:h, 0:w]
    pts = np.stack([xs + 0.5, ys + 0.5, np.ones_like(xs)], axis=-1) @ inv.T
    sx = np.floor(pts[..., 0] + 1e-6).astype(int)
    sy = np.floor(pts[..., 1] + 1e-6).astype(int)
    ok = (sx >= 0) & (sx < arr.shape[1]) & (sy >= 0) & (sy < arr.shape[0])
    out = np.zeros((h, w) + arr.shape[2:], dtype=arr.dtype)
    out[ok] = arr[sy[ok], sx[ok]]
    return out


def render_pose(rig: dict, parts: dict, pose: dict, outline_colors: dict | None = None) -> np.ndarray:
    """Compose one frame -> (h, w, 4) uint8. Two passes: fill pixels first, then every part's own pixels, so at rest
    the result equals the still exactly and fill only shows where a part has moved away."""
    w, h = rig["size"]
    mats = part_matrices(rig, pose)
    shape = (h, w)
    canvas = np.zeros((h, w, 4), dtype=np.uint8)
    fillmark = np.zeros((h, w), dtype=bool)
    order = [p["id"] for p in rig["parts"]]
    warped = {}
    for pid in order:
        img = parts[pid]["rgba"]
        if not img[..., 3].any():
            continue
        warped[pid] = (warp(img, mats[pid], shape), warp(parts[pid]["fill"], mats[pid], shape))
    for pid in order:  # pass 1: fills (only where nothing else drew yet)
        if pid in warped:
            rgba, fill = warped[pid]
            m = fill & (rgba[..., 3] > 0)
            canvas[m] = rgba[m]
            fillmark |= m
    smear = pose.get("smear")
    if smear:  # no weapon pixels (unarmed still): smear the forearm instead
        sp = [x for x in smear["parts"] if x in warped] or ["arm_front_lower"]
        smear = {**smear, "parts": sp}
    ghost_at = min((order.index(s) for s in smear["parts"] if s in warped), default=None) if smear else None
    for i, pid in enumerate(order):  # pass 2: owned pixels, back to front
        if smear and ghost_at is not None and i == ghost_at:
            _ghosts(canvas, fillmark, rig, parts, pose, smear, shape)
        if pid in warped:
            rgba, fill = warped[pid]
            m = (rgba[..., 3] > 0) & ~fill
            canvas[m] = rgba[m]
            fillmark[m] = False
    _outline_fills(canvas, fillmark, outline_colors)
    return canvas


def _ghosts(canvas, fillmark, rig, parts, pose, smear, shape):
    sx, sy = smear["shift"]
    for k in range(smear.get("n", 2), 0, -1):
        moved = {**pose, "body": [pose.get("body", [0, 0])[0] + sx * k // smear.get("n", 2), pose.get("body", [0, 0])[1] + sy * k // smear.get("n", 2)]}
        mats = part_matrices(rig, moved)
        col = GHOST[(k - 1) % len(GHOST)]
        for pid in smear["parts"]:
            img = parts[pid]["rgba"]
            if not img[..., 3].any():
                continue
            a = warp(img[..., 3], mats[pid], shape) > 0
            canvas[a] = (*col, 255)
            fillmark[a] = False


def _outline_fills(canvas, fillmark, colors):
    """Fill pixels on the outer edge of the figure become the dark outline colour, so revealed edges keep a 1 px outline."""
    if not fillmark.any():
        return
    a = canvas[..., 3] > 0
    pad = np.pad(~a, 1, constant_values=True)
    edge = a & (pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:])
    m = edge & fillmark
    col = (colors or {}).get("outline", OUTLINE_FALLBACK)
    canvas[m] = (*col, 255)


def outline_color(rgba: np.ndarray):
    """Most common colour among the still's silhouette-edge pixels = its outline colour."""
    a = rgba[..., 3] > 0
    pad = np.pad(~a, 1, constant_values=True)
    edge = a & (pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:])
    cols, counts = np.unique(rgba[edge][:, :3], axis=0, return_counts=True)
    # darkest of the 3 most common edge colours
    top = cols[np.argsort(-counts)[:3]]
    return tuple(int(v) for v in top[np.argmin(top.sum(axis=1))])
