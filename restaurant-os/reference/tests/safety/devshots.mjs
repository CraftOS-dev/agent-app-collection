/**
 * The cook on a paired kitchen screen: the Safety button in the kitchen's
 * top bar (scratch wiring of components/safety/SafetyPanel.tsx), Today, a
 * checklist run and a reading, at 1024 and 390 (touch) in light and dark.
 *   node devshots.mjs <app dir> <port> <out dir>     (after shotprep.mjs)
 */
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [app, portText, OUT] = process.argv.slice(2);
const port = Number(portText);
const BASE = `http://127.0.0.1:${port}`;
const { client } = await import(pathToFileURL(join(app, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app });
fs.mkdirSync(OUT, { recursive: true });
const O = { as: 'owner' };
const staff = await api.op('staff.list', {}, O);
const kumar = staff.find((s) => s.display_name === 'Kumar');
const stations = await api.op('stations.list', {}, O);
const st = (stations.stations ?? stations).find((s) => s.name === 'Kitchen');
const dev = await api.device('kitchen', { name: 'Hot line' });
await api.op('devices.update', { device: dev.id, station: st.id }, O);
const un = await api.unlock('kitchen', kumar.id, '7310');
if (un.status !== 200) throw new Error('unlock ' + JSON.stringify(un.body));
const session = un.body.session_token;

const errors = [];
let n = 0;
const browser = await chromium.launch();
for (const theme of ['light', 'dark']) {
  for (const w of [1024, 390]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 768 }, colorScheme: theme, hasTouch: true, isMobile: w === 390 });
    await ctx.addInitScript(([tok, ses]) => {
      window.localStorage.setItem('ro.device', tok);
      window.localStorage.setItem('ro.device.session', ses);
    }, [dev.token, session]);
    const page = await ctx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error' && !/status of 40[139]/.test(m.text())) errors.push(`${w}.${theme}: ${m.text()}`);
    });
    page.on('pageerror', (e) => errors.push(`${w}.${theme}: pageerror ${e.message}`));
    const shot = async (name) => {
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(OUT, `dev-${name}.${w}.${theme}.png`) });
      n++;
      const over = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      if (over) errors.push(`dev-${name}.${w}.${theme}: page wider than the window`);
    };
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.waitForTimeout(2000);
    const choose = page.locator('button:has-text("Kitchen")').first();
    if (await page.locator('text=Choose').first().isVisible().catch(() => false)) await choose.click();
    await page.waitForTimeout(800);
    await shot('kitchen');
    await page.locator('button:has-text("Safety")').first().click();
    await page.waitForTimeout(800);
    await shot('today');
    await page.locator('[role="dialog"] button:has-text("Chest freezer")').first().click();
    await page.waitForTimeout(400);
    for (const k of ['-', '1', '4']) await page.keyboard.press(k === '-' ? 'Minus' : k);
    await page.waitForTimeout(300);
    await shot('reading-out');
    await page.locator('[role="dialog"] [role="radio"]').first().click();
    await shot('reading-action');
    await page.locator('[role="dialog"] button:has-text("Cancel")').last().click();
    await page.waitForTimeout(300);
    await page.locator('[role="dialog"] button:has-text("Closing checks")').first().click();
    await page.waitForTimeout(1200);
    await shot('run');
    await ctx.close();
  }
}
await browser.close();
console.log(`${n} device screenshots`);
if (errors.length > 0) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('no console errors');
