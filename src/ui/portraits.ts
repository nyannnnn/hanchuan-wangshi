// Recruit and rarity visuals shared by the 兄弟 tab, the pull screen and the goals panel.
import manifest from '../../assets/manifest.json';
import type { AssetManifest, BrotherState, GameState, RarityDef, RecruitDef } from '../types';
import type { GameData } from '../systems';
import { assetUrl, hasAsset } from '../scenes/common';
import { PLAYER_ID } from '../systems/newGame';
import { h } from './dom';
import { roleName } from './names';

const entries = (manifest as AssetManifest).assets;

/** An <img> of a manifest icon (pixelated), or an empty span if the file is missing. */
export function iconImg(id: string, cls = 'icon-img'): HTMLElement {
  const url = assetUrl(id);
  if (!url) return h('span', cls);
  const img = h('img', cls);
  img.src = url;
  img.alt = '';
  img.draggable = false;
  return img;
}

export function rarityStyle(el: HTMLElement, r: RarityDef): void {
  el.style.setProperty('--rc', r.color);
}

/** Pixel stars drawn in CSS (no font glyphs): `on` of `max` are lit. */
export function starsEl(on: number, max: number): HTMLElement {
  const wrap = h('span', 'stars');
  for (let i = 0; i < max; i++) wrap.append(h('i', `star${i < on ? ' on' : ''}`));
  return wrap;
}

/** Card portrait of a recruit: the real art once it exists, a role-coloured stand-in with the role's first character until then. */
export function recruitPortrait(data: GameData, recruit: RecruitDef, cls = 'portrait'): HTMLElement {
  const entry = entries.find((e) => e.id === `portrait_recruit_${recruit.id}`);
  const url = entry && entry.status !== 'placeholder' ? assetUrl(entry.id) : null;
  if (url) {
    const el = h('div', `${cls} has-art`);
    const img = h('img', 'portrait-img');
    img.src = url;
    img.alt = '';
    img.draggable = false;
    el.append(img);
    return el;
  }
  // fallback: one of the 3 role portraits, picked deterministically from the recruit id
  const variant = 'abc'[[...recruit.id].reduce((s, c) => s + c.charCodeAt(0), 0) % 3];
  const roleUrl = assetUrl(`portrait_role_${recruit.role}_${variant}`);
  if (roleUrl) {
    const el = h('div', `${cls} has-art role-art`);
    const img = h('img', 'portrait-img');
    img.src = roleUrl;
    img.alt = '';
    img.draggable = false;
    el.append(img);
    return el;
  }
  const idx = data.roles.roles.findIndex((r) => r.id === recruit.role);
  return h('div', `${cls} role-${idx}`, h('span', 'portrait-glyph', roleName(data, recruit.role).slice(0, 1)));
}

const hashPick = (id: string, n: number): number => [...id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7) % n;

/** Manifest id of a 兄弟's portrait: protagonist look, story portrait, gacha recruit art, or a role portrait picked from the brother id. */
export function brotherPortraitId(state: GameState, data: GameData, b: BrotherState): string {
  if (b.id === PLAYER_ID) return `portrait_player_${'abcd'[Math.min(3, Math.max(0, state.player.look))]}`;
  const story = data.storyBrothers.brothers.find((x) => x.id === b.id);
  if (story?.portrait) {
    const sid = `portrait_story_${story.portrait}_neutral`;
    if (hasAsset(sid)) return sid;
  }
  if (b.kind === 'gacha' && b.gacha) {
    const rid = `portrait_recruit_${b.gacha.recruitId}`;
    const e = entries.find((x) => x.id === rid);
    if (e && e.status !== 'placeholder') return rid;
  }
  return `portrait_role_${b.role}_${'abc'[hashPick(b.id, 3)]}`;
}

/** Portrait <img> wrapped in a div; falls back to a role-coloured box with the role's first character. */
export function brotherPortrait(state: GameState, data: GameData, b: BrotherState, cls = 'portrait'): HTMLElement {
  const url = assetUrl(brotherPortraitId(state, data, b));
  if (url) {
    const el = h('div', `${cls} has-art`);
    const img = h('img', 'portrait-img');
    img.src = url;
    img.alt = '';
    img.draggable = false;
    el.append(img);
    return el;
  }
  const idx = data.roles.roles.findIndex((r) => r.id === b.role);
  return h('div', `${cls} role-${idx}`, h('span', 'portrait-glyph', roleName(data, b.role, state).slice(0, 1)));
}
