# CLAUDE.md — 《寒川往事》

Rules every agent follows in this repo. Read this, `docs/PLAN.md` and `docs/STYLE.md` before any task.

## What this is
An offline, single-player idle RPG for iPhone, with Chinese text. Realistic northeast 江湖 story, cinematic pixel art, side-view auto-battles. v1 = part one (eras 1–3, 15 chapters). Installed as a PWA (Add to Home Screen) and fully playable in airplane mode.

## Spoiler rule (most important)
Max (the owner) is building this game to play it. He must not learn the story.
- Story content lives ONLY in `docs/story/STORY_BIBLE.md` and `data/story/`. Read them only if your task needs them (S8, S9, H4, O4).
- Never mention story details (character names beyond their IDs, events, twists, choices, endings) in chat replies, commit messages, PR text, code comments outside `data/story/`, test names, or summaries. Write "implemented ch05 scenes", never what happens in them.
- UI strings, generic events and placeholder text must not leak story content.

## Stack
TypeScript + Vite · PixiJS v8 + pixi-filters · GSAP · Howler.js · vite-plugin-pwa · Vitest. No other runtime dependencies without a reason written in the commit message.

## Folder rules
- `src/core` state, save/load, loop, offline, RNG
- `src/systems` pure game logic (NO DOM, NO Pixi imports)
- `src/battle/sim.ts` pure and deterministic (seeded); `view.ts`/`vfx.ts` render only
- `src/scenes`, `src/ui`, `src/audio`
- `data/*.json` all game content; `i18n/zh.json` all UI strings (no hard-coded Chinese in code)
- `assets/` with `assets/manifest.json` as the single list of art and audio
- `tools/` scripts; `tests/` Vitest

## Code rules
- Small, readable modules. Types for every data file (`src/types/`, one file per area, imported via `src/types/index.ts`).
- Content is data: adding a business, unit, node, event or chapter must not require code changes.
- Use relative asset paths (`base: './'`); hosting may be GitHub Pages or Cloudflare Pages.
- Pixel scenes render at 360×640 virtual resolution, integer-scaled, nearest-neighbor, `roundPixels: true`.
- Never put secrets, keys or tokens in the repo.

## Juice checklist (every interactive thing gets feedback)
- Every button: press animation (1–2 frames) + click sound.
- Every hit: white flash, knockback, damage number, particles, impact sound.
- Heavy hit / crit: hit-stop 60–80 ms, small shake, gold number.
- 绝技: dim, portrait cut-in, speed lines, VFX burst, bass hit.
- KO: 0.6 s slow-mo zoom, victory pose.
- Money gain: number count-up, coin sound. Purchases: flash + particle burst.

## Definition of done for any task
1. `npm run build` and `npm test` pass.
2. For visual work: run `npm run dev`, screenshot at 390×844 (Playwright if available), fix what looks wrong. If screenshots are impossible in your environment, say so in your report.
3. Check every item in the task's "Done when" column in `docs/PLAN.md` and report each one.
4. One commit per task: `git commit -m "<ID>: <what you built>"` (no story details).
5. Never change files outside your task's scope; list any ambiguity you resolved and how.
