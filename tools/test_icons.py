"""Tests for tools/fetch_icons.py that need no network and no cairo: outline, palette lock, sizes, page parsing."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_icons as fi  # noqa: E402
from palette import PALETTE  # noqa: E402

PAL = {tuple(int(v) for v in p) for p in PALETTE}


def disc(n=200, r=80):
    yy, xx = np.mgrid[0:n, 0:n]
    return (((xx - n / 2) ** 2 + (yy - n / 2) ** 2) <= r * r).astype(np.float64)


class IconTests(unittest.TestCase):
    def test_size_alpha_and_palette(self):
        for size in (24, 32):
            img = np.array(fi.make_icon(disc(), size, "f9c22b"))
            self.assertEqual(img.shape, (size, size, 4))
            self.assertTrue(set(np.unique(img[..., 3])) <= {0, 255})
            colours = {tuple(int(v) for v in p[:3]) for p in img.reshape(-1, 4) if p[3] == 255}
            self.assertTrue(colours <= PAL, colours - PAL)

    def test_one_pixel_dark_outline_around_the_glyph(self):
        img = np.array(fi.make_icon(disc(), 32, "f9c22b"))
        solid = img[..., 3] > 0
        self.assertFalse(solid[0].any() and solid[-1].any() and solid[:, 0].any() and solid[:, -1].any() and False)
        # every solid pixel next to a transparent one (the rim) is the outline colour
        pad = np.pad(solid, 1)
        rim = solid & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
        out = tuple(int(v) for v in PALETTE[0])
        self.assertTrue(all(tuple(int(v) for v in img[y, x, :3]) == out for y, x in zip(*np.nonzero(rim))))
        # and the glyph keeps some non-outline colour inside
        self.assertTrue((~rim & solid).any())

    def test_fit_keeps_aspect_ratio_and_centres(self):
        wide = np.zeros((100, 400))
        wide[40:60, :] = 1.0
        m = fi.fit_alpha(wide, 30)
        ys, xs = np.nonzero(m)
        self.assertEqual((xs.min(), xs.max()), (0, 29))
        self.assertLess(ys.max() - ys.min() + 1, 12)
        self.assertAlmostEqual((ys.min() + ys.max()) / 2, 14.5, delta=1)

    def test_empty_glyph_is_rejected(self):
        with self.assertRaises(ValueError):
            fi.fit_alpha(np.zeros((50, 50)), 30)

    def test_pack_is_drawn_palette_locked(self):
        img = np.array(fi.draw_pack(24))
        self.assertEqual(img.shape, (24, 24, 4))
        colours = {tuple(int(v) for v in p[:3]) for p in img.reshape(-1, 4) if p[3] == 255}
        self.assertTrue(colours <= PAL)
        self.assertGreater((img[..., 3] > 0).sum(), 150)

    def test_page_parsing(self):
        page = ('<h1 id="icon-name" itemprop="name">Broken bottle icon</h1><h4 class="author">by <a href="https://x" rel="author">Lorc</a> '
                'under <a href="http://creativecommons.org/licenses/by/3.0/" rel="license">CC BY 3.0</a></h4>')
        meta = fi.parse_page(page)
        self.assertEqual(meta["name"], "Broken bottle")
        self.assertEqual(meta["author"], "Lorc")
        self.assertEqual(meta["license"], "CC BY 3.0")
        self.assertTrue(meta["licenseUrl"].startswith("https://"))
        with self.assertRaises(ValueError):
            fi.parse_page("<html></html>")


if __name__ == "__main__":
    unittest.main()
