#!/usr/bin/env python3
"""Free-asset icon pipeline: game-icons.net SVG -> palette-locked pixel icon + manifest entry + credits entry.

For every entry of tools/icons.json (id, slug "<author>/<name>", color, size 24|32):
  1. download the SVG (white glyph on black) and the icon page (author + licence) from game-icons.net, cached in tmp/icon-cache/
  2. rasterize with cairosvg (pip install cairosvg; needs the system cairo library) at 512 px
  3. trim, fit and downsample to (size - 2) px, hard-edge the alpha (no anti-aliasing)
  4. colour it from the recipe colour with 3 diagonal tone bands and a little ordered dithering (STYLE.md: flat clusters)
  5. add a 1 px dark outline (palette 2e222f), so the icon is exactly size x size
  6. snap every pixel to Resurrect 64 through tools/pixelize.py (the same quantizer the art uses)
  7. write assets/icons/<id>.png, upsert the entry in assets/manifest.json with "source" = svg URL + author + licence,
     and upsert data/credits.json (CC BY needs attribution; the Settings 鸣谢 screen shows it)

The 好烟 cigarette pack ("pack" in the recipe) is drawn in code instead: game-icons.net has no pack icon.

Usage:
  python3 tools/fetch_icons.py                       # everything in tools/icons.json
  python3 tools/fetch_icons.py --only icon_gear_bat,icon_goal_fight
  python3 tools/fetch_icons.py --cache-only          # no network: use tmp/icon-cache (fails for icons not cached)
  python3 tools/fetch_icons.py --sheet tmp/icons.png # also write a contact sheet (4x, dark background)
"""
import argparse
import html
import json
import re
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pixelize import pixelize  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "tmp" / "icon-cache"
OUTLINE = (0x2e, 0x22, 0x2f)  # Resurrect 64 darkest purple
BASE = "https://game-icons.net"
SVG_URL = BASE + "/icons/ffffff/000000/1x1/{slug}.svg"
PAGE_URL = BASE + "/1x1/{slug}.html"
BAYER2 = np.array([[0, 2], [3, 1]]) / 4.0


# --------------------------------------------------------------------------- download

def fetch(url: str, cache_only: bool = False) -> bytes:
    path = CACHE / re.sub(r"[^A-Za-z0-9._-]+", "_", url.replace(BASE, ""))
    if path.exists():
        return path.read_bytes()
    if cache_only:
        raise SystemExit(f"not cached and --cache-only given: {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "icon-pipeline"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return data


def parse_page(page: str) -> dict:
    """Title, author and licence from a game-icons.net icon page."""
    title = re.search(r'id="icon-name"[^>]*>([^<]*?)\s*icon<', page)
    author = re.search(r'rel="author">([^<]*)<', page)
    lic = re.search(r'<a href="([^"]*)" rel="license">([^<]*)<', page)
    if not (title and author and lic):
        raise ValueError("icon page layout changed: cannot read author/licence")
    return {"name": html.unescape(title.group(1)).strip(), "author": html.unescape(author.group(1)).strip(),
            "license": html.unescape(lic.group(2)).strip(), "licenseUrl": lic.group(1).replace("http://", "https://")}


# --------------------------------------------------------------------------- image processing

def rasterize(svg: bytes, px: int = 512) -> np.ndarray:
    """SVG (white glyph on black) -> float alpha 0..1, px x px."""
    import cairosvg  # imported here so the module loads (and its pure functions test) without cairo
    import io
    png = cairosvg.svg2png(bytestring=svg, output_width=px, output_height=px)
    gray = Image.open(io.BytesIO(png)).convert("L")
    return np.asarray(gray, dtype=np.float64) / 255.0


def fit_alpha(alpha: np.ndarray, inner: int, threshold: float = 0.42) -> np.ndarray:
    """Trim to the glyph, fit it into inner x inner keeping the aspect ratio, downsample and hard-edge it -> bool mask."""
    ys, xs = np.nonzero(alpha > 0.08)
    if len(ys) == 0:
        raise ValueError("empty glyph")
    crop = alpha[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    h, w = crop.shape
    s = inner / max(h, w)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    small = np.asarray(Image.fromarray((crop * 255).astype(np.uint8), "L").resize((nw, nh), Image.LANCZOS), dtype=np.float64) / 255.0
    mask = np.zeros((inner, inner), dtype=bool)
    oy, ox = (inner - nh) // 2, (inner - nw) // 2
    mask[oy:oy + nh, ox:ox + nw] = small >= threshold
    return mask


def _mix(rgb, target, k):
    return tuple(int(round(c + (t - c) * k)) for c, t in zip(rgb, target))


def shade(mask: np.ndarray, color: str) -> np.ndarray:
    """RGBA of the glyph: light top-left, base, dark bottom-right, with a 2x2 ordered dither at the band edges."""
    base = tuple(int(color[i:i + 2], 16) for i in (0, 2, 4))
    light, dark = _mix(base, (255, 255, 255), 0.38), _mix(base, (30, 20, 50), 0.42)
    h, w = mask.shape
    yy, xx = np.mgrid[0:h, 0:w]
    t = (xx + yy) / max(1, (h + w - 2)) + (BAYER2[yy % 2, xx % 2] - 0.5) * 0.16
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.where((t < 0.34)[..., None], light, np.where((t < 0.7)[..., None], base, dark))
    out[..., 3] = np.where(mask, 255, 0)
    return out


def add_outline(rgba: np.ndarray) -> np.ndarray:
    """Pad by 1 px on every side and fill the 4-neighbourhood of the glyph with the dark outline colour."""
    h, w = rgba.shape[:2]
    out = np.zeros((h + 2, w + 2, 4), dtype=np.uint8)
    out[1:-1, 1:-1] = rgba
    solid = out[..., 3] > 0
    grown = solid.copy()
    grown[1:, :] |= solid[:-1, :]
    grown[:-1, :] |= solid[1:, :]
    grown[:, 1:] |= solid[:, :-1]
    grown[:, :-1] |= solid[:, 1:]
    edge = grown & ~solid
    out[edge] = (*OUTLINE, 255)
    return out


def make_icon(alpha: np.ndarray, size: int, color: str) -> Image.Image:
    """Glyph alpha -> size x size palette-locked icon with a 1 px outline."""
    inner = size - 2
    glyph = add_outline(shade(fit_alpha(alpha, inner), color))  # (inner + 2) == size
    return pixelize(Image.fromarray(glyph, "RGBA"), (size, size), remove_bg=False, grid="none", fit="none",
                    anchor="center", do_trim=False)


def draw_pack(size: int = 24) -> Image.Image:
    """An original pixel cigarette pack (red box, white lid, two cigarettes), for the 好烟 currency."""
    s = size
    c = np.zeros((s, s, 4), dtype=np.uint8)

    def rect(x0, y0, x1, y1, col):
        c[y0:y1, x0:x1] = (*col, 255)

    red, red_d, white, white_d, gold, orange = (0xea, 0x4f, 0x36), (0xae, 0x23, 0x34), (0xc7, 0xdc, 0xd0), (0x9b, 0xab, 0xb2), (0xf9, 0xc2, 0x2b), (0xf7, 0x96, 0x17)
    u = s / 24
    p = lambda v: int(round(v * u))
    for x in (5, 9, 13):                           # three cigarettes poking out of the lid
        rect(p(x), p(2), p(x + 2), p(8), white)
        rect(p(x), p(2), p(x + 2), p(3), orange)
    rect(p(3), p(7), p(18), p(11), white)          # lid
    rect(p(3), p(10), p(18), p(11), white_d)
    rect(p(3), p(11), p(18), p(23), red)           # body
    rect(p(3), p(15), p(18), p(19), gold)          # label band
    rect(p(3), p(18), p(18), p(19), (0xcd, 0x68, 0x3d))
    rect(p(8), p(16), p(13), p(17), red_d)         # a little mark on the band
    rect(p(18), p(9), p(21), p(23), red_d)         # side face
    rect(p(18), p(9), p(21), p(11), white_d)
    return pixelize(Image.fromarray(add_outline(c[1:s - 1, 1:s - 1]), "RGBA"), (s, s), remove_bg=False, grid="none",
                    fit="none", anchor="center", do_trim=False)


# --------------------------------------------------------------------------- manifest + credits

def upsert_manifest(entries: list) -> None:
    path = ROOT / "assets" / "manifest.json"
    m = json.loads(path.read_text(encoding="utf8"))
    by_id = {a["id"]: i for i, a in enumerate(m["assets"])}
    for e in entries:
        if e["id"] in by_id:
            m["assets"][by_id[e["id"]]] = e
        else:
            m["assets"].append(e)
    path.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


def upsert_credits(items: list) -> None:
    path = ROOT / "data" / "credits.json"
    c = json.loads(path.read_text(encoding="utf8")) if path.exists() else {
        "_note": "Third-party assets. fetch_icons.py writes the game-icons.net entries; add other assets by hand. Shown in Settings > 鸣谢 (src/ui/credits.ts).",
        "assets": []}
    by_src = {a["source"]: i for i, a in enumerate(c["assets"])}
    for it in items:
        if it["source"] in by_src:
            c["assets"][by_src[it["source"]]] = it
        else:
            c["assets"].append(it)
    path.write_text(json.dumps(c, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


def contact_sheet(images: list, out: Path, scale: int = 4, cols: int = 8) -> None:
    if not images:
        return
    cell = max(max(i.size) for i in images) * scale + 8
    rows = (len(images) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cell, rows * cell), (0x1a, 0x1a, 0x2e, 255))
    for n, im in enumerate(images):
        big = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
        sheet.alpha_composite(big, ((n % cols) * cell + 4, (n // cols) * cell + 4))
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)


# --------------------------------------------------------------------------- main

def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--recipe", default=str(ROOT / "tools" / "icons.json"))
    ap.add_argument("--only", help="comma-separated icon ids")
    ap.add_argument("--cache-only", action="store_true", help="never touch the network")
    ap.add_argument("--no-manifest", action="store_true", help="write PNGs only")
    ap.add_argument("--sheet", help="write a contact sheet PNG")
    a = ap.parse_args(argv)

    recipe = json.loads(Path(a.recipe).read_text(encoding="utf8"))
    only = set(a.only.split(",")) if a.only else None
    manifest_entries, credit_items, images = [], [], []

    pack = recipe.get("pack")
    if pack and (not only or pack["id"] in only):
        img = draw_pack(pack["size"])
        out = ROOT / "assets" / "icons" / f"{pack['id']}.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        img.save(out)
        images.append(img)
        manifest_entries.append({"id": pack["id"], "type": "icon", "path": f"icons/{pack['id']}.png", "width": pack["size"],
                                 "height": pack["size"], "frames": 1, "status": "cleaned", "promptKey": "icon_smoke",
                                 "source": "original pixel art drawn by tools/fetch_icons.py (no third-party asset)"})
        print(f"{pack['id']}: drawn")

    for ic in recipe["icons"]:
        if only and ic["id"] not in only:
            continue
        svg_url, page_url = SVG_URL.format(slug=ic["slug"]), PAGE_URL.format(slug=ic["slug"])
        meta = parse_page(fetch(page_url, a.cache_only).decode("utf8"))
        img = make_icon(rasterize(fetch(svg_url, a.cache_only)), ic["size"], ic["color"])
        out = ROOT / "assets" / "icons" / f"{ic['id']}.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        img.save(out)
        images.append(img)
        manifest_entries.append({
            "id": ic["id"], "type": "icon", "path": f"icons/{ic['id']}.png", "width": ic["size"], "height": ic["size"], "frames": 1,
            "status": "cleaned", "promptKey": ic["id"],
            "source": f"{svg_url} | {meta['author']} | {meta['license']}"})
        credit_items.append({"name": meta["name"], "author": meta["author"], "license": meta["license"], "licenseUrl": meta["licenseUrl"],
                             "source": page_url, "use": ic["use"], "assets": [ic["id"]],
                             "changes": "recoloured, downscaled to pixel art, outlined, palette-snapped"})
        print(f"{ic['id']}: {meta['name']} by {meta['author']} ({meta['license']}) -> {out.relative_to(ROOT)}")

    if manifest_entries and not a.no_manifest:
        upsert_manifest(manifest_entries)
        upsert_credits(credit_items)
    if a.sheet:
        contact_sheet(images, Path(a.sheet))
    return 0


if __name__ == "__main__":
    sys.exit(main())
