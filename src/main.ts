// Entry point: the asset viewer (?debug=assets), battle demo (?debug=battle), brawler prototype (?debug=brawl), story demo (?debug=story) or the game (title -> creation / hub).
import { registerSW } from 'virtual:pwa-register';
import './ui/fonts.css';
import './ui/ui.css';
import './ui/theme.css';
import './ui/charview.css';
import { DEFAULT_SETTINGS } from './core/state';
import { finishBoot, setBootProgress } from './ui/boot';

registerSW({ immediate: true });

const params = new URLSearchParams(location.search);
const root = document.getElementById('app') as HTMLElement;

if (params.get('debug')) finishBoot();
else setBootProgress(0.15);

if (params.get('debug') === 'assets') {
  void import('./ui/assetViewer').then((m) => m.mountAssetViewer(root));
} else if (params.get('debug') === 'battle') {
  // the demo has no save, so audio gets the default volumes
  void import('./audio').then((a) => a.installAudio(() => DEFAULT_SETTINGS));
  void import('./scenes/battleDemo').then((m) => m.runBattleDemo(root, params));
} else if (params.get('debug') === 'brawl') {
  void import('./brawl/launch').then((m) => m.runBrawlDebug(root, params));
} else if (params.get('debug') === 'story') {
  void import('./scenes/storyDemo').then((m) => m.runStoryDemo(root, params));
} else {
  void import('./ui/app').then((m) => {
    setBootProgress(0.4);
    return m.bootGame(root, { devKit: params.get('dev') === 'rich' });
  });
}
