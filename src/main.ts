// Entry point: boots either the asset viewer (?debug=assets) or the Pixi game stage.
import { registerSW } from 'virtual:pwa-register';
import { startTitle } from './scenes/titlePlaceholder';
import zh from '../i18n/zh.json';

registerSW({ immediate: true });

const params = new URLSearchParams(location.search);
const root = document.getElementById('app') as HTMLElement;

if (params.get('debug') === 'assets') {
  void import('./ui/assetViewer').then((m) => m.mountAssetViewer(root));
} else if (params.get('debug') === 'battle') {
  void import('./scenes/battleDemo').then((m) => m.runBattleDemo(root, params));
} else {
  void startTitle(root, zh.title);
}
