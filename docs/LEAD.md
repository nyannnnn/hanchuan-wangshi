# LEAD.md — notes for the Opus lead session

Spoiler-free. The Opus lead is the only session that reads `docs/story/` (for O4 and story-related art). Never repeat story content to Max.

## Roles
| Session | Model | Does |
|---|---|---|
| Lead | Opus | Reviews batches against PLAN/STYLE, keeps `docs/PLAN.md` current, hands out next tasks (writes the prompts), art direction + Higgsfield assets, O4 story review, unblocks problems |
| Builder | Sonnet | S tasks |
| Helper | Haiku | H tasks |

Review at milestones (a batch of 2–4 tasks), not after every commit, to save usage. Max says "review" → pull, `npm ci && npm test && npm run build`, read the diffs, check against "Done when", fix or flag, then give Max the next prompt for each chat.

## Status (2026-12-09)
- ✅ O1 story bible · O2 style lock (portrait pick pending) · O3 CLAUDE.md
- ✅ S1 scaffold (Vite/TS/Pixi/PWA, placeholders, `?debug=assets`, Pages workflow)
- ▶️ Assigned: Sonnet S2 → S4 → S3 (S3 waits for H1) · Haiku H1 → H2
- Next after that: Sonnet S5, S6, S7 · Haiku H3 · then S8/S9, O4, H4, H5, S10/H6, S11

## Decisions made with Max
- Title 《寒川往事》, Chinese UI, portrait iPhone PWA, fully offline, no monetization.
- v1 = part one (eras 1–3, 15 chapters, cliffhanger ending). Part two later. No New Game+ yet.
- Pacing: casual player finishes v1 in 1–2 weeks.
- Battles: side-view pixel auto-battles with tap-to-fire 绝技 (Max wants it to feel alive: VFX matter).
- Character creation: name + 4 preset looks.
- Art: cinematic pixel art (Max's pick). Units 48×64, bosses 64×80, virtual res 360×640, Resurrect 64 palette.
- Repo is PUBLIC (nyannnnn/hanchuan-wangshi); GitHub Pages via Actions (Max must set Settings → Pages → Source: GitHub Actions).
- Max must not see the story: he avoids `docs/story/` and `data/story/`.

## Open items for Max
1. Pick the protagonist portrait: A (job 77ba742e…) or B (job 2ffa187a…) — see `docs/style-lock/README.md`.
2. Download the approved style-lock PNGs into `docs/style-lock/` (Higgsfield URLs can't be fetched from the cloud workspace).
3. Enable GitHub Pages (Source: GitHub Actions).

## Higgsfield
- Connector is on Max's claude.ai account. ~720 credits left after the style lock (0.75 credits per image with the default model).
- Always attach style-lock job IDs as references; budget ~270 credits for v1 art (see PLAN → Credit budget).
- Downloads of Higgsfield URLs are blocked in the cloud workspace; Max downloads, or generation results are used via job IDs.

## Environment notes
- Cloud workspace: npm/pip work, most other sites are blocked. `npx playwright install` is blocked; use system `/usr/bin/google-chrome` with Playwright for screenshots.
- Push with `git -c push.negotiate=true push`.
