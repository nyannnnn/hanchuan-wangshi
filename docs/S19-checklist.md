# S19 report: Testing checklist (container run)

Environment: headless Chrome (swiftshader, no GPU), Playwright, 390×844 @2×. "needs-device" = cannot be judged without a real iPhone.

| Item | Result | How |
| --- | --- | --- |
| Add to Home Screen icon/name, full-screen | needs-device | manifest and meta tags unchanged; install itself is iOS-only |
| Airplane mode relaunch | **pass** (headless) | service worker registered, context set offline, reload boots to the hub (`?dev=rich`). Real airplane-mode relaunch still needs-device |
| New deploy updates on next online launch | needs-device | `registerSW({ immediate: true })` unchanged; precache manifest changes every build |
| Force-quit mid-battle / mid-chapter resumes | pass (logic) / needs-device | save round-trip tests in `core.test.ts`; actual force-quit is device-only |
| Export, reset, import restores run; garbage rejected | pass | `core.test.ts` (save/export/import) |
| 1 h offline earns formula ±1 %, 8 h cap, clock-back gives 0 | pass | `core.test.ts` / `systems.test.ts` offline cases |
| Every business, role, gear tier, turf node appears and works | pass | `data.test.ts`, `systems.test.ts`, `s17.test.ts`; balance sim clears 30/30 nodes |
| Heat raids and crackdown thresholds, recovery | pass | `systems.test.ts` |
| 义气 effects at 80+ and below 30 | pass | `systems.test.ts` |
| Patron requests time out and pay out | pass | `systems.test.ts` (patron cases) |
| Money in 万 / 亿 / 万亿 | pass | `format.test.ts` |
| Same seed same result; sweep matches watched battle | pass | `battle.test.ts`, `s15sim.test.ts`, `s18.test.ts` |
| 绝技 tap, auto, 2x, skip | pass | `battleview.test.ts`; 绝技 cut-in captured in `docs/s19/after/battle-cutin.png` |
| Every juice item fires | pass (headless) | hit stats and fx log from `?debug=battle` (`__fxLog`); cut-in screenshot; feel is needs-device |
| Steady 60 fps, full 5v6 in rain | needs-device | headless swiftshader median 50.5 fps high / 53.0 low (before S19: 48.8 / 51.5), so no regression; real 60 fps needs a phone |
| Story: all 15 chapters play, name inserted, choices, no soft-lock | pass (automated only) | `story.test.ts`, `storyscripts.test.ts`, `storyeffects.test.ts` (content not reviewed here, Opus-only item) |
| Balance simulator hits pacing targets | **fail (unchanged)** | `docs/s19/balance.txt`: casual final 14.42 d (target 12–14), era 2 boss 9.42 d (≤ 8), first turf 6.0 min. Identical to main at LEAD review 12; S19 changes no data or systems. Retune after Max's playtest |
| Assets palette-locked, no blurry scaling | pass | `tests/s19.test.ts`, `tools/draw_ui.py` asserts every pixel; `npm run test:tools` (23 python tests) OK; frames use `image-rendering: pixelated` |
| Nothing under notch / home bar, 375×667 / 390×844 / 430×932 | pass at 0 inset, needs-device for real insets | no horizontal overflow, nav bottom = viewport bottom at all three sizes (`docs/s19/after/safe-*.png`); layout uses `--safe-*` env insets, which headless Chrome cannot emulate |
| Chinese text crisp everywhere | needs-device | fonts and glyph subsets unchanged (no new UI strings, fonts not regenerated) |
| 15 min play not warm | needs-device | |

Numbers: precache 8732 KiB (8.53 MiB; budget 10 MB; main was 8672 KiB). fps medians of 3 runs, 6 s each, rain, 5v6, auto 绝技.
