// The character view: a full-screen, living page for one 兄弟. Opened by tapping a roster card.
// Big portrait over a district backdrop with parallax and snow, a small stage where the battle sprite idles
// (tap = attack, long press = 绝技 with its FX), speech bubbles with CC0 emotes, stats, gear, upgrades, swipe between brothers.
import emotes from '../../assets/vfx/emotes.json';
import { unitFromBrother } from '../battle/squads';
import type { BattleUnitView } from '../battle/sim';
import type { BarkDef, BrotherState, JobId, SkillDef } from '../types';
import {
  assign, breakthrough, breakthroughBlock, breakthroughNeed, chooseUlt, signatureUlt, ultOptions, brotherPower, brotherStats, currentEra, currentEraNumber, findBrother, gachaCard, itemName,
  levelCapOf, levelUp, levelUpCost, maxHp, payBrother, type GameData,
} from '../systems';
import { PLAYER_ID } from '../systems/newGame';
import { formatMoney } from '../systems/format';
import { assetUrl, hasAsset } from '../scenes/common';
import { hashId } from '../core/hash';
import { CharStage } from './charStage';
import type { Ui } from './context';
import { btn, buyFx, failText, h, incomeUpFx, refuse, toast } from './dom';
import { itemIconEl, itemTitle, itemLines, openBag, setBlock, takeOff } from './gearui';
import { t } from './i18n';
import { brotherName, brotherTitle } from './names';
import { assignmentText, jobBonusText, loyaltyBar, openPicker } from './pickers';
import { brotherPortraitId, iconImg, rarityStyle, starsEl } from './portraits';
import { playSfx } from './sound';
import { openGoals } from './panels/goals';

const STAT_KEYS = ['attack', 'vitality', 'agility', 'wisdom'] as const;
const EMOTE_INFO = emotes as Record<string, { id: string; frames: number; fps: number; loop: boolean; w: number; h: number }>;
const KNOWN_EFFECTS = ['taunt_shield', 'block_allies', 'reduce_damage_allies', 'multi_hit', 'stun', 'dash', 'slow_gauge', 'buff_attack_allies', 'skip_turn', 'buff_crit_allies'];
/** Description of a 绝技: its own line (data keys char.ultText.<id>, variants use the base's), else the effect template. */
function ultText(skill: SkillDef, data: GameData): string {
  const e = skill.effect;
  const vars: Record<string, string | number> = { d: e.duration, v: Math.round(e.value * 100), h: skill.hits, m: Math.round(skill.mSkill * 100) };
  for (const [k, v] of Object.entries(e.params ?? {})) if (typeof v === 'number') { vars[`p_${k}`] = v; vars[`pp_${k}`] = Math.round(v * 100); }
  for (const id of [skill.id, skill.variantOf ?? '']) {
    const key = `char.ultText.${id}`;
    const s = id ? t(key, vars) : key;
    if (s !== key) return s;
  }
  void data;
  return t(`char.effect.${KNOWN_EFFECTS.includes(e.kind) ? e.kind : 'other'}`, vars);
}

/** The job this 兄弟's role does best. */
function specialtyJob(b: BrotherState, data: GameData): JobId {
  return (Object.entries(data.jobs.jobs).find(([, d]) => d.specialty === b.role)?.[0] ?? 'manager') as JobId;
}

const SWIPE_COMMIT = 56;
const LONG_PRESS_MS = 420;

const pick = <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];

/** District whose backdrop a brother stands in: where they guard, else one of the opened districts picked from their id. */
export function districtFor(ui: Ui, b: BrotherState): string {
  const { state, data } = ui.game;
  if (b.assignment.kind === 'guard') {
    const node = data.turf.nodes.find((n) => n.id === (b.assignment as { nodeId: string }).nodeId);
    if (node) return node.district;
  }
  const era = currentEraNumber(state, data);
  const open = data.turf.districts.filter((d) => d.era <= era && hasAsset(`bg_battle_${d.id}_far`));
  const pool = open.length ? open : data.turf.districts;
  return pool[hashId(`bg:${b.id}`) % pool.length].id;
}

/** A random generic bark for the moment (low 义气 first, then role lines, then generic ones). */
export function pickBark(data: GameData, b: BrotherState, kind: 'open' | 'tap' | 'levelUp' | 'equip'): BarkDef {
  const bk = data.barks;
  if (kind === 'levelUp') return pick(bk.levelUp);
  if (kind === 'equip') return pick(bk.equip);
  if (kind === 'tap') return pick([...bk.tap, ...(bk.roles[b.role] ?? [])]);
  if (b.loyalty < data.loyalty.lowThreshold && Math.random() < 0.5) return pick(bk.lowLoyalty);
  const role = bk.roles[b.role] ?? [];
  return Math.random() < 0.7 && role.length ? pick(role) : pick(bk.generic);
}

/** An animated emote (strip sheet stepped with CSS). */
export function emoteEl(id: string | undefined): HTMLElement | null {
  const info = id ? EMOTE_INFO[id] : undefined;
  const url = info ? assetUrl(info.id) : null;
  if (!info || !url) return null;
  const el = h('span', 'emote');
  el.style.cssText = `width:${info.w}px;height:${info.h}px;background-image:url(${url});background-size:${info.w * info.frames}px ${info.h}px;` +
    `--ew:${info.w * info.frames}px;animation:emote ${(info.frames / info.fps).toFixed(2)}s steps(${info.frames}) ${info.loop ? 'infinite' : '1 forwards'};`;
  return el;
}

interface Page {
  el: HTMLElement;
  id: string;
  destroy(): void;
}

export function openCharacterView(ui: Ui, startId: string, order: string[]): void {
  const { game, shell } = ui;
  const { state, data } = game;
  const ids = order.filter((id) => findBrother(state, id));
  let index = Math.max(0, ids.indexOf(startId));
  if (!ids.length) return;
  const root = h('div', 'cv');
  const track = h('div', 'cv-track');
  const topbar = h('div', 'cv-topbar');
  const counter = h('span', 'cv-count');
  const money = h('span', 'cv-money');
  const prev = btn('‹', () => go(-1), { kind: 'plain' });
  const next = btn('›', () => go(1), { kind: 'plain' });
  prev.classList.add('cv-arrow');
  next.classList.add('cv-arrow');
  prev.setAttribute('aria-label', t('char.prev'));
  next.setAttribute('aria-label', t('char.next'));
  const close = btn(t('char.close'), () => closeView(), { kind: 'plain' });
  close.classList.add('cv-close');
  topbar.append(close, prev, counter, next, money);
  root.append(track, topbar);
  shell.root.append(root);
  root.animate([{ transform: 'translateY(24px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'steps(5)' });
  playSfx('open');

  let page: Page = makePage(ids[index]);
  track.append(page.el);
  let busy = false;
  let closed = false;

  const tickMoney = () => {
    money.textContent = formatMoney(state.money);
    counter.textContent = t('char.count', { i: index + 1, n: ids.length });
  };
  tickMoney();
  const moneyTimer = window.setInterval(tickMoney, 400);

  function closeView(): void {
    if (closed) return;
    closed = true;
    window.clearInterval(moneyTimer);
    page.destroy();
    playSfx('close');
    const a = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120 });
    a.onfinish = () => root.remove();
    ui.refresh();
  }

  function go(dir: 1 | -1, fromDrag = 0): void {
    if (busy || ids.length < 2) return;
    busy = true;
    index = (index + dir + ids.length) % ids.length;
    const old = page;
    const fresh = makePage(ids[index]);
    track.append(fresh.el);
    page = fresh;
    playSfx('whoosh');
    const dur = 260;
    const ease = 'cubic-bezier(.2,.8,.2,1)';
    fresh.el.animate([{ transform: `translateX(${dir * 100}%)` }, { transform: 'translateX(0)' }], { duration: dur, easing: ease, fill: 'both' });
    const a = old.el.animate([{ transform: `translateX(${fromDrag}px)` }, { transform: `translateX(${-dir * 100}%)` }], { duration: dur, easing: ease, fill: 'both' });
    a.onfinish = () => {
      old.destroy();
      old.el.remove();
      busy = false;
      tickMoney();
    };
    tickMoney();
  }

  // --- one brother's page --------------------------------------------------------------------------------------
  function makePage(id: string): Page {
    const b = findBrother(state, id) as BrotherState;
    const el = h('div', 'cv-page');
    const scroller = h('div', 'cv-scroll');
    el.append(scroller);
    let stage: CharStage | null = null;
    let raf = 0;
    let destroyed = false;
    let dragX = 0;

    // hero: backdrop, snow, portrait, bubble, nameplate
    const hero = h('div', 'cv-hero');
    const district = districtFor(ui, b);
    const layers = ['far', 'mid', 'near'].map((l, i) => {
      const url = assetUrl(`bg_battle_${district}_${l}`);
      const d = h('div', `cv-layer l${i}`);
      if (url) d.style.backgroundImage = `url(${url})`;
      return d;
    });
    const snow = document.createElement('canvas');
    snow.className = 'cv-snow';
    const portraitUrl = assetUrl(brotherPortraitId(state, data, b));
    const portrait = h('img', 'cv-portrait');
    if (portraitUrl) portrait.src = portraitUrl;
    portrait.alt = '';
    portrait.draggable = false;
    const bubble = h('div', 'cv-bubble');
    bubble.hidden = true;
    const plate = h('div', 'cv-plate');
    hero.append(...layers, snow, h('div', 'cv-shade'), portrait, bubble, plate);

    // stage
    const stageBox = h('div', 'cv-stage');
    const bgUrl = assetUrl(`bg_battle_${district}_mid`);
    if (bgUrl) stageBox.style.setProperty('--stage-bg', `url(${bgUrl})`);
    const stageHost = h('div', 'cv-stage-host');
    stageBox.append(stageHost, h('div', 'cv-stage-hint', t('char.stageHint')));

    const body = h('div', 'cv-body');
    scroller.append(hero, stageBox, body);

    // ---- bubble ----
    let bubbleTimer = 0;
    const say = (bark: BarkDef): void => {
      bubble.hidden = false;
      bubble.replaceChildren();
      const em = emoteEl(bark.emote);
      if (em) bubble.append(h('span', 'emote-wrap', em));
      bubble.append(h('span', 'cv-bubble-text', bark.text));
      bubble.classList.remove('pop');
      void bubble.offsetWidth;
      bubble.classList.add('pop');
      window.clearTimeout(bubbleTimer);
      bubbleTimer = window.setTimeout(() => { bubble.hidden = true; }, 3200);
    };
    const bounce = () => {
      portrait.animate([{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(-6px) scale(1.02,1.04)' }, { transform: 'translateY(0) scale(1,1)' }], { duration: 220, easing: 'steps(4)' });
    };
    portrait.addEventListener('click', () => { say(pickBark(data, b, 'tap')); bounce(); playSfx('click'); });

    // ---- name plate + body (rebuilt after every action) ----
    const redraw = (): void => {
      const cur = findBrother(state, id);
      if (!cur) return;
      drawPlate(cur);
      drawBody(cur);
    };

    function drawPlate(c: BrotherState): void {
      const gc = c.kind === 'gacha' ? gachaCard(c, data) : null;
      const kind = c.id === PLAYER_ID ? t('char.kindPlayer') : c.kind === 'gacha' ? t('char.kindGacha') : c.kind === 'story' ? t('char.kindStory') : t('char.kindRecruit');
      plate.replaceChildren(
        h('div', 'cv-name', brotherName(state, c, data)),
        h('div', 'cv-sub',
          h('span', 'cv-chip', brotherTitle(data, c, state)),
          c.id === PLAYER_ID ? null : h('span', 'cv-chip dim', kind),
          h('span', 'cv-chip dim', t('hub.level', { n: c.level })),
          gc ? h('span', 'cv-rar', iconImg(gc.rarity.badge), starsEl(gc.stars, data.gacha.maxStars)) : null),
        h('div', 'cv-power', t('char.power', { n: Math.round(brotherPower(c, data)) })),
      );
      if (gc) rarityStyle(hero, gc.rarity);
    }

    function drawBody(c: BrotherState): void {
      const done = (msg?: string, bark?: 'levelUp' | 'equip') => {
        if (msg) toast(msg);
        game.changed();
        if (bark) say(pickBark(data, c, bark));
        redraw();
      };
      body.replaceChildren();

      // 绝技 card
      const u = unitFromBrother(c, data);
      const skillId = u.ultimateId ?? data.roles.roles.find((r) => r.id === c.role)?.ultimate;
      const skill = data.skills.skills.find((s) => s.id === skillId);
      if (skill) {
        const play = btn(t('char.demo'), () => stage?.ultimate(), { kind: 'primary' });
        // S20: pick one of the role's three 绝技 (the 2nd opens by level, the 3rd after the first 突破); signature recruits also get their own
        const sig = signatureUlt(c, data);
        const picker = h('div', 'cv-ultpick');
        for (const o of ultOptions(c, data)) {
          const sk = data.skills.skills.find((s) => s.id === o.id);
          if (!sk) continue;
          const lock = data.roles.ultUnlocks.find((x) => x.slot === o.slot);
          const why = o.open ? '' : lock?.level !== undefined && c.level < lock.level ? t('char.lockedLevel', { n: lock.level }) : t('char.lockedBk');
          const tag = o.signature ? t('char.sigTag') : sk.gun ? t('char.gunTag') : undefined;
          const chip = btn(sk.name, () => {
            const r = chooseUlt(state, c.id, o.id, data);
            if (!r.ok) return refuse(failText(r.reason));
            stage?.setUltimate(o.id);
            done(t('char.chosen'));
          }, { kind: o.id === skillId ? 'primary' : 'plain', disabled: !o.open, reason: why, sub: o.open ? (o.signature && sk.gun ? `${t('char.sigTag')} · ${t('char.gunTag')}` : tag) : why });
          picker.append(chip);
        }
        body.append(h('div', 'cv-card plate ult',
          h('div', 'cv-card-head', h('span', 'cv-tag', sig && skillId === sig ? t('char.signature') : t('char.pick')), h('span', 'cv-ult-name', skill.name)),
          picker,
          h('div', 'cv-ult-text', ultText(skill, data)),
          h('div', 'cv-ult-meta', h('span', '', t('char.energyNeed', { n: Math.round(data.battle.energyMax * (skill.charge ?? 1)) })), skill.mSkill > 0 ? h('span', '', t('char.damage', { n: String(skill.mSkill) })) : null, skill.hits > 1 ? h('span', '', t('char.hits', { n: skill.hits })) : null, skill.charge ? h('span', '', t('char.slowCharge', { n: skill.charge })) : null),
          h('div', 'btn-row', play)));
      }
      const gc = c.kind === 'gacha' ? gachaCard(c, data) : null;
      if (gc) {
        const card = h('div', 'cv-card plate rarity',
          h('div', 'cv-card-head', h('span', 'cv-tag', t('gacha.passive')), h('span', 'cv-ult-name', gc.passive?.name ?? t('gacha.noPassive'))),
          gc.passiveText ? h('div', 'cv-ult-text', gc.passiveText) : null,
          h('div', 'cv-flavor', gc.recruit.blurb));
        rarityStyle(card, gc.rarity);
        body.append(card);
      }

      // stats with bars
      const stats = brotherStats(c, data);
      const bare = brotherStats({ ...c, gear: {} }, data);
      const others = state.brothers.map((o) => brotherStats(o, data));
      const rows = STAT_KEYS.map((k) => {
        const top = Math.max(1, ...others.map((o) => o[k])) * 1.12;
        const gain = stats[k] - bare[k];
        const fill = h('div', `cv-fill s-${k}`);
        fill.style.width = `${Math.min(100, (stats[k] / top) * 100)}%`;
        return h('div', 'cv-stat',
          h('span', 'cv-stat-k', t(`brothers.stat.${k}`)),
          h('div', 'cv-bar', fill),
          h('span', 'cv-stat-v', String(Math.round(stats[k])), gain > 0.5 ? h('i', 'gain', `+${Math.round(gain)}`) : null));
      });
      const hp = maxHp(stats, c.level, data);
      const high = c.loyalty >= data.loyalty.highThreshold;
      const low = c.loyalty < data.loyalty.lowThreshold;
      body.append(h('div', 'cv-card plate',
        h('h3', 'cv-h', t('char.statsTitle')),
        ...rows,
        h('div', 'cv-stat hp', h('span', 'cv-stat-k', 'HP'), h('span', 'cv-stat-v wide', String(Math.round(hp)))),
        h('div', 'cv-stat loy', h('span', 'cv-stat-k', t('char.loyalty')), loyaltyBar(ui, c), h('span', 'cv-stat-v', String(Math.round(c.loyalty)))),
        h('div', `cv-note ${low ? 'danger' : high ? 'good' : ''}`, low ? t('brothers.loyaltyEffectLow') : high ? t('brothers.loyaltyEffectHigh') : t('brothers.loyaltyEffectOk')),
        btn(t('brothers.loyaltyPay'), () => {
          const r = payBrother(state, c.id, 5, data);
          if (!r.ok) return refuse(failText(r.reason));
          buyFx('coin');
          done(t('brothers.paid'));
        }, { sub: formatMoney(5 * data.systems.loyalty.moneyPerPoint * currentEra(state, data).costMultiplier), disabled: c.loyalty >= data.loyalty.max, reason: t('common.max') }),
      ));

      // gear slots
      const slotRow = h('div', 'cv-slots');
      for (const slot of data.gear.slots) {
        const it = c.gear[slot as keyof BrotherState['gear']];
        const tile = h('button', `cv-slot tap${it ? ` filled tier-${it.tier}` : ''}`);
        tile.type = 'button';
        tile.append(h('span', 'cv-slot-name', t(`brothers.slots.${slot}`)));
        if (it) {
          tile.append(itemIconEl(data, it, 'gi-icon big'), h('span', 'cv-slot-item', itemName(data, it)));
        } else {
          tile.append(h('span', 'cv-slot-empty', '+'), h('span', 'cv-slot-item dim', t('brothers.noGear')));
        }
        tile.addEventListener('click', () => openBag(ui, { brotherId: c.id, slot, onChange: () => { redraw(); } }));
        slotRow.append(tile);
      }
      const worn = Object.values(c.gear).filter((x): x is NonNullable<typeof x> => !!x);
      const detail = worn.map((it) => {
        const row = h('div', 'cv-worn', h('div', 'cv-worn-name', itemTitle(data, it)), ...itemLines(data, it).slice(1, 4));
        const off = btn(t('char.unequip'), () => { if (takeOff(ui, c.id, it.slot)) redraw(); }, { kind: 'plain' });
        off.classList.add('mini');
        return h('div', 'cv-worn-row', row, off);
      });
      body.append(h('div', 'cv-card plate',
        h('h3', 'cv-h', t('char.gearTitle')),
        slotRow,
        ...detail,
        setBlock(data, c) ?? h('div', 'cv-note', t('char.noSet')),
        btn(t('char.bag'), () => openBag(ui, { brotherId: c.id, onChange: () => redraw() }), { wide: true, sub: t('char.bagCount', { n: state.gear.bag.length, max: data.gear.bagMax }) }),
      ));

      // level-up / breakthrough
      const block = breakthroughBlock(c, data);
      const cost = levelUpCost(state, c, data);
      const lvl: HTMLElement[] = [];
      if (c.level >= levelCapOf(c, data)) lvl.push(btn(t('brothers.atCap'), () => {}, { disabled: true, wide: true }));
      else if (block) {
        const key = `breakthrough_${c.level}`;
        const need = breakthroughNeed(state, c.level, data);
        lvl.push(h('div', 'cv-note', t('brothers.needBreakthrough', { name: block })));
        lvl.push(h('div', 'cv-bk',
          h('div', 'cv-bk-need', t('char.bk.need', { name: block, owned: need.owned })),
          need.eraOpen ? null : h('div', 'cv-bk-locked', t('char.bk.locked', { era: need.unlockEra })),
          h('div', 'cv-bk-where', t('char.bk.where')),
          ...['boss', 'stall', 'token', 'story'].map((k) => h('div', 'cv-bk-line', t(`char.bk.${k}`))),
        ));
        lvl.push(btn(t('char.bk.goStall'), () => openGoals(ui, 'stall'), { wide: true }));
        lvl.push(btn(t('brothers.breakthrough'), () => {
          const r = breakthrough(state, c.id, data);
          if (!r.ok) return refuse(failText(r.reason));
          buyFx();
          done(t('brothers.breakthroughDone'));
        }, { wide: true, disabled: (state.items[key] ?? 0) < 1, reason: need.owned < 1 ? t('char.bk.short', { name: block }) : t('brothers.breakthroughNeed') }));
      } else {
        lvl.push(btn(t('brothers.levelUp'), () => {
          const r = levelUp(state, c.id, data);
          if (!r.ok) return refuse(failText(r.reason));
          buyFx();
          const now = findBrother(state, c.id) as BrotherState;
          portrait.animate([{ filter: 'brightness(2.2)' }, { filter: 'none' }], { duration: 260, easing: 'steps(4)' });
          done(t('brothers.levelUpDone', { n: now.level }), 'levelUp');
        }, { kind: 'primary', wide: true, sub: formatMoney(cost), disabled: state.money < cost, reason: t('toast.noMoney') }));
      }
      body.append(h('div', 'cv-card plate', h('h3', 'cv-h', t('char.upgrade')), ...lvl));

      // assignment
      const away = c.assignment.kind === 'favor';
      const mk = (label: string, active: boolean, run: () => void) => btn(label, away ? () => {} : run, { kind: active ? 'primary' : 'plain', disabled: away, reason: t('brothers.away') });
      const set = (a: BrotherState['assignment']) => { const r = assign(state, c.id, a, data); if (r.ok) done(t('brothers.assigned')); else refuse(failText(r.reason)); };
      const setGlobal = (job: 'planner' | 'runner') => {
        const r = assign(state, c.id, { kind: job }, data);
        if (!r.ok) return refuse(failText(r.reason));
        incomeUpFx(jobBonusText(c, job, data));
        done(t('brothers.assigned'));
      };
      body.append(h('div', 'cv-card plate',
        h('h3', 'cv-h', t('char.assignTitle')),
        h('div', 'cv-note', assignmentText(ui, c)),
        h('div', 'seg',
          mk(t('brothers.idle'), c.assignment.kind === 'idle', () => set({ kind: 'idle' })),
          mk(t('brothers.squad'), c.assignment.kind === 'squad', () => set({ kind: 'squad' })),
          mk(t('brothers.manager'), c.assignment.kind === 'manager', () => openPicker(ui, c, 'manager', done)),
          mk(t('brothers.guard'), c.assignment.kind === 'guard', () => openPicker(ui, c, 'guard', done)),
          mk(t('jobs.name.collector'), c.assignment.kind === 'collector', () => openPicker(ui, c, 'collector', done)),
          mk(t('jobs.name.planner'), c.assignment.kind === 'planner', () => setGlobal('planner')),
          mk(t('jobs.name.runner'), c.assignment.kind === 'runner', () => setGlobal('runner'))),
        h('div', 'cv-note', t('jobs.specialty', { job: t(`jobs.name.${specialtyJob(c, data)}`), bonus: jobBonusText(c, specialtyJob(c, data), data) })),
        away ? h('div', 'cv-note', t('brothers.away')) : null));
    }
    redraw();
    say(pickBark(data, b, 'open'));

    // ---- stage (Pixi) ----
    const view: BattleUnitView = {
      id: b.id, name: '', side: 'ally', role: b.role, row: 'front', slot: 0, level: b.level, boss: false, maxHp: 1,
      stats: brotherStats(b, data),
      // the same look as in battle (palette and look both come from unitFromBrother)
      ...(unitFromBrother(b, data).tint !== undefined ? { tint: unitFromBrother(b, data).tint } : {}),
      ...(unitFromBrother(b, data).palette ? { palette: unitFromBrother(b, data).palette } : {}),
      ...(unitFromBrother(b, data).look ? { look: unitFromBrother(b, data).look } : {}),
    };
    const sheetId = b.id === PLAYER_ID ? `unit_player_${'abcd'[Math.min(3, Math.max(0, state.player.look))]}` : `unit_${b.role}_a`;
    const ult = unitFromBrother(b, data).ultimateId ?? data.roles.roles.find((r) => r.id === b.role)?.ultimate;
    void CharStage.create(stageHost, { data, sheetId, fallbackSheetId: `unit_${b.role}_a`, view, ultimateId: ult, scale: b.id === PLAYER_ID ? 1.6 : 1.5 }).then((s) => {
      if (destroyed) s.destroy();
      else stage = s;
    }).catch(() => undefined);

    // tap = attack, long press = 绝技
    let pressTimer = 0;
    let longFired = false;
    stageBox.addEventListener('pointerdown', () => {
      longFired = false;
      window.clearTimeout(pressTimer);
      pressTimer = window.setTimeout(() => { longFired = true; stage?.ultimate(); say(pickBark(data, b, 'tap')); }, LONG_PRESS_MS);
    });
    const endPress = () => window.clearTimeout(pressTimer);
    stageBox.addEventListener('pointerup', () => {
      endPress();
      if (!longFired) { stage?.attack(); if (Math.random() < 0.4) say(pickBark(data, b, 'tap')); }
    });
    stageBox.addEventListener('pointerleave', endPress);
    stageBox.addEventListener('pointercancel', endPress);

    // ---- swipe on the hero ----
    let sx = 0;
    let sy = 0;
    let dragging = false;
    let locked = false;
    hero.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; dragging = true; locked = false; dragX = 0; });
    hero.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (!locked && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.4) { locked = true; hero.setPointerCapture(e.pointerId); }
      if (locked) { dragX = dx; el.style.transform = `translateX(${dx}px)`; }
    });
    const release = () => {
      if (!dragging) return;
      dragging = false;
      const dx = dragX;
      el.style.transform = '';
      if (locked && Math.abs(dx) > SWIPE_COMMIT) go(dx < 0 ? 1 : -1, dx);
      else if (locked) el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 160, easing: 'steps(4)' });
      dragX = 0;
    };
    hero.addEventListener('pointerup', release);
    hero.addEventListener('pointercancel', release);

    // ---- parallax and snow (one rAF loop) ----
    const ctx = snow.getContext('2d');
    const flakes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: 0.4 + Math.random() * 0.9, p: Math.random() * 6 }));
    let last = performance.now();
    const loop = (now: number) => {
      if (destroyed) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t0 = now / 1000;
      const drift = Math.sin(t0 * 0.35) * 10 + dragX * 0.5;
      layers[0].style.transform = `translate3d(${(drift * 0.25).toFixed(1)}px,0,0)`;
      layers[1].style.transform = `translate3d(${(drift * 0.6).toFixed(1)}px,0,0)`;
      layers[2].style.transform = `translate3d(${(drift * 1.1).toFixed(1)}px,0,0)`;
      portrait.style.marginLeft = `${(drift * 0.35).toFixed(1)}px`;
      if (ctx) {
        const w = snow.clientWidth;
        const hh = snow.clientHeight;
        if (snow.width !== Math.floor(w / 2)) { snow.width = Math.floor(w / 2); snow.height = Math.floor(hh / 2); }
        ctx.clearRect(0, 0, snow.width, snow.height);
        ctx.fillStyle = '#f2f6ff';
        for (const f of flakes) {
          f.y += dt * 0.07 * f.z;
          f.x += Math.sin(t0 + f.p) * dt * 0.012;
          if (f.y > 1) { f.y = -0.02; f.x = Math.random(); }
          ctx.globalAlpha = 0.45 + 0.4 * f.z / 1.3;
          const s = f.z > 1 ? 2 : 1;
          ctx.fillRect(Math.floor((f.x + drift * 0.0012 * f.z) * snow.width), Math.floor(f.y * snow.height), s, s);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return {
      el, id,
      destroy() {
        destroyed = true;
        cancelAnimationFrame(raf);
        window.clearTimeout(bubbleTimer);
        window.clearTimeout(pressTimer);
        stage?.destroy();
      },
    };
  }

}
