# Fonts

Subset WOFF2 files used by the game. Each file holds only the characters in
`i18n/zh.json` and the top-level `data/*.json` files, plus Basic Latin and common
CJK punctuation (see `tools/subset-fonts.mjs`). All three are under the SIL Open
Font License 1.1; the full license text and copyright notices are in
`LICENSE-OFL.txt`.

| Font | File | npm package (version) | Upstream |
| --- | --- | --- | --- |
| 站酷高端黑 ZCOOL QingKe HuangYou | `ZCOOLQingKeHuangYou_400Regular.woff2` | `@expo-google-fonts/zcool-qingke-huangyou` 0.4.1 (font v1.000) | github.com/googlefonts/zcool-qingke-huangyou |
| 缝合像素字体 Fusion Pixel Font, 12px proportional, zh_hans | `FusionPixel-12px-Proportional-zh_hans.woff2` | `@vp-tw/cjk-web-fonts-fusion-pixel-font` 0.0.1 (font 2026.08.11) | github.com/TakWolf/fusion-pixel-font |
| 霞鹜文楷 LXGW WenKai Regular | `LXGWWenKai-Regular.woff2` | `lxgw-wenkai-subset` 1.235.2 (font v1.235) | github.com/lxgw/LxgwWenKai |

Notes:
- Fusion Pixel is split into Unicode-range WOFF2 files upstream. Those were merged
  into one OTF before subsetting, with no glyph changes.
- Regenerate with `npm run fonts` from the source TTF/OTF files in `fonts-src/`
  (gitignored; not committed).
