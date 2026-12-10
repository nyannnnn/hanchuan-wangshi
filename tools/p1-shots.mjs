// P1 brawler screenshots and checks: node tools/p1-shots.mjs <baseUrl> <outDir> <mode>
// modes: smoke (picker + a room), run (scripted real-touch run from room 1 to the boss KO with screenshots), perf (8 enemies, frame times), leak (resource counts before/after runs)
// NODE_PATH=/opt/node-tools/node_modules; swiftshader GL.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { mkdirSync, writeFileSync } from 'node:fs';

const [base, out, mode = 'smoke', extra = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.type(), m.text().slice(0, 200)); });
const cdp = await ctx.newCDPSession(page);

// virtual (360x640) -> CSS px of the stage
async function stageBox() {
  return page.evaluate(() => { const r = window.__brawl.stage.getBoundingClientRect(); return { x: r.left, y: r.top, s: r.width / 640 }; });
}
const touches = new Map();
let boxCache = null;
async function touch(type, id, vx, vy) {
  const b = (boxCache ??= await stageBox());
  const x = b.x + vx * b.s;
  const y = b.y + vy * b.s;
  if (type === 'start') touches.set(id, { x, y });
  if (type === 'move') touches.set(id, { x, y });
  if (type === 'end') touches.clear(); // CDP touchEnd releases every touch point
  const pts = [...touches.entries()].map(([i, p]) => ({ x: p.x, y: p.y, id: i }));
  await cdp.send('Input.dispatchTouchEvent', { type: type === 'start' ? 'touchStart' : type === 'move' ? 'touchMove' : 'touchEnd', touchPoints: type === 'end' ? [] : pts });
}
async function tap(id, vx, vy, hold = 60) { await touch('start', id, vx, vy); await sleep(hold); await touch('end', id, vx, vy); }
const BTN = { attack: [570, 264], jump: [468, 296], dodge: [579, 153], ult: [479, 195] };
const STICK = [80, 270];

async function open(q) {
  await page.goto(`${base}?debug=brawl&once=1&${q}`);
  await page.waitForFunction(() => window.__brawlReady || document.querySelector('.bz-card') || window.__brawl, null, { timeout: 60000 });
}
async function hook() {
  await page.addInitScript(() => {});
}

async function startRun(q) {
  await page.goto(`${base}?debug=brawl&once=1&${q}`);
  await page.waitForSelector('.bz-card', { timeout: 60000 });
  await sleep(900);
  return true;
}
async function pickAndStart(index = 1) {
  const rows = await page.$$('.bz-row');
  await rows[index].tap();
  await page.locator('.bz-btns .bz-btn2:not(.plain)').tap();
  await page.waitForFunction(() => window.__brawl, null, { timeout: 60000 });
  await sleep(600);
}
const shot = async (name) => { await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };

if (mode === 'smoke') {
  await startRun('');
  await shot('picker');
  await pickAndStart(1);
  await sleep(2500);
  await shot('room-idle');
}

if (mode === 'run') {
  // scripted real-touch run: the bot decides, the touches go through CDP (a held joystick plus taps on the buttons)
  await startRun(extra || 'power=4&seed=5');
  await pickAndStart(Number(process.env.BROTHER ?? 1));
  const done = new Set();
  const t0 = Date.now();
  let stickOn = false;
  const log = [];
  while (Date.now() - t0 < 600000) {
    const st = await page.evaluate(() => {
      const h = window.__brawl; const s = h.sim; const i = h.bot();
      const boss = s.boss;
      return { i, phase: s.phase, room: s.room, wave: s.wave, alive: s.alive.length, hits: h.view.stats.hits, ults: h.view.stats.ults, ult: s.ult, boss: boss ? boss.st : '', bossHp: boss ? boss.hp / boss.maxHp : 0,
        pst: s.player.st, hp: s.player.hp / s.player.maxHp, perks: s.perks.length, cut: h.view.isPaused };
    });
    const reward = await page.$('.bz-reward');
    if (reward) { await sleep(500); await shot('reward'); log.push('reward'); break; }
    if (st.phase === 'perk') {
      if (stickOn) { await touch('end', 1, ...STICK); stickOn = false; }
      await sleep(400);
      if (!done.has('perk')) { done.add('perk'); await shot('perk'); }
      await page.locator('.bz-perk').first().tap();
      await sleep(250);
      continue;
    }
    stickOn = touches.has(1);
    // joystick
    const i = st.i;
    const mag = Math.hypot(i.moveX, i.moveY);
    if (mag > 0.12) {
      const m = Math.min(1, mag);
      const vx = STICK[0] + (i.moveX / mag) * m * 36;
      const vy = STICK[1] + (i.moveY / mag) * m * 36;
      if (!stickOn) { await touch('start', 1, ...STICK); stickOn = true; }
      await touch('move', 1, vx, vy);
    } else if (stickOn) { await touch('end', 1, ...STICK); stickOn = false; }
    if (!done.has('jump') && st.hits >= 1) { done.add('jump'); await tap(5, ...BTN.jump, 60); await sleep(230); await shot('jump'); }
    if (i.ult) { await tap(4, ...BTN.ult, 50); }
    if (i.dodge) { await tap(3, ...BTN.dodge, 50); }
    if (i.attack) { await tap(2, ...BTN.attack, 40); }
    if (st.hits >= 4 && !done.has('fight')) { done.add('fight'); await shot('room-fight'); }
    if (st.ults >= 1 && !done.has('ult')) { done.add('ult'); await shot('ult'); }
    if (st.room === 3 && st.boss === 'windup' && !done.has('boss')) { done.add('boss'); await shot('boss-telegraph'); }
    if (st.room === 3 && st.bossHp < 0.5 && !done.has('boss2')) { done.add('boss2'); await shot('boss-fight'); }
    if (st.boss === 'ko' && !done.has('ko')) { done.add('ko'); await shot('boss-ko'); }
    if (Date.now() - (globalThis.__lastLog ?? 0) > 5000) { globalThis.__lastLog = Date.now(); console.log('STATE', JSON.stringify({ ...st, i: undefined, in: st.i })); }
    await sleep(10);
  }
  console.log('RUN done', JSON.stringify([...done]), 'secs', Math.round((Date.now() - t0) / 1000));
  const fin = await page.evaluate(() => { const s = window.__brawl.sim; return { phase: s.phase, room: s.room, kills: s.stats.kills, hp: s.player.hp, taken: s.stats.damageTaken }; });
  console.log('FINAL', JSON.stringify(fin));
}

if (mode === 'perf') {
  // 8 enemies on screen: frame times over 20 s, plus resource counts before and after
  await startRun('stress=8&god=1&start=1&seed=3');
  await pickAndStart(1);
  const before = await page.evaluate(() => window.__brawl.counts());
  await sleep(2000);
  await page.evaluate(() => { window.__brawl.view.frameMs.length = 0; });
  const t0 = Date.now();
  // keep fighting with the bot while measuring
  while (Date.now() - t0 < 20000) {
    await page.evaluate(() => { const h = window.__brawl; const i = h.bot(); h.controls.__inject?.(i); });
    await sleep(200);
  }
  const r = await page.evaluate(() => {
    const f = [...window.__brawl.view.frameMs].sort((a, b) => a - b);
    const pct = (p) => f[Math.min(f.length - 1, Math.floor(f.length * p))];
    return { frames: f.length, avg: f.reduce((a, b) => a + b, 0) / f.length, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: f[f.length - 1], enemies: window.__brawl.sim.enemies.length, counts: window.__brawl.counts() };
  });
  console.log('PERF', JSON.stringify(r), 'BEFORE', JSON.stringify(before));
  await shot('perf-8-enemies');
  await sleep(25000);
  console.log('COUNTS after +25s', JSON.stringify(await page.evaluate(() => window.__brawl.counts())), 'room', await page.evaluate(() => window.__brawl.sim.room));
}
await browser.close();
