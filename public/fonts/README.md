# Fonts

Subset WOFF2 files used by the game. Each file holds only the characters in
`i18n/zh.json` and the top-level `data/*.json` files, plus Basic Latin and common
CJK punctuation (see `tools/subset-fonts.mjs`). All three are under the SIL Open
Font License 1.1; the full license text and copyright notices are in
`LICENSE-OFL.txt`.

| Font | File | npm package (version) | Upstream |
| --- | --- | --- | --- |
| 思源黑体 Noto Sans SC Black (weight 900), title font `HC Title` | `NotoSansSC-Black.woff2` | `@expo-google-fonts/noto-sans-sc` 0.4.4 (file `900Black/NotoSansSC_900Black.ttf`, OFL 1.1) | github.com/notofonts/noto-cjk |
| 缝合像素字体 Fusion Pixel Font, 12px proportional, zh_hans | `FusionPixel-12px-Proportional-zh_hans.woff2` | `@vp-tw/cjk-web-fonts-fusion-pixel-font` 0.0.1 (font 2026.08.11) | github.com/TakWolf/fusion-pixel-font |
| 霞鹜文楷 LXGW WenKai Regular | `LXGWWenKai-Regular.woff2` | `lxgw-wenkai-subset` 1.235.2 (font v1.235) | github.com/lxgw/LxgwWenKai |

Notes:
- Fusion Pixel is split into Unicode-range WOFF2 files upstream. Those were merged
  into one OTF before subsetting, with no glyph changes.
- Regenerate with `npm run fonts` from the source TTF/OTF files in `fonts-src/`
  (gitignored; not committed). Only Noto Sans SC is in `fonts-src/` today; the
  other two woff2 files were subset earlier and are kept as they are.
- The character set comes only from `i18n/zh.json` and top-level `data/*.json`.
  Text in `data/story/` is not read, so any story-only character outside that set
  will fall back to the system font. Re-run the subset after adding story text.
- Noto Sans SC's copyright notice and OFL 1.1 text are in `LICENSE-NotoSansSC.txt`.
