# Changelog

## 1.3.0 — 2026-12-01

- **100 new effects**, growing the library from 253 to **353 effects** across
  **22 families**: 235 one-shots and 118 seamless loops, 6,421 frames per tier
  and layout.
  - **Movement (16, new family):** `movement/footstep-puff`, `double-jump-ring`,
    `wall-slide-sparks`, `wall-jump-kick`, `skid-dust`, `dodge-roll-whoosh`,
    `air-dash-burst`, `super-jump-launch`, `ground-slide-trail`,
    `water-dive-splash`, `water-surface-ripples`, `ledge-grab-puff`,
    `grapple-snap`, `knockback-trail`, `speed-lines`, `swim-kick-bubbles`.
  - **Telegraphs (14, new family):** `telegraphs/aoe-circle-warn`,
    `aoe-circle-loop`, `aoe-cone-warn`, `aoe-line-warn`, `aoe-ring-donut`,
    `aoe-cross-warn`, `meteor-shadow`, `laser-sightline`, `lock-on-reticle`,
    `attack-glint`, `boss-roar-wave`, `enrage-flare`, `ground-crack-warn`,
    `danger-exclamation`.
  - **Emotes (12, new family):** `emotes/alert-exclaim`, `question-mark`,
    `thinking-dots`, `anger-vein`, `sweat-drop`, `lightbulb-idea`,
    `music-notes`, `heart-pop`, `heart-break`, `happy-sparkles`,
    `shock-lines`, `gloom-cloud`.
  - **Crafting (14, new family):** `crafting/forge-sparks`, `quench-steam`,
    `mining-chip`, `tree-chop-chips`, `watering-splash`, `crop-harvest-pop`,
    `fishing-bobber-splash`, `cooking-simmer`, `alchemy-bubbles`,
    `craft-complete`, `craft-fail-puff`, `campfire-sparks`, `dig-dirt-clods`,
    `sickle-grass-cut`.
  - **UI & Loot (+12):** `ui/loot-beam`, `xp-orb-absorb`, `card-reveal-flash`,
    `quest-complete`, `checkpoint-lit`, `lock-unlock`, `guard-break`,
    `combo-flash`, `waypoint-beacon`, `respawn-shimmer`,
    `interact-prompt-pulse`, `key-pickup`.
  - **Dark Fantasy & Necromancy (`shadow` +10):** `shadow/bone-spike-erupt`,
    `bone-shatter`, `blood-slash`, `blood-nova`, `soul-harvest`,
    `spectral-chains`, `necro-summon-circle`, `grave-rise`, `ghost-wisp`,
    `crimson-mist` (x-tileable).
  - **Projectiles (+8):** `projectiles/ice-shard-{flight,impact}`,
    `shadow-bolt-{flight,impact}`, `arcane-bolt-{flight,impact}`,
    `bone-spear-{flight,impact}` — completing all 8 elemental spell chains.
  - **Smoke, Wind, Explosions & Ambient (+14):** `smoke/ash-drift`
    (xy-tileable), `oil-smoke`, `gunpowder-smoke`, `steam-burst`;
    `wind/wind-slash-wave`, `gale-tunnel`, `petal-gust`, `shock-cone`;
    `explosions/holy-explosion`, `shadow-explosion`, `lightning-explosion`,
    `shrapnel-blast`; `ambient/underwater-caustics` (xy-tileable),
    `ambient/sunbeams` (x-tileable).
- **Colour variants expanded:** 143 variants across 36 effects (+62 new
  variants across 16 effects, including rarity beams, telegraph roles, potion
  brews, laser swords, and elemental melee/movement recolours).
- **Drop-in engine importers:** bundled CC0 scripts for Godot 4
  (`importers/godot4/pvfx_import.gd`) and Unity
  (`importers/unity/PvfxImporter.cs`).
- **Reworked contact frames (4):** `projectiles/holy-lance-impact`,
  `projectiles/lightning-bolt-impact`, `projectiles/thorn-shot-impact`, and
  `scifi/plasma-impact` updated so frame 0 matches their reworked flight heads.
  Their 1.2.0 sheets are kept unchanged in `legacy/1.2.0/`. Every other 1.2
  effect is byte-identical to 1.2.0.
- **100% Web Studio customization:** added typed `meta.knobs` (zero pixel
  drift) to the last 11 knobless effects so all 353 effects are customizable in
  `pvfx.deimos.studio`, alongside all 8 elemental spell chains.

## 1.2.0 — 2026-11-17

- 100 new effects, for 253 in all across 18 families: 167 one-shots and 86
  seamless loops, 4,838 frames per tier and layout.
- Every 1.1 effect and colour variant is pixel-identical to 1.1.0.

## 1.1.0 — 2026-11-16

- 52 new effects, for 153 in all across 18 families: spell sets, `scifi`,
  `ambient`, 81 colour variants of 20 effects, and 12 quality reworks (1.0
  sheets archived in `legacy/1.0.0/`).

## 1.0.0 — 2026-11-03

- Initial deterministic effect-program library: 101 effects across 16 families
  in `lit` and `strict` tiers, with `legacy/0.10.0/` preserved.
