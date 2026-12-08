/**
 * Screenshots of every team page and the time clock in light and dark at
 * 1440, 1024 (touch) and 390, with checks for console errors and anything
 * wider than the window:
 *   node shots.mjs <app dir> <port> <out dir> [--empty]
 * (on a fresh database; --empty shoots the empty states before any staff)
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { seed } from './seed.mjs';

const [appDir, portArg, OUT, flag] = process.argv.slice(2);
const port = Number(portArg || 3251);
const BASE = `http://127.0.0.1:${port}`;
fs.mkdirSync(OUT, { recursive: true });
const problems = [];
const THEMES = ['light', 'dark'];
const WIDTHS = [1440, 1024, 390];
const sizeOf = (w) => ({ width: w, height: w === 390 ? 844 : w === 1024 ? 768 : 900 });
let shots = 0;

const world = await seed(appDir, port, { empty: flag === '--empty' });
const { api } = world;
const owner = (await api.login('owner@restaurant.test')).token;
const chloe = flag === '--empty' ? '' : (await api.login('chloe@restaurant.test')).token;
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
  const wide = await page.evaluate(() => [...document.querySelectorAll('.ro-panel, [role="dialog"]')].filter((el) => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'auto').map((el) => `${el.tagName}.${String(el.className).slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`).slice(0, 3));
  if (wide.length > 0) problems.push(`${name}: too wide ${wide.join(' | ')}`);
  const dash = await page.evaluate(() => /[\u2013\u2014]/.test(document.body.innerText));
  if (dash) problems.push(`${name}: an en or em dash on screen`);
}

async function shot(page, name, w, theme, full = false) {
  await page.waitForTimeout(700);
  await check(page, `${name}.${w}.${theme}`);
  await page.screenshot({ path: path.join(OUT, `${name}.${w}.${theme}.png`), fullPage: full });
  shots++;
}

async function context(w, theme, init) {
  const ctx = await browser.newContext({ viewport: sizeOf(w), colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
  if (init) await ctx.addInitScript(init[0], init[1]);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`${w}.${theme}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${w}.${theme}: pageerror ${e.message}`));
  return { ctx, page };
}

const asOwner = [(t) => window.localStorage.setItem('ro.session', t), owner];
const asChloe = [(t) => window.localStorage.setItem('ro.session', t), chloe];

for (const theme of THEMES) {
  for (const w of WIDTHS) {
    if (flag === '--empty') {
      const { ctx, page } = await context(w, theme, asOwner);
      await page.goto(`${BASE}/#/team`, { waitUntil: 'load' });
      await page.getByText('Open shifts').first().waitFor();
      await shot(page, 'empty-schedule', w, theme);
      for (const tab of ['requests', 'timesheets', 'tips', 'settings']) {
        await page.goto(`${BASE}/#/team?tab=${tab}`, { waitUntil: 'load' });
        await page.waitForTimeout(500);
        await shot(page, 'empty-' + tab, w, theme);
      }
      await page.goto(`${BASE}/#/reports/labour`, { waitUntil: 'load' });
      await shot(page, 'empty-report', w, theme);
      await ctx.close();
      continue;
    }
    // The owner's pages.
    {
      const { ctx, page } = await context(w, theme, asOwner);
      await page.goto(`${BASE}/#/team?week=${world.next}`, { waitUntil: 'load' });
      await page.locator('[data-grid]').waitFor();
      await shot(page, 'schedule', w, theme);
      await page.locator('[data-shift]').first().click();
      await page.getByRole('dialog').waitFor();
      await shot(page, 'shift-dialog', w, theme);
      await page.keyboard.press('Escape');
      await page.locator('[data-person]').nth(2).click();
      await page.waitForTimeout(500);
      await shot(page, 'person-sheet', w, theme);
      await page.keyboard.press('Escape');
      await page.locator('[data-sales]').first().click();
      await shot(page, 'sales-dialog', w, theme);
      await page.keyboard.press('Escape');
      await page.goto(`${BASE}/#/team?week=${world.thisWeek}`, { waitUntil: 'load' });
      await page.locator('[data-grid]').waitFor();
      await shot(page, 'schedule-this-week', w, theme);
      await page.goto(`${BASE}/#/team?tab=requests`, { waitUntil: 'load' });
      await page.locator('[data-av]').first().waitFor();
      await shot(page, 'requests', w, theme);
      await page.goto(`${BASE}/#/team?tab=timesheets&from=${world.last}`, { waitUntil: 'load' });
      await page.locator('[data-approve-all]').waitFor();
      await shot(page, 'timesheets', w, theme);
      await page.locator('text=Ben >> visible=true').first().click();
      await page.locator('[data-sheet-day]').first().waitFor();
      await shot(page, 'timesheet-sheet', w, theme);
      await page.keyboard.press('Escape');
      await page.goto(`${BASE}/#/team?tab=tips`, { waitUntil: 'load' });
      await page.locator('[data-pool]').first().waitFor();
      await shot(page, 'tips', w, theme);
      await page.locator('[data-run]').first().click();
      await page.locator('[data-shares]').waitFor();
      await shot(page, 'tip-run', w, theme);
      await page.keyboard.press('Escape');
      await page.locator('[data-run-tips]').click();
      await page.getByRole('dialog').waitFor();
      await page.waitForTimeout(600);
      await shot(page, 'tip-run-dialog', w, theme);
      await page.keyboard.press('Escape');
      await page.goto(`${BASE}/#/team?tab=settings`, { waitUntil: 'load' });
      await page.locator('[data-rules]').waitFor();
      await shot(page, 'settings', w, theme);
      await page.getByRole('button', { name: 'More options' }).click();
      await page.waitForTimeout(300);
      await shot(page, 'settings-more', w, theme, true);
      await page.goto(`${BASE}/#/reports/labour?period=last_week`, { waitUntil: 'load' });
      await page.locator('[data-ready]').waitFor();
      await shot(page, 'report-labour', w, theme);
      await page.goto(`${BASE}/#/home`, { waitUntil: 'load' });
      await page.locator('[data-labour-widget]').waitFor();
      await page.locator('[data-labour-widget]').scrollIntoViewIfNeeded();
      await shot(page, 'home-labour', w, theme);
      await ctx.close();
    }
    // A server member: /me and Home.
    {
      const { ctx, page } = await context(w, theme, asChloe);
      await page.goto(`${BASE}/#/me`, { waitUntil: 'load' });
      await page.locator('[data-me]').waitFor();
      await shot(page, 'me', w, theme);
      await shot(page, 'me-full', w, theme, true);
      await page.goto(`${BASE}/#/home`, { waitUntil: 'load' });
      await page.waitForTimeout(800);
      await shot(page, 'home-member', w, theme);
      await ctx.close();
    }
    // The time clock: tiles, after the PIN, done.
    {
      const k = api.devices.get('kiosk');
      const u = await api.unlock('kiosk', world.S.Gita, '9476');
      const { ctx, page } = await context(w, theme, [(d) => { window.localStorage.setItem('ro.device', d[0]); window.localStorage.setItem('ro.device.session', d[1]); }, [k.token, u.body.session_token]]);
      await page.goto(`${BASE}/#/`, { waitUntil: 'load' });
      await page.locator('[data-kiosk]').waitFor();
      await shot(page, 'kiosk', w, theme);
      await page.locator('[data-kiosk-primary]').click();
      await page.locator('[data-kiosk-done]').waitFor();
      await shot(page, 'kiosk-done', w, theme);
      await page.getByRole('button', { name: 'Done' }).click();
      await page.waitForTimeout(800);
      await shot(page, 'kiosk-tiles', w, theme);
      await ctx.close();
    }
  }
}

await browser.close();
console.log(`team shots: ${shots}`);
if (problems.length > 0) {
  console.log('problems:');
  for (const p of problems.slice(0, 40)) console.log(' ', p);
  process.exit(1);
}
console.log('no console errors, nothing wider than the window, no dashes');
