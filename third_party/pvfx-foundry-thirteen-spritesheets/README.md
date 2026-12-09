# PVFX Foundry 1.3

353 pixel-art visual effects for games across 22 families: platformer and action
movement juice, boss telegraphs and AoE indicators, RPG emotes, cozy crafting
and gathering, loot beams and UI feedback, dark fantasy and necromancy, impacts,
slashes, explosions, fire, ice, lightning, holy and shadow magic, nature, water,
wind, smoke, status auras, spell casts and projectiles, sci-fi weapons and
gadgets, and ambient loops and tiling weather. Every effect comes in two style
tiers and two sheet layouts, with exact frame metadata.

You do not need Pixel VFX Studio to use this pack.

## What is new in 1.3

- **100 new effects** across 4 new families and 7 existing families, for 353 in
  all.
  - **Movement (16, new family):** footstep puff, double-jump ring, wall-slide
    sparks, wall-jump kick, skid dust, dodge-roll whoosh, air-dash burst,
    super-jump launch, ground-slide trail, water dive splash, water surface
    ripples, ledge-grab puff, grapple snap, knockback trail, speed lines, and
    swim kick bubbles.
  - **Telegraphs (14, new family):** AoE circle warn and loop, cone warn, line
    warn, donut ring, cardinal cross, meteor shadow, laser sightline, lock-on
    reticle, parry/attack glint, boss roar wave, enrage flare, ground crack
    warn, and danger exclamation.
  - **Emotes (12, new family):** alert `!`, question `?`, thinking `...`,
    anger vein, sweat drop, lightbulb idea, music notes, heart pop, heart break,
    happy sparkles, shock lines, and gloom cloud.
  - **Crafting (14, new family):** forge sparks, quench steam, mining chip,
    tree chop chips, watering splash, crop harvest pop, fishing bobber splash,
    cooking simmer, alchemy bubbles, craft complete, craft fail puff, campfire
    sparks, dig dirt clods, and sickle grass cut.
  - **UI & Loot (+12):** loot rarity beam, XP orb absorb, card reveal flash,
    quest complete, checkpoint lit, lock unlock, guard break, combo flash,
    waypoint beacon, respawn shimmer, interact prompt pulse, and key pickup.
  - **Dark Fantasy & Necromancy (`shadow` +10):** bone spike erupt, bone
    shatter, blood slash, blood nova, soul harvest, spectral chains, necro
    summon circle, grave rise, ghost wisp, and horizontally tileable crimson
    mist.
  - **Complete 8-Element Spell Chains (`projectiles` +8):** flight + impact
    pairs for ice shard, shadow bolt, arcane bolt, and bone spear.
  - **Smoke, Wind, Explosions & Ambient (+14):** seamlessly tileable ash drift
    and underwater caustics, horizontally tileable sunbeams, oil smoke,
    gunpowder smoke, steam burst, wind slash wave, gale tunnel, petal gust,
    shock cone, and holy, shadow, lightning, and shrapnel explosions.
- **Colour variants expanded:** 143 colour variants across 36 effects (up from
  81 across 20), including rarity tiers for `ui/loot-beam` and `ui/card-reveal-flash`,
  role colours for boss telegraphs, potion hues for `crafting/alchemy-bubbles`,
  and elemental melee/movement recolours.
- **Drop-in engine importers:** zero-dependency CC0 editor scripts under
  `importers/godot4/pvfx_import.gd` and `importers/unity/PvfxImporter.cs`.
- **Contact-frame alignment:** the four 1.1 projectile impacts whose flight
  loops were reworked (`holy-lance-impact`, `lightning-bolt-impact`,
  `thorn-shot-impact`, `scifi/plasma-impact`) now match their flight heads on
  frame 0. Their 1.2.0 sheets are kept unchanged in `legacy/1.2.0/`.
- **Web Studio (`pvfx.deimos.studio`):** all 353 effects now expose typed knobs
  (100% coverage) and all 8 elemental spell chains play live in Chain Preview.

## Two style tiers

- `lit`: full colour with additive light and translucent volumes. Glows, smoke
  and heat haze keep soft alpha. Use it for most modern pixel-art games.
- `strict`: a limited palette, banded light, and binary alpha: every pixel is
  either fully opaque or fully transparent. Use it for strict palettes, GIF
  output, or engines without alpha blending.

## What is included

- 353 effects, 235 one-shots and 118 seamless loops, 6,421 frames per tier.
- 143 colour variants of 36 of those effects.
- 1,984 transparent PNG sprite sheets: for each effect or variant and each
  tier, one fixed grid sheet and one trimmed packed sheet.
- A JSON manifest beside every sheet with frame order, exact durations, pivots,
  visible and trim bounds, sheet placements, and per-frame pixel hashes.
- `pack.json`, an index of every effect with its name, description, tags, size,
  timing, loop flag, release or hit time, and variants.
- Drop-in CC0 importer scripts under `importers/godot4/` and `importers/unity/`.
- Earlier sheets for reworked effects under `legacy/1.2.0/` and `legacy/1.0.0/`,
  plus the 0.10.0 release's 44 effects unchanged under `legacy/0.10.0/`.

## Fastest import

Use the bundled `importers/godot4/pvfx_import.gd` or `importers/unity/PvfxImporter.cs`
script, or slice `effects/<family>/<effect>/lit/grid/sprite-sheet.png` into cells
of the effect's `source_size` (8 columns, row-major, nearest-neighbour filtering,
stop at the declared frame count). See `IMPORTING.md` for details and `FORMAT.md`
for the pack contract.

## License

The rendered sprite sheets, bundled metadata, importer scripts, and documents
are dedicated to the public domain under CC0 1.0 Universal. Attribution is
appreciated but not required. A suggested credit is:

> VFX from PVFX Foundry by Studio Deimos

The dedication does not cover Pixel VFX Studio software, effect program source,
or product marks, none of which are included. See `LICENSE.txt` for the exact
scope and legal text, and `THIRD_PARTY_NOTICES.txt` for credits.

## Support & Feedback

Tell us on the itch.io page (`https://nerijs.itch.io/pvfx-foundry`) what your
game needs next. If Foundry helps your project, you can support free updates on
Ko-fi (`https://ko-fi.com/nerijs`) or wishlist our cozy voxel workshop game
**Tinkerpatch** on Steam (`https://store.steampowered.com/app/2507320/Tinkerpatch/`).
