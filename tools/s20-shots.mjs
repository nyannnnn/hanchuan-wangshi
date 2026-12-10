// S20 screenshot harness: node tools/s20-shots.mjs <baseUrl> <outDir> <mode>
// modes: battle (readability/variety), ults (each ult at its peak), ui (goals, stall, character view, jobs)
// NODE_PATH=/opt/node-tools/node_modules; chromium comes from Playwright's own install.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { mkdirSync } from 'node:fs';

const [base, out, mode = 'battle', arg = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });

if (mode === 'battle') {
  await page.goto(`${base}?debug=battle&player=1&auto=1&power=1.6&seed=${arg || 7}`);
  await page.waitForFunction(() => window.__battle, null, { timeout: 60000 });
  for (const [i, ms] of [1200, 2500, 3500].entries()) { await sleep(ms); await page.screenshot({ path: `${out}/battle-${i + 1}.png` }); }
}
if (mode === 'ults') {
  // arg = "slot:skillId:shotDelayMs" e.g. 1:zhongjin_xuanshang:900
  const [slot, skill, delay = '800', role = ''] = arg.split(':');
  await page.goto(`${base}?debug=battle&auto=1&power=2.2&ults=${slot}&node=beizhan_street1&seed=11&only=${role}`);
  await page.waitForFunction(() => window.__battle, null, { timeout: 60000 });
  let n = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 90000 && n < 3) {
    const seen = await page.evaluate((id) => window.__battle.battle.events.filter((e) => e.kind === 'skill' && e.skillId === id).length, skill);
    if (seen > n) {
      n = seen;
      for (const [k, d] of [[1, Number(delay)], [2, 600], [3, 600]]) { await sleep(d); await page.screenshot({ path: `${out}/ult-${skill}-${n}-${k}.png` }); }
      if (n >= 1) break;
    }
    await sleep(120);
  }
  console.log(skill, 'casts seen', n);
}
if (mode === 'force') {
  // arg = "slot:skillId:role:shots(ms,ms,...)": fires that ult at once by filling the caster's bar through the sim
  const [slot, skill, role, shots = '300,700,1100,1700'] = arg.split(':');
  await page.goto(`${base}?debug=battle&auto=0&power=2.2&ults=${slot}&node=beizhan_street1&seed=11&only=${role}`);
  await page.waitForFunction(() => window.__battle, null, { timeout: 60000 });
  await sleep(1500);
  const ok = await page.evaluate((r) => {
    const b = window.__battle.battle;
    const f = b.fighters.find((x) => x.def.side === 'ally' && x.def.role === r);
    f.energy = 100; f.ready = true;
    return b.fireUltimate(f.def.id);
  }, role);
  console.log('fired', ok);
  let last = 0;
  for (const ms of shots.split(',').map(Number)) { await sleep(ms - last); last = ms; await page.screenshot({ path: `${out}/force-${skill}-${ms}.png` }); }
}
await browser.close();
