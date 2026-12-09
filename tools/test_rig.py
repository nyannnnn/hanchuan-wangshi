"""Self-test for tools/rig. Run: npm run test:tools"""
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
from tools.rig import DATA  # noqa: E402
from tools.rig.build import anim_layout, build_frames, check_locked, load_anims, sheet_image  # noqa: E402
from tools.rig.cut import assign_owners, cut, drop_stray  # noqa: E402
from tools.rig.template import fit_body, load_body, silhouette  # noqa: E402
from tools.rig.variants import load_variants  # noqa: E402
import pack_sprites  # noqa: E402

STILL = np.array(Image.open(DATA / "stills" / "unit_daShou_a.png").convert("RGBA"))
RIG = json.loads((DATA / "units" / "unit_daShou_a.json").read_text(encoding="utf8"))
ANIMS = load_anims()


class RigTests(unittest.TestCase):
    def test_masks_cover_silhouette_without_loss_or_overlap(self):
        clean, _ = drop_stray(STILL)
        parts = cut(clean, RIG)
        sil = silhouette(clean)
        owned = np.zeros(sil.shape, dtype=int)
        for p in parts.values():
            owned += p["owned"].astype(int)
        self.assertTrue((owned[sil] == 1).all(), "every silhouette pixel belongs to exactly one part")
        self.assertTrue((owned[~sil] == 0).all())
        self.assertTrue((assign_owners(clean, RIG) >= 0)[sil].all())

    def test_rest_pose_reproduces_the_still(self):
        clean, _ = drop_stray(STILL)
        frames, _ = build_frames(RIG, STILL, ANIMS)
        np.testing.assert_array_equal(frames[0], clean)  # idle 0 is the untouched still

    def test_every_template_covers_a_synthetic_figure(self):
        for name in ("standard", "heavy", "boss"):
            body = load_body(name)
            w, h = body["size"]
            rgba = np.zeros((h, w, 4), dtype=np.uint8)
            rgba[2:h - 1, 4:w - 4] = [46, 34, 47, 255]
            rgba[2:h // 4, 4:w - 4] = [200, 100, 80, 255]
            rgba[2:h - 1, 4:w - 4, 3] = 255
            rig = fit_body(body, rgba)
            owner = assign_owners(rgba, rig)
            self.assertTrue((owner[rgba[..., 3] > 0] >= 0).all(), name)
            self.assertEqual(len(build_frames(rig, rgba, ANIMS)[0]), sum(c for _, _, c in anim_layout(ANIMS)), name)

    def test_frames_are_palette_locked_and_opaque_or_clear(self):
        frames, _ = build_frames(RIG, STILL, ANIMS)
        for i, f in enumerate(frames):
            self.assertEqual(check_locked(f), [], f"frame {i}")
            self.assertEqual(f.shape[:2], (64, 48))
            self.assertTrue(f[..., 3].any(), f"frame {i} is empty")

    def test_frame_counts_match_style_section_5(self):
        counts = {n: len(v) for n, v in ANIMS["anims"].items()}
        self.assertEqual({k: counts[k] for k in ("idle", "walk", "attack", "hit", "ko")},
                         {"idle": 4, "walk": 6, "attack": 4, "hit": 2, "ko": 4})
        self.assertIn(counts["skill"], (4, 5, 6))
        for name, fps in ANIMS["fps"].items():
            self.assertTrue(10 <= fps <= 12, name)
        for name in ("attack", "skill"):
            frames = ANIMS["anims"][name]
            self.assertTrue(any(f.get("smear") for f in frames), f"{name} has a smear frame")
            self.assertTrue(any(f.get("hit") for f in frames), f"{name} has a hit frame")
            self.assertFalse(frames[0].get("smear"), "frame 0 is the wind-up")

    def test_deterministic(self):
        a, _ = build_frames(RIG, STILL, ANIMS)
        b, _ = build_frames(RIG, STILL, ANIMS)
        self.assertTrue(all((x == y).all() for x, y in zip(a, b)))

    def test_variants_stay_in_palette_and_change_colours(self):
        base, _ = build_frames(RIG, STILL, ANIMS)
        for name, v in load_variants().items():
            if not v.get("palette") and not v.get("swap"):
                continue
            frames, _ = build_frames(RIG, STILL, ANIMS, v)
            for i, f in enumerate(frames):
                self.assertEqual(check_locked(f), [], f"{name} frame {i}")
            self.assertFalse(all((x == y).all() for x, y in zip(base, frames)), f"{name} changes something")

    def test_boss_uses_the_same_animation_data(self):
        body = load_body("boss")
        self.assertEqual(body["size"], [64, 80])
        w, h = body["size"]
        rgba = np.zeros((h, w, 4), dtype=np.uint8)
        rgba[3:h - 1, 6:w - 6] = [0x62, 0x55, 0x65, 255]
        frames, _ = build_frames(fit_body(body, rgba), rgba, ANIMS)
        self.assertEqual(frames[0].shape[:2], (80, 64))
        for f in frames:
            self.assertEqual(check_locked(f), [])

    def test_pack_writes_sheet_atlas_and_manifest(self):
        frames, _ = build_frames(RIG, STILL, ANIMS)
        tmp = Path(tempfile.mkdtemp())
        try:
            (tmp / "manifest.json").write_text(json.dumps({"version": 1, "assets": []}), encoding="utf8")
            entry = {"id": "unit_t_a", "type": "unit", "path": "units/unit_t_a.png", "width": 48, "height": 64,
                     "promptKey": "x"}
            layout = anim_layout(ANIMS)
            png = pack_sprites.pack_entry(tmp, entry, [Image.fromarray(f, "RGBA") for f in frames],
                                          {n: list(range(s, s + c)) for n, s, c in layout})
            self.assertEqual(Image.open(png).size, (48 * len(frames), 64))
            atlas = json.loads(png.with_suffix(".json").read_text(encoding="utf8"))
            self.assertEqual(len(atlas["frames"]), len(frames))
            self.assertEqual(len(atlas["animations"]["walk"]), 6)
            m = json.loads((tmp / "manifest.json").read_text(encoding="utf8"))
            self.assertEqual(m["assets"][0]["frames"], len(frames))
        finally:
            shutil.rmtree(tmp)

    def test_shipped_sheet_matches_a_fresh_build(self):
        frames, _ = build_frames(RIG, STILL, ANIMS)
        shipped = Image.open(ROOT / "assets" / "units" / "unit_daShou_a.png").convert("RGBA")
        self.assertTrue((np.array(shipped) == np.array(sheet_image(frames))).all(), "run npm run rig to refresh the sheet")


if __name__ == "__main__":
    unittest.main()
