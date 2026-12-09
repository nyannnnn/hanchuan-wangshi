"""Split a still into part images and fill the holes parts leave behind."""
import numpy as np

from .template import label_components, main_component, poly_mask, silhouette


def drop_stray(rgba: np.ndarray, min_keep: int = 14):
    """Remove detached specks (smoke puffs, rim-light crumbs) that are small and far from the main figure.
    Returns (rgba, number of pixels removed)."""
    sil = silhouette(rgba)
    main = main_component(sil)
    labels, n = label_components(sil)
    out = rgba.copy()
    removed = 0
    for i in range(1, n + 1):
        comp = labels == i
        if comp.sum() < min_keep and not (comp & main).any():
            out[comp] = 0
            removed += int(comp.sum())
    return out, removed


def assign_owners(rgba: np.ndarray, rig: dict) -> np.ndarray:
    """(h, w) int array: index into rig['parts'] of the part owning each pixel, -1 where transparent.
    Front-most polygon wins; a pixel in no polygon goes to the nearest part, so no pixel is ever lost."""
    h, w = rgba.shape[:2]
    sil = silhouette(rgba)
    masks = [poly_mask(p["poly"], (w, h)) for p in rig["parts"]]
    owner = np.full((h, w), -1, dtype=np.int32)
    for i in range(len(masks) - 1, -1, -1):  # front to back
        take = masks[i] & sil & (owner < 0)
        owner[take] = i
    loose = np.argwhere(sil & (owner < 0))
    if len(loose):
        pts = [np.argwhere(m) if m.any() else np.zeros((0, 2)) for m in masks]
        for y, x in loose:
            best, bi = 1e18, -1
            for i, p in enumerate(pts):
                if len(p):
                    d = ((p - (y, x)) ** 2).sum(axis=1).min()
                    if d < best or (d == best and i > bi):  # ties go to the front part
                        best, bi = d, i
            owner[y, x] = bi
    return owner


def cut(rgba: np.ndarray, rig: dict) -> dict:
    """-> {part_id: {'rgba': (h,w,4), 'fill': (h,w) bool}}.
    'rgba' holds the part's own pixels plus fill pixels (flagged in 'fill') that sit inside the part's polygon where
    other parts used to cover it; fill colours are copied from the nearest interior pixel of the part."""
    h, w = rgba.shape[:2]
    sil = silhouette(rgba)
    owner = assign_owners(rgba, rig)
    parts = {}
    for i, p in enumerate(rig["parts"]):
        own = owner == i
        img = np.zeros_like(rgba)
        img[own] = rgba[own]
        fill = np.zeros((h, w), dtype=bool)
        region = poly_mask(p["poly"], (w, h)) & sil & ~own
        if own.any() and region.any():
            edge = own.copy()
            nb = np.pad(~own | ~sil, 1, constant_values=True)  # neighbours that are empty or belong to other parts
            seam = own & (nb[:-2, 1:-1] | nb[2:, 1:-1] | nb[1:-1, :-2] | nb[1:-1, 2:])
            src = own & ~seam
            if not src.any():
                src = edge
            sp = np.argwhere(src)
            for y, x in np.argwhere(region):
                d = ((sp - (y, x)) ** 2).sum(axis=1)
                sy, sx = sp[int(d.argmin())]
                img[y, x] = rgba[sy, sx]
                fill[y, x] = True
        parts[p["id"]] = {"rgba": img, "fill": fill, "owned": own}
    return parts
