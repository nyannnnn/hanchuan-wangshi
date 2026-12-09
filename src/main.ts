// Entry point: boots the asset viewer (?debug=assets) or the game (hub with a new or loaded save).
import { registerSW } from 'virtual:pwa-register';
import './ui/fonts.css';
import './ui/ui.css';
import { DEFAULT_SETTINGS } from './core/state';

registerSW({ immediate: true });

const params = new URLSearchParams(location.search);
const root = document.getElementById('app') as HTMLElement;

if (params.get('debug') === 'assets') {
  void import('./ui/assetViewer').then((m) => m.mountAssetViewer(root));
} else if (params.get('debug') === 'battle') {
  // the demo has no save, so audio gets the default volumes
  void import('./audio').then((a) => a.installAudio(() => DEFAULT_SETTINGS));
  void import('./scenes/battleDemo').then((m) => m.runBattleDemo(root, params));
} else {
  void import('./ui/app').then((m) => m.bootGame(root, { devKit: params.get('dev') === 'rich' }));
}
