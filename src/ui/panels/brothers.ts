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
  const grid = h('div', 'roster');
  const ids = state.brothers.map((b) => b.id);
  for (const b of state.brothers) {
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
