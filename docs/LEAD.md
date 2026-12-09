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
- ✅ O1 story bible · O2 style lock (portrait B picked) · O3 CLAUDE.md
- ✅ S1 scaffold (Vite/TS/Pixi/PWA, placeholders, `?debug=assets`, Pages workflow)
- ✅ Review 1 (2026-12-09): S2, S4, H1, H2 merged into main. 45 tests + 7 tool tests pass, build passes.
  - S2 ✅ saves/backup/migrations/export, offline clamp tested.
  - S4 ⚠️ works on a synthetic image only; re-verify on real style-lock PNGs (incl. the 48×64 vs 32×48 test in STYLE §3) once they're in `docs/style-lock/`.
  - H1 ✅ all tables as data; many starting numbers invented (marked `_note`), H6 tunes them.
  - H2 ⚠️ fonts-under-1 MB unverified: OFL font files not in repo yet (`fonts-src/` is gitignored; `npm run fonts`).
  - Lead fixes: merge conflicts (types/package.json/.gitignore), gear slot `trinket`→`accessory` (save state now matches data), skill id `fengxing_lianji`→`jifeng_lianji`.
- ✅ Review 2 (2026-12-09): S3, S5, H3 merged into main. 128 tests + 7 tool tests, build passes.
  - S3 ✅ every PLAN formula tested; open constants in `data/systems.json` (starting values); save migration v2.
  - S5 ✅ same seed → same events; sweep runs the sim. Gauge: fills at (1 + 身法/50)/2 s⁻¹.
  - H3 ✅ 30 generic events (checked: no story content).
  - Lead fixes: H3 events converted to S3's `RandomEventDef` schema (agents had built two schemas); added `requires.businessId` so business-specific events only fire if owned; crit formula changed to 5% + 0.5% × 身法 (PLAN updated; the literal 身法/20 either capped at 身法 9 or gave ~6%); `src/types.ts` split into `src/types/{assets,content,state,systems}.ts`.
- ✅ Review 3 (2026-12-09): S6, S7, H2 fonts merged. 143 tests, build passes; screenshots of hub/map/battle checked, no console errors.
  - S6 ✅ every juice item; 59 fps headless (real iPhone untested). Own tween clock instead of GSAP (needed for hit-stop/slow-mo).
  - S7 ✅ all tab screens at 390×844; script-checked tap targets ≥44 px and text ≥15 px.
  - H2 ✅ fonts 332 KB, but lead's prompt mislabelled the title font (got ZCOOL QingKe HuangYou); being replaced by Noto Sans SC Black (站酷高端黑 isn't OFL).
  - Lead: wired S6 `startBattleScene` into `src/ui/battleLauncher.ts` (instant-sim fallback on error).
- ✅ Review 4 (2026-12-09): S8, S10, H2 font fix, H5 audio merged. 171 tests, build passes; title/creation/story screens checked.
  - S8 ✅ sample script plays every command; title → creation → hub works. S10 ✅ pacing table prints.
  - H5 ⚠️ 7 sounds never triggered (coin, buy, close, error, win, lose, defeat) → fixing. Audio is generated placeholders; precache now 3.2 MB.
  - Fonts ⚠️ subsets predate new strings (fallback glyphs) → moving subsetting into the build.
  - Lead: resolved app/battleLauncher conflicts (audio + S8 boot), wired the story scene's music/sfx hooks to the audio manager.
  - 🔴 Balance: casual beats all 3 bosses in ~0.6 days (targets 3/8/11), active in hours. Far beyond ±30%, so H6 is expanded into a structural rebalance (Sonnet).
- ✅ Review 5 (2026-12-09): S9 ch01–ch15, fonts build-time subsetting + remaining sounds, H4 battle backdrop layers merged. 190 tests, build passes.
  - Lead art batch 1 (~10 credits): 5 unit stills + 5 building stage-1s in manifest (cleaned). Issue: buildings all share the reference's striped awning → batch 2 gives each a distinct silhouette; faint rim glow on units.
  - O4 story review delegated to an Opus session `session_01RNZ1PGW79EKvMgSw1Bvbi3` (SPOILERS: Max must not open it; it reports counts only).
  - Pending Max: 东北 display names for roles/enemies/era 2 (lead proposed a table; ids stay).
- ✅ Review 6 (2026-12-09): S12 rig, S13 VFX, O4 + O4b story review merged; 东北 role names (胖子/打手/快刀/参谋/会计, company titles from era 3; eras 街头/江湖/公司). 200 tests, build passes.
  - Lead fixes: S13 view.ts conflict (kept H5 sounds); story 绝技 borrow their role's FX recipe (`withRoleFallbacks`); battle HUD uses era role titles.
  - ⚠️ Battle 39 fps headless (was 59 before S13): check on a real iPhone; `fxQuality` halves particles.
  - O4 decisions: ch14 time gate dropped (business gate only); boss loss → retry on the map. Story income modifiers live in data/story/effects.json.
  - Art batch 2 (lead, ~18 credits): 4 player looks, 15 story neutral portraits (expressions = neutral stand-ins), card portrait, 4 buildings with distinct silhouettes. Next: batch 3 story backgrounds + district battle backdrops.
  - Part two (after v1): role titles gain military ranks the same way (eraNames).
- ▶️ Assigned (lead-run, started 05:17 UTC): S9 `session_01RNZ1PFsKZJke6o74cfcSsW` (SPOILERS: Max must not open it) · rebalance `session_01RNZ1PHmcKGXwTGaTFwTnJ5` · fonts pipeline + sounds `session_01RNZ1PHZRLp1UMma91a77XB` · H4 art batch 1 (≤25 credits) `session_01RNZ1PK6JVnAHy4XfYsWmCM` · S12 rig `session_01RNZ1PJq4ii3X9Wj9m3hHiP` (05:33) · S13 VFX upgrade `session_01RNZ1PFu8D881d39KYsT3FS` (05:34; Max wants battles to look cool).
- Child sessions have NO Higgsfield tools: the lead generates all art in this session and hands stills/images to tools (H4 batch-1 session told to stop and commit only pipeline fixes).
- Art next: after batch 1, check the Higgsfield house-style (Soul) training cost against the ~720 credits; train only if a small share, else stay on strict refs.
- Next: merge O4 review, art batches 2+ after batch-1 review, S11 polish.
- Lead process: after starting sessions, schedule a check-in (send_later) so finished work is reviewed without waiting for Max.

## Review notes / conventions
- Agents push to their own `claude/*` branch; lead merges into main at review. Agents start each batch from latest `main`.
- `src/systems/format.ts` hard-codes 万/亿/万亿 unit characters: accepted (formatting, not UI copy).
- Patron entries are story content → they go in `data/story/patrons.json` (written in S9 or by the lead), not `data/patrons.json`, which keeps only the generic schema/kinds.

## Decisions made with Max
- Art (2026-12-09): no paid tools. Existing Higgsfield credits only; house-style model if affordable, else strict refs; Higgsfield elements for recurring characters; units = one still + `tools/rig` cut-out animation (S12); VFX in code; contact-sheet review.
- Title 《寒川往事》, Chinese UI, portrait iPhone PWA, fully offline, no monetization.
- Max is a native Chinese reader: write story and copy at full novel level, northeast flavour welcome, no simplification.
- v1 = part one (eras 1–3, 15 chapters, cliffhanger ending). Part two later. No New Game+ yet.
- Pacing: casual player finishes v1 in 1–2 weeks.
- Battles: side-view pixel auto-battles with tap-to-fire 绝技 (Max wants it to feel alive: VFX matter).
- Character creation: name + 4 preset looks.
- Art: cinematic pixel art (Max's pick). Units 48×64, bosses 64×80, virtual res 360×640, Resurrect 64 palette.
- Repo is PUBLIC (nyannnnn/hanchuan-wangshi); GitHub Pages via Actions (Max must set Settings → Pages → Source: GitHub Actions).
- Max must not see the story: he avoids `docs/story/` and `data/story/`.
- Workflow (agreed 2026-12-09, active from review 2): the lead creates and prompts agent sessions itself (create_session/send_message), a fresh session per batch; add a second Sonnet for S7 in parallel with S5→S6; types are split per area in `src/types/`.

## Open items for Max
1. ✅ Portrait: Max picked B (job 2ffa187a…).
2. ✅ Style-lock PNGs downloaded by the lead (Higgsfield CDN downloads work from the cloud now).
3. ✅ GitHub Pages on (Source: GitHub Actions, no custom domain): https://nyannnnn.github.io/hanchuan-wangshi/
4. Put the OFL fonts (站酷高端黑, Fusion Pixel, LXGW WenKai) in `fonts-src/` for `npm run fonts`.

## Higgsfield
- Connector is on Max's claude.ai account. ~720 credits left after the style lock (0.75 credits per image with the default model).
- Always attach style-lock job IDs as references; budget ~270 credits for v1 art (see PLAN → Credit budget).
- Higgsfield result URLs (d8j0ntlcm91z4.cloudfront.net) download fine from the cloud workspace as of 2026-12-09.

## Environment notes
- Cloud workspace: npm/pip work, most other sites are blocked. `npx playwright install` is blocked; use system `/usr/bin/google-chrome` with Playwright for screenshots.
- Push with `git -c push.negotiate=true push`.

## Review 7 — H6 rebalance merged
- Merged H6 (business growth 1.5, level/gear/sweep/fame constants, era 2/3 income, battle maxSeconds 150).
- H6's branch rewrote PLAN.md wholesale (dropped sections, reverted role names). Kept our PLAN and replaced only the formula block and boss paragraph.
- Found a soft-lock: at era-1 growth 1.18 a maxed era-1 squad (≈623) could not beat the era-1 boss (≈680), and breakthroughs need that boss. Era-1 growth lowered to 1.167 (boss ≈609).
- Story boss powers (bosses.json + boss battles in three chapters) rescaled in place to nodePower × bossPowerFactor; boss test un-skipped.
- Sim at 1.167, seeds 1–3: casual bosses at ~1–2 / 2–6 / 5–12 days, finish 8–12 days (target 12–14). Active finishes ≥ day 6.6 but beats early bosses faster than the day-1/3/4 minimums. No stalls. Acceptable for v1; retune after Max's playtest.

## Review 8 — S11 polish merged
- Headless 5v6 rain 44 → ~56 fps (backdrop baked into one cached texture; remaining cost is the colour-grade filter, kept for the look).
- Purchase flash/burst on every buy, press feedback on hub buildings and map nodes, master limiter, safe-area insets on the tab bar.
- Last four placeholders hand-drawn by tools/draw_placeholders.py; char00 stand-in portrait done by the lead. No placeholders left.
- Device-only checklist items handed to Max: home-screen install, airplane-mode relaunch, update on deploy, force-quit resume, fps/warmth, text crispness.

## Review 9 — S14 hub active play + S15 battle look merged
- S14: tap-to-hustle with combo/rush, street walkers, daily brawls, night market, locked-plot hint; save v4 migration; 233 tests pass.
- S15: hero scale/front placement, auras, anticipation/afterimage/smears, stronger 绝技 and KO presentation (render-only; sim unchanged).
- Precache 8.15 MB. Follow-ups queued: battle HUD shows the same portrait for every ally (use role/recruit portraits, S17); unit name labels overlap in crowded fights (S19); S14/S15 still use code-drawn FX + old SFX where the CC0 packs would be better (follow-up commits).

## Review 10 — S16 gacha merged
- 好烟 currency, 递烟招人 gacha with pity, daily goals, achievements, credits screen, game-icons.net icon pipeline (48 icons, CC BY 3.0 credited).
- S14 and S16 both claimed save v4; main had already shipped S14's v4, so S16's fields moved to a v4→v5 migration (SAVE_VERSION 5).
- Applied S16's battle wiring: lifesteal and first-strike passives in sim.ts, gachaUnitMods in squads.ts (tint stays view-only for S17).
- Balance test timeout raised to 90 s (heavier sim). 264 tests, precache 8.3 MB.

## Review 11 — S17 character view + gear drops merged
- Full-screen character view (portrait, sprite stage with tap/long-press skill preview, barks, swipe), portrait roster cards, recruit 外号 + palette variants, affix gear drops with sets and a bag; save v6. 289 tests, precache 8.6 MB.
- S14b/S15b follow-ups never started: those sessions wait for user authorisation and won't act on lead messages. Their items move into new sessions' initial prompts (S15b → S18, S14b → S19).

## Review 12 — S18 formation merged
- Formation screen (3 front / 2 back, save v7), 5 data-driven synergies with HUD badges, enemy traits (迂回 / 横扫 / 盯人, 胖子 taunt overrides), 14 CC0 PVFX clips, per-ally HUD portraits, label/combo overlap fix. 309 tests.
- S18 reported seed 4 stalling at the era-1 boss (squad without 胖子 loses ~94%). Root cause: era bosses sit at ~1.0× a maxed squad, so traits turn them into coin-flips. Fix: era-1 打手 lost 横扫 (era 1 = tutorial, only 迂回), bossPowerFactor 1.3 → 1.2, story bosses rescaled (562 / 916 / 1012).
- Casual seeds 1/2/4 finish at 14.4 / 7.6 / 13.0 days, no stalls. Seed variance stays high; revisit after Max's playtest.
- Known leftover: 绝技 cut-in still shows the stand-in portrait for everyone (→ S19).

## Review 13 — S19 premium pass merged
- 9-slice pixel frames and theme tokens everywhere, motion (transitions, count-ups, staggers), loading bar and title polish, per-brother 绝技 cut-in portraits, CC0 hub effects and layered Kenney sounds for the last placeholders. 313 tests, precache 8.7 MB, no fps regression.
- The overnight lead loop stalled after the usage limit, so S19 waited unmerged until morning. Pacing still misses the casual targets on some seeds (no stalls); retune after Max's playtest.
