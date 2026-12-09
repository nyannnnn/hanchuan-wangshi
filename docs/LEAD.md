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
- ✅ Review 1 (2026-12-09): S2, S4, H1, H2 merged into main. 45 tests + 7 tool tests pass, build passes.
  - S2 ✅ saves/backup/migrations/export, offline clamp tested.
  - S4 ⚠️ works on a synthetic image only; re-verify on real style-lock PNGs (incl. the 48×64 vs 32×48 test in STYLE §3) once they're in `docs/style-lock/`.
  - H1 ✅ all tables as data; many starting numbers invented (marked `_note`), H6 tunes them.
  - H2 ⚠️ fonts-under-1 MB unverified: OFL font files not in repo yet (`fonts-src/` is gitignored; `npm run fonts`).
  - Lead fixes: merge conflicts (types/package.json/.gitignore), gear slot `trinket`→`accessory` (save state now matches data), skill id `fengxing_lianji`→`jifeng_lianji`.
- ▶️ Assigned: Sonnet S3 → S5 · Haiku H3
- Next after that: Sonnet S6, S7 · then S8/S9, O4, H4, H5, S10/H6, S11

## Review notes / conventions
- Agents push to their own `claude/*` branch; lead merges into main at review. Agents start each batch from latest `main`.
- `src/systems/format.ts` hard-codes 万/亿/万亿 unit characters: accepted (formatting, not UI copy).
- Patron entries are story content → they go in `data/story/patrons.json` (written in S9 or by the lead), not `data/patrons.json`, which keeps only the generic schema/kinds.

## Decisions made with Max
- Title 《寒川往事》, Chinese UI, portrait iPhone PWA, fully offline, no monetization.
- v1 = part one (eras 1–3, 15 chapters, cliffhanger ending). Part two later. No New Game+ yet.
- Pacing: casual player finishes v1 in 1–2 weeks.
- Battles: side-view pixel auto-battles with tap-to-fire 绝技 (Max wants it to feel alive: VFX matter).
- Character creation: name + 4 preset looks.
- Art: cinematic pixel art (Max's pick). Units 48×64, bosses 64×80, virtual res 360×640, Resurrect 64 palette.
- Repo is PUBLIC (nyannnnn/hanchuan-wangshi); GitHub Pages via Actions (Max must set Settings → Pages → Source: GitHub Actions).
- Max must not see the story: he avoids `docs/story/` and `data/story/`.
- Workflow change (agreed 2026-12-09), starting after the current S3/S5 + H3 chats finish: the lead creates and prompts agent sessions itself (create_session/send_message), a fresh session per batch; add a second Sonnet for S7 in parallel with S5→S6; split `src/types.ts` per domain first to avoid merge conflicts.

## Open items for Max
1. Pick the protagonist portrait: A (job 77ba742e…) or B (job 2ffa187a…) — see `docs/style-lock/README.md`.
2. Download the approved style-lock PNGs into `docs/style-lock/` (Higgsfield URLs can't be fetched from the cloud workspace).
3. ✅ GitHub Pages on (Source: GitHub Actions, no custom domain): https://nyannnnn.github.io/hanchuan-wangshi/
4. Put the OFL fonts (站酷高端黑, Fusion Pixel, LXGW WenKai) in `fonts-src/` for `npm run fonts`.

## Higgsfield
- Connector is on Max's claude.ai account. ~720 credits left after the style lock (0.75 credits per image with the default model).
- Always attach style-lock job IDs as references; budget ~270 credits for v1 art (see PLAN → Credit budget).
- Downloads of Higgsfield URLs are blocked in the cloud workspace; Max downloads, or generation results are used via job IDs.

## Environment notes
- Cloud workspace: npm/pip work, most other sites are blocked. `npx playwright install` is blocked; use system `/usr/bin/google-chrome` with Playwright for screenshots.
- Push with `git -c push.negotiate=true push`.
