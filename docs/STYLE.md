# STYLE.md — Art bible for 《寒川往事》

The target look: **cinematic pixel art**. True low-resolution pixel sprites in dark, wet, snowy northeast Chinese streets in 1998–2001, lit by neon, sodium street lamps and fire barrels, with modern lighting, particles and color grading layered on top in the engine.

Approved style-lock references (job IDs and notes in `docs/style-lock/README.md`): the street brawler sprite, the snowy alley backdrop, the 烧烤摊 building, the steel pipe icon and the mock battle screen. Every new asset is generated with these attached as references and must look like it belongs next to them.

## 1. Mood by era
| Era | Mood | Key light | Signature details |
| --- | --- | --- | --- |
| 1 街头 | Grimy, cold, poor | Sodium amber lamps, fire barrels | Snow slush, frozen laundry, closed factory gates, steam from grills |
| 2 江湖 | Neon nightlife, money starting to flow | Magenta/red neon, KTV signs | Wet streets reflecting signs, cigarette smoke, gold chains |
| 3 公司 | Construction dust and power | Cold floodlights, warm hotel interiors | Cranes, rebar, suits, black sedans, rain |

## 2. Pixel rules (non-negotiable)
- Virtual resolution 360×640. Integer scaling only, nearest-neighbor, no sub-pixel movement (round positions).
- Palette: **Resurrect 64** (Lospec). Every final asset is snapped to it by `tools/pixelize.py`. No extra colors; mood comes from in-engine grading and light.
- Outlines: 1 px dark outline on characters, props and icons (darkest palette blues/purples, never pure black on lit edges).
- Shading: flat clusters + limited dithering. No soft gradients, no blur, no anti-aliased edges inside sprites.
- Light direction: key light comes from the scene's main light source; default is warm amber from upper-left with cool teal shadows on the right.

## 3. Sizes
| Asset | Size (px) | Notes |
| --- | --- | --- |
| Battle unit | 48×64 | Faces right; enemies are mirrored |
| Boss | 64×80 | 2 phases may swap palette/props |
| Card portrait | 96×96 | Head and shoulders, dark background |
| Story portrait | 160×200 | Half-body, 3 expressions for main cast |
| Story backdrop | 360×640 | No characters in backdrops |
| Battle backdrop | 720×330 | 3 parallax layers: far, mid, near |
| Hub building | 96×112 | 4 visual stages per business |
| Icon | 16×16, 32×32 | Bold outline, readable at 1× |

S4 (`tools/pixelize.py`) tests units at both 48×64 and 32×48 on the style-lock brawler before locking; 48×64 is the default.

## 4. Characters
- Proportions: realistic-ish, about 6 heads tall; no chibi.
- Clothing is period-correct for northeast China 1998–2001: army-green padded coats, puffer jackets, knit beanies, ushanka hats, track pants with stripes, leather jackets, later cheap-then-expensive suits.
- Faces readable at 96×96: strong brows and eyes, 1–2 px highlights.
- Silhouettes must be distinguishable by role at a glance: 胖子 broad and heavy, 打手 compact and aggressive, 快刀 lean with a forward lean, 参谋 slight with glasses or a cigarette, 会计 neat with a bag or abacus.
- Weapons: fists, steel pipes, wooden bats, bricks, the occasional knife. Guns only as rare 绝技 (ultimate) and legendary signature weapons; normal attacks stay melee/thrown.

## 5. Animation
- Units are cut-out rigs built by `tools/rig` from one generated still per body: shared part layout, shared timing, so every unit moves the same way. Lighting is never baked into frames beyond the base still's key light.
- Frame counts: idle 4, walk 6, attack 4, hit 2, KO 4, skill 4–6. 10–12 fps playback.
- Anticipation on attacks (1 wind-up frame), smear frame on swings.
- Breath steam puffs in cold scenes (particle, not baked in).

## 6. Lighting and post (in engine, not baked)
- Additive light sprites for every source: neon signs, lamps, headlights, fire barrels, grills.
- Per-scene color grade (AdjustmentFilter / ColorMatrix): default teal shadows + amber highlights; snow scenes colder; boss fights shift red.
- Bloom only on light sprites (low strength). Soft vignette everywhere.
- Weather: snow or rain particles in most outdoor scenes, with 2 depth layers.

## 7. UI
- Panels look like worn shop signboards, paper notices and metal plates, with thin pixel borders (nine-slice). No generic rounded mobile cards, no glassmorphism.
- Colors: near-black blue background (#1a1a2e range from the palette), paper off-white for text panels, amber for primary actions, red for danger/heat, teal for info.
- Fonts (all OFL, subset to used characters): 思源黑体 Noto Sans SC Black (titles, cut-ins; `HC Title`) · 缝合像素字体 Fusion Pixel at 2× (labels, numbers, buttons; `HC Pixel`) · 霞鹜文楷 LXGW WenKai (dialogue and long text; `HC Text`). 站酷高端黑 was dropped: its license is not OFL.
- Body text ≥ 15 px, tap targets ≥ 44×44 pt, safe-area insets respected.

## 8. Generation prompts (Higgsfield)
Always attach the style-lock references. Base prompt fragment to start every asset prompt:

> TRUE PIXEL ART, 16-bit era game style, visible square pixels, flat color clusters, hard stair-stepped edges, no painterly shading, no smooth gradients, no photorealism, limited 64-color palette, 1-pixel dark outline, cinematic night lighting with warm amber key light and cool teal shadows, 1998 northeast China.

Add the subject, then: sprites/buildings/icons "isolated on a plain flat solid magenta background"; backdrops "empty scene, no characters, no readable text". Expect fake pixels; `tools/pixelize.py` fixes grid and palette.

## 9. Audio direction
- Music: gritty synth and drums with northeast and Chinese folk accents (erhu, suona), cassette-tape texture. Loops cleanly. ~9 tracks.
- SFX: punchy and physical (pipes ring, bricks crack, snow crunches). Normalize loudness. MP3/M4A.
- Every UI action has a sound; dialogue uses soft typewriter blips per character.

## 10. Reject an asset if
- It has soft/blurry edges after cleanup, or colors outside the palette.
- Its light direction fights the scene.
- It's illegible at phone size (check in `?debug=assets`).
- It looks like a different game next to the style-lock references.
