// Screenshots of the floor, a selected table, the walk-in dialog, the
// editor, the host stand and Home's floor panel, light and dark, at 1440,
// 1024 (touch) and 390, with checks for console errors and for anything
// wider than the window.
//   node shots.mjs <app dir> <port> <out dir>   (on a freshly reset database)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { seed } from './seed.mjs';

const [appDir, portArg, OUT] = process.argv.slice(2);
const port = Number(portArg || 3259);
const BASE = `http://127.0.0.1:${port}`;
fs.mkdirSync(OUT, { recursive: true });
const { api, staff, token, outlet } = await seed(appDir, port);
const liveNow = await api.op('floor.live', {}, { as: 'owner' });
const T11 = liveNow.items.find((x) => x.label === 'T11').id;
const made = await api.op('devices.add', { outlet, name: 'Host stand', kind: 'host' }, { as: 'owner' });
const paired = await api.op('devices.pair', { code: made.code }, { as: 'anon' });
const unlocked = await api.op('devices.unlock', { staff: staff.Hana.id, pin: '4325' }, { as: { device: paired.device_token } });

const problems = [];
const browser = await chromium.launch();

async function check(page, name) {
  const over = await page.evaluate(() => {
    const out = [];
    const W = document.documentElement.clientWidth;
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > W + 1 && getComputedStyle(el).position !== 'fixed') {
        let p = el.parentElement;
        let clipped = false;
        while (p !== null) {
          const s = getComputedStyle(p);
          if (s.overflowX === 'auto' || s.overflowX === 'hidden' || s.overflowX === 'scroll' || s.overflow === 'hidden') {
            clipped = true;
            break;
          }
          p = p.parentElement;
        }
        if (!clipped) out.push(`${el.tagName}.${String(el.className).slice(0, 60)} right=${Math.round(r.right)}`);
      }
    }
    return out.slice(0, 3);
  });
  if (over.length > 0) problems.push(`${name}: overflow ${over.join(' | ')}`);
  const wide = await page.evaluate(() => [...document.querySelectorAll('.ro-panel, [role="dialog"]')].filter((el) => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`).slice(0, 3));
  if (wide.length > 0) problems.push(`${name}: too wide ${wide.join(' | ')}`);
}

async function shot(page, name, w, theme, full = false) {
  await page.waitForTimeout(700);
  await check(page, `${name}.${w}.${theme}`);
  await page.screenshot({ path: path.join(OUT, `${name}.${w}.${theme}.png`), fullPage: full });
}

for (const theme of ['light', 'dark']) {
  for (const w of [1440, 1024, 390]) {
    const h = w === 390 ? 844 : w === 1024 ? 768 : 900;
    const opts = { viewport: { width: w, height: h }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 };
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && problems.push(`${w}.${theme}: ${m.text()}`));
    page.on('pageerror', (e) => problems.push(`${w}.${theme}: pageerror ${e.message}`));
    await page.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), token);
    await page.goto(`${BASE}/#/service`, { waitUntil: 'load' });
    await page.waitForSelector('[data-table]');
    await shot(page, 'floor', w, theme);
    await page.goto(`${BASE}/#/service?table=${T11}`);
    await page.waitForSelector('[data-table]');
    await shot(page, 'floor-table', w, theme);
    await page.goto(`${BASE}/#/service`);
    await page.waitForSelector('[data-table]');
    if (w === 390) {
      await page.getByRole('button', { name: 'More' }).first().click();
      await page.waitForTimeout(200);
    }
    await page.getByRole('button', { name: 'Seat walk-in' }).click();
    await page.getByRole('dialog', { name: 'Seat walk-in' }).getByRole('button', { name: '4', exact: true }).click();
    await shot(page, 'walkin', w, theme);
    await page.keyboard.press('Escape');
    await page.goto(`${BASE}/#/service/edit`);
    await page.waitForSelector('[data-id]');
    await page.waitForTimeout(500);
    const t6 = page.locator('[data-id]').filter({ hasText: 'T6' }).first();
    const b = await t6.boundingBox();
    if (b !== null) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await shot(page, 'editor', w, theme);
    if (w < 1024) {
      await page.getByRole('button', { name: 'Layers and properties' }).click();
      await shot(page, 'editor-panel', w, theme);
      await page.keyboard.press('Escape');
    }
    await page.goto(`${BASE}/#/home`);
    await page.waitForTimeout(1200);
    const panel = page.locator('section', { hasText: 'FLOOR' }).last();
    await panel.scrollIntoViewIfNeeded();
    await shot(page, 'home', w, theme, w === 390);
    await ctx.close();

    const hctx = await browser.newContext(opts);
    const host = await hctx.newPage();
    host.on('console', (m) => m.type() === 'error' && problems.push(`host ${w}.${theme}: ${m.text()}`));
    await host.addInitScript(([d, s]) => {
      window.localStorage.setItem('ro.device', d);
      window.localStorage.setItem('ro.device.session', s);
    }, [paired.device_token, unlocked.session_token]);
    await host.goto(`${BASE}/#/`, { waitUntil: 'load' });
    await host.waitForSelector('[data-table]');
    await shot(host, 'host', w, theme);
    await host.locator('button[aria-label^="T3,"]').click();
    await shot(host, 'host-table', w, theme);
    await hctx.close();
  }
}
await browser.close();
const real = problems.filter((p) => !/status of 40[49]/.test(p));
console.log(real.length === 0 ? 'shots: no problems' : real.join('\n'));
