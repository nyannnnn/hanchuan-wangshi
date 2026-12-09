"""Hand-drawn pixel art for the last four placeholder assets (S11). Every colour is a Resurrect 64 entry.

    python3 tools/draw_placeholders.py            # writes the four PNGs under assets/

Drawn in code (no paid tools): a steel pipe icon, the 丁们 role icon, a four-frame spark VFX strip and a worn
signboard panel frame (nine-slice friendly: 16 px corners, flat 16 px middle).
"""
from pathlib import Path

from PIL import Image

from tools.palette import RESURRECT64_HEX

ROOT = Path(__file__).resolve().parent.parent / "assets"
P = {h: tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,) for h in RESURRECT64_HEX}
CLEAR = (0, 0, 0, 0)

# palette picks
OUT = P["2e222f"]      # darkest outline
OUT2 = P["323353"]     # blue-dark outline
STEEL_D = P["625565"]
STEEL = P["7f708a"]
STEEL_L = P["9babb2"]
STEEL_H = P["c7dcd0"]
WHITE = P["ffffff"]
RUST = P["9e4539"]
RUST_L = P["cd683d"]
AMBER = P["f9c22b"]
AMBER_L = P["fbff86"]
AMBER_D = P["f79617"]
RED = P["b33831"]
WOOD_D = P["4c3e24"]
WOOD = P["694f62"]
PAPER = P["c7dcd0"]
TEAL = P["0b8a8f"]


def canvas(w: int, h: int) -> Image.Image:
    return Image.new("RGBA", (w, h), CLEAR)


def rect(im: Image.Image, x: int, y: int, w: int, h: int, c) -> None:
    for yy in range(y, y + h):
        for xx in range(x, x + w):
            if 0 <= xx < im.width and 0 <= yy < im.height:
                im.putpixel((xx, yy), c)


def pipe() -> Image.Image:
    """32x32 steel pipe lying diagonally, with a dented end and rust spots."""
    im = canvas(32, 32)
    for i in range(26):
        x, y = 3 + i, 26 - i
        rect(im, x, y, 3, 3, STEEL)
        rect(im, x, y, 1, 3, STEEL_L)
        rect(im, x, y, 3, 1, STEEL_L)
        rect(im, x + 2, y, 1, 3, STEEL_D)
        rect(im, x, y + 2, 3, 1, STEEL_D)
    # highlights along the top edge
    for i in range(2, 24, 3):
        im.putpixel((3 + i, 25 - i), STEEL_H)
    # outline: any transparent pixel touching a body pixel
    body = {(x, y) for y in range(32) for x in range(32) if im.getpixel((x, y))[3]}
    for x, y in body:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (x + dx, y + dy)
            if n not in body and 0 <= n[0] < 32 and 0 <= n[1] < 32:
                im.putpixel(n, OUT2)
    # a grip wrap on the lower-left end (red tape) and a flat cap at the top-right
    for i in range(0, 6):
        x, y = 3 + i, 26 - i
        rect(im, x, y, 3, 3, RED if i % 2 == 0 else RUST)
    for x, y in [(26, 4), (27, 3), (24, 6)]:
        im.putpixel((x, y), RUST_L)
    return im


def role_icon() -> Image.Image:
    """16x16 丁们 (front-line bruiser): a broad head-and-shoulders with a flat cap on a dark badge."""
    im = canvas(16, 16)
    rect(im, 0, 0, 16, 16, OUT)
    rect(im, 1, 1, 14, 14, P["6e2727"])
    # shoulders
    rect(im, 2, 11, 12, 4, P["4c3e24"])
    rect(im, 2, 11, 12, 1, P["676633"])
    # neck + head
    rect(im, 6, 9, 4, 3, P["ab947a"])
    rect(im, 5, 4, 6, 6, P["cd683d"])
    rect(im, 5, 4, 6, 1, P["fbb954"])
    # cap
    rect(im, 4, 2, 8, 3, P["3e3546"])
    rect(im, 4, 4, 9, 1, OUT)
    # eyes and brow
    im.putpixel((6, 6), OUT)
    im.putpixel((9, 6), OUT)
    rect(im, 6, 5, 2, 1, OUT)
    rect(im, 9, 5, 2, 1, OUT)
    # mouth
    rect(im, 7, 8, 2, 1, P["9e4539"])
    # inner badge frame
    for k in range(1, 15):
        for pos in ((k, 1), (k, 14), (1, k), (14, k)):
            if im.getpixel(pos) == P["6e2727"]:
                im.putpixel(pos, AMBER_D)
    return im


def spark_strip() -> Image.Image:
    """64x16, four 16x16 frames: a four-point spark that pops, peaks, breaks into dots and fades."""
    im = canvas(64, 16)

    def cross(ox: int, arm: int, core, edge) -> None:
        cx = ox + 8
        cy = 8
        for k in range(-arm, arm + 1):
            c = core if abs(k) <= arm // 2 else edge
            im.putpixel((cx + k, cy), c)
            im.putpixel((cx, cy + k), c)
        rect(im, cx - 1, cy - 1, 2, 2, WHITE)

    cross(0, 3, AMBER_L, AMBER)
    cross(16, 6, AMBER_L, AMBER_D)
    # frame 3: smaller core, diagonal sparks
    cross(32, 4, AMBER, AMBER_D)
    for dx, dy in ((-4, -4), (4, -4), (-4, 4), (4, 4)):
        im.putpixel((32 + 8 + dx, 8 + dy), AMBER_L)
    # frame 4: scattered fading dots
    for dx, dy, c in ((-6, -2, AMBER_D), (5, -5, AMBER), (-3, 6, RUST_L), (7, 3, AMBER_D), (0, -7, RUST_L), (-7, 4, RED)):
        im.putpixel((48 + 8 + dx, 8 + dy), c)
    return im


def panel_frame() -> Image.Image:
    """48x48 worn signboard: dark outline, wood border with nails, paper-grey middle (16 px corners, flat middle)."""
    im = canvas(48, 48)
    rect(im, 0, 0, 48, 48, OUT)
    rect(im, 1, 1, 46, 46, WOOD_D)
    rect(im, 3, 3, 42, 42, P["3e3546"])
    rect(im, 4, 4, 40, 40, P["484a77"])
    # inner highlight line (top/left) and shadow line (bottom/right)
    rect(im, 4, 4, 40, 1, P["4d65b4"])
    rect(im, 4, 4, 1, 40, P["4d65b4"])
    rect(im, 4, 43, 40, 1, OUT2)
    rect(im, 43, 4, 1, 40, OUT2)
    # wood grain on the border
    for x in range(2, 46, 5):
        im.putpixel((x, 1), WOOD)
        im.putpixel((x + 2, 46), WOOD)
    for y in range(2, 46, 6):
        im.putpixel((1, y), WOOD)
        im.putpixel((46, y + 1), WOOD)
    # corner nails
    for cx, cy in ((6, 6), (41, 6), (6, 41), (41, 41)):
        rect(im, cx - 1, cy - 1, 3, 3, STEEL_L)
        im.putpixel((cx - 1, cy - 1), STEEL_H)
        im.putpixel((cx + 1, cy + 1), STEEL_D)
    return im


def main() -> None:
    out = {
        "icons/icon_weapon_t1_pipe.png": pipe(),
        "icons/icon_role_dingMen.png": role_icon(),
        "vfx/vfx_spark_a.png": spark_strip(),
        "ui/ui_frame_panel_a.png": panel_frame(),
    }
    for rel, im in out.items():
        path = ROOT / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        im.save(path)
        print("wrote", path.relative_to(ROOT.parent), im.size)


if __name__ == "__main__":
    main()
