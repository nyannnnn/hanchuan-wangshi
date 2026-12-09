# S16 battle wiring (for the lead)

S16 did not touch `src/battle/*` or `src/scenes/hub.ts` (other sessions own them). Gacha 兄弟 already work in battle through their stats
(rarity, 星级, `stat` and `crit` passives are folded into `brotherStats`). Three things need a few lines in `src/battle` once S15 lands:

`gachaUnitMods(b, data)` (`src/systems/gacha.ts`) returns `{ ultimateId?, lifesteal?, firstStrikeGauge?, tint? }` for a gacha 兄弟 (`{}` for others).

1. `squads.ts` `unitFromBrother`: `return { id: b.id, name: b.id, side: 'ally', role: b.role, level: b.level, stats: brotherStats(b, data), ...gachaUnitMods(b, data) };`
   and add the optional fields `lifesteal?: number; firstStrikeGauge?: number; tint?: number` to `BattleUnit` (`ultimateId` exists and `sim.ts` already honours it).
2. `sim.ts` `Fighter`: start `gauge` at `def.firstStrikeGauge ?? 0`; in `hit()` after damage: `if (actor.def.lifesteal) actor.hp = Math.min(actor.maxHp, actor.hp + damage * actor.def.lifesteal)` (emit the hp change like other heals if the view needs it).
3. `unitView.ts`: multiply the unit sheet sprite tint by `tint` (0xffffff = none). FX for the `*_plus` skills: copy the base skill's recipe (`withRoleFallbacks` already maps by role).

Until then lifesteal, first strike and the 绝技 variants (all on 稀有/传说 recruits) are inert in battle; the balance run excludes them.
Not applied or tested here.
