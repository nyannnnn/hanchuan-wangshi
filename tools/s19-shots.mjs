// S19 screenshot + fps harness (system Chrome via Playwright).
// usage: node tools/s19-shots.mjs <baseUrl> <outDir> [shots|fps|safe|all]
// e.g.   npx vite preview --port 4173 &  node tools/s19-shots.mjs http://localhost:4173/ docs/s19/after all
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { mkdirSync, writeFileSync } from 'node:fs';

const [base, out, mode = 'all'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctxFor = (w, h, extra = {}) => browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...extra });

async function boot(page, query = '?dev=rich') {
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(base + query);
  await page.waitForFunction(() => window.__ui, null, { timeout: 30000 });
  await sleep(800);
}

if (mode === 'shots' || mode === 'all') {
  const ctx = await ctxFor(390, 844);
  const page = await ctx.newPage();
  await boot(page);
  const shot = async (n) => { await sleep(700); await page.screenshot({ path: `${out}/${n}.png` }); };
  for (const tab of ['hub', 'brothers', 'turf', 'jianghu', 'settings']) {
    await page.evaluate((t) => window.__ui.goTab(t), tab);
    await shot(`tab-${tab}`);
  }
  // sheets: business, node, goals
  await page.evaluate(() => window.__ui.goTab('hub'));
  await page.evaluate(() => window.__ui.openBusiness('bbq_stall'));
  await shot('sheet-business');
  await page.evaluate(() => window.__ui.shell.closeSheet());
  await page.evaluate(() => window.__ui.goTab('turf'));
  await page.evaluate(() => window.__ui.openNode(window.__game.data.turf.nodes[3].id));
  await shot('sheet-node');
  await page.evaluate(() => window.__ui.shell.closeSheet());
  await page.click('.tb-goals');
  await shot('sheet-goals');
  await page.evaluate(() => window.__ui.shell.closeSheet());
  // roster + character view
  await page.evaluate(() => window.__ui.goTab('brothers'));
  await sleep(400);
  await page.click('.bcard >> nth=0');
  await shot('charview');
  await page.click('.cv-close');
  await page.evaluate(() => window.__ui.goTab('brothers'));
  // gacha: recruit section then pull
  await page.click('.section-tabs .btn >> nth=1');
  await shot('recruit');
  await page.click('.gacha-banner .btn.primary >> nth=0');
  await sleep(1400);
  await page.screenshot({ path: `${out}/gacha-pull-mid.png` });
  await sleep(3200);
  await page.screenshot({ path: `${out}/gacha-pull-end.png` });
  await ctx.close();

  // battle cut-in
  const c2 = await ctxFor(390, 844);
  const p2 = await c2.newPage();
  p2.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p2.goto(base + '?debug=battle&player=1&auto=0&power=1.3&seed=3');
  await p2.waitForFunction(() => window.__battle, null, { timeout: 30000 });
  await sleep(2500);
  await p2.screenshot({ path: `${out}/battle.png` });
  // fire every ready ultimate until a cut-in shows
  let cut = false;
  for (let i = 0; i < 60 && !cut; i++) {
    await p2.evaluate(() => { const b = window.__battle; for (const u of b.view.units.values()) if (u.side === 'ally' && u.ready) { b.view.requestUltimate(u.id); } });
    await sleep(120);
    cut = await p2.evaluate(() => window.__battle.view.cutIn.active);
    if (cut) { await sleep(330); await p2.screenshot({ path: `${out}/battle-cutin.png` }); }
  }
  console.log('cutin captured:', cut);
  await c2.close();

  // title + loading (fresh load without dev kit)
  const c3 = await ctxFor(390, 844);
  const p3 = await c3.newPage();
  await p3.goto(base, { waitUntil: 'commit' });
  await sleep(60);
  await p3.screenshot({ path: `${out}/loading.png` });
  await sleep(3000);
  await p3.screenshot({ path: `${out}/title.png` });
  await c3.close();
}

if (mode === 'fps' || mode === 'all') {
  // headless 5v6 in rain; median of 3 runs, high and low tier
  const res = {};
  for (const fx of ['high', 'low']) {
    const runs = [];
    for (let r = 0; r < 3; r++) {
      const ctx = await ctxFor(390, 844);
      const page = await ctx.newPage();
      await page.goto(base + `?debug=battle&weather=rain&fx=${fx}&power=1.1&seed=${5 + r}&auto=1&node=laochang_street1`);
      await page.waitForFunction(() => window.__battle, null, { timeout: 30000 });
      await sleep(1500);
      const fps = await page.evaluate(() => new Promise((res) => {
        let n = 0; const t0 = performance.now();
        const tick = () => { n++; if (performance.now() - t0 < 6000) requestAnimationFrame(tick); else res((n * 1000) / (performance.now() - t0)); };
        requestAnimationFrame(tick);
      }));
      runs.push(+fps.toFixed(1));
      await ctx.close();
    }
    res[fx] = { runs, median: runs.slice().sort((a, b) => a - b)[1] };
  }
  console.log('FPS', JSON.stringify(res));
  writeFileSync(`${out}/fps.json`, JSON.stringify(res, null, 1));
}

if (mode === 'safe' || mode === 'all') {
  for (const [w, h] of [[375, 667], [390, 844], [430, 932]]) {
    const ctx = await ctxFor(w, h);
    const page = await ctx.newPage();
    await boot(page);
    for (const tab of ['hub', 'brothers', 'settings']) {
      await page.evaluate((t) => window.__ui.goTab(t), tab);
      await sleep(500);
      await page.screenshot({ path: `${out}/safe-${w}x${h}-${tab}.png` });
    }
    // overflow check: nothing wider than the viewport, tabs fully on screen
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, navBottom: document.querySelector('.nav').getBoundingClientRect().bottom, vh: innerHeight }));
    console.log('SAFE', w, h, JSON.stringify(m));
    await ctx.close();
  }
}
await browser.close();
