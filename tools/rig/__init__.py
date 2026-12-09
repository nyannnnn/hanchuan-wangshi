"""Cut-out rig animation for battle units (task S12). Run: npm run rig -- --id unit_daShou_a --still <png> --body standard"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
DATA = ROOT / "data" / "rig"
sys.path.insert(0, str(ROOT / "tools"))  # palette.py, pixelize.py, pack_sprites.py live there
