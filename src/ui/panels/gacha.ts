// 招人 section of the 兄弟 tab: pull buttons, pity counter, rates, the recruit roster, and the pull screen
// (card drop, rarity flash, flip, 传说 beam, skip, results grid).
import { pull, pullCost, rarityOf, ownedRecruitIds, gachaCard, type PullCount, type PullResult } from '../../systems';
import type { RecruitDef } from '../../types';
import type { Ui } from '../context';
import { numSpan, btn, failText, h, refuse } from '../dom';
import { t } from '../i18n';
import { roleName } from '../names';
import { iconImg, rarityStyle, recruitPortrait, starsEl } from '../portraits';
import { sheetHeader } from '../shell';
import { playSfx } from '../sound';

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// --- the section -------------------------------------------------------------------------------------------

export function renderRecruitSection(ui: Ui): HTMLElement {
  const { game } = ui;
  const { state, data } = game;
  const g = data.gacha;
  const wrap = h('div', 'panel-inner');
  const pity = state.gacha.pityLegend;
  const left = Math.max(0, g.pity.hard - pity);

  const pityFill = h('div', 'bar-fill');
  pityFill.style.width = `${Math.min(100, (pity / g.pity.hard) * 100)}%`;
  const canSingle = state.smokes >= g.cost.single;
  const canTen = state.smokes >= g.cost.ten;
  wrap.append(
    h('div', 'paper block gacha-banner',
      h('div', 'gacha-smokes', iconImg('icon_smoke', 'icon-img big'), h('div', 'gacha-smokes-n', numSpan('smokes', state.smokes)), h('div', 'gacha-smokes-k', t('gacha.smokes'))),
      h('div', 'note', t('gacha.sub')),
      h('div', 'kv', h('span', 'k', t('gacha.pity', { n: pity, max: g.pity.hard })), h('span', 'v', t('gacha.pityHint', { left }))),
      h('div', 'bar big pity-bar', pityFill),
      h('div', 'btn-row',
        btn(t('gacha.single'), () => startPull(ui, 1), { kind: 'primary', wide: true, sub: t('gacha.costSub', { n: g.cost.single }), disabled: !canSingle, reason: t('gacha.needSmokes', { n: g.cost.single - state.smokes }) }),
        btn(t('gacha.ten'), () => startPull(ui, 10), { kind: 'primary', wide: true, sub: t('gacha.costSub', { n: g.cost.ten }), disabled: !canTen, reason: t('gacha.needSmokes', { n: g.cost.ten - state.smokes }) }),
      ),
      h('div', 'note', t('gacha.tenNote')),
      h('div', 'btn-row', btn(t('gacha.rates'), () => openRates(ui), {}))),
  );

  // roster of recruits you can find
  const owned = ownedRecruitIds(state);
  const grid = h('div', 'pool-grid');
  const order = [...g.rarities].reverse().map((r) => r.id);
  const sorted = [...g.recruits].sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity));
  for (const rc of sorted) {
    const have = owned.has(rc.id);
    const b = state.brothers.find((x) => x.gacha?.recruitId === rc.id);
    const r = rarityOf(data, rc.rarity);
    const cell = h('button', `pool-cell tap${have ? '' : ' unowned'}`);
    cell.type = 'button';
    rarityStyle(cell, r);
    cell.append(recruitPortrait(data, rc, 'portrait small'), h('div', 'pool-name', rc.name), starsEl(b?.gacha?.stars ?? 0, g.maxStars));
    cell.addEventListener('click', () => openRecruitInfo(ui, rc));
    grid.append(cell);
  }
  wrap.append(h('div', 'paper block', h('h2', 'block-title', `${t('gacha.pool')} · ${t('gacha.poolOwned', { n: owned.size, total: g.recruits.length })}`), grid));
  return wrap;
}

function openRates(ui: Ui): void {
  const { shell, game } = ui;
  const g = game.data.gacha;
  const body = h('div', 'sheet-body', sheetHeader(t('gacha.ratesTitle'), shell.closeSheet));
  for (const r of g.rarities) {
    const row = h('div', 'rate-row', iconImg(r.badge), h('span', 'rate-name', r.name), h('span', 'rate-v', `${r.rate}%`));
    rarityStyle(row, r);
    body.append(row);
  }
  body.append(
    h('div', 'note', t('gacha.ratePity', { base: g.rarities[g.rarities.length - 1].rate, soft: g.pity.softStart, hard: g.pity.hard })),
    h('div', 'note', t('gacha.rateTen', { rarity: rarityOf(game.data, g.tenPullMinRarity).name })),
    h('div', 'note', t('gacha.rateDup', { max: g.maxStars, bonus: Math.round(g.starStatBonus * 100) })),
  );
  shell.openSheet(body);
}

function openRecruitInfo(ui: Ui, rc: RecruitDef): void {
  const { shell, game } = ui;
  const { data, state } = game;
  const r = rarityOf(data, rc.rarity);
  const passive = data.gacha.passives.find((p) => p.id === rc.passive);
  const b = state.brothers.find((x) => x.gacha?.recruitId === rc.id);
  const card = b ? gachaCard(b, data) : null;
  const head = h('div', 'recruit-info', recruitPortrait(data, rc, 'portrait big'));
  rarityStyle(head, r);
  head.append(h('div', 'recruit-info-text',
    h('div', 'recruit-name', rc.name),
    h('div', 'recruit-sub', iconImg(r.badge), h('span', '', t('gacha.roleLine', { role: roleName(data, rc.role, state), rarity: r.name }))),
    starsEl(b?.gacha?.stars ?? 0, data.gacha.maxStars)));
  const body = h('div', 'sheet-body', sheetHeader(rc.name, shell.closeSheet), head, h('div', 'note', rc.blurb));
  body.append(h('div', 'kv', h('span', 'k', t('gacha.passive')), h('span', 'v', passive ? `${passive.name}` : t('gacha.noPassive'))));
  if (passive) body.append(h('div', 'note', card?.passiveText ?? passive.text.replace('{v}', String(passive.params.pct ?? passive.params.gauge ?? ''))));
  const sig = rc.signature ? data.skills.skills.find((s) => s.id === rc.signature) : undefined;
  if (sig) body.append(h('div', 'kv', h('span', 'k', t('gacha.signature')), h('span', 'v', sig.name)));
  shell.openSheet(body);
}

// --- pulling -----------------------------------------------------------------------------------------------

function startPull(ui: Ui, count: PullCount): void {
  const { game } = ui;
  const out = game.withRng((rng) => pull(game.state, count, rng, game.data));
  if (!out.ok) return refuse(failText(out.reason));
  game.changed(); // saves first: the result is permanent even if the player skips or leaves mid-animation
  showPullScreen(ui, out.results, count);
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/** Full-screen pull presentation. Resolves nothing; the overlay removes itself on 收下 / 再来. */
function showPullScreen(ui: Ui, results: PullResult[], count: PullCount): void {
  const { game, shell } = ui;
  const { data } = game;
  const overlay = h('div', `pull-screen count-${count}`);
  const beam = h('div', 'pull-beam');
  const flash = h('div', 'pull-flash');
  const stage = h('div', `pull-stage ${count === 1 ? 'single' : 'ten'}`);
  const pityText = h('div', 'pull-pity', t('gacha.pityShown', { n: game.state.gacha.pityLegend, max: data.gacha.pity.hard }));
  let skipped = false;
  const skip = btn(t('gacha.skip'), () => { skipped = true; skip.classList.add('is-disabled'); }, {});
  skip.classList.add('pull-skip');
  const foot = h('div', 'pull-foot');
  overlay.append(beam, h('div', 'pull-top', pityText, skip), stage, foot, flash);
  shell.root.append(overlay);

  const cards = results.map((r) => buildCard(ui, r, count));
  for (const c of cards) stage.append(c.el);

  const pause = (ms: number) => (skipped ? Promise.resolve() : sleep(ms));

  function particles(el: HTMLElement, color: string, n: number): void {
    if (reduced() || skipped) return;
    const rect = overlay.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2 - rect.left;
    const cy = r.top + r.height / 2 - rect.top;
    for (let i = 0; i < n; i++) {
      const sq = h('i', 'buy-sq');
      const s = 3 + Math.floor(Math.random() * 4);
      sq.style.cssText = `position:absolute;width:${s}px;height:${s}px;left:${cx}px;top:${cy}px;background:${i % 3 === 0 ? '#fff' : color}`;
      overlay.append(sq);
      const a = Math.random() * Math.PI * 2;
      const d = 40 + Math.random() * 90;
      sq.animate([{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d - 20}px)`, opacity: 0 }], { duration: 500 + Math.random() * 400, easing: 'cubic-bezier(.2,.7,.4,1)' })
        .onfinish = () => sq.remove();
    }
  }

  function screenFlash(color: string, peak: number, ms: number): void {
    if (reduced() || skipped) return;
    flash.style.background = color;
    flash.animate([{ opacity: peak }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
  }

  function shake(): void {
    if (reduced() || skipped) return;
    shell.root.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-6px,3px)' }, { transform: 'translate(5px,-4px)' }, { transform: 'translate(-3px,2px)' }, { transform: 'translate(0,0)' }], { duration: 260, easing: 'steps(5)' });
  }

  function legendBeam(color: string): void {
    if (reduced() || skipped) return;
    beam.style.setProperty('--rc', color);
    beam.animate([{ opacity: 0, transform: 'scaleX(0.2)' }, { opacity: 1, transform: 'scaleX(1)' }, { opacity: 0.75, transform: 'scaleX(0.8)' }, { opacity: 0, transform: 'scaleX(1.2)' }], { duration: 1500, easing: 'ease-out' });
  }

  async function reveal(i: number): Promise<void> {
    const c = cards[i];
    const r = results[i];
    const idx = data.gacha.rarities.findIndex((x) => x.id === r.rarity.id);
    const color = r.rarity.color;
    const tier = idx; // 0 common .. 3 legend
    if (tier >= 3) {
      c.el.classList.add('teasing');
      await pause(500);
    }
    if (!skipped) {
      screenFlash(color, tier >= 3 ? 0.9 : tier === 2 ? 0.6 : tier === 1 ? 0.4 : 0.22, tier >= 3 ? 700 : 320);
      particles(c.el, color, tier >= 3 ? 36 : tier === 2 ? 20 : tier === 1 ? 10 : 4);
      if (tier >= 3) { legendBeam(color); shake(); playSfx('bass_hit'); playSfx('victory'); }
      else if (tier === 2) { playSfx('ready'); playSfx('coin'); }
      else if (tier === 1) playSfx('coin');
      else playSfx('open');
    }
    c.el.classList.add('flipped', `tier-${tier}`);
    if (r.isNew) c.el.classList.add('is-new');
    await pause(tier >= 3 ? 1300 : tier === 2 ? 650 : count === 1 ? 700 : 340);
  }

  void (async () => {
    // 1. cards drop in
    for (let i = 0; i < cards.length; i++) {
      const el = cards[i].el;
      el.classList.add('dropped');
      if (!skipped && !reduced()) {
        playSfx('whoosh');
        el.animate([{ transform: 'translateY(-110vh) rotate(-8deg)' }, { transform: 'translateY(8px) rotate(2deg)', offset: 0.7 }, { transform: 'translateY(0) rotate(0)' }], { duration: 300, easing: 'cubic-bezier(.5,0,.8,.6)' });
      }
      await pause(count === 1 ? 300 : 110);
    }
    await pause(350);
    // 2. flip them one by one, with the rarity flash
    for (let i = 0; i < cards.length; i++) {
      if (skipped) {
        for (let j = i; j < cards.length; j++) {
          const idx = data.gacha.rarities.findIndex((x) => x.id === results[j].rarity.id);
          cards[j].el.classList.add('flipped', `tier-${idx}`);
          if (results[j].isNew) cards[j].el.classList.add('is-new');
        }
        break;
      }
      await reveal(i);
    }
    // 3. results
    foot.append(summaryEl(ui, results));
    const again = count === 1 ? 'gacha.again' : 'gacha.againTen';
    const cost = pullCost(count, data);
    foot.append(h('div', 'btn-row',
      btn(t(again), () => { overlay.remove(); startPull(ui, count); }, { kind: 'primary', wide: true, sub: t('gacha.costSub', { n: cost }), disabled: game.state.smokes < cost, reason: t('gacha.needSmokes', { n: cost - game.state.smokes }) }),
      btn(t('gacha.done'), () => { overlay.remove(); playSfx('close'); ui.refresh(); }, { wide: true })));
    overlay.classList.add('done');
    skip.remove();
    ui.refresh();
  })();
}

interface CardParts { el: HTMLElement }

function buildCard(ui: Ui, r: PullResult, count: PullCount): CardParts {
  const { data } = ui.game;
  const el = h('div', `pcard ${count === 1 ? 'big' : ''}`);
  rarityStyle(el, r.rarity);
  const inner = h('div', 'pcard-inner');
  const back = h('div', 'pcard-face pcard-back', iconImg('icon_smoke', 'icon-img back-icon'));
  const dupText = r.isNew ? t('gacha.new') : r.refund > 0 ? t('gacha.maxStar', { n: r.refund }) : t('gacha.dup', { n: r.stars });
  const front = h('div', 'pcard-face pcard-front',
    h('div', 'pcard-badge', iconImg(r.rarity.badge)),
    recruitPortrait(data, r.recruit, 'portrait pc-portrait'),
    h('div', 'pcard-name', r.recruit.name),
    h('div', 'pcard-role', `${roleName(data, r.recruit.role, ui.game.state)}`),
    starsEl(r.stars, data.gacha.maxStars),
    h('div', `pcard-tag ${r.isNew ? 'new' : 'dup'}`, dupText));
  if (count === 1) {
    const b = ui.game.state.brothers.find((x) => x.id === r.brotherId);
    const gc = b ? gachaCard(b, data) : null;
    front.append(h('div', 'pcard-passive', gc?.passive ? t('gacha.passiveLine', { name: gc.passive.name, text: gc.passiveText ?? '' }) : t('gacha.noPassive')));
  }
  inner.append(back, front);
  el.append(inner);
  return { el };
}

function summaryEl(ui: Ui, results: PullResult[]): HTMLElement {
  const fresh = results.filter((r) => r.isNew).length;
  const dup = results.filter((r) => !r.isNew && r.refund === 0).length;
  const refund = results.reduce((s, r) => s + r.refund, 0);
  const parts = [t('gacha.summaryNew', { n: fresh }), t('gacha.summaryDup', { n: dup })];
  if (refund > 0) parts.push(t('gacha.summaryRefund', { n: refund }));
  parts.push(t('gacha.pityShown', { n: ui.game.state.gacha.pityLegend, max: ui.game.data.gacha.pity.hard }));
  return h('div', 'pull-summary', parts.join('  ·  '));
}

