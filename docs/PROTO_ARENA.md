# P2 — Action roguelike feel test (top-down arena)

Goal: find out whether a fast, flashy top-down action roguelike (dash, chain spells, swarming enemies) feels great on Max's iPhone 16 Pro Max at 60 fps, before building a full mode. **Feel is the only goal.** One arena, endless escalating waves, no rooms, story or economy.

P1 (side-view platformer) stays in the game for now; P2 is a second entry next to it. Our own characters, spells and look — the genre only, no copying of any existing game.

## Entry and screen
- Settings button 「街斗试玩」 and `?debug=arena` (strings in `i18n/zh.json`). Roster pick reused from P1.
- **Landscape**, 640×360 virtual, integer-scaled, nearest-neighbour (P1's `src/brawl/dims.ts` and rotation code reused). A portrait-held phone shows a "turn your phone" card instead of rotating the stage.
- Camera follows the player with slight look-ahead in the move direction; arena about 2×2 screens with walls and a few obstacles (reuse battle backgrounds as a floor/backdrop tile).
- **Characters are bigger than P1**: draw sprites at 2× (48×64 → 96×128 on the 640×360 stage) so the fighter is about a quarter of screen height (in P1 it was about a sixth, which read too small). Enemies 1.5–2×.
- Side-view sprites flip left/right by facing; moving up/down uses the walk animation (no new art).

## Feel targets (the spec for "snappy")
- **Movement**: full speed in ≤ 60 ms (near-instant acceleration), stop in ≤ 50 ms, no sliding. Speed ≈ 2.2 screen-heights per second.
- **Joystick**: floating, appears under the thumb anywhere on the left half; small dead zone (8%); direction is read every frame.
- **Dash**: instant on press (same frame), ~110 px in 0.12 s, 0.15 s invulnerable, 2 charges that refill in 0.6 s each. Dash cancels any attack recovery. Afterimages + dust burst + whoosh.
- **Input buffer**: a button pressed up to 120 ms early fires as soon as it can. Attacks never eat input.
- **Hit-stop** 40–70 ms on heavy hits, 0 on light hits (light hits must never stall movement).

## Combat
- **Aim**: auto-aim at the nearest enemy within range, else the move direction. Optional twin-stick (`?twin=1`): right half of the screen becomes an aim stick for skills.
- **Four buttons** (right side, smaller than P1, arc layout so the thumb rolls between them):
  1. 普攻: fast 3-hit melee chain (or a quick shot for ranged roles), tap-spam friendly.
  2. 冲击: a dash-strike skill (dash forward through enemies, damaging along the path), 2 s cooldown.
  3. 招牌: role signature, 4–6 s cooldown. 顶门 shockwave slam (ring knockback), 打手 spinning flurry (hold to keep spinning while moving), 神手 blade fan (5 projectiles), 军师 orbiting talismans (3 orbit for 4 s), 账房 coin storm (homing coins). Gun recruits: piercing rifle shot with screen kick.
  4. 绝技: fills from damage; screen-clear spectacle (dim, portrait cut-in, speed lines, huge VFX burst, zoom, shake, bass hit). Reuse P1's DOM cut-in.
- Skills can be chained: casting during another skill's recovery cancels it. Cooldowns shown as radial fills on the buttons.
- **Combo meter**: hits within 1.5 s chain; the counter escalates in size/colour at 10/25/50/100 and adds +2% damage per 10 (cap +20%).

## Enemies and waves (endless, escalating every 30 s)
- 4 types reusing existing enemy sprites/palettes, scaled and tinted:
  - 混混 swarmers: rush in groups, weak, die in 1–2 hits (the "mow down" fodder).
  - 刀手: telegraphed lunge (red line on the ground for 0.4 s).
  - 扔瓶子的: lobs bottles at the player's predicted position (circle marker, 0.6 s).
  - 壮汉 (elite every 60 s): big, slow, ground-slam ring (0.7 s marker), takes 25+ hits, knockback-resistant.
- Wave director: spawn from off-screen edges, never inside the view; cap ~40 enemies on screen.
- Hard: a few hits kill, no healing except a rare drop from elites. Every enemy attack is telegraphed and dodgeable with the dash. Brief invulnerability after taking a hit. Score = survival time + kills; best score saved.
- `?easy=1` debug flag.

## Effects (abundant, premium; tone does not matter)
- Every swing: slash arc. Every hit: flash, sparks, small shake, damage number (shared TextStyles). Kills: pop burst + coins scatter + small screen pulse when 5+ die within 0.3 s.
- Skills: glow trails, additive particles, shockwave filter on slams, RGB split on big hits, bloom on the ult. Dash: afterimages and dust. Enemy telegraphs: clean bright markers (red = danger), readable through effects.
- Use the full VFX library in `data/fx/` and `assets/` (reuse P1's pooled `layer.spawn` and `FloatingNumbers`).
- Effects never hide telegraphs: telegraphs draw on top of particles.

## Architecture
- `src/arena/sim.ts` pure and seeded (fixed 60 Hz step); `view.ts`, `controls.ts`, `scene.ts`; content in `data/arena/*.json`; types in `src/types/arena.ts`. Reuse P1 modules (controls, dims, FX layer, numbers, cut-in, roster picker, payBrawl) by importing them, not copying; move shared bits to `src/action/` if cleaner.
- Pool everything (enemies, projectiles, particles, numbers). Textures and fonts built once per session. No new dependencies. Precache stays under ~10 MB.

## Out of scope
Rooms, perks, bosses, economy rewards (beyond a tiny ¥ score payout via payBrawl), story, new art, native wrapper.

## Done when
1. `npm run build` and `npm test` pass. Sim tests: same seed + inputs → same result; dash is invulnerable and has 2 charges; input buffer fires a button pressed during recovery; skill cancel works; enemies only spawn off-screen; telegraph always precedes damage.
2. Measured feel: log time from input to first moved frame (target ≤ 1 frame) and dash start (same frame).
3. 60 fps with 40 enemies + effects on the swiftshader preview (p95 ≤ 17 ms); no texture/font growth across 3 full runs (multi-run check, not just steady state).
4. Screenshots at 844×390, DPR 2: swarm fight, dash afterimages, signature skill, ult cut-in, elite slam telegraph, death/score screen.
5. One commit `P2: arena feel test` (follow-ups allowed). No story names or content.
