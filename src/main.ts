// Entry point: boots the asset viewer (?debug=assets) or the game (hub with a new or loaded save).
import { registerSW } from 'virtual:pwa-register';
import './ui/ui.css';

registerSW({ immediate: true });

const params = new URLSearchParams(location.search);
const root = document.getElementById('app') as HTMLElement;

if (params.get('debug') === 'assets') {
  void import('./ui/assetViewer').then((m) => m.mountAssetViewer(root));
} else {
  void import('./ui/app').then((m) => m.bootGame(root, { devKit: params.get('dev') === 'rich' }));
}
