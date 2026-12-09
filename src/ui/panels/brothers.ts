// 兄弟 tab: roster grid, detail page (stats, gear, assignment, level-up) and recruiting 小弟.
import type { BrotherState } from '../../types';
import {
  assign, breakthrough, breakthroughBlock, brotherPower, brotherStats, buyGear, currentEra, equipGear, findBrother,
  gearItemId, gearPrice, gearTier, levelUp, levelUpCost, ownedNodes, payBrother, recruit, recruitCost, recruitableRoles,
  discounted, squadMembers, squadPower, type GameData,
} from '../../systems';
import { formatMoney } from '../../systems/format';
import type { Ui } from '../context';
import { btn, buyFx, failText, h, toast, refuse } from '../dom';
import { t } from '../i18n';
import { brotherName, businessName, nodeName, brotherTitle } from '../names';
import { sheetHeader } from '../shell';
import { gachaCard } from '../../systems';
import { iconImg, rarityStyle, recruitPortrait, starsEl } from '../portraits';
import { renderRecruitSection } from './gacha';

let openId: string | null = null; // detail page being shown
let section: 'roster' | 'recruit' = 'roster'; // 兄弟 tab sub-section (S16: 招人)

const STAT_KEYS = ['attack', 'vitality', 'agility', 'wisdom'] as const;

function assignmentText(ui: Ui, b: BrotherState): string {
  const { data } = ui.game;
  const a = b.assignment;
  switch (a.kind) {
    case 'squad': return t('brothers.squad');
    case 'manager': return t('brothers.manages', { name: businessName(data, a.businessId) });
    case 'guard': return t('brothers.guards', { name: nodeName(data, a.nodeId) });
    case 'favor': return t('brothers.onFavor');
    default: return t('brothers.idle');
  }
}

function loyaltyBar(ui: Ui, b: BrotherState): HTMLElement {
  const { data } = ui.game;
  const cls = b.loyalty >= data.loyalty.highThreshold ? 'high' : b.loyalty < data.loyalty.lowThreshold ? 'low' : '';
  const fill = h('div', `bar-fill ${cls}`);
  fill.style.width = `${Math.min(100, Math.max(0, b.loyalty))}%`;
  return h('div', 'bar', fill);
}

function portrait(ui: Ui, b: BrotherState): HTMLElement {
  const gc = b.kind === 'gacha' ? gachaCard(b, ui.game.data) : null;
  if (gc) {
    const el = recruitPortrait(ui.game.data, gc.recruit);
    rarityStyle(el, gc.rarity);
    el.classList.add('rarity-frame');
    return el;
  }
  // placeholder card portrait: role-coloured box with the role's first character
  const role = brotherTitle(ui.game.data, b, ui.game.state);
  const idx = ui.game.data.roles.roles.findIndex((r) => r.id === b.role);
  const el = h('div', `portrait role-${idx}`, h('span', 'portrait-glyph', role.slice(0, 1)));
  return el;
}

export function renderBrothers(ui: Ui): HTMLElement {
  const { game } = ui;
  if (openId && !findBrother(game.state, openId)) openId = null; // left or removed
  if (openId) return renderDetail(ui, openId);
  const inner = section === 'recruit' ? renderRecruitSection(ui) : renderRoster(ui);
  inner.prepend(sectionTabs(ui));
  return inner;
}

/** 兄弟 | 招人 switch at the top of the tab. */
function sectionTabs(ui: Ui): HTMLElement {
  const seg = h('div', 'seg section-tabs');
  for (const [id, key] of [['roster', 'gacha.rosterTab'], ['recruit', 'gacha.tab']] as const) {
    seg.append(btn(t(key), () => { section = id; ui.refresh(); }, { kind: section === id ? 'primary' : 'plain' }));
  }
  return seg;
}

// --- roster ------------------------------------------------------------------

function renderRoster(ui: Ui): HTMLElement {
  const { game } = ui;
  const { state, data } = game;
  const squad = squadMembers(state);
  const wrap = h('div', 'panel-inner');
  wrap.append(
    h('div', 'sign page-head',
      h('h1', 'page-title', t('brothers.title')),
      h('div', 'page-sub', `${t('brothers.squadCount', { n: squad.length, max: data.battle.squadMax })} · ${t('brothers.squadPower', { power: Math.round(squadPower(squad, data)) })}`)),
  );
  if (state.brothers.length === 0) wrap.append(h('div', 'paper empty', t('brothers.empty')));
  const grid = h('div', 'roster');
  for (const b of state.brothers) {
    const gc = b.kind === 'gacha' ? gachaCard(b, data) : null;
    const card = h('button', `bcard paper tap${gc ? ' gacha-card' : ''}`,
      portrait(ui, b),
      h('div', 'bcard-name', brotherName(state, b, data)),
      gc ? h('div', 'bcard-rar', iconImg(gc.rarity.badge), starsEl(gc.stars, data.gacha.maxStars)) : null,
      h('div', 'bcard-meta', `${brotherTitle(data, b, state)} · ${t('hub.level', { n: b.level })}`),
      h('div', 'bcard-loy', h('span', 'k', t('resource.loyalty')), loyaltyBar(ui, b)),
      h('div', `bcard-tag tag-${b.assignment.kind}`, assignmentText(ui, b)),
    );
    card.type = 'button';
    if (gc) rarityStyle(card, gc.rarity);
    card.addEventListener('click', () => {
      openId = b.id;
      ui.refresh();
    });
    grid.append(card);
  }
  wrap.append(grid);
  wrap.append(
    h('div', 'btn-row sticky',
      btn(t('brothers.recruit'), () => openRecruit(ui), { kind: 'primary', wide: true, sub: formatMoney(recruitCost(state, data)) }),
    ),
  );
  return wrap;
}

function openRecruit(ui: Ui): void {
  const { game, shell } = ui;
  const { state, data } = game;
  const draw = () => {
    const era = currentEra(state, data);
    const cost = recruitCost(state, data);
    const roles = recruitableRoles(state, data);
    const body = h('div', 'sheet-body', sheetHeader(t('brothers.recruitTitle'), shell.closeSheet));
    if (!era.recruiting) body.append(h('div', 'note danger', t('brothers.recruitClosed')));
    body.append(h('div', 'note', t('brothers.recruitCost', { cost: formatMoney(cost) })));
    for (const r of data.roles.roles) {
      const allowed = roles.includes(r.id);
      body.append(
        h('div', 'row',
          h('div', 'row-main', h('div', 'row-title', r.name), h('div', 'row-sub', t(`brothers.roleDesc.${r.id}`))),
          btn(t('brothers.recruit'), () => {
            const res = game.withRng((rng) => recruit(state, r.id, rng, data));
            if (!res.ok) return refuse(failText(res.reason));
            buyFx();
            toast(t('brothers.recruited', { role: r.name }));
            game.changed();
            draw();
            ui.refresh();
          }, {
            kind: 'primary', sub: formatMoney(cost),
            disabled: !allowed || !era.recruiting || state.money < cost,
            reason: !allowed ? t('brothers.recruitRank') : !era.recruiting ? t('brothers.recruitClosed') : t('toast.noMoney'),
          }),
        ),
      );
    }
    shell.openSheet(body);
  };
  draw();
}

// --- detail ------------------------------------------------------------------

function gearName(data: GameData, itemId: string): string {
  const tier = gearTier(itemId);
  const slot = data.gear.slots.find((s) => itemId.startsWith(`${s}_t`)) ?? 'weapon';
  return t('brothers.slotItem', {
    tier: data.gear.tiers.find((x) => x.tier === tier)?.name ?? `T${tier}`,
    slot: t(`brothers.slots.${slot}`),
  });
}

function renderDetail(ui: Ui, id: string): HTMLElement {
  const { game } = ui;
  const { state, data } = game;
  const b = findBrother(state, id) as BrotherState;
  const done = (msg?: string) => {
    if (msg) toast(msg);
    game.changed();
    ui.refresh();
  };
  const wrap = h('div', 'panel-inner');
  const stats = brotherStats(b, data);
  const high = b.loyalty >= data.loyalty.highThreshold;
  const low = b.loyalty < data.loyalty.lowThreshold;

  wrap.append(
    h('div', 'sign page-head',
      btn(t('brothers.back'), () => {
        openId = null;
        ui.refresh();
      }),
      h('h1', 'page-title', brotherName(state, b, data))),
    h('div', 'paper block hero',
      portrait(ui, b),
      h('div', 'hero-info',
        h('div', 'hero-line', `${brotherTitle(data, b, state)} · ${t('hub.level', { n: b.level })}`),
        h('div', 'hero-line', `${t('brothers.power')} ${Math.round(brotherPower(b, data))}`),
        h('div', 'hero-line sub', assignmentText(ui, b)))),
  );

  const gc = b.kind === 'gacha' ? gachaCard(b, data) : null;
  if (gc) {
    const info = h('div', 'paper block gacha-detail',
      h('div', 'kv', h('span', 'k', t('gacha.brotherKind')), h('span', 'v rarity-name', iconImg(gc.rarity.badge), gc.rarity.name)),
      h('div', 'kv', h('span', 'k', t('gacha.starsLabel')), starsEl(gc.stars, data.gacha.maxStars)),
      h('div', 'kv', h('span', 'k', t('gacha.passive')), h('span', 'v', gc.passive?.name ?? t('gacha.noPassive'))),
      gc.passiveText ? h('div', 'note', gc.passiveText) : null,
      h('div', 'note', gc.recruit.blurb));
    rarityStyle(info, gc.rarity);
    wrap.append(info);
  }

  // stats + 义气
  const statRows = STAT_KEYS.map((k) => h('div', 'kv', h('span', 'k', t(`brothers.stat.${k}`)), h('span', 'v', String(Math.round(stats[k])))));
  wrap.append(
    h('div', 'paper block', h('h2', 'block-title', t('brothers.stats')), ...statRows,
      h('div', 'kv', h('span', 'k', `${t('resource.loyalty')} ${Math.round(b.loyalty)}`), loyaltyBar(ui, b)),
      h('div', `note ${low ? 'danger' : high ? 'good' : ''}`, low ? t('brothers.loyaltyEffectLow') : high ? t('brothers.loyaltyEffectHigh') : t('brothers.loyaltyEffectOk')),
      btn(t('brothers.loyaltyPay'), () => {
        const r = payBrother(state, b.id, 5, data);
        if (!r.ok) return refuse(failText(r.reason));
        done(t('brothers.paid'));
      }, {
        sub: formatMoney(5 * data.systems.loyalty.moneyPerPoint * currentEra(state, data).costMultiplier),
        disabled: b.loyalty >= data.loyalty.max, reason: t('common.max'),
      }),
    ),
  );

  // level-up / breakthrough
  const block = breakthroughBlock(b, data);
  const cost = levelUpCost(state, b, data);
  const capped = b.level >= data.roles.levelCap;
  const lvlBtns: HTMLElement[] = [];
  if (capped) lvlBtns.push(btn(t('brothers.atCap'), () => {}, { disabled: true, wide: true }));
  else if (block) {
    const key = `breakthrough_${b.level}`;
    lvlBtns.push(h('div', 'note', t('brothers.needBreakthrough', { name: block })));
    lvlBtns.push(btn(t('brothers.breakthrough'), () => {
      const r = breakthrough(state, b.id, data);
      if (!r.ok) return refuse(failText(r.reason));
      buyFx();
      done(t('brothers.breakthroughDone'));
    }, { wide: true, disabled: (state.items[key] ?? 0) < 1, reason: t('brothers.breakthroughNeed') }));
  } else {
    lvlBtns.push(btn(t('brothers.levelUp'), () => {
      const r = levelUp(state, b.id, data);
      if (!r.ok) return refuse(failText(r.reason));
      buyFx();
      done(t('brothers.levelUpDone', { n: b.level }));
    }, { kind: 'primary', wide: true, sub: formatMoney(cost), disabled: state.money < cost, reason: t('toast.noMoney') }));
  }
  wrap.append(h('div', 'paper block', h('h2', 'block-title', t('brothers.levelUp')), ...lvlBtns));

  // gear
  const tierMax = currentEra(state, data).maxGearTier;
  const gearBlock = h('div', 'paper block', h('h2', 'block-title', t('brothers.gear')));
  for (const slot of data.gear.slots) {
    const equipped = b.gear[slot as keyof BrotherState['gear']];
    const inv = Object.entries(state.items).filter(([k, n]) => n > 0 && k.startsWith(`${slot}_t`));
    const row = h('div', 'gear-slot',
      h('div', 'kv', h('span', 'k', t(`brothers.slots.${slot}`)), h('span', 'v', equipped ? gearName(data, equipped) : t('brothers.noGear'))));
    const actions = h('div', 'btn-row wrap');
    for (const [item, n] of inv) {
      actions.append(btn(`${t('brothers.equip')} ${gearName(data, item)}${n > 1 ? ` ×${n}` : ''}`, () => {
        const r = equipGear(state, b.id, item, data);
        if (!r.ok) return refuse(failText(r.reason));
        done();
      }));
    }
    const price = discounted(state, gearPrice(tierMax, data) * currentEra(state, data).costMultiplier, data);
    const buyName = gearName(data, gearItemId(slot, tierMax));
    actions.append(btn(t('brothers.buy', { name: buyName, cost: formatMoney(price) }), () => {
      const r = buyGear(state, slot, tierMax, data);
      if (!r.ok) return refuse(failText(r.reason));
      buyFx();
      done();
    }, { disabled: state.money < price, reason: t('toast.noMoney') }));
    row.append(actions);
    gearBlock.append(row);
  }
  wrap.append(gearBlock);

  // assignment
  const away = b.assignment.kind === 'favor';
  const kinds: { label: string; active: boolean; run: () => void }[] = [
    { label: t('brothers.idle'), active: b.assignment.kind === 'idle', run: () => { const r = assign(state, b.id, { kind: 'idle' }, data); r.ok ? done(t('brothers.assigned')) : refuse(failText(r.reason)); } },
    { label: t('brothers.squad'), active: b.assignment.kind === 'squad', run: () => { const r = assign(state, b.id, { kind: 'squad' }, data); r.ok ? done(t('brothers.assigned')) : refuse(failText(r.reason)); } },
    { label: t('brothers.manager'), active: b.assignment.kind === 'manager', run: () => openPicker(ui, b, 'manager', done) },
    { label: t('brothers.guard'), active: b.assignment.kind === 'guard', run: () => openPicker(ui, b, 'guard', done) },
  ];
  const seg = h('div', 'seg');
  for (const k of kinds) {
    seg.append(btn(k.label, away ? () => {} : k.run, { kind: k.active ? 'primary' : 'plain', disabled: away, reason: t('brothers.away') }));
  }
  wrap.append(h('div', 'paper block', h('h2', 'block-title', t('brothers.assignment')), seg, away ? h('div', 'note', t('brothers.away')) : null));
  return wrap;
}

function openPicker(ui: Ui, b: BrotherState, kind: 'manager' | 'guard', done: (msg?: string) => void): void {
  const { game, shell } = ui;
  const { state, data } = game;
  const body = h('div', 'sheet-body', sheetHeader(t(kind === 'manager' ? 'brothers.pickBusiness' : 'brothers.pickNode'), shell.closeSheet));
  const options = kind === 'manager'
    ? Object.keys(state.businesses).map((id) => ({ id, name: businessName(data, id) }))
    : ownedNodes(state, data).map((n) => ({ id: n.id, name: n.name }));
  if (options.length === 0) body.append(h('div', 'empty', t(kind === 'manager' ? 'brothers.noBusinesses' : 'brothers.noNodes')));
  for (const o of options) {
    body.append(h('div', 'row', h('div', 'row-main', h('div', 'row-title', o.name)),
      btn(t('common.ok'), () => {
        const r = assign(state, b.id, kind === 'manager' ? { kind: 'manager', businessId: o.id } : { kind: 'guard', nodeId: o.id }, data);
        if (!r.ok) return refuse(failText(r.reason));
        shell.closeSheet();
        done(t('brothers.assigned'));
      })));
  }
  shell.openSheet(body);
}
