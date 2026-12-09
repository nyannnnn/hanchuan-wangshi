# Fonts

Subset WOFF2 files used by the game. `npm run fonts` (run automatically before `npm run build` and
`npm run dev`) writes them from the OFL font packages in `node_modules/`, so nothing needs to be
downloaded or kept in a separate folder.

The character set (`tools/subset-fonts.mjs`) is:
- Basic Latin, Latin-1 (¥ × ·), General Punctuation, CJK punctuation and fullwidth forms;
- every string in `i18n/zh.json`;
- every string in `data/**/*.json`, including `data/story/` (read for its characters only);
- every CJK character in `src/` and `index.html` (scene and UI string literals).

The total must stay under 1 MB; the script fails otherwise.

| Font | Output | npm package (devDependency, version) | Upstream |
| --- | --- | --- | --- |
| 思源黑体 Noto Sans SC Black (weight 900), title font `HC Title` | `NotoSansSC-Black.woff2` | `@expo-google-fonts/noto-sans-sc` 0.4.4 (`900Black/NotoSansSC_900Black.ttf`) | github.com/notofonts/noto-cjk |
| 缝合像素字体 Fusion Pixel Font 12px proportional, zh_hans, pixel font `HC Pixel` | `fusion/*.woff2` (one file per Unicode block, only blocks in use) + `src/ui/fonts-pixel.css` (generated) | `@vp-tw/cjk-web-fonts-fusion-pixel-font` 0.0.1 | github.com/TakWolf/fusion-pixel-font |
| 霞鹜文楷 LXGW WenKai Regular, text font `HC Text` | `LXGWWenKai-Regular.woff2` | `lxgw-wenkai-subset` 1.235.2 (`woff2/lxgwwenkai-regular.original.v1.235.2.woff2`) | github.com/lxgw/LxgwWenKai |

Notes:
- Subsetting uses `subset-font` (pure JavaScript and WASM; no Python or pip). Works the same on a laptop and in GitHub Actions.
- Fusion Pixel ships split by Unicode block. Each block with a used character is subset on its own and
  declared in `src/ui/fonts-pixel.css` with a `unicode-range`, so the browser picks the right file per character.
- Licences: `LICENSE-OFL.txt` and `LICENSE-NotoSansSC.txt` are kept here. All three fonts are under SIL OFL 1.1.
