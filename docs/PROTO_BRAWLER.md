# P1 — Brawler prototype (feel test)

Goal: a playable side-scrolling 2.5D street-brawler run that Max tries on his iPhone before we decide to replace the auto-battles in the main chapters. This is a feel test: controls, hit feedback and pacing matter more than content.

Nothing in the existing game changes. The prototype is a separate mode reached from Settings and a debug URL.

## Scope

**Entry**
- `?debug=brawl` URL, and a button in Settings: 「动作模式试玩」 (string in `i18n/zh.json`). Returns to the game when the run ends or the player quits.
- The player picks one brother from the roster (simple list: portrait, name, role). Their role, level, stats and equipped gear set the fighter's numbers.

**Screen (360×640 virtual, portrait, integer-scaled like the rest)**
- Top ~380 px: the street. A side-view floor band with depth (lanes): the fighter moves left/right and up/down inside the band; draw order by y. Use existing battle backgrounds (`bg_battle`) as the backdrop, scrolled or framed per room.
- Bottom: controls. Left: floating virtual joystick (appears where the thumb lands). Right: 攻击 (big), 闪避, 绝技 (fills from hits dealt/taken, glows when ready). HP and 绝技 bars plus room counter at the top.
- Multi-touch: move and attack at the same time.

**Fighter**
- Uses the brother's existing unit sprite sheet animations: idle, walk, attack, hit, ko, skill (`assets/units/*.json`). Flip for facing. No new character art.
- Attack: tap = 3-hit combo (the third hit knocks down). Hold or not needed.
- Dodge: short dash with ~0.25 s invulnerability, short cooldown.
- 绝技: role flavour, one per role is enough: 顶门 ground slam (radial knockdown), 打手 rush of hits forward, 神手 dash-through slash, 军师 thrown volley at range, 账房 coin burst. Reuse existing VFX recipes in `data/fx/` and the cut-in where cheap.
- Gun recruits (looks with gun art in `data/looks.json`): 绝技 is a shot down the lane using the existing gun op art.

**Enemies (reuse enemy unit sprites/palettes the battle scene already uses)**
- 3 types: 混混 (walks in, slow punch), 刀手 (fast lunge with a visible wind-up), 扔瓶子的 (keeps distance, throws an arcing bottle with a ground shadow marker).
- Simple AI: approach in lanes, wind-up telegraph (flash/tint) before every hit, stagger on hit, knockdown on combo finisher, get up.
- Boss: a bigger tinted enemy with 3 telegraphed moves (charge across the lane, ground pound with ring marker, summon 2 adds at half HP). Generic name, no story characters.

**Run structure**
- Room 1 → perk → room 2 → perk → room 3 → perk → boss. Each room locks until its 2–3 waves are cleared, then a 「走」 arrow opens to the right.
- After each room: pick 1 of 3 perks (路数) from a pool of ~8 in `data/brawl/perks.json`, e.g. +20% attack, combo finisher shockwave, lifesteal on hit, dodge leaves a damaging trail, 绝技 charges 30% faster, +1 combo hit, heal 30% now, crits ×2.
- Win: reward screen (some ¥ and 好烟 scaled small, a gear drop through existing `grantEraItem`). Lose: keep half. Rewards go through the existing systems so the prototype is real but minor.

**Juice (CLAUDE.md checklist applies)**
- Every hit: white flash, knockback, damage number (shared TextStyle instances: do NOT create a style object per number, it leaks GPU font pages), small particles, impact sound.
- Combo finisher / crit: hit-stop 60–80 ms, small shake, gold number.
- 绝技: dim, short cut-in or flash, VFX burst, bass hit.
- Boss KO: 0.6 s slow-mo zoom, victory pose. Room clear: banner.

## Architecture

- `src/brawl/sim.ts`: pure, deterministic, seeded (no DOM, no Pixi). Fixed timestep. Entities, positions (x, depth y, height z for knock-up), hitboxes, damage (reuse `damageFormula` idea with the brother's stats), AI state machines, waves, perks. Takes input frames `{ moveX, moveY, attack, dodge, ult }`.
- `src/brawl/view.ts` + `src/brawl/controls.ts`: Pixi rendering and touch input only.
- `data/brawl/*.json`: enemies, waves, perks, boss (content is data). Types in `src/types/brawl.ts`.
- Textures and fonts built once per session (see the `vfx.ts` / `assets.ts` memoization: `Texture.from(canvas)` caches forever).
- No new runtime dependencies. Keep precache under ~10 MB (now ~9.4 MB).

## Out of scope

Replacing chapter battles, map changes, story content, more than one stage, new art, balance against the economy.

## Done when

1. `npm run build` and `npm test` pass; new Vitest tests for the sim: same seed + same inputs give the same result; a combo finisher knocks down; dodge i-frames block a hit; a room only unlocks when its waves are dead; perks apply.
2. Playable at 390×844 in Playwright with scripted touch input from start to boss KO; screenshots of a room fight, perk pick, boss fight, reward screen.
3. Holds ~60 fps on the swiftshader preview with 8 enemies on screen (log frame times); no texture or font growth over a full run (check `Cache` / font page counts before and after).
4. Works offline (PWA) and survives app switch (pause on `visibilitychange`).
5. One commit: `P1: brawler prototype`. No story names or content anywhere.

## Owner direction (added after kickoff, overrides the above)

- **Effects: abundant, cool, premium.** Fitting the story or the realistic tone does not matter here. Every swing gets a trail; every hit gets sparks, a flash and particles; finishers get bursts and shockwave rings. Use pixi-filters (glow, shockwave, bloom, RGB split on big hits) plus afterimages, dust and debris. 绝技 is spectacular: dim, cut-in, speed lines, zoom, shake and bass. Combo counter escalates at 10/20/50. Enemy deaths pop, with coins and sparkles flying out. Stay at 60 fps through pooling and shared styles.
- **Difficulty: hard, as roguelikes are.** Enemies hit hard and the AI is aggressive and flanks. Every attack is telegraphed and dodgeable. Healing is scarce, death ends the run, and the boss takes a few attempts. Fairness: dodge i-frames, no off-screen hits, and brief invulnerability after a knockdown. `?easy=1` debug flag.
