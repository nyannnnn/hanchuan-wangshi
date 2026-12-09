// `?debug=story`: plays the generic sample script (or `chapter=<id>`) with a throwaway save, then shows what it changed.
// Options: chapter=<id> name=<text> look=0..3 textspeed=<n>
import { createNewGame, StoryRunner, defaultData } from '../systems';
import { findChapter, sampleChapter } from '../systems/storyData';
import type { StorageLike } from '../core';
import { launchStoryBattle } from '../ui/battleLauncher';
import { btn, h, installPress } from '../ui/dom';
import { createGame } from '../ui/game';
import { t } from '../ui/i18n';
import { playStory } from './story';
import '../ui/ui.css';

function memoryStore(): StorageLike {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

export async function runStoryDemo(root: HTMLElement, params: URLSearchParams): Promise<void> {
  installPress();
  const data = defaultData;
  const chapter = findChapter(params.get('chapter') ?? sampleChapter.id) ?? sampleChapter;
  for (;;) {
    const state = createNewGame(Date.now(), params.get('name') || t('debugStory.playerName'), Number(params.get('look') ?? 0), data);
    if (params.get('textspeed')) state.settings.textSpeed = Number(params.get('textspeed'));
    const game = createGame(state, memoryStore(), {}, data);
    const runner = new StoryRunner(state, data, chapter);
    (window as unknown as Record<string, unknown>).__story = { game, runner };
    await playStory({ host: root, game, runner, runBattle: (ev) => launchStoryBattle(root, game, ev) });
    await new Promise<void>((resolve) => {
      const flags = Object.entries(state.flags).map(([k, v]) => `${k} = ${String(v)}`).join('\n');
      const panel = h(
        'div', 'paper hint',
        h('div', 'hint-text', t('debugStory.done')),
        h('pre', 'note', `${t('debugStory.flags')}\n${flags}\n¥${state.money}`),
        btn(t('debugStory.replay'), () => {
          panel.remove();
          resolve();
        }, { kind: 'primary' }),
      );
      panel.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;width:min(88%,360px);padding:16px;font-family:monospace;color:#2a2018';
      root.append(panel);
    });
  }
}
