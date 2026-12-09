"""Resurrect 64 palette (Lospec) and nearest-color snapping in CIELAB."""
import numpy as np

RESURRECT64_HEX = """
2e222f 3e3546 625565 966c6c ab947a 694f62 7f708a 9babb2 c7dcd0 ffffff
6e2727 b33831 ea4f36 f57d4a ae2334 e83b3b fb6b1d f79617 f9c22b 7a3045
9e4539 cd683d e6904e fbb954 4c3e24 676633 a2a947 d5e04b fbff86 165a4c
239063 1ebc73 91db69 cddf6c 313638 374e4a 547e64 92a984 b2ba90 0b5e65
0b8a8f 0eaf9b 30e1b9 8ff8e2 323353 484a77 4d65b4 4d9be6 8fd3ff 45293f
6b3e75 905ea9 a884f3 eaaded 753c54 a24b6f cf657f ed8099 831c5d c32454
f04f78 f68181 fca790 fdcbb0
""".split()

PALETTE = np.array([[int(h[i:i + 2], 16) for i in (0, 2, 4)] for h in RESURRECT64_HEX], dtype=np.uint8)
assert PALETTE.shape == (64, 3)


def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    """(N,3) uint8 -> (N,3) float Lab (D65)."""
    c = rgb.astype(np.float64) / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[:, 1] - 16, 500 * (f[:, 0] - f[:, 1]), 200 * (f[:, 1] - f[:, 2])], axis=1)


_PAL_LAB = rgb_to_lab(PALETTE)


def snap_indices(rgb: np.ndarray) -> np.ndarray:
    """(H,W,3) uint8 -> (H,W) palette indices (nearest in Lab)."""
    h, w, _ = rgb.shape
    flat = rgb.reshape(-1, 3)
    uniq, inv = np.unique(flat, axis=0, return_inverse=True)
    lab = rgb_to_lab(uniq)
    d = ((lab[:, None, :] - _PAL_LAB[None, :, :]) ** 2).sum(axis=2)
    return d.argmin(axis=1)[inv.reshape(-1)].reshape(h, w)


def snap(rgb: np.ndarray) -> np.ndarray:
    return PALETTE[snap_indices(rgb)]
