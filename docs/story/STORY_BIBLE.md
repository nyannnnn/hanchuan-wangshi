# 《寒川往事》 STORY BIBLE — SPOILERS

> ⚠️ MAX: DO NOT OPEN. This file is for the building agents only (tasks S8, S9, H4, O4).
> Agents: never repeat anything from this file in chat, commits or summaries to Max.

## 1. Premise

Winter 1998, 寒川市, a fictional northeast steel city in the middle of the 下岗潮. The player character ({player}) is 25. After five years in a northern border reconnaissance unit he is discharged and comes home to find the 寒川第二钢厂 closed, his father laid off and in debt, and the streets run by whoever is hardest. He never planned to enter the 江湖. The 江湖 comes to his family's 烧烤摊 first.

Part one (v1) takes him from a nobody to the most powerful man in 寒川's underworld in about three years of story time (1998 to 2001). At the peak, his patron falls in a provincial campaign and his rival frames him for murder. He has to flee south across the border, with only the 兄弟 who stayed loyal. v1 ends at the border crossing.

**Core theme:** 义 vs 利. Every era offers an easier path that costs loyalty or conscience. The real enemy isn't the street thugs; it's men in suits who use the law as a weapon.

**Content line:** the protagonist never deals drugs, runs scams or trafficks people. 冯世昌 does (drugs through his nightclub), and exposing that is part of the story. Violence is fights with fists, pipes, bricks and the occasional knife; no torture, no gore, no sexual content.

## 2. Voice and style guide

- Dialogue in colloquial northeast Mandarin with light dialect flavor: 嘎哈, 咋整, 整, 削他, 贼(=很), 磕碜, 埋汰, 唠嗑, 哥们儿, 大哥, 老妹儿. Use it for flavor, not in every line.
- Short lines. A scene is 6–14 dialogue lines. Banter between 兄弟 is warm and teasing; threats are calm, not shouty (except 炮哥, who shouts).
- {player} speaks little and plainly; his actions carry weight. He has a soldier's discipline and protects the weak.
- Big moments get one 爽 line, then cut away. Sad moments are understated.
- Narration (旁白) is used for time skips and scene-setting only, in a terse novel style: "那年冬天，钢厂的烟囱第一次不冒烟了。"

## 3. Cast

IDs match the asset manifest. Looks are for portrait and sprite prompts.

### Protagonist
- **{player}** (4 preset looks, all 25, lean and fit, army bearing, short hair; variants: buzz cut / crew cut with an eyebrow scar / slightly longer hair / military cap). Army-green padded coat early, dark leather jacket from era 2, dark suit and long coat in era 3.

### 兄弟
| ID | Name | Role | Joins | Look | Arc |
| --- | --- | --- | --- | --- | --- |
| char_01 | 大刘 (刘铁柱) | 顶门 | ch01 | Huge, round face, laid-off steelworker coat, ushanka hat | Childhood friend. Simple, brave, loyal to the bone. Always at {player}'s side. In ch14 he may sacrifice his freedom for {player}. 绝技: 钢厂铁拳 |
| char_02 | 小六 (陈六) | 身手 | ch02 | Skinny 19-year-old, bleached fringe, oversized tracksuit | Street kid who runs errands at the 录像厅. Cheeky and fast, hot-headed. His impulsiveness nearly gets him killed in ch09. 绝技: 六连踢 |
| char_03 | 老猫 (毛建国) | 军师 | ch04 | 50s, thick glasses, grey cardigan, always smoking | Former union clerk at the steel plant who knows everyone's secrets and debts. Dry humor. The schemer who finds levers on enemies. 绝技: 釜底抽薪 |
| char_04 | 黑子 (赵黑) | 打手 | ch05 | Dark-skinned, broken nose, boxing tape on his hands | Ex-sports-school boxer who fought for 炮哥 to pay debts. Joins after {player} beats and spares him. Quiet, deadly, intensely grateful. 绝技: 重拳出击 |
| char_05 | 周姐 (周婉) | 账房 | ch03 | Early 30s, sharp eyes, perm, red scarf, abacus | Kept the books at the 台球厅. Practical, unsentimental, the only one who scolds {player}. Runs all the money. 绝技: 精打细算 |
| char_06 | 韩冬 | 打手 / 身手 | ch07 | Tall, handsome, army crew cut, old army jacket worn open | {player}'s comrade from the same unit. Brilliant fighter and ambitious. He wants more, faster. 冯世昌 quietly buys him in era 3. In ch15 he either betrays {player} or sacrifices himself, depending on his 义气. 绝技: 侦察兵突袭 |

### Rivals and bosses
| ID | Name | Era | Look | Role |
| --- | --- | --- | --- | --- |
| char_07 | 炮哥 (孙大炮) | 1 boss | Fat, gold chain, leather jacket over a bare chest even in winter, loud | Runs the 老厂区 and 北站 streets; extorts stalls. Loan shark's cousin. Bully who's secretly in debt to 金四爷. Boss fight ch05; flees 寒川 afterward. |
| char_08 | 金四爷 (金万山) | 2 boss | 60s, silver hair, Tang jacket, walking cane, calm | Old-school 社团 big brother of the south side and nightlife. Has a code. Boss fight ch10 (phase 2: fights with his cane). Yields with dignity, retires, and warns {player} about the men in suits. |
| char_09 | 冯总 (冯世昌) | 3 villain | 40s, slicked hair, gold-rimmed glasses, expensive suit, smiling | Real-estate developer, 拆迁 king, backed by 杨副市长. Secretly runs drug sales at his 夜总会 皇朝. The main villain of part one. Frames {player} in ch14. Survives v1. |
| char_10 | 阿彪 | 3 boss | Shaved head, scar across the neck, black suit, butterfly knife | 冯's enforcer. Boss fight ch13. Found dead in ch14 (killed on 冯's orders to frame {player}). |

### Patrons (靠山)
| ID | Name | Look | Role |
| --- | --- | --- | --- |
| char_11 | 秦副局长 (秦振国) | 50s, police uniform or plain jacket, square jaw, tired eyes | Deputy police chief. Pragmatic: wants order on the streets more than justice. First patron (ch07). Detained in a provincial campaign in ch14; his fall leaves {player} exposed. |
| char_12 | 杨副市长 (杨广德) | 50s, neat hair, cadre jacket, warm smile that doesn't reach his eyes | Deputy mayor who backs 冯. Can be courted as a patron in ch12. Uses the provincial campaign to remove 秦 and destroy {player}. |
| char_13 | 林老板 (林啸) | 40s, quiet, expensive watch, smokes a pipe, southern accent | Businessman from the provincial capital in transport and southern border trade. Patron from ch11. Arranges the escape route in ch15. Bridge to part two. |

### Others
| ID | Name | Look | Role |
| --- | --- | --- | --- |
| char_14 | 父亲 (老{surname not used}, called 老爷子) | 60, laid-off steelworker, grey stubble, old work coat | Proud, ashamed of his debt, disapproves of the 江湖 but loves his son. Runs the 烧烤摊 at first. |
| char_15 | 苏晓雨 | 24, ponytail, apron, kind eyes | Childhood friend who runs a small noodle shop in 老厂区. Quiet romance thread, never explicit. Their goodbye at the station in ch15 is the emotional close. |

## 4. Chapters

Format: gate (milestone that unlocks it) → beats → choice/flags → battle → unlocks. Each chapter is 3–8 scenes.

### Era 1 · 街头 (1998 winter)

**ch01 回家** — gate: new game
- Train arrives in snow. Narration over the dead steel plant chimneys. {player} walks home through 老厂区.
- At his father's 烧烤摊, 炮哥's men are smashing it for "管理费". 大刘 is trying to stop them and getting beaten.
- Tutorial battle: {player} + 大刘 vs 3 混混.
- Father, ashamed, explains the debt (borrowed for {player}'s mother's funeral two years ago, from 炮哥's cousin).
- {player}: "这摊子，以后我来看。" 大刘 joins.
- Unlocks: 烧烤摊, battle tutorial, hub.

**ch02 第一笔钱** — gate: 烧烤摊 level 5
- Business picks up. {player} pays the first installment.
- At the 录像厅, 小六 is being beaten for stealing tapes. {player} steps in (battle vs 4 混混). 小六 sticks to him like a puppy and joins.
- 苏晓雨 brings noodles to the stall; she and {player} catch up. Light, warm.
- Unlocks: 录像厅, 小弟 recruiting.

**ch03 台球厅** — gate: take node 老厂区-3
- A small gang runs the 北站 台球厅 into the ground. {player} takes it over (battle).
- 周姐 refuses to leave: she's kept the books for years and knows where the money leaks. She joins.
- **Choice:** keep the old staff (义: 周姐 +10 义气, flag `ch03_kept_staff`) or bring in your own people (利: +20% 台球厅 income for the era).
- Unlocks: 台球厅, 修车铺.

**ch04 老猫** — gate: 名声 rank 小有名气
- 老猫 seeks out {player} at the 台球厅. He lays out 炮哥's weakness: 炮哥 owes 金四爷 money and is squeezing the stalls to pay it.
- Plan: cut 炮哥's income by taking his streets one by one until he has to face {player}.
- 老猫 joins. Introduces the idea that brains beat fists.
- Unlocks: 小卖部, district 北站.

**ch05 北站货场** (era 1 boss) — gate: take every node in 老厂区 and 北站
- 炮哥 calls {player} out to the 北站 freight yard at night in heavy snow.
- Boss battle: 炮哥 + 黑子 + 混混. Phase 2: 炮哥 grabs a steel bar and rages.
- After: 黑子 is down. **Choice:** spare him and pay off his debts (黑子 joins at 义气 90, flag `ch05_paid_heizi`) or spare him and simply let him go (he still shows up later and joins at 义气 60).
- 炮哥 flees 寒川. Father's debt is cancelled. Father: "你爹这辈子没求过人。……谢了。"
- Narration: "那一年，北站的人开始叫他'哥'。"
- Unlocks: Era 2.

### Era 2 · 社团 (1999)

**ch06 立棍** — gate: era 2 start
- {player} formally founds his crew. **Choice of name** (cosmetic, used in dialogue via `{gang}`): 北站帮 / 寒川兄弟会 / 铁北会.
- 金四爷 invites {player} to his 洗浴中心. A tense, polite meeting: 金 sets the rules of the south side ("北边的事我不管，南边的规矩你得守。").
- Unlocks: KTV, 洗浴中心 (own branch), district 南市场.

**ch07 战友** — gate: KTV level 5
- 韩冬 turns up at the KTV: discharged, broke, cocky. A joyful reunion. Sparring scene (battle: {player} vs 韩冬, friendly). He joins.
- 老猫 arranges a dinner with 秦副局长. 秦 offers a deal: keep the streets quiet, no drugs, no dead bodies, and his men will look the other way. Patron system unlocks.
- Unlocks: patrons, heat raids.

**ch08 南市场** — gate: take 2 nodes in 南市场
- 金四爷's lieutenants hit back. 韩冬 pushes for a night raid; 老猫 urges talks.
- **Choice:** night raid (fast: take 2 nodes at once, +30 heat, 韩冬 +10 义气, flag `ch08_raid`) or negotiate (slower, +名声, 老猫 +10 义气).
- Battle either way (raid battle or an ambush during talks).
- Unlocks: 迪厅, 货运站.

**ch09 小六出事** — gate: 名声 rank 一方大哥
- 小六, showing off, goes alone to collect a debt in 河沿 and is ambushed. A phone call; blood in the snow.
- Rescue battle (timed feel, harder than usual).
- 小六 survives, badly hurt. Hospital scene: 大刘 cries; {player} sits up all night.
- 老猫 discovers the attackers were paid by 冯世昌's people, posing as 金四爷's men, to start a war. First mention of 冯.
- **Choice:** tell 金四爷 the truth (flag `ch09_told_jin`, softer ch10 dialogue, 金 respects you more) or use the war to take the south side.
- Unlocks: 典当行, district 河沿.

**ch10 洗浴中心** (era 2 boss) — gate: take every node in 南市场 and 河沿
- The war comes to a head at 金四爷's 洗浴中心.
- Boss battle: 金's top fighters, then 金四爷 himself (phase 2: cane fighting, very stylish).
- 金 yields: "江湖老了，我也老了。" He retires and gives {player} a warning: "真正吃人的不是江湖，是穿西装的。" (If `ch09_told_jin`, he adds that 冯 is the one to watch, and gives 黑子 a pair of his old boxing gloves → 黑子 突破 item.)
- Narration: "1999年的最后一场雪，整个寒川的夜，都是他的了。"
- Unlocks: Era 3.

### Era 3 · 商会 (2000–2001)

**ch11 洗白** — gate: era 3 start
- {player} registers a company (name uses `{gang}`). Suits, an office, contracts. 周姐 runs it.
- A banquet at the city's best hotel. {player} meets 林老板 (quiet, interested, gives his card) and 冯世昌 (charming, offers a partnership in 拆迁). 老猫 whispers: "这人笑起来，眼睛不笑。"
- Unlocks: 拆迁公司, 砂石场, contracts, district 新区. 林老板 becomes available as a patron.

**ch12 两条船** — gate: 拆迁公司 level 5
- 杨副市长 invites {player} to tea and hints at huge contracts.
- **Choice:** court 杨 (flag `ch12_yang`, big contracts, 秦's 人情 −) or refuse and stay with 秦 (名声 +, harder economy).
- 冯 begins forced demolition in 老厂区, {player}'s childhood streets, including 苏晓雨's noodle shop. {player} sends 兄弟 to protect the residents (battle vs 冯's demolition thugs).
- 老猫 learns 冯's 夜总会 皇朝 is a drug point. 韩冬 is oddly reluctant to act (foreshadowing).
- Unlocks: 酒店, 运输公司.

**ch13 皇朝** (era 3 boss) — gate: take every node in 新区 and 开发区
- {player} raids 皇朝 to expose the drugs and get the evidence.
- Boss battle: 阿彪 and 冯's men inside the neon club (red grade, strobe lights).
- {player} takes 冯's ledger. 秦副局长 seizes the drugs. A huge win.
- 名声 reaches 寒川一霸. Peak-of-power montage: businesses lit up, 兄弟 laughing at a banquet, 苏晓雨 smiling at her rebuilt shop.
- Unlocks: 建筑工程队, final era content.

**ch14 风向变了** — gate: 建筑工程队 level 5 (or 3 days after ch13)
- News on TV: a provincial anti-corruption and anti-gang campaign. 秦副局长 is detained. (If `ch12_yang`: 杨 smiles on TV announcing the campaign.)
- Heat jumps to 100. Businesses start getting raided.
- 阿彪 is found dead behind 皇朝, killed with a knife that belongs to {player}'s crew (stolen by someone inside; it's 韩冬, revealed in ch15). The police issue a warrant for {player}.
- **Choice:**
  - **Hide** (flag `ch14_hide`): 大刘 turns himself in, claiming he did it, to buy {player} time. 大刘 stays in jail (not in the escape party).
  - **Confront 冯** (flag `ch14_confront`): a rain-soaked battle at 冯's construction site; 冯 escapes in a car as police sirens close in; 小六 is hurt again (he's in the escape party but starts the next part injured).
- 周姐 burns the books. 老猫 says the ledger is now the only thing that can bring {player} back one day.

**ch15 跑路** (v1 finale) — gate: end of ch14
- 林老板 calls: a freight train south to the border province tonight, then a contact across the border.
- **Loyalty check:** every 兄弟 with 义气 ≥ 60 comes with {player}; the rest say goodbye (each gets a short farewell line). 大刘 always comes unless `ch14_hide`.
- 苏晓雨 comes to the station. She can't go. {player} gives her his army medal: "等我回来。"
- **韩冬 branch:**
  - 韩冬 义气 < 90: he has sold the route to 冯. Ambush at the freight yard: final battle vs 冯's men, then 韩冬 as the last boss (phase 2: "你什么都有了，我呢？"). After he's beaten, {player} lets him live: "滚吧。下次见面，别叫我哥。" (flag `ch15_handong_traitor`)
  - 韩冬 义气 ≥ 90: he confesses that 冯 tried to buy him and that he stole the knife, then stays behind to hold off the police and 冯's men so the train can leave. Final battle is vs 冯's men; 韩冬's fate is left unknown. (flag `ch15_handong_sacrifice`)
- The train pulls out in snow. Dawn: the escape party crosses the border river on foot.
- Narration: "那一年，他二十八岁。寒川的雪留在了身后，前面是另一片江湖。"
- Title card: 第一部 · 完. Teaser: jungle mountains, a military checkpoint, a stranger in uniform: "林老板的人？跟我走。"
- Save all flags for part two.

## 5. Flags summary
`ch03_kept_staff`, `ch05_paid_heizi`, `gang_name`, `ch08_raid`, `ch09_told_jin`, `ch12_yang`, `ch14_hide` / `ch14_confront`, `ch15_handong_traitor` / `ch15_handong_sacrifice`, plus the escape party list (which 兄弟 followed).

## 6. Boss battle specs
| Chapter | Boss | Notes |
| --- | --- | --- |
| ch05 | 炮哥 (64×80) + 黑子 | Snow, freight yard, sodium lamps |
| ch10 | 金四爷 (64×80) | Bathhouse steam, warm gold light; phase 2 cane |
| ch13 | 阿彪 (64×80) | Neon club, red grade, strobes |
| ch15 | 韩冬 (traitor branch only) | Freight yard, snow, train headlights |

## 7. Seeds for part two (do not resolve in v1)
- 林老板's border contacts lead to a commander of an armed group in the fictional border country (part two's setting; name to be decided).
- 冯's ledger is the leverage for the eventual return to 寒川.
- 冯世昌 and 杨广德 are unpunished.
- 大刘 is in jail (hide branch), or 韩冬's fate is unknown (sacrifice branch).
- 苏晓雨 and the army medal.
- Final game ending (later): {player} returns with power, settles scores, and offers his 兄弟 and the people of 老厂区 a new life.

## 8. Asset notes for story content
- Story backdrops (about 20): train platform in snow; dead steel plant gate; 老厂区 street; father's 烧烤摊; 录像厅 interior; 台球厅; 北站 freight yard at night; 金四爷's 洗浴中心 lobby; KTV corridor; hospital corridor; 河沿 riverside in snow; hotel banquet hall; office; tea house; demolition site in 老厂区; 皇朝 nightclub; TV news screen; construction site in rain; railway station at night; border river at dawn; teaser jungle checkpoint.
- Each named character needs a card portrait and half-body expressions: neutral plus 1–2 that fit their arc (angry, smiling, hurt, cold).
