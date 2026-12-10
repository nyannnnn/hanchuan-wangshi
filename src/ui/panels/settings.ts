// 设置 tab: volumes, text speed, auto-绝技 default, export/import save, credits.
import { SaveError, exportSave, importSave } from '../../core';
import type { Ui } from '../context';
import pkg from '../../../package.json';
import { btn, h } from '../dom';
import { t } from '../i18n';
import { assetCreditGroups, loadCreditLines } from '../credits';
import { sheetHeader } from '../shell';
import { buildLabel, checkForUpdate } from '../update';
import { emitSettingsChanged, playSfx } from '../sound';

const TEXT_SPEEDS = [
  { key: 'settings.textSlow', value: 0.5 },
  { key: 'settings.textNormal', value: 1 },
  { key: 'settings.textFast', value: 2 },
];

function slider(label: string, get: () => number, set: (v: number) => void): HTMLElement {
  const valueText = h('span', 'v', t('settings.volumeValue', { n: Math.round(get() * 100) }));
  const input = h('input', 'range');
  input.type = 'range';
  input.min = '0';
  input.max = '100';
  input.step = '5';
  input.value = String(Math.round(get() * 100));
  input.setAttribute('aria-label', label);
  input.addEventListener('input', () => {
    set(Number(input.value) / 100);
    valueText.textContent = t('settings.volumeValue', { n: Number(input.value) });
  });
  input.addEventListener('change', () => playSfx('click'));
  return h('div', 'setting', h('div', 'kv', h('span', 'k', label), valueText), input);
}

/** Third-party art (game-icons.net etc.): per author, with the full per-icon list and licence links folded away. */
function creditsAssets(): HTMLElement {
  const wrap = h('div', 'credit-assets');
  const groups = assetCreditGroups();
  if (!groups.length) return wrap;
  wrap.append(h('p', 'credit-line credit-head', t('settings.creditsAssets')), h('p', 'note', t('settings.creditsIntro')));
  for (const g of groups) {
    wrap.append(h('p', 'credit-line', t('settings.creditsAuthorLine', { author: g.author, n: g.entries.length, license: g.license })));
  }
  const details = h('details', 'credit-details', h('summary', 'credit-summary', t('settings.creditsMore')));
  for (const g of groups) {
    details.append(h('p', 'note credit-src', `${g.license}: ${g.licenseUrl}`));
    for (const e of g.entries) details.append(h('p', 'note credit-src', `${e.name} / ${e.author} / ${e.source}`));
  }
  wrap.append(details);
  return wrap;
}

export function renderSettings(ui: Ui): HTMLElement {
  const { game } = ui;
  const s = game.state.settings;
  const wrap = h('div', 'panel-inner');
  wrap.append(h('div', 'sign page-head', h('h1', 'page-title', t('settings.title'))));

  const persist = () => {
    game.saveNow();
    emitSettingsChanged();
  };

  // audio + text + battle defaults
  const speedRow = h('div', 'seg');
  for (const sp of TEXT_SPEEDS) {
    speedRow.append(btn(t(sp.key), () => {
      s.textSpeed = sp.value;
      persist();
      ui.refresh();
    }, { kind: s.textSpeed === sp.value ? 'primary' : 'plain' }));
  }
  const autoRow = h('div', 'setting',
    h('div', 'kv', h('span', 'k', t('settings.autoSkill')), btn(s.autoUltimate ? t('common.yes') : t('common.no'), () => {
      s.autoUltimate = !s.autoUltimate;
      persist();
      ui.refresh();
    }, { kind: s.autoUltimate ? 'primary' : 'plain' })),
    h('div', 'note', t('settings.autoSkillHint')));
  const fxRow = h('div', 'setting',
    h('div', 'kv', h('span', 'k', t('settings.fxQuality')), h('div', 'seg', ...(['high', 'low'] as const).map((q) =>
      btn(t(q === 'high' ? 'settings.fxHigh' : 'settings.fxLow'), () => {
        s.fxQuality = q;
        persist();
        ui.refresh();
      }, { kind: (s.fxQuality ?? 'high') === q ? 'primary' : 'plain' })))),
    h('div', 'note', t('settings.fxQualityHint')));
  wrap.append(
    h('div', 'paper block',
      slider(t('settings.music'), () => s.musicVolume, (v) => { s.musicVolume = v; persist(); }),
      slider(t('settings.sfx'), () => s.sfxVolume, (v) => { s.sfxVolume = v; persist(); }),
      h('div', 'setting', h('div', 'kv', h('span', 'k', t('settings.textSpeed'))), speedRow),
      autoRow,
      fxRow),
  );

  // P1 prototype: the side-scrolling brawler (a separate mode; the chapter battles are untouched)
  wrap.append(
    h('div', 'paper block',
      h('h2', 'block-title', t('brawl.title')),
      h('div', 'note', t('brawl.settingsHint')),
      btn(t('brawl.settingsBtn'), () => {
        void import('../../brawl/launch').then((m) => m.launchBrawl(game));
      }, { wide: true })),
  );

  // export / import
  const box = h('textarea', 'codebox');
  box.setAttribute('aria-label', t('settings.codeBox'));
  box.rows = 4;
  box.spellcheck = false;
  box.autocapitalize = 'off';
  box.placeholder = t('settings.importHint');
  const msg = h('div', 'note');
  const say = (text: string, cls = '') => {
    msg.textContent = text;
    msg.className = `note ${cls}`;
  };
  wrap.append(
    h('div', 'paper block',
      h('h2', 'block-title', `${t('settings.exportSave')} / ${t('settings.importSave')}`),
      h('div', 'note', t('settings.exportHint')),
      box,
      h('div', 'btn-row wrap',
        btn(t('settings.exportBtn'), () => {
          box.value = exportSave(game.state);
          say('');
        }, { wide: true }),
        btn(t('settings.copyBtn'), async () => {
          if (!box.value) box.value = exportSave(game.state);
          try {
            await navigator.clipboard.writeText(box.value);
          } catch {
            box.select(); // clipboard blocked: the text is selected for a manual copy
          }
          say(t('settings.copied'), 'good');
        }, { wide: true }),
        btn(t('settings.importBtn'), () => {
          if (!box.value.trim()) return say(t('settings.importEmpty'), 'danger');
          try {
            const next = importSave(box.value); // throws SaveError on anything that is not a valid save
            if (!window.confirm(t('settings.importConfirm'))) return;
            next.clock.lastSeenAt = game.now(); // an import never grants offline earnings
            game.state = next;
            game.saveNow();
            say(t('settings.importOk'), 'good');
            box.value = '';
            game.changed();
            ui.refresh();
          } catch (e) {
            if (!(e instanceof SaveError) && !(e instanceof Error)) throw e;
            say(t('settings.importBad'), 'danger'); // nothing was changed
          }
        }, { wide: true, kind: 'danger' }),
      ),
      msg),
  );

  // update: fetch the newest build now instead of waiting for the browser
  const updMsg = h('div', 'note');
  const build = buildLabel();
  const updBtn = btn(t('settings.update'), () => {
    updBtn.disabled = true;
    updMsg.textContent = t('settings.updateChecking');
    const slow = setTimeout(() => (updMsg.textContent = t('settings.updateDownloading')), 1500);
    void checkForUpdate(() => game.saveNow()).then((r) => {
      clearTimeout(slow);
      if (r === 'updating') { updMsg.textContent = t('settings.updateDownloading'); return; }
      updBtn.disabled = false;
      const key = { latest: 'settings.updateLatest', offline: 'settings.updateOffline', unsupported: 'settings.updateUnsupported', failed: 'settings.updateFailed' }[r];
      updMsg.textContent = t(key);
    });
  }, { wide: true });
  wrap.append(
    h('div', 'paper block',
      h('h2', 'block-title', t('settings.update')),
      h('div', 'note', t('settings.updateHint')),
      ...(build ? [h('div', 'note', t('settings.updateBuild', { b: build }))] : []),
      h('div', 'btn-row', updBtn),
      updMsg),
  );

  // credits
  wrap.append(
    h('div', 'paper block',
      h('div', 'btn-row', btn(t('settings.credits'), () => {
        const sources = h('div', 'sheet-body');
        const body = h('div', 'sheet-body',
          sheetHeader(t('settings.credits'), ui.shell.closeSheet),
          ...t('settings.creditsBody').split('\n').map((line) => h('p', 'credit-line', line)),
          creditsAssets(),
          sources,
          h('p', 'note', t('settings.version', { v: pkg.version })));
        ui.shell.openSheet(body);
        void loadCreditLines().then((lines) => sources.append(...lines.map((line) => h('p', 'credit-line', line))));
      }, { wide: true }))),
  );
  return wrap;
}
