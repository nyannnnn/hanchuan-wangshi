// Battle scene: builds the squads from the save, runs the seeded sim live through BattleView, owns the Pixi app and
// the HTML overlay, and resolves once the player leaves the result panel. Entry point for the map/hub (S7).
import { Application, Texture } from 'pixi.js';
import { roleTitle } from '../systems/roles';
import { currentEraNumber } from '../systems/era';
import { PLAYER_ID } from '../systems/newGame';
import zh from '../../i18n/zh.json';
import { Battle, buildAllies, buildEnemySquad, type BattleConfig, type BattleUnit } from '../battle';
import { loadBattleAssets } from '../battle/assets';
import { BattleHud } from '../battle/hud';
import { BattleView } from '../battle/view';
import { fxQuality } from '../battle/fx';
import { VIRTUAL_H, VIRTUAL_W, fitStage } from '../core/stage';
import { squadMembers } from '../systems/brothers';
import type { GameData } from '../systems/data';
import { districtEra, findNode } from '../systems/turf';
import { activeSynergies } from '../systems/synergies';
import { brotherPortraitId } from '../ui/portraits';
import { assetUrl, hasAsset, loadAsset } from './common';
import type { BattleSceneResult, BattleSpeed, GameState, WeatherKind } from '../types';

/** Portrait of an ally for the HUD: the brother's own (protagonist look, story, gacha art, or the role portrait the character view uses). */
function allyPortraitUrl(state: GameState, data: GameData, unitId: string, role: string): string | null {
  const b = state.brothers.find((x) => x.id === unitId);
  const id = b ? brotherPortraitId(state, data, b) : `portrait_role_${role}_a`;
  return assetUrl(id) ?? assetUrl(`portrait_role_${role}_a`);
}

/** Debug handles (used by `?debug=battle` and the screenshot scripts); empty in normal play. */
export const battleDebug: {
  weather?: WeatherKind;
  fxQuality?: 'high' | 'low';
  onFx?: (kind: string) => void;
  onReady?: (h: { app: Application; view: BattleView; battle: Battle; hud: BattleHud }) => void;
} = {};

/** Ready-made sides for story battles (see battle/scripted.ts); replaces the node's enemies and the player's squad. */
export interface SceneSquads {
  allies: BattleUnit[];
  enemies: BattleUnit[];
  district: string;
}

export async function startBattleScene(
  host: HTMLElement,
  opts: { nodeId?: string; state: GameState; data: GameData; seed: number; squads?: SceneSquads },
): Promise<{ won: boolean; events: unknown[] }> {
  const { nodeId, state, data, seed, squads } = opts;
  const titleEra = currentEraNumber(state, data);
  const roleNameFor = (id: string) => { const r = data.roles.roles.find((x) => x.id === id); return r ? roleTitle(r, titleEra) : id; };
  fxQuality.set(battleDebug.fxQuality ?? state.settings.fxQuality);
  const node = nodeId ? findNode(data, nodeId) : undefined;
  if (!squads && !node) throw new Error(`battle: unknown node ${nodeId}`);
  const district = squads?.district ?? node?.district ?? data.turf.districts[0].id;
  const squad = squadMembers(state);
  if (!squads && squad.length === 0) throw new Error('battle: empty squad');

  const era = districtEra(data, district);
  const cfg: BattleConfig = {
    seed,
    allies: squads?.allies ?? buildAllies(squad, data, state.formation),
    enemies: squads?.enemies ?? buildEnemySquad(node!, data),
    autoUltimate: state.settings.autoUltimate,
  };
  const battle = new Battle(cfg, data);
  const start = battle.events[0] as Extract<Battle['events'][number], { kind: 'start' }>;

  // DOM: a full-screen wrapper with safe-area padding, the integer-scaled stage inside it
  const wrap = document.createElement('div');
  wrap.style.cssText =
    'position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:#0b0b14;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
  const stage = document.createElement('div');
  stage.style.cssText = 'position:relative;flex:none;overflow:hidden;';
  wrap.appendChild(stage);
  host.appendChild(wrap);
  const fit = () => {
    fitStage(wrap, stage);
    hud?.fit(stage.clientWidth / VIRTUAL_W);
  };
  let hud: BattleHud | undefined;

  const app = new Application();
  await app.init({
    width: VIRTUAL_W, height: VIRTUAL_H, background: 0x0b0b14, antialias: false, roundPixels: true, resolution: 1, autoDensity: false,
  });
  Texture.WHITE.source.scaleMode = 'nearest';
  app.canvas.style.cssText = 'display:block;width:100%;height:100%;image-rendering:pixelated;image-rendering:crisp-edges;';
  stage.appendChild(app.canvas);

  const roles = [...cfg.allies, ...cfg.enemies].map((u) => u.role);
  const assets = await loadBattleAssets(roles, district);
  // 绝技 cut-in portraits: each ally's own (same helper as the character view and HUD), enemies use their role portrait
  const portraits: Record<string, Texture> = {};
  for (const u of cfg.allies) {
    const b = state.brothers.find((x) => x.id === u.id);
    const id = b ? brotherPortraitId(state, data, b) : `portrait_role_${u.role}_a`;
    if (hasAsset(id)) portraits[u.id] = await loadAsset(id);
  }
  for (const r of new Set(cfg.enemies.map((u) => u.role))) {
    if (hasAsset(`portrait_role_${r}_a`)) portraits[`role:${r}`] = await loadAsset(`portrait_role_${r}_a`);
  }
  const strings = zh.battle as Record<string, string>;
  const cleared = !!nodeId && !!state.turf[nodeId]?.cleared;

  let outcome = false;
  let done: (r: BattleSceneResult) => void = () => undefined;
  const result = new Promise<BattleSceneResult>((res) => (done = res));

  // eslint-disable-next-line prefer-const
  let view: BattleView;
  hud = new BattleHud({
    strings,
    portraitUrl: assets.portraitUrl,
    allies: start.units.filter((u) => u.side === 'ally').map((u) => ({
      id: u.id, roleName: u.id === PLAYER_ID ? zh.brothers.protagonist : roleNameFor(u.role), portraitUrl: allyPortraitUrl(state, data, u.id, u.role) ?? undefined,
    })),
    synergies: activeSynergies(cfg.allies, data).flatMap((s) => { const url = assetUrl(s.icon); return url ? [{ id: s.id, name: s.name, text: s.text, iconUrl: url }] : []; }),
    canSkip: cleared,
    autoDefault: !!cfg.autoUltimate,
    onTap: (id) => view.requestUltimate(id),
    onSpeed: (s: BattleSpeed) => view.setSpeed(s),
    onAuto: (on) => (cfg.autoUltimate = on),
    onSkip: () => view.skip(),
    onContinue: () => {
      teardown();
      done({ won: outcome, events: battle.events });
    },
  });
  stage.appendChild(hud.root);

  view = new BattleView({
    app, battle, data, assets, strings, era, boss: node?.eraBoss ?? squads?.enemies.some((u) => u.boss) ?? false, weather: battleDebug.weather ?? (era >= 3 ? 'rain' : 'snow'),
    setAuto: (on) => (cfg.autoUltimate = on),
    portraits,
    hooks: {
      portrait: (id, st) => hud?.setPortrait(id, st),
      finished: (won) => {
        outcome = won;
        hud?.hideSkip();
        hud?.showResult(won);
      },
      fx: (kind) => battleDebug.onFx?.(kind),
    },
  });

  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);
  // nothing renders while the page is hidden
  const onVisibility = () => (document.hidden ? app.ticker.stop() : app.ticker.start());
  document.addEventListener('visibilitychange', onVisibility);
  app.ticker.add((tk) => view.tick(tk.deltaMS / 1000));

  function teardown(): void {
    window.removeEventListener('resize', fit);
    window.removeEventListener('orientationchange', fit);
    document.removeEventListener('visibilitychange', onVisibility);
    app.ticker.stop();
    hud?.destroy();
    view.dispose();
    app.destroy(true, { children: true, texture: false });
    wrap.remove();
  }

  battleDebug.onReady?.({ app, view, battle, hud });
  return result;
}
