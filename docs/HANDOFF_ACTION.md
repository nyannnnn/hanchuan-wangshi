# Handoff: from 《寒川往事》 idle RPG to a combat-first action roguelike

For the next planning chat. Written by the previous lead (2026-12-10). **No story content in this file.** Spoiler rule still applies (see bottom).

## Where things stand

The current repo (`nyannnnn/hanchuan-wangshi`, branch `main`) is a working offline iPhone PWA idle RPG: businesses, turf map, auto-battles, gacha recruiting (好烟), gear, jobs, 15 scripted story chapters. It is live and playable, with a 检查更新 button in Settings.

**Max's verdict:** it doesn't feel good to play. The auto-battles are boring. He finished the whole map in one day. Two action prototypes were tried:
- **P1 (merged, in Settings → 动作模式试玩):** a landscape side-view platformer/brawler. Max didn't like the feel. Notes on it: characters drawn too small (about 1/6 of screen height), fights bunching under the left thumb, large buttons, effects modest. Code is in `src/brawl/` (pure seeded sim, Pixi view, multi-touch joystick/buttons, pooled FX, shared-TextStyle damage numbers, DOM 绝技 cut-in). It holds 60 fps with 11 enemies.
- **P2 (plan only, not built):** a top-down arena feel test (`docs/PROTO_ARENA.md`), with concrete "snappy" numbers for movement, dash, input buffer and hit-stop. It's a good starting point for the new project's first milestone.

## What Max wants now (his words, paraphrased)

- "A satisfying to play game, with nice effects, actual combat feel… and I happen to like roguelike games."
- A **fast top-down action roguelike** in the general genre of dash-and-spell-combo games (he named one as a reference). Our own characters, spells and look; no copying of any specific game.
- **Effects:** abundant, cool, premium. He doesn't care whether they fit the story's realistic tone.
- **Hard**, as roguelikes are, but fair: readable telegraphs, dodgeable.
- Considering a **new project/repo** rather than bolting onto the idle game. Not decided yet: whether the story comes back (between runs?), and whether any idle layer survives.

## Decisions and facts already established

- **Device:** iPhone 16 Pro Max (120 Hz ProMotion). Max also has a **Mac** (he chats from it).
- **Web vs native:**
  - Web/PWA runs PixiJS at a solid 60 fps. Safari and home-screen web apps don't reliably go above 60 fps (Low Power Mode drops to 30). No haptics on web.
  - Native gives 120 Hz and haptics. It needs Xcode on his Mac, plus either the $99/yr developer account or re-signing every 7 days with a free Apple ID.
  - Cloud sessions run Linux and can't build iOS, but can work on his Mac through Remote Control (he approves the folder).
  - Suggested middle path: build on the web first; later wrap the same game in a native shell (e.g. Capacitor) and test whether its web view gets 120 Hz and haptics.
- **Orientation:** Max chose landscape for action play.
- **Art:** existing sprites are side view with idle/walk/attack/hit/ko/skill animations. Top-down can use them flipped left/right, with walk reused for up/down. No new character art is needed to prototype.
- **Process lesson:** "feel" got lost when handed to a builder from a spec. The previous lead proposed building the feel test directly and iterating in small playable rounds with Max.

## Max's standing rules and preferences

- **Budget:** "I don't want to pay for anything."
  - Higgsfield (paid image generation): stop at about 317 credits left; the last known balance was about 599. Don't spend credits on small assets or character figures. Portraits were the one approved use.
- **No builder sessions before he confirms the full plan** (it wastes tokens). Small work by the lead is fine.
- Be usage-conscious.
- Skip long preambles; give recommendations, not surveys.
- Wants things he can try on his phone quickly (the PWA update button exists for this).

## Reusable assets and plumbing (about 8 MB of art in `assets/`, listed in `assets/manifest.json`)

| What | Count / where |
|---|---|
| Unit sprite sheets (roles × looks, full animation sets) | 15 in `assets/units/` |
| Boss sprite | 1 |
| Recruit card portraits (Higgsfield, paid) | 25 |
| Role portraits | 15 |
| Story portraits / story backgrounds (paid; **story content, see spoiler rule**) | 48 / 22 |
| Battle backgrounds (snowy NE street scenes) | 18 |
| VFX sheets + FX recipes | 73 sheets, 28 recipes in `data/fx/` |
| Icons, UI frames, buildings | 50, 14, 6 |
| Music and SFX | `assets/audio/` |

**Plumbing that works:**
- Vite + TypeScript + PixiJS v8 + pixi-filters + GSAP + Howler + vite-plugin-pwa + Vitest
- offline PWA with an update button (`src/ui/update.ts`)
- save/load with migrations, font subsetting (`tools/subset-fonts.mjs`)
- pixelize pipeline for portraits (`tools/pixelize.py`)
- Playwright screenshot scripts (swiftshader flags; see `tools/p1-shots.mjs`)
- story scene player (`src/scenes/story.ts`)

**Pixi gotchas learned the hard way** (an earlier crash on iPhone):
- Never create a new TextStyle or style object per spawned Text/BitmapText. Share instances, or GPU font pages leak and iOS kills the tab.
- `Texture.from(canvas)` caches forever. Build canvas textures once per session.

## Open questions for the new plan

1. New repo (e.g. `hanchuan-action`, private, in Max's account) or a rebuild inside this repo?
2. Web first and native wrapper later, or native from the start?
3. Does the story return (e.g. chapters between runs) or is it pure roguelike? Any idle layer?
4. The run structure once the feel is right: rooms, perks/build variety, bosses, meta-progression, endless difficulty.
5. Who builds: the lead directly with fast feel iterations, then builder sessions for content once the plan is confirmed?

## Spoiler rule (still in force)

Max is building this game to play it unspoiled. Story content lives only in `docs/story/` and `data/story/`. Never mention story details (names beyond IDs, events, choices, endings) in chat, commits, code comments, test names or summaries. Only read those files if a task truly needs them.
