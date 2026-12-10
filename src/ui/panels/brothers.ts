// 兄弟 tab: roster grid with portrait cards (tap one to open the character view), the bag, and recruiting 小弟.
import {
  activeSynergies, jobTotals, currentEra, getFormation, recruit, recruitCost, recruitableRoles, roleWeight, slotRow, squadMembers, squadPower, gachaCard,
} from '../../systems';
import { formatMoney } from '../../systems/format';
import type { Ui } from '../context';
import { btn, buyFx, failText, h, toast, refuse } from '../dom';
import { t } from '../i18n';
import { brotherName, brotherTitle } from '../names';
import { sheetHeader } from '../shell';
import { brotherPortrait, iconImg, rarityStyle, starsEl } from '../portraits';
import { assignmentText, loyaltyBar } from '../pickers';
import { openCharacterView } from '../charview';
import { openBag } from '../gearui';
import { renderRecruitSection } from './gacha';
import { openFormation } from './formation';

let section: 'roster' | 'recruit' = 'roster'; // 兄弟 tab sub-section (S16: 招人)

/** Roster order, remembered on this device (UI preference, not game state). */
type SortKey = 'power' | 'rarity' | 'level' | 'role' | 'job' | 'new';
const SORTS: SortKey[] = ['power', 'rarity', 'level', 'role', 'job', 'new'];
const SORT_STORE = 'hcws.rosterSort';
let sortKey: SortKey = (() => {
  try { const v = localStorage.getItem(SORT_STORE) as SortKey | null; return v && SORTS.includes(v) ? v : 'power'; } catch { return 'power'; }
})();
const JOB_ORDER = ['squad', 'manager', 'guard', 'collector', 'planner', 'runner', 'favor', 'idle'];

export function renderBrothers(ui: Ui): HTMLElement {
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
      h('div', 'page-sub', `${t('brothers.squadCount', { n: squad.length, max: data.battle.squadMax })} · ${t('brothers.squadPower', { power: Math.round(squadPower(squad, data)) })} · ${t('jobs.totals', { filled: jobTotals(state, data).filled, slots: jobTotals(state, data).slots })}`)),
  );
  if (state.brothers.length === 0) wrap.append(h('div', 'paper empty', t('brothers.empty')));
  const seg = h('div', 'seg roster-sort');
  for (const k of SORTS) {
    seg.append(btn(t(`brothers.sort.${k}`), () => {
      sortKey = k;
      try { localStorage.setItem(SORT_STORE, k); } catch { /* private mode */ }
      ui.refresh();
    }, { kind: sortKey === k ? 'primary' : 'plain' }));
  }
  if (state.brothers.length > 1) wrap.append(h('div', 'sort-row', h('span', 'sort-label', t('brothers.sort.label')), seg));
  const rarityRank = (b: (typeof state.brothers)[number]) => {
    const gc = b.kind === 'gacha' ? gachaCard(b, data) : null;
    return gc ? data.gacha.rarities.findIndex((r) => r.id === gc.rarity.id) * 10 + gc.stars : -1;
  };
  const roleRank = (b: (typeof state.brothers)[number]) => data.roles.roles.findIndex((r) => r.id === b.role);
  const power = new Map(state.brothers.map((b) => [b.id, squadPower([b], data)]));
  const order = state.brothers.map((b, i) => ({ b, i }));
  const byPower = (x: { b: (typeof state.brothers)[number] }, y: { b: (typeof state.brothers)[number] }) => (power.get(y.b.id) ?? 0) - (power.get(x.b.id) ?? 0);
  order.sort((x, y) => {
    if (x.b.id === 'player') return -1; // the protagonist always leads the list
    if (y.b.id === 'player') return 1;
    switch (sortKey) {
      case 'rarity': return rarityRank(y.b) - rarityRank(x.b) || byPower(x, y);
      case 'level': return y.b.level - x.b.level || byPower(x, y);
      case 'role': return roleRank(x.b) - roleRank(y.b) || byPower(x, y);
      case 'job': return JOB_ORDER.indexOf(x.b.assignment.kind) - JOB_ORDER.indexOf(y.b.assignment.kind) || byPower(x, y);
      case 'new': return y.i - x.i;
      default: return byPower(x, y);
    }
  });
  const sorted = order.map((o) => o.b);
  const grid = h('div', 'roster');
  const ids = sorted.map((b) => b.id);
  for (const b of sorted) {
    const gc = b.kind === 'gacha' ? gachaCard(b, data) : null;
    const roleIdx = Math.max(0, data.roles.roles.findIndex((r) => r.id === b.role));
    const thumb = brotherPortrait(state, data, b, 'portrait thumb');
    thumb.append(h('span', `bcard-state tag-${b.assignment.kind}${b.assignment.kind === 'idle' ? ' is-idle' : ''}`, assignmentText(ui, b)));
    const card = h('button', `bcard tap role-frame rf-${roleIdx}${gc ? ' gacha-card' : ''}`,
      thumb,
      h('div', 'bcard-name', brotherName(state, b, data)),
      gc ? h('div', 'bcard-rar', iconImg(gc.rarity.badge), starsEl(gc.stars, data.gacha.maxStars)) : null,
      h('div', 'bcard-meta', `${brotherTitle(data, b, state)} · ${t('hub.level', { n: b.level })}`),
      h('div', 'bcard-loy', loyaltyBar(ui, b)),
    );
    card.type = 'button';
    if (gc) rarityStyle(card, gc.rarity);
    card.addEventListener('click', () => openCharacterView(ui, b.id, ids));
    grid.append(card);
  }
  wrap.append(grid);
  wrap.append(
    h('div', 'btn-row sticky',
      btn(t('formation.btn'), () => openFormation(ui, () => ui.refresh()), { wide: true, sub: t('formation.active', { n: activeCount(ui) }) }),
      btn(t('char.bag'), () => openBag(ui), { wide: true, sub: t('char.bagCount', { n: state.gear.bag.length, max: data.gear.bagMax }) }),
      btn(t('brothers.recruit'), () => openRecruit(ui), { kind: 'primary', wide: true, sub: formatMoney(recruitCost(state, data)) }),
    ),
  );
  return wrap;
}

/** Synergies the saved formation triggers (the 阵型 button shows it). */
function activeCount(ui: Ui): number {
  const { state, data } = ui.game;
  const slots = getFormation(state, data);
  const members = slots.flatMap((id, i) => { const b = state.brothers.find((x) => x.id === id); return b ? [{ role: b.role, row: slotRow(i), roleWeight: roleWeight(b, data) }] : []; });
  return activeSynergies(members, data).length;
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
