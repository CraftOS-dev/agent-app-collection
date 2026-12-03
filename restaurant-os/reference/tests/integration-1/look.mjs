// Quick looks at device screens of a seeded app (seed_ui.mjs wrote devices.json):
//   node look.mjs <port> <dir with devices.json> <scenario> [width] [theme]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [port, dir, scenario, width = '1024', theme = 'light'] = process.argv.slice(2);
const W = Number(width);
const H = scenario === 'home' ? 2000 : W === 390 ? 844 : W === 1024 ? 768 : 900;
const BASE = `http://127.0.0.1:${port}`;
const seed = JSON.parse(readFileSync(join(dir, 'devices.json'), 'utf8'));
const out = join(dir, 'look');
mkdirSync(out, { recursive: true });
const errors = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: theme, hasTouch: W <= 1024 });
async function device(kind) {
  await ctx.addInitScript((tok) => window.localStorage.setItem('ro.device', tok), seed.devices[kind]);
  const p = await ctx.newPage();
  p.on('console', (m) => m.type() === 'error' && !/status of (403|409)/.test(m.text()) && errors.push(m.text()));
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  await p.goto(BASE + '/#/', { waitUntil: 'load' });
  await p.waitForTimeout(1200);
  return p;
}
async function unlock(p, name, pin) {
  await p.click(`button:has-text("${name}")`);
  for (const k of pin) await p.click(`button[aria-label="${k}"]`);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1200);
}
const shot = async (p, name) => p.screenshot({ path: join(out, `${scenario}-${name}-${W}-${theme}.png`) });
const fits = async (p, sel) =>
  p.evaluate((s) => {
    const els = [...document.querySelectorAll(s)];
    return els.map((e) => {
      const r = e.getBoundingClientRect();
      return { text: e.textContent.trim().slice(0, 30), top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), visible: r.bottom <= window.innerHeight && r.top >= 0 };
    });
  }, sel);

if (scenario === 'floor') {
  const p = await device('register');
  await unlock(p, 'Ben', '4321');
  await p.click('[role="radiogroup"][aria-label="Mode"] >> text=Tables').catch(async () => p.click('button[title="Tables"]'));
  await p.waitForTimeout(1200);
  await shot(p, 'picker');
}
if (scenario === 'counter' || scenario === 'pay') {
  const p = await device('register');
  await unlock(p, 'Ben', '4321');
  await shot(p, 'start');
  await p.click('button:has-text("Satay")');
  await p.click('button:has-text("Nasi lemak")');
  await p.click('button:has-text("Drinks")');
  await p.click('button:has-text("Iced tea")');
  await p.waitForTimeout(800);
  await shot(p, 'check');
  if (scenario === 'pay') {
    await p.click('button:has-text("Pay")');
    await p.waitForTimeout(1200);
    await shot(p, 'screen');
    console.log(JSON.stringify(await fits(p, 'section[aria-label="Pay"] button'), null, 0));
  }
}
if (scenario === 'board') {
  const p = await device('board');
  await shot(p, 'board');
  const bars = await p.locator('header[data-ro-shell-chrome]').count();
  console.log('top bars on the board:', bars);
  const box = await p.locator('[data-ro-corner]').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.waitForTimeout(1500);
  await shot(p, 'holding');
  await p.waitForTimeout(1800);
  await p.mouse.up();
  await p.waitForTimeout(800);
  await shot(p, 'gate');
  await p.click('[role="dialog"] button[role="radio"]:has-text("Maya")');
  for (const k of '2468') await p.click(`[role="dialog"] button[aria-label="${k}"]`);
  await p.click('[role="dialog"] button:has-text("Open settings")');
  await p.waitForTimeout(1200);
  await shot(p, 'settings');
}
if (scenario === 'allergy') {
  const p = await device('register');
  await unlock(p, 'Ben', '4321');
  await p.click('button[title="Tables"]').catch(() => p.click('text=Tables'));
  await p.waitForTimeout(1000);
  await p.locator('button[aria-label^="T1,"]').first().click();
  await p.waitForTimeout(600);
  await p.click('[role="dialog"] button:has-text("3")');
  await p.waitForTimeout(1200);
  await p.click('button[aria-label="Next seat"]');
  await p.click('button[aria-label^="Allergy"]');
  await p.waitForTimeout(500);
  await p.click('[role="dialog"] button:has-text("Peanuts")');
  await p.fill('[role="dialog"] input', 'no sesame oil');
  await shot(p, 'dialog');
  await p.click('[role="dialog"] button:has-text("Mark allergy")');
  await p.waitForTimeout(800);
  await p.click('button:has-text("Satay")');
  await p.waitForTimeout(400);
  await p.click('button[aria-label="Previous seat"]');
  await p.click('button:has-text("Nasi lemak")');
  await p.waitForTimeout(900);
  await shot(p, 'check');
  await p.click('button:has-text("Send")');
  await p.waitForTimeout(1200);
  const k = await device('kitchen');
  await k.waitForTimeout(1500);
  await shot(k, 'kitchen');
}
if (scenario === 'home') {
  await ctx.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), seed.token);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  await p.goto(BASE + '/#/home', { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: join(out, `home-${W}-${theme}.png`), fullPage: true });
  console.log(JSON.stringify(await p.$$eval('.ro-label', (els) => els.map((e) => e.textContent).filter((x) => /^\d\d/.test(x)))));
  const kt = p.locator('[role="table"][aria-label="Kitchen"]');
  if ((await kt.count()) > 0) {
    const b = await kt.boundingBox();
    await p.screenshot({ path: join(out, `home-kitchen-${W}-${theme}.png`), clip: { x: b.x - 4, y: b.y - 50, width: b.width + 8, height: b.height + 58 } });
  }
}
console.log('errors:', errors.length ? errors.join(' | ') : 'none');
await browser.close();
