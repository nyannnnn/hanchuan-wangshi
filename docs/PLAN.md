# 《寒川往事》 — Idle RPG Build Plan

Source of truth (live copy): https://claude.ai/artifact/Qv4AAaH7aohxp8iWmEqM9w · exported 2026-12-09. If the two disagree, ask Max which is newer.

## Overview

《寒川往事》 is an offline, single-player idle RPG for iPhone with Chinese text. It's a realistic 江湖 story in the spirit of 伪戒's northeast novels. The player is a 退伍兵 who comes home to a declining northeast industrial city in the late 1990s and climbs from nothing to the top of its underworld.

- **Setting:** 寒川市, a fictional northeast industrial city during the 下岗潮. Snow, closing state factories, 烧烤摊, 澡堂, 台球厅. All places, people and organizations are fictional.
- **Tone:** gritty and realistic, with heroic, 爽文 payoffs at the big moments.
- **Hooks:** scheming and power struggles, fights that look and feel alive, and the rise from nothing.
- **v1 scope:** Part one only, three eras (街头 → 江湖 → 公司), ending on the 跑路 chapter as a cliffhanger. Part two (私军 → 边军 → 正规军, in a fictional border country) is a later update. There's no New Game+ in v1.
- **Pacing:** a casual player finishes v1 in 1–2 weeks of daily check-ins.
- **Platform:** PWA (GitHub Pages or Cloudflare Pages, TBD), installed with Add to Home Screen, fully offline. No accounts, ads, network calls or purchases.
- **Content line:** the player's businesses never include drugs, scam operations or trafficking. Rivals can run those, and fighting them can be story content. Violence is stylized pixel action, not gore.

### Spoiler rule

Max is building this game to play it himself. **All story content stays out of this doc and out of anything Max reads.**

- Story, characters, rivals, patrons, scenes, choices and the ending live only in the **story bible**: `docs/story/STORY_BIBLE.md` (also the project file `claude/story-bible-SPOILERS.md`).
- This doc only refers to story content by IDs, like "chapter 2 boss" or `char_07`.
- Agents must never put story details in chat replies, commit messages or summaries to Max. Write "implemented chapter 2 scenes", not what happens in them.
- Opus reviews story text instead of Max.

## Core loop

The game runs on two loops. The idle loop is simple and always running. The story loop is scripted chapters, unlocked by milestones.

**Idle loop (every session, 5–10 minutes):**

1. Open the app and collect offline earnings from businesses (a "while you were away" summary).
2. Spend money: upgrade businesses, level up 兄弟, buy gear.
3. Fight: push the next turf battle, or auto-sweep cleared turf for rewards.
4. Manage: keep heat under control, keep 兄弟 loyal, do a favor for a patron.
5. Close the app. Businesses keep earning.

**Story loop (about once a day):**

- Hitting a milestone (a turf, a 名声 tier, a boss) unlocks a story chapter: 3–8 short scenes with pixel portraits, dialogue, and sometimes one choice.
- Chapters introduce new 兄弟, rivals and patrons, and unlock new systems, so the game keeps opening up.
- Each era ends with a **boss battle** and a big chapter.

The player always has a visible next goal: the next turf, the next business tier, the next chapter.

## Systems

There are six systems: money, 名声, heat, businesses, 兄弟 and turf, with patrons added in era 2. Every system is data-driven, so content can be added without code changes.

### Resources

| Resource | What it is | Earned by | Used for |
| --- | --- | --- | --- |
| 钱 (¥) | Money | Businesses, battles, turf | Upgrades, levels, gear, recruiting, bribes |
| 名声 | Reputation, with named ranks (无名小卒 → 小有名气 → 一方大哥 → 江湖人物 → 寒川一霸) | Battles, chapters, owning turf | Unlocks: turf, recruit quality, chapters |
| 热度 (heat) | Police attention, 0–100 | Fights, expansion, some events | — (keep it low) |
| 义气 | Loyalty per 兄弟, 0–100 | Pay, using them well, story choices | High loyalty boosts stats; low risks slacking or being poached |
| 人情 | Favor balance per patron | Doing patrons' requests | Calling in patron benefits |

### Businesses

- 5 business types per era (15 in v1), each with levels 1–20, income per second and rising upgrade costs.
  - Era 1: 烧烤摊, 台球厅, 录像厅, 修车铺, 小卖部
  - Era 2: KTV, 洗浴中心, 迪厅, 货运站, 典当行
  - Era 3: 拆迁公司, 砂石场, 酒店, 运输公司, 建筑工程队
- Each business needs a turf slot and can have one 兄弟 as manager. A 会计 manager adds a large income bonus; other roles add a smaller one.
- Every 5 levels the business gets a visual upgrade on its pixel building (sign, lights, crowd).

### 兄弟

- **Story 兄弟:** named characters who join through chapters. Their identities are in the story bible as `char_xx`.
- **小弟:** generic recruits bought with ¥ and gated by 名声 rank. They have rolled stats and pixel variants.
- **Roles:**
  - 胖子: tank, front row
  - 打手: melee damage
  - 快刀: fast hits and crits
  - 参谋: buffs and debuffs in battle, bonus to patron favors
  - 会计: business income, weak in fights
- **Stats:** 武力 (attack), 体魄 (HP and defense), 身法 (speed and crit), 智谋 (skill power, business and scheme bonus).
- **Growth:** level up with ¥ to a cap of 30 in v1. A 突破 at levels 10 and 20 needs a story or boss item.
- **Gear slots:** 武器, 衣服, 饰品, each in 4 tiers (common → rare).
- **Assignments:** each 兄弟 does one job at a time: battle squad (max 5), business manager, or turf guard (lowers heat and defends against counterattacks). This is the main idle trade-off.
- **义气 effects:** at 80+ a 兄弟 gets +10% stats; below 30 they work at half output and may leave. The story uses 义气 at key moments.

### Turf map

- 寒川市 has 6 districts: 老厂区, 北站, 南市场, 河沿, 新区, 开发区. Each district has 4–6 turf nodes (a street, a venue, a market).
- Taking a node takes a battle. An owned node adds passive ¥ and 名声 and opens business slots.
- Rivals occasionally counterattack owned nodes. Guards resolve it automatically if they're strong enough; otherwise the player gets a defense battle.
- Cleared nodes can be **swept** for rewards without watching the battle.

### Heat and raids

- Heat drops slowly over time, faster with turf guards and patrons, and instantly by paying 打点 money.
- At 75+ each hour has a chance of a raid that closes one business for 2 hours.
- At 100 a crackdown closes several businesses until heat falls below 50.
- Heat is the brake on expanding too fast.

### Patrons (靠山), from era 2

- Patrons are powerful people in officialdom, the police or business. Who they are and what happens to them is in the story bible.
- Each patron has a 人情 meter. Raise it by doing their requests: timed favors such as sending 兄弟 for a few hours, paying an amount or winning a specific fight.
- **Benefits:** a heat reduction rate, discounts, unlocked contracts and businesses, and warnings before raids.
- Relying on one patron too heavily is a risk the story will use.

### Random events

Small street events (about 30 generic ones) happen while the app is open, such as trouble at a business or a 兄弟 getting into a fight. Each has 1–2 choices with small effects on ¥, heat, 义气 or 名声. They're generic, not part of the main story.

### What each era unlocks

| Era | Name | Unlocks |
| --- | --- | --- |
| 1 | 街头 | Era 1 businesses, 小弟 recruiting, districts 老厂区 and 北站, gear tier 1–2 |
| 2 | 江湖 | Era 2 businesses, patrons, heat raids, districts 南市场 and 河沿, gear tier 3, 突破 I |
| 3 | 公司 | Era 3 businesses, contracts, districts 新区 and 开发区, gear tier 4, 突破 II |

## Battle system

Battles are side-view pixel auto-battles that last 20–40 seconds. They're the showcase of the game, so most of the polish budget goes here.

### Format

- Up to 5 兄弟 on the left against up to 6 enemies on the right, set against an era-specific street backdrop (alley in the snow, market at night, construction site).
- **Formation:** 3 front slots and 2 back slots. Melee attacks hit the front row first; back-row units take less damage but only some roles act well from there (参谋, 会计).
- **Real-time action gauge:** each unit's gauge fills based on 身法; when full it attacks automatically. Units walk up, strike and step back.
- **Energy:** units gain energy when they hit or get hit. At 100 a 兄弟's portrait glows at the bottom of the screen, and **tapping it fires their 绝技**. An "auto 绝技" toggle is there for idle players.
- **Speed toggle:** 1x / 2x. A battle can be skipped after it has been won once.
- **Sweep:** cleared nodes can be auto-resolved instantly when squad power is at least 1.2× enemy power.

### Skills

Each role has 1 active skill (auto-cast on cooldown) and 1 绝技. Story 兄弟 have their own unique 绝技 (defined in the story bible).

| Role | Active skill | 绝技 |
| --- | --- | --- |
| 胖子 | 铁壁: taunt and a shield | 一夫当关: blocks all hits to allies for 3 s |
| 打手 | 连环拳: 3 hits | 板砖拍下: heavy single hit with stun |
| 快刀 | 突进: dash to the back row | 疾风连击: 6 fast hits on random enemies |
| 参谋 | 声东击西: slows enemy gauges | 运筹帷幄: all allies +30% attack for 6 s |
| 会计 | 撒钱: one enemy skips a turn | 重金悬赏: allies' crit chance +25% for 6 s |

### Enemies

Generic enemy types per era (混混, 打手, 胖子, 头目) reuse the role kits with palette swaps. **Bosses** are story characters with 2 phases: at 50% HP they power up and play a short cut-in.

### Formulas

```
damage = 武力 × m_skill × 100 / (100 + 体魄_target) × U(0.9, 1.1) × c
```

c = 1.5 on a crit, else 1. Crit chance = 5% + 0.5% × 身法 (capped at 50%). HP = 10 × 体魄 + 5 × level.

```
power = 武力 + 0.2 × HP + 2 × 身法 + 0.8 × 智谋
```

Power is shown on squad and enemy cards so the player can tell if a fight is winnable.

### Making it feel alive (VFX and juice)

- **Every hit:** white flash on the target sprite (2 frames), knockback of 4–8 px, a damage number that pops and floats, spark or dust particles, and an impact sound.
- **Heavy hits and crits:** 60–80 ms hit-stop, a small screen shake, a bigger gold number.
- **绝技:** the screen dims, a pixel portrait cut-in slides across with the skill name in a display font, speed lines, then the attack with a burst of VFX and a bass hit.
- **Finishing blow:** a slow-motion zoom on the last hit (0.6 s), then a victory pose and a rewards panel.
- **Atmosphere:** falling snow or rain particles, puddle and neon glow light sprites, a cinematic color grade per backdrop, and slight camera drift.
- **Readability:** HP bars above units, clear role icons, and enemy names in Chinese.

## Progression and pacing

v1 is tuned so a casual player (four 8-minute sessions a day) finishes in about 12 days, and a very active player can't finish in under 5. The numbers below are starting values; the simulator task tunes them.

### Pacing targets

| Milestone | Casual player | Active player (minimum) |
| --- | --- | --- |
| First turf node taken | 5 min | 3 min |
| Era 1 boss beaten | Day 3 | Day 1 |
| Era 2 boss beaten | Day 8 | Day 3 |
| Era 3 boss beaten | Day 11 | Day 4 |
| Final chapter (跑路) finished | Day 12–14 | Day 5 |

There are 15 story chapters in v1 (`ch01`–`ch15`, about 5 per era). Each chapter is gated by a milestone: a node, a 名声 rank or a boss.

### Formulas

```
business upgrade cost(L) = b × 1.5^L                      (b = base cost; growth in economy.json)
business income(L)       = r × L × (1 + 0.25 × floor(L/5)) × (1 + M)
                           (r = base income; M = 0.5 for a 会计 manager, 0.15 for other roles)
兄弟 level-up cost(L)     = 100 × e × 1.45^L               (e = era multiplier: 1, 10, 4)
gear price(tier)         = 200000 × 3^(tier-1) × e
enemy power at node k    = P0 × Π g(era of j), j = 1..k   (P0 = 100; g = 1.167, 1.05, 1.01 for eras 1, 2, 3)
turf rewards / passive   = base × 1.08^k                  (unchanged shape; independent of the enemy curve)
```

Boss power is 1.2× the last node of its era (lowered from 1.3 so S18 enemy traits never make an era boss a coin-flip; LEAD review 12). The enemy curve is steep in era 1 and nearly flat later on purpose: a squad's power is capped by levels (10 / 20 / 30 per era, behind 突破) and gear tier (2 / 3 / 4), so each boss sits just under what a fully levelled and geared squad of that era can reach, and money (levels, gear), not a sprint, is the wall. Fights also get slower as stats grow, so `battle.maxSeconds` is 150. (Tuned by H6; see LEAD.md review 7.)

### Offline progress

- Offline earnings: businesses and turf earn 100% of their rate, up to an 8-hour cap.
- Heat decays offline, and patron favor timers keep running.
- Battles never happen offline, except counterattacks on guarded nodes, which resolve automatically.
- The "while you were away" screen shows time, ¥ earned, heat change and any counterattack results.
- Elapsed time is clamped to between 0 and the cap, so changing the phone clock gains nothing.

### Number display

Show money in Chinese units: ¥12,300 → ¥1.23万, then 亿 and 万亿. v1 never needs anything bigger.

## Screens and UI

The game is portrait only, with a bottom navigation bar of 5 tabs and full-screen scenes for battles and story. All text is Chinese.

### Screen list

| Screen | What it shows |
| --- | --- |
| 标题 Title | Snow falling over a pixel skyline at night, the 《寒川往事》 logo, 开始 / 继续 |
| 创建角色 Character creation | A name field (up to 6 characters) and 4 preset looks for the 退伍兵 protagonist, swiped left and right with a sprite and portrait preview |
| 街区 Hub (tab 1) | A side-scrolling pixel street of your businesses that grows as you build; tap a building to upgrade it; a glowing chapter button when a story chapter is ready |
| 兄弟 (tab 2) | A roster grid of portraits with role, level and 义气; a detail page with stats, gear, assignment and level-up |
| 地盘 (tab 3) | A pixel city map of 6 districts with turf nodes; tap a node to see enemy power and fight or sweep |
| 江湖 (tab 4) | Patrons and their requests, active random events, 名声 rank progress, stats |
| 设置 (tab 5) | Music and SFX volume, text speed, battle auto-绝技 default, export and import save, credits |
| 战斗 Battle | Full screen: the fight on top, 兄弟 portrait bar with energy rings at the bottom, speed and auto toggles |
| 剧情 Story scene | Full screen, visual-novel style: backdrop, portraits left and right, dialogue box with typewriter text, tap to advance, auto and skip-read buttons, choice buttons, history log |
| 离线收益 Offline summary | A modal with time away, ¥ earned with a count-up, heat change, counterattack results |

### Top bar (all tabs)

¥ with income per second, the 名声 rank badge, and a heat meter that turns from grey to orange to flashing red.

### Character creation

- Name only plus 4 preset looks, all male to match the story's writing.
- Each preset has a matching sprite set and 3 portrait expressions (neutral, angry, smiling).
- The name is inserted into dialogue with a `{player}` token.

### UI style rules

- Panels look like worn signboards and paper, with thin pixel borders; no generic mobile-app cards.
- Body text at least 15 px; tap targets at least 44 × 44 pt.
- Respect the notch and home bar with safe-area insets.
- Every button press has a sound and a 1–2 frame press animation.

## Art and audio direction

Summary only; the full art bible is `docs/STYLE.md`.

- **Virtual resolution:** pixel scenes render at 360 × 640 (9:16), integer-scaled with nearest-neighbor and rounded positions. Menus and text are HTML at native resolution.
- **Sizes:** battle units 48 × 64 px; bosses 64 × 80 px; card portraits 96 × 96; story portraits 160 × 200; story backdrops 360 × 640; battle backdrops 720 × 330 in 3 parallax layers; hub buildings 96 × 112; icons 16 × 16 and 32 × 32.
- **Palette:** Resurrect 64 (Lospec) for every asset. Mood comes from grading and lighting.
- **Animation sets per unit:** idle 4, walk 6, attack 4, hit 2, KO 4, skill 4–6. Generic enemies reuse bodies with palette swaps.
- **Formation depth:** 3 front and 2 back units staggered diagonally in 2.5D, so 11 units fit in 360 px.
- **Lighting:** dark scenes, additive light sprites, one color grade per backdrop (teal shadows, amber lights; colder for snow; red for bosses), light bloom, vignette, snow/rain particles. Era 1 grimy and cold, era 2 neon nightlife, era 3 construction dust and money.
- **Fonts (OFL, subset):** Noto Sans SC Black (titles, cut-ins; `HC Title`), 缝合像素字体 Fusion Pixel at 2× (UI labels, numbers; `HC Pixel`), 霞鹜文楷 LXGW WenKai (dialogue; `HC Text`). 站酷高端黑 was dropped (not OFL).
- **Music (~9 tracks):** title, hub ×3 eras, battle, boss, tension, sadness, victory sting. Gritty synth and drums with erhu/suona accents, cassette texture, clean loops.
- **SFX (~60):** punches, pipe and brick hits, body falls, crowd, snow footsteps, rain, wind, cash register, UI clicks, typewriter blips, cut-in whoosh, bass hit, victory jingle. Sources: Kenney (CC0), Sonniss GDC bundles, Higgsfield sound library. MP3/M4A, loudness-normalized, Howler.js, separate music/SFX volumes.

## Asset pipeline and manifest

Art is produced from a manifest after the style lock, and code never waits for it: every asset starts as an auto-generated placeholder with the same file name.

### Pipeline

1. **Manifest:** `assets/manifest.json` lists every asset with `id`, type, size, frames, status (`placeholder` / `generated` / `cleaned` / `final`) and a prompt key. Prompts for story characters live in the story bible, not here.
2. **Placeholders:** a script draws a colored box with the asset ID for every entry, so the game is playable from day one.
3. **Generate:** high-resolution images in Higgsfield, always attaching the approved style-lock images as references (`docs/style-lock/`). No paid tools (Max's rule): only the existing Higgsfield credits. For consistency: a house-style model trained on the style-lock images if it fits the credit budget (else strict style-lock references), and saved character references (Higgsfield elements) for recurring characters. Animated units are not AI frames: one still pose per body is generated, then `tools/rig` cuts it into parts (head, torso, arms, legs, weapon) and builds every animation by moving parts in code (cut-out animation). Variants (enemies, eras) are palette swaps and part swaps. VFX are drawn in code.
4. **Clean up into true pixel art (`tools/pixelize.py`):** remove the background, detect the fake-pixel grid, downscale with nearest-neighbor to the target size, snap to the Resurrect 64 palette, trim and save.
5. **Pack:** combine frames into sprite sheets with a JSON atlas that PixiJS can load; set status to `final`.
6. **Review:** view each batch in the in-game asset viewer (`?debug=assets`) at phone size, and on a contact sheet next to the style-lock references and already-final assets, before it's marked final.

### File names

`<type>_<subject>_<variant>.png`, for example `portrait_char03_angry.png`, `unit_daShou_a.png`, `bg_story_s07.png`, `building_ktv_stage2.png`, `icon_weapon_t3_pipe.png`.

### v1 asset counts

| Category | Count | Made with |
| --- | --- | --- |
| Protagonist presets | 4 looks × (1 sprite set, 3 half-body expressions, 1 card portrait) | Higgsfield + `tools/rig` |
| Story characters | About 14, each with a card portrait and 2–3 expressions; fighters also get a sprite set | Higgsfield + `tools/rig` |
| Generic units | 5 roles × 2 body types, with palette swaps for allies and enemies per era | Higgsfield still + `tools/rig` |
| Bosses | 3 sprite sets at 64 × 80 | Higgsfield still + `tools/rig` |
| Story backdrops | About 20 | Higgsfield |
| Battle backdrops | 6 (one per district) × 3 parallax layers | Higgsfield |
| Hub buildings | 15 businesses × 4 visual stages | Higgsfield |
| Hub street layers | 3 eras × 3 layers | Higgsfield |
| City map | 1 map plus node markers | Higgsfield |
| Icons | About 80 (gear, resources, roles, UI) | game-icons.net SVGs, pixelized and recolored |
| VFX sprites | About 20 (sparks, dust, slash arcs, speed lines, cut-in frames, snow, rain) | Drawn in code or hand-made |
| UI frames | About 15 nine-slice panels and buttons | Hand-made |
| Logo, title art, app icons | 4 | Higgsfield + cleanup |

### Credit budget

About 180 AI images, at about 2 tries each and 0.75 credits per image, is roughly 270 Higgsfield credits. Check the count against the remaining balance before each batch, and stop if a batch keeps failing the review.

## Tech architecture

The game is a TypeScript PWA built with Vite: HTML/CSS for menus and story text, PixiJS for the pixel world, and every bit of content in data files.

### Stack

| Piece | Choice |
| --- | --- |
| Language and build | TypeScript + Vite |
| Rendering | PixiJS v8 with pixi-filters (bloom, color grade, shockwave, motion blur) |
| Animation and tweens | GSAP |
| Audio | Howler.js |
| Offline and install | vite-plugin-pwa (service worker and manifest) |
| Tests | Vitest |
| Hosting | GitHub Pages or Cloudflare Pages (TBD by Max), deployed on push to `main` |

### Folders

```
src/
  main.ts
  core/      state, save/load, game loop, offline progress, seeded RNG
  systems/   economy, businesses, brothers, turf, heat, patrons, random events, story runner
  battle/    sim.ts (pure, deterministic), view.ts (Pixi playback), vfx.ts
  scenes/    title, create, hub, map, battle, story
  ui/        tabs, panels, modals (HTML/CSS)
  audio/     music and sfx manager
data/        businesses, units, skills, gear, turf, events, patrons (JSON)
data/story/  chapter scripts ch01-ch15 (SPOILERS)
i18n/zh.json all UI strings
assets/      atlases, backdrops, portraits, icons, audio, fonts, manifest.json
tools/       pixelize.py, placeholders.mjs, balance-sim.mjs, subset-fonts.sh
tests/
docs/        PLAN.md, STYLE.md, story/STORY_BIBLE.md (SPOILERS), style-lock/
CLAUDE.md    rules every agent follows
```

### Key design rules

- **Battle simulation is separate from rendering.** `battle/sim.ts` takes two squads and a seed and returns a list of events (attack, hit, crit, skill, KO). `view.ts` plays those events back with animations and VFX. The same simulator powers sweeps, power checks, tests and the balance tool.
- **Systems are pure functions** on the state object, with no DOM or Pixi inside, so they can be tested in Node.
- **Content is data.** Businesses, units, gear, turf, events, patrons and story chapters are JSON. Adding content never needs new code.
- **Story chapters are scripts** in a small command format: `bg`, `music`, `show` (portrait and expression, left or right), `say` (speaker, text), `choice` (options that set flags), `flag`, `give`, `loyalty`, `battle`, `sfx`, `wait`, `end`. The story runner plays them in the story scene.
- **Assets load in bundles per era**, so memory stays low on older iPhones.

### Saves and offline

- Save to `localStorage` every 15 s, after every purchase or battle, and when the app is hidden. Write a backup copy before each save, and include a schema version with migrations.
- Export and import the save as a text code in Settings, as insurance against iOS clearing storage.
- Offline progress follows the rules in Progression and pacing.

### iPhone PWA details

- `viewport-fit=cover`, `apple-mobile-web-app-capable`, black-translucent status bar, an apple-touch-icon, and safe-area insets in CSS.
- Disable double-tap zoom, text selection and the long-press callout on the game.
- Audio unlocks on the first tap, as iOS requires.
- Target 60 fps: sprite atlases, a particle cap of about 300, nothing renders while the app is hidden.
- Use relative paths (`base: './'`); the service worker precaches everything, so it works in airplane mode after the first launch.

### Giving the agents eyes

After every visual task the agent runs `npm run dev`, takes screenshots at 390 × 844 (iPhone size) with Playwright, and fixes what looks wrong before reporting done.

## Task breakdown

Opus does the work that needs taste and holds the story; Sonnet builds the systems and the feel; Haiku does data, copy and mechanical work. Run tasks in order; tasks with the same order number can run in parallel.

| Order | ID | Who | Task | Needs | Done when |
| --- | --- | --- | --- | --- | --- |
| 0 | O1 | Opus | Write the story bible (spoiler file) | — | ✅ Done |
| 0 | O2 | Opus + Max | Style lock: test assets, then `STYLE.md` | — | ✅ Done (portrait B picked) |
| 0 | O3 | Opus | Write `CLAUDE.md` | O2 | ✅ Done |
| 1 | S1 | Sonnet | Scaffold: Vite + TS + Pixi + PWA, folders, deploy workflow, placeholder generator, asset viewer (`?debug=assets`) | O3 | Builds; PWA manifest + service worker present; placeholders load; deploy workflow ready |
| 1 | H1 | Haiku | Write data JSON from this doc: businesses, roles, skills, gear tiers, turf districts and nodes | S1 | Every table in Systems and Battle system exists as data |
| 1 | H2 | Haiku | `i18n/zh.json` UI strings; number formatting in 万 / 亿 / 万亿 with tests; font subset script | S1 | Tests pass; fonts under 1 MB total |
| 2 | S2 | Sonnet | Core: state, save/load with backup and migrations, game loop, offline progress, export/import | S1 | Tests for saves and offline clamping pass |
| 2 | S3 | Sonnet | Pure systems: economy, businesses, 兄弟, turf, heat, patrons, random events, with tests | S2, H1 | Every formula in this doc is covered by a test |
| 2 | S4 | Sonnet | `tools/pixelize.py` and the sprite-sheet packer | S1 | A Higgsfield image becomes a clean palette-locked sprite |
| 3 | S5 | Sonnet | Battle simulator (pure, seeded) with tests | S3 | Same seed gives the same events; sweep uses it |
| 3 | S6 | Sonnet | Battle view and VFX: playback, formation, gauges, 绝技 taps and cut-ins, hit-stop, shake, numbers, KO slow-mo, weather | S5 | Every juice item in Battle system works, at 60 fps on iPhone |
| 3 | S7 | Sonnet | UI: 5 tabs, top bar, hub street scene, city map, offline summary, settings | S3 | All screens in Screens and UI work at 390 × 844 |
| 4 | S8 | Sonnet | Story runner, story scene, title screen, character creation | S7 | A sample script plays every command |
| 4 | S9 | Sonnet | Write the Chinese chapter scripts `ch01`–`ch15` from the story bible | S8, O1 | All chapters play end to end (SPOILERS: report only "done") |
| 4 | H3 | Haiku | Write the 30 generic random events as data with Chinese copy | H1 | Each has 1–2 choices with effects |
| 5 | O4 | Opus | Review the story scripts for voice, pacing and consistency | S9 | Fixes made; Max sees nothing |
| 5 | H4 | Haiku | Asset production from the manifest in batches: Higgsfield with references → pixelize → pack | O2, S4 | Every manifest entry is `final`; credit spend reported |
| 5 | S12 | Sonnet | `tools/rig`: cut-out animation from one still per body (part masks, idle/walk/attack/hit/KO/skill frames, palette and part swaps), packed atlases the battle view plays | S4, S6 | Every role animates from its still; frames palette-locked; plays in `?debug=battle` |
| 5 | S13 | Sonnet | VFX upgrade: procedural pixel-VFX library, a signature 绝技 per role, data-driven fx recipes (`data/fx/`), boss intro/phase/finisher, 特效 quality toggle | S6 | Every effect visible in screenshots; ≥ 55 fps headless on 高 |
| 5 | S15 | Sonnet | Battle look pass (render-only, sim untouched): protagonist 1.125× and front-centre, code-drawn auras (ready / 绝技 / rage / boss), rig juice (squash and stretch, trails, dust, smears, sparks, rim light), stronger 绝技 and KO presentation | S13 | Screenshots clearly flashier than before; ≥ 52 fps headless on 高; sim event streams unchanged |
| 5 | H5 | Haiku | Source and wire SFX and music from the audio list | S7 | Every sound in the list plays in the right place |
| 6 | S10 | Sonnet | `tools/balance-sim.mjs`: simulates a casual and an active player with the real systems and battle sim | S5, S3 | Prints the pacing table |
| 6 | H6 | Haiku | Run the simulator and tune numbers (only within ±30%) until the pacing targets are met | S10 | Targets met, or a note on what can't be met |
| 6 | S16 | Sonnet | 好烟 currency, 递烟招人 gacha (pity, 10-pull guarantee, 星级), daily goals + achievements, free-asset icon pipeline (`tools/fetch_icons.py`), credits | S7, S10 | Tests for rates, pity, 10-pull, duplicates, daily reset, achievements once-only, migration; screenshots of pull, results, goals, credits; casual boss days within ±15% (`docs/S16-balance-*.txt`) |
| 7 | S11 | Sonnet | Polish pass: juice checklist on every screen, audio mix, performance on iPhone, final deploy | All | Testing checklist passes |
| 7 | S14 | Sonnet | Hub active play, all tuned in `data/hustle.json` (pure logic `src/systems/hustle.ts`, save v4): tap a building to earn a few seconds of its income (diminishing returns via a tap bank, so tapping adds ≤ ~18% of idle income) with a combo meter that triggers a timed 2× rush; street walkers to tap for a tip, 名声 or a small heat change; up to 3 tap-fast street brawls per real day; a 60 s night market every ~4 h of play with boosted income. Upgrade sheet moves to the signboard under each building. Balance sim's active profile models 10 min/day of tapping | S7, S6 | Build + tests pass; each feature screenshotted at 390×844; caps and before/after boss days reported; casual sim unchanged |
| 7 | S17 | Sonnet | Alive character view (full-screen: portrait over a district backdrop, idle battle sprite with tap/long-press 绝技 and FX, barks with CC0 emotes, swipe between brothers), portrait roster cards, per-brother palette variants and generated 外号 (save v6), gear drops replacing bought gear (tiers + 0–3 affixes + sets, bag with sort/filter/compare/equip/salvage; migration of tier gear), balance model for drops | S16, S15 | Build + tests pass (migration, drop rates, affix/set math, equip, palette determinism); 390×844 screenshots of the grid, character view (protagonist, recruit, gacha recruit), mid-swipe, bag and a drop; casual boss days within ±15% (`docs/S17-balance-*.txt`) |
| 7 | S18 | Sonnet | Squad formation and strategy (3 front / 2 back slots, tap-to-swap 阵型 sheet from the 兄弟 tab, save v7), role synergies from `data/synergies.json` (icons and tooltips on the sheet, badges in the battle HUD), enemy traits per era in `data/enemies.json` (迂回 flanker, 横扫 bruiser, 盯人 sniper) shown on the node panel; battle polish with CC0 PVFX clips (`tools/import_pvfx.py`), per-brother HUD portraits, label deconfliction, combo counter out of the fight | S17, S15 | Build + tests pass (migration v6→v7, formation placement, synergy math, trait targeting, sim determinism); 390×844 screenshots of the formation sheet, a node panel with traits and a battle (hit, crit, 绝技); casual boss days within ±15% (`docs/S18-balance-*.txt`); fps before/after |
| 7 | S20 | Sonnet | Variety pass: hiring cost ×1.4 per 小弟, 胖子 绝技 as damage reduction with HP-scaled hit energy, 3 绝技 per role (picked in the character view; 2nd at level 8, 3rd after the first 突破; legends keep a signature; guns charge slowly), 会计/参谋 绝技 reworks, 好烟 sources (login streak, weekly goals, milestones, night stall), 突破 sources (boss first clear, stall, 信物), jobs with specialties and slots, team rings and HP colours, character looks (hats, accessories, weapons, outerwear, gang palettes) on rig anchors | S19 | Build + tests pass; balance sim seeds 1/2/4 casual have no stalls; screenshots of battle readability, the new 绝技, the skill picker, the goals sheet and a job card |
| 7 | S19 | Sonnet | Premium pass: one 9-slice pixel frame system (`tools/draw_ui.py`, palette-locked) and design tokens for every panel/card/modal/toast/button, type hierarchy, motion (tab and sheet/modal transitions, list stagger, count-up numbers with pop, press states, claimable shimmer, reduced-motion), polished title (parallax snow street) and loading screen with pixel progress bar, 绝技 cut-in uses the acting brother's portrait, CC0 hub swap (PVFX coin/combo/level-up/star/lantern/emote via `tools/import_pvfx.py`, Kenney SFX via `tools/make_sfx.py`), final perf/precache/safe-area pass | S18 | Build + tests pass; before/after 390×844 shots of every tab, the character view, gacha pull, a 绝技 cut-in, title and loading (`docs/s19/`); fps and precache numbers; Testing checklist report (`docs/S19-checklist.md`) |
| 8 | — | Max | Play it | S11 | — |

### S16 design: 好烟 and 递烟招人

- **好烟** (cigarette pack icon) is a second currency, never bought with ¥. Sources: first clear of each turf node (8, era boss 30), daily goals, achievements, and `grantSmokes(state, n, reason)` for later street brawls and customers. Shown in the top bar next to money.
- **Pull:** 10 好烟 single, 100 for ten. Rarity 普通/精良/稀有/传说 at 70/22/7/1 %; 传说 soft pity from pull 45 (+6 % per pull), guaranteed on pull 60; a 10-pull has at least one 精良. Pool: 16 generic 东北 外号 recruits across the 5 roles in `data/gacha.json`. Duplicates add a star (max 5, +12 % base stats each); a duplicate at 5★ refunds 好烟.
- **Recruits** join as 兄弟 of kind `gacha`. Stats = current 名声-rank quality × `qualityScale` (0.7) × rarity multiplier; passives are data (`stat`, `crit`, `lifesteal`, `firstStrike`, `ultimate` variant skills in `data/skills.json`). Battle-only passives need the wiring in `docs/S16-battle-wiring.md`.
- **Goals:** 3 daily goals from `data/goals.json`, new set at 04:00 local (unclaimed ones are lost); progress is a counter delta, so nothing else has to report events. Achievements: `data/achievements.json`, paid once.
- **Balance:** `qualityScale` is a cliff: free level-1 recruits at 0.8+ skip the money wall (casual era 1/2/3 boss days 2.0/3.4/8.0 fall to 0.4/1.0/1.6). At 0.7 casual stays at 2.0/3.4/9.0 days (seed 1).
- **Assets:** third-party icons come from game-icons.net (CC BY 3.0) via `tools/fetch_icons.py`; every one is listed in `data/credits.json` and shown in Settings > 制作与鸣谢.

### S17 design: character view and gear drops

- **Gear is dropped, not bought.** First clears drop 1 item (era boss: 2, the best at least 稀有); a won sweep drops one with 8 %. Tier weights by era are in `data/gear.json > drops`. An item = tier (普通/精良/稀有/珍藏, ×1/1.25/1.6/2 on its slot stat, ±6 % roll), a base (name, icon, optional set) and 0–3 affixes (武力/体魄/身法/智谋 %, 暴击, 吸血, 先手, 绝技充能) scaled by tier. Three named sets give bonuses at 2 and 3 pieces. Items live whole in `state.gear.bag` or on the 兄弟; a seeded drop RNG derived from the save keeps rolls reproducible. Salvaging pays ¥ and 好烟 by tier.
- **Migration v5 → v6:** each bought `<slot>_t<tier>` becomes an affix-less item with the old multiplier; plain recruits get a deterministic 外号 (pool: `data/nicknames.json`).
- **Character view** (`src/ui/charview.ts`, `charStage.ts`): portrait source per brother kind, a Pixi mini-stage reusing UnitView and the battle FxDirector, barks from `data/barks.json`, emotes from the CC0 PVFX pack (`tools/import_emotes.py`).
- **Palette variants** (`data/palettes.json`, `src/battle/palette.ts`): hat/coat/trousers colour swaps by pixel band, snapped to Resurrect 64, picked per brother id; gacha recruits add their rarity tint.

### S18 design: formation, synergies, traits, battle polish

- **Formation** (`state.formation`, save v7): five slots, 0–2 front (0 top lane, 1 centre, 2 bottom lane), 3–4 back. `src/systems/formation.ts` keeps saved seats, seats newcomers (front roles centre-first, back roles behind) and drops anyone who left the squad, so it can never be invalid. The sim's rows and slots come from it (`buildAllies(squad, data, state.formation)`: battle scene, sweep, story squads, balance sim), and the battle view stands each ally on its slot, so the protagonist follows the saved formation (front-centre by default). Back row still takes ×0.7 damage (`backRowDamageMultiplier`). The 阵型 sheet: tap a brother, tap a slot to swap; a benched (idle) brother can replace a squad member; 自动整队 resets.
- **Synergies** (`data/synergies.json`, `src/systems/synergies.ts`): conditions `roleCount` / `pair` (with rows) / `distinct`, effects `critBonus` / `statPct` / `startShield` / `startEnergy`. Gacha recruits at 稀有+ count double for their role (`roleWeight`). Applied to the BattleUnits before the fight, so sim, sweep and balance model all see them. Current set: 双刀会, 铁壁护谋, 拳头硬, 账上有谱, 三教九流.
- **Enemy traits** (`data/enemies.json > traits`): 迂回 hits the back row first, 横扫 splashes 40 % of the blow onto the rest of the front row, 盯人 hits the lowest-HP ally. A 胖子 taunt overrides all three. Era 1 teaches with 迂回 + 横扫 only; era 2 and 3 mix all three; era bosses fight without traits (their adds keep theirs). The node panel lists the traits of the node's enemies with advice.
- **Battle FX:** 14 CC0 PVFX clips in `assets/vfx/fx_*.png` (manifest `source` + `license`, credited in Settings): punch-hit, crit-hit (+ uppercut), shockwave-ring and ground-slam on heavy blows and 绝技 landings, axe-smear / quickdraw-slash on melee, speed-lines, skid-dust and knockback-trail on dashes and knockbacks, landing-dust / dust-puff, power-up-aura on buffs, berserk on rage. The code-drawn effects remain as fallback; extras are skipped on the 低 tier and when the FX layer is crowded (> 40 sprites).
- **HUD:** each ally button shows that brother's portrait (`brotherPortraitId`, same helper as the character view); active synergies are badges top-left. Name and role labels fade where they would stack or sit on another unit (`src/battle/labels.ts`); the combo counter moved up into the sky band (y 104).
- **Balance:** casual seed 1 boss days 1.58 / 4.17 / 8.42 → 1.42 / 4.59 / 8.17 (`docs/S18-balance-*.txt`). The numbers are a lottery around boss fights at power ratio ≈ 1.0, so traits (bruiser split 0.4, which types carry them) were tuned against seed 1 and checked on seeds 2–4: those move ±1–2 days, and seed 4 hits a ~7 d era-1 wall because the bot never adapts its formation (no 胖子, no taunt).

### S19 design: premium pass
- **Frames:** `tools/draw_ui.py` draws 12×12 9-slice tiles (`ui_panel_wood/paper/plate/gold/well`, `ui_btn_{plain,primary,danger,paper}` + `_p` pressed art), every pixel asserted to be Resurrect 64. CSS shows them with `border-image` at 2× (`--frame: 8px`, one art pixel = 2 CSS px); Pixi scenes use `panelFrame()` (NineSliceSprite). Classes: `.sign` `.paper` `.plate` `.gold` `.well`, buttons `.btn[.primary|.danger]`. The panel fill is a CSS background; the PNG is border only.
- **Tokens** (`src/ui/theme.css`): spacing `--sp-1..5` (4/8/12/16/24), type `--fs-cap 15 / body 16 / head 20 / title 26 / num 32` (body and caption ≥ 15 px), colours from STYLE.md. No raw `font-size: Npx` is left in `ui.css`/`charview.css` apart from decorative glyph sizes.
- **Motion** (`src/ui/dom.ts`): `enterAnim` tab transition 200 ms (slide 16 px + fade, direction by tab order), `stagger` list entrance (40 ms apart, max 10), `numSpan(key, value)` counts from the last shown value with a pop (down = shrink + red), `pop`, sheets/modals ease in and out (`closing` class), `.shimmer` stepped light sweep on claimable buttons. `prefers-reduced-motion` stops every CSS animation and all JS motion.
- **Loading / title:** `#boot` is plain HTML in `index.html` (visible before any script), `src/ui/boot.ts` fills the pixel bar (fonts, shell, title ready) and fades it out. Title has three snow depths, far/near/street layers swaying at different rates, lamp flicker, logo glow, pulsing 开始.
- **Cut-in:** `BattleView` takes `portraits` (unit id → texture, `role:<id>` fallback for enemies); `CutIn` crops the texture to the band instead of masking.
- **CC0:** `tools/import_pvfx.py` also imports ui/coin-pickup, ui/combo-flash, ui/level-up, ui/star-burst-pickup, ambient/lantern-glow; hub and hustle view play them through `src/scenes/hubfx.ts` (the code-drawn bursts stay as small accents and fallback); walker "tap me" bubble is the alert-exclaim emote. `tools/make_sfx.py` layers Kenney clips into win, victory, lose, defeat and bass_hit (mono 32 kHz 64 kbps).

### Handoff prompt

Give each model `CLAUDE.md`, this file and `docs/STYLE.md`, plus the story bible only for tasks that need it (S8, S9, H4). Then:

```
You are building one part of 《寒川往事》, an offline iPhone idle RPG.
docs/PLAN.md, CLAUDE.md and docs/STYLE.md are the source of truth.

Your task: <ID> (see the Task breakdown table in docs/PLAN.md).
- Read the sections it depends on first.
- Do NOT change anything outside your task.
- SPOILER RULE: never mention story details (characters, events, twists, endings) in chat, commits or summaries. Say only what you built.
- After any visual change, run the dev server, screenshot at 390x844 with Playwright, and fix what looks wrong.
- If the plan is ambiguous, choose the simplest option and list your choice at the end.
- Finish by checking every item in the task's "Done when" column and reporting the result.
```

Commit after each task (`git commit -m "S6: battle view and VFX"`), so any task can be reverted on its own. Asset generation (H4) needs the Higgsfield MCP connected; otherwise run that batch in a claude.ai chat.

## Testing checklist

Agents run this before S11 is marked done, on a real iPhone launched from the home screen. Story checks are done by Opus, not Max.

### Install and offline
- [ ] Add to Home Screen shows the icon and name; it launches full-screen
- [ ] Airplane mode: force-quit, relaunch, and the game loads and plays
- [ ] A new deploy updates the game on the next online launch

### Saves and offline progress
- [ ] Force-quit mid-battle and mid-chapter; reopen with progress intact
- [ ] Export, reset, import restores the run exactly; a garbage import is rejected safely
- [ ] Close for 1 hour: earnings match the formula (±1%); longer than 8 hours stops at the cap; moving the clock back gives 0

### Systems
- [ ] Every business, role, gear tier and turf node from the data files appears and works
- [ ] Heat raids and the crackdown trigger at the right thresholds and recover
- [ ] 义气 effects apply at 80+ and below 30
- [ ] Patron requests time out and pay out correctly
- [ ] Money displays correctly in 万 / 亿 / 万亿

### Battles
- [ ] Same seed gives the same result; sweep matches a watched battle
- [ ] 绝技 tap, auto toggle, 2x speed and skip all work
- [ ] Every juice item fires: flash, knockback, numbers, hit-stop, shake, cut-in, KO slow-mo
- [ ] Steady 60 fps with a full 5 vs 6 battle in rain

### Story (Opus only)
- [ ] All 15 chapters play start to finish, with the player name inserted correctly
- [ ] Every choice and flag has its intended effect, and no chapter can soft-lock

### Pacing
- [ ] The balance simulator hits the pacing targets for casual and active players

### Look and feel
- [ ] All assets are palette-locked pixel art with no blurry scaling
- [ ] Nothing hidden under the notch or home bar, on a small and a large iPhone
- [ ] Chinese text is crisp and readable everywhere
- [ ] 15 minutes of play doesn't make the phone noticeably warm
