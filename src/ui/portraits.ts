// Recruit and rarity visuals shared by the 兄弟 tab, the pull screen and the goals panel.
import manifest from '../../assets/manifest.json';
import type { AssetManifest, RarityDef, RecruitDef } from '../types';
import type { GameData } from '../systems';
import { assetUrl } from '../scenes/common';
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
