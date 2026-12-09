// Asset viewer (?debug=assets): scrollable grid of every manifest asset at 1x and integer scale.
import manifest from '../../assets/manifest.json';
import type { AssetEntry, AssetManifest } from '../types';

// Vite resolves each PNG to a base-relative, cache-friendly URL; keys look like "/assets/units/x.png".
const urls = import.meta.glob('/assets/**/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

function pickScale(w: number, h: number): number {
  const byW = Math.floor(340 / w);
  const byH = Math.floor(420 / h);
  return Math.max(2, Math.min(8, byW, byH));
}

function card(a: AssetEntry): HTMLElement {
  const url = urls[`/assets/${a.path}`];
  const totalW = a.width * a.frames;
  const scale = pickScale(totalW, a.height);
  const el = document.createElement('section');
  el.className = 'card';
  const head = document.createElement('div');
  head.className = 'meta';
  head.textContent = `${a.id}  ${a.width}x${a.height}${a.frames > 1 ? ` x${a.frames}f` : ''}  [${a.type}/${a.status}]`;
  el.appendChild(head);
  if (!url) {
    const miss = document.createElement('div');
    miss.className = 'miss';
    miss.textContent = `MISSING FILE: assets/${a.path} (run npm run placeholders)`;
    el.appendChild(miss);
    return el;
  }
  for (const [label, s] of [['1x', 1], [`${scale}x`, scale]] as const) {
    const row = document.createElement('div');
    row.className = 'row';
    const tag = document.createElement('span');
    tag.textContent = label;
    const img = document.createElement('img');
    img.src = url;
    img.width = totalW * s;
    img.height = a.height * s;
    img.alt = a.id;
    img.draggable = false;
    row.append(tag, img);
    el.appendChild(row);
  }
  return el;
}

export function mountAssetViewer(root: HTMLElement): void {
  const style = document.createElement('style');
  style.textContent = `
    html,body{overflow:auto!important;height:auto}
    #app{position:static;display:block;padding-top:calc(var(--safe-top) + 8px)}
    .viewer{font:13px/1.4 ui-monospace,Menlo,monospace;padding:8px 10px 40px;max-width:760px;margin:0 auto}
    .viewer h1{font-size:15px;margin:0 0 10px;color:#f2c14e}
    .card{border:1px solid #3a3a5c;background:#12121f;margin:0 0 12px;padding:8px;overflow-x:auto}
    .meta{color:#9ad;margin-bottom:6px;word-break:break-all}
    .row{display:flex;align-items:flex-start;gap:8px;margin:4px 0}
    .row span{color:#888;width:28px;flex:none}
    .row img{image-rendering:pixelated;image-rendering:crisp-edges;background:repeating-conic-gradient(#222 0 25%,#2c2c2c 0 50%) 0 0/16px 16px;flex:none}
    .miss{color:#f66}
  `;
  document.head.appendChild(style);
  const m = manifest as unknown as AssetManifest;
  const wrap = document.createElement('div');
  wrap.className = 'viewer';
  const h = document.createElement('h1');
  h.textContent = `Asset viewer: ${m.assets.length} assets`;
  wrap.appendChild(h);
  for (const a of m.assets) wrap.appendChild(card(a));
  root.appendChild(wrap);
}
