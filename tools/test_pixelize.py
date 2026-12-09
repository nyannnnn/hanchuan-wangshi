"""Self-test for pixelize.py and pack_sprites.py. Run: npm run test:tools  (needs Pillow and numpy)."""
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pack_sprites  # noqa: E402
import pixelize  # noqa: E402
from palette import PALETTE  # noqa: E402

PAL = {tuple(int(v) for v in c) for c in PALETTE}
MAGENTA = (255, 0, 255)


def make_sprite(w=12, h=16, seed=0):
    """A small palette-colored sprite with transparent surroundings."""
    rng = np.random.default_rng(seed)
    a = np.zeros((h, w, 4), dtype=np.uint8)
    a[3:h - 1, 2:w - 2] = [*PALETTE[3], 255]            # outline color
    a[4:h - 2, 3:w - 3] = [*PALETTE[40], 255]           # body
    a[5:8, 4:w - 4] = [*PALETTE[19], 255]               # a stripe
    a[1:4, 4:w - 4] = [*PALETTE[rng.integers(10, 20)], 255]  # head
    return a


def fake_ai_image(sprite, cell=16, noise=6, seed=1):
    """Simulate a Higgsfield output: blocky, softly blurred pixel art on a magenta background plus noise."""
    h, w = sprite.shape[:2]
    pad = 2
    canvas = np.zeros((h + 2 * pad, w + 2 * pad, 4), dtype=np.uint8)
    canvas[pad:pad + h, pad:pad + w] = sprite
    rgb = np.where(canvas[..., 3:4] > 0, canvas[..., :3], np.array(MAGENTA, dtype=np.uint8))
    big = Image.fromarray(rgb.astype(np.uint8)).resize(
        (canvas.shape[1] * cell, canvas.shape[0] * cell), Image.NEAREST).filter(ImageFilter.GaussianBlur(cell / 10))
    arr = np.array(big).astype(np.int16)
    arr += np.random.default_rng(seed).integers(-noise, noise + 1, arr.shape)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)), (w, h)


class PixelizeTest(unittest.TestCase):
    def test_palette_has_64_unique_colors(self):
        self.assertEqual(len(PAL), 64)

    def test_recovers_clean_sprite_from_fake_pixels(self):
        sprite = make_sprite()
        img, (w, h) = fake_ai_image(sprite)
        rep = {}
        out = np.array(pixelize.pixelize(img, (w, h), fit="none", report=rep))
        self.assertEqual(rep["grid"][:2], (16, 16))
        a, b = pixelize.trim(out), pixelize.trim(sprite)  # placement on the canvas may differ, content must not
        self.assertEqual(a.shape, b.shape)
        self.assertTrue((a == b).all(), "pixelized result differs from the original sprite")

    def test_output_is_palette_locked_with_binary_alpha_at_target_size(self):
        img, _ = fake_ai_image(make_sprite())
        out = np.array(pixelize.pixelize(img, (48, 64)))
        self.assertEqual(out.shape, (64, 48, 4))
        self.assertTrue(set(np.unique(out[..., 3])) <= {0, 255})
        colors = {tuple(int(v) for v in c[:3]) for c in out[out[..., 3] == 255]}
        self.assertTrue(colors <= PAL)
        self.assertEqual(out[0, 0, 3], 0)  # background is transparent
        self.assertEqual(out[-1, :, 3].max(), 255)  # bottom-anchored: feet touch the bottom row

    def test_background_removal_keeps_interior_key_colored_pixels(self):
        a = np.full((40, 40, 3), MAGENTA, dtype=np.uint8)
        a[5:35, 5:35] = PALETTE[30]
        a[18:22, 18:22] = MAGENTA  # enclosed hole is part of the sprite, not background
        out = pixelize.remove_background(np.dstack([a, np.full((40, 40), 255, np.uint8)]))
        self.assertEqual(out[0, 0, 3], 0)
        self.assertEqual(out[20, 20, 3], 255)

    def test_photo_without_grid_still_snaps_to_palette(self):
        rng = np.random.default_rng(3)
        img = Image.fromarray(rng.integers(0, 256, (90, 160, 3), dtype=np.uint8))
        out = np.array(pixelize.pixelize(img, (80, 45), remove_bg=False, fit="stretch", grid="none"))
        colors = {tuple(int(v) for v in c[:3]) for c in out.reshape(-1, 4)}
        self.assertTrue(colors <= PAL)


class PackTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, True)
        manifest = {"version": 1, "assets": [
            {"id": "unit_t_a", "type": "unit", "path": "units/unit_t_a.png", "width": 12, "height": 16,
             "frames": 3, "status": "placeholder", "promptKey": "x"}]}
        (self.tmp / "manifest.json").write_text(json.dumps(manifest))
        self.frames = []
        for i in range(3):
            p = self.tmp / f"f{i}.png"
            Image.fromarray(make_sprite(seed=i)).save(p)
            self.frames.append(str(p))

    def test_packs_strip_atlas_and_updates_manifest(self):
        argv = ["--id", "unit_t_a", "--assets", str(self.tmp), "--anim", "idle=0-1", "--anim", "hit=2", *self.frames]
        self.assertEqual(pack_sprites.main(argv), 0)
        sheet = Image.open(self.tmp / "units/unit_t_a.png")
        self.assertEqual(sheet.size, (36, 16))
        atlas = json.loads((self.tmp / "units/unit_t_a.json").read_text())
        self.assertEqual(atlas["frames"]["unit_t_a_2"]["frame"], {"x": 24, "y": 0, "w": 12, "h": 16})
        self.assertEqual(atlas["animations"], {"idle": ["unit_t_a_0", "unit_t_a_1"], "hit": ["unit_t_a_2"]})
        self.assertEqual(json.loads((self.tmp / "manifest.json").read_text())["assets"][0]["status"], "final")

    def test_rejects_off_palette_and_wrong_size_frames(self):
        bad = np.array(Image.open(self.frames[0]))
        bad[5, 5] = [1, 2, 3, 255]
        Image.fromarray(bad).save(self.frames[0])
        with self.assertRaises(SystemExit):
            pack_sprites.main(["--id", "unit_t_a", "--assets", str(self.tmp), *self.frames])
        Image.new("RGBA", (10, 10)).save(self.frames[0])
        with self.assertRaises(SystemExit):
            pack_sprites.main(["--id", "unit_t_a", "--assets", str(self.tmp), *self.frames])


if __name__ == "__main__":
    unittest.main()
