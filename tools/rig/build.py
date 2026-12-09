"""Still -> rig -> frames -> sprite sheet + atlas. The same input always gives the same output."""
import json
from pathlib import Path

import numpy as np
from PIL import Image

from . import DATA, ROOT
from .cut import cut, drop_stray
from .render import outline_color, render_pose
from .template import fit_body, load_body
from .variants import apply_variant, load_variants
from palette import PALETTE  # noqa: E402

PALETTE_SET = {tuple(int(v) for v in c) for c in PALETTE}


def load_anims() -> dict:
    return json.loads((DATA / "anims.json").read_text(encoding="utf8"))


def anim_layout(anims: dict):
    """-> [(name, first_frame, count)] in sheet order."""
    out, i = [], 0
    for name in anims["order"]:
        n = len(anims["anims"][name])
        out.append((name, i, n))
        i += n
    return out


def prepare_still(path: Path, size, grid="auto") -> np.ndarray:
    """Open a still; if it is not already the frame size, pixelize it (background removal, grid, palette snap)."""
    import pixelize
    img = Image.open(path)
    if img.size != tuple(size):
        img = pixelize.pixelize(img, tuple(size))
    return np.array(img.convert("RGBA"))


def rig_path(unit_id: str) -> Path:
    return DATA / "units" / f"{unit_id}.json"


def get_rig(unit_id: str, body_name: str, rgba: np.ndarray, refit=False) -> dict:
    """Load the unit's hand-editable rig file, or fit the body template to the still and write it."""
    path = rig_path(unit_id)
    if path.exists() and not refit:
        return json.loads(path.read_text(encoding="utf8"))
    rig = fit_body(load_body(body_name), rgba)
    rig["body"] = body_name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rig, indent=1) + "\n", encoding="utf8")
    return rig


def build_frames(rig: dict, rgba: np.ndarray, anims: dict, variant: dict | None = None):
    """-> (frames list of (h,w,4) arrays in sheet order, parts)"""
    rgba, _ = drop_stray(rgba)
    parts = cut(rgba, rig)
    if variant:
        parts = apply_variant(parts, variant, rig)
    colors = {"outline": outline_color(rgba)}
    frames = []
    for name, _, _ in anim_layout(anims):
        for pose in anims["anims"][name]:
            frames.append(render_pose(rig, parts, pose, colors))
    return frames, parts


def sheet_image(frames) -> Image.Image:
    h, w = frames[0].shape[:2]
    sheet = Image.new("RGBA", (w * len(frames), h), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        sheet.paste(Image.fromarray(f, "RGBA"), (i * w, 0))
    return sheet


def check_locked(frame: np.ndarray) -> list[str]:
    """Problems that would break the pixel rules: semi-transparent pixels or colours outside Resurrect 64."""
    bad = []
    a = frame[..., 3]
    if ((a != 0) & (a != 255)).any():
        bad.append("semi-transparent pixels")
    op = frame[a > 0][:, :3]
    if len(op):
        off = {tuple(int(v) for v in c) for c in np.unique(op, axis=0)} - PALETTE_SET
        if off:
            bad.append(f"{len(off)} colours outside the palette")
    return bad


def atlas_meta(anims: dict) -> dict:
    layout = anim_layout(anims)
    return {"rig": {"anims": {n: {"start": s, "count": c, "fps": anims["fps"][n], "loop": anims["loop"][n],
                                  "hit": next((i for i, f in enumerate(anims["anims"][n]) if f.get("hit")), None)}
                             for n, s, c in layout}}}
