/**
 * Screenshots of every menu page, tab, sheet and dialog in light and dark at
 * 1440, 1024 (touch) and 390 wide, with console errors and overflow checks.
 *   node tests/shots.mjs <out dir> [--empty] [--widths=1440,1024,390] [--themes=light,dark] [--port=3243]
 * --empty: a set-up database with no menu (empty states). Otherwise run after seed.mjs.
 */
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const OUT = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : './shots';
const PORT = arg('port', '3243');
const BASE = `http://127.0.0.1:${PORT}`;
const WIDTHS = arg('widths', '1440,1024,390').split(',').map(Number);
const THEMES = arg('themes', 'light,dark').split(',');
const ONLY = arg('only', '').split(',').filter((x) => x !== '');
const EMPTY = process.argv.includes('--empty');
fs.mkdirSync(OUT, { recursive: true });

async function api(name, params = {}, token = '') {
  const [g, v] = name.split('.');
  const get = ['app.shell', 'menu.state', 'menu-imports.list'].includes(name);
  const url = new URL(`${BASE}/api/ops/${g}/${v}`);
  if (get) for (const [k, val] of Object.entries(params)) url.searchParams.set(k, String(val));
  const res = await fetch(url, { method: get ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE, ...(token ? { Authorization: token } : {}) }, body: get ? undefined : JSON.stringify(params) });
  return res.json();
}

const errors = [];
function watch(page, label) {
  page.on('console', (m) => {
    if (m.type() === 'error' && !/status of 40[39]/.test(m.text())) errors.push(`${label}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`));
}

let count = 0;
async function shot(page, name, w, theme, full = false) {
  if (ONLY.length > 0 && !ONLY.some((o) => name.startsWith(o))) return;
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, `${name}.${w}.${theme}.png`), fullPage: full || w === 390 });
  count++;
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
          if (s.overflowX === 'auto' || s.overflowX === 'hidden' || s.overflowX === 'scroll') {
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
  if (over.length > 0) errors.push(`${name}.${w}.${theme}: overflow ${over.join(' | ')}`);
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.ro-panel, [role="dialog"]')].filter((el) => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`).slice(0, 3));
  if (boxes.length > 0) errors.push(`${name}.${w}.${theme}: too wide ${boxes.join(' | ')}`);
}

async function go(page, hash) {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await page.waitForTimeout(700);
}

/** A header action: on a phone it sits behind "More". */
async function headerAction(page, w, label) {
  if (w === 390) {
    await page.click('header button[aria-label="More"]');
    await page.waitForTimeout(200);
  }
  await page.click(`header button:has-text("${label}")`);
  await page.waitForTimeout(400);
}

const browser = await chromium.launch();
const login = await api('auth.login', { email: 'owner@restaurant.test', password: 'demo-pass-1' });
const token = login.token;
const state = await api('menu.state', {}, token);
const catId = (n) => (state.categories || []).find((c) => c.name === n)?.id ?? '';
const itemId = (n) => (state.items || []).find((c) => c.name === n)?.id ?? '';
const imports = await api('menu-imports.list', {}, token);
const imp = (imports.imports || [])[0]?.id ?? '';

for (const theme of THEMES) {
  for (const w of WIDTHS) {
    const h = w === 390 ? 844 : w === 1024 ? 768 : 900;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
    const page = await ctx.newPage();
    watch(page, `${w}.${theme}`);
    await page.goto(BASE + '/#/signin', { waitUntil: 'load' });
    await page.waitForTimeout(800);
    await page.fill('input[type="email"]', 'owner@restaurant.test');
    await page.fill('input[type="password"]', 'demo-pass-1');
    await page.click('button[type="submit"]');
    await page.waitForTimeout(1300);

    if (EMPTY) {
      for (const [name, hash] of [
        ['empty-items', '#/menu'],
        ['empty-modifiers', '#/menu?tab=modifiers'],
        ['empty-hours', '#/menu?tab=hours'],
        ['empty-routing', '#/menu?tab=routing'],
        ['empty-86', '#/menu?tab=86'],
        ['empty-home', '#/home'],
      ]) {
        await go(page, hash);
        await shot(page, name, w, theme);
      }
      await go(page, '#/menu');
      await headerAction(page, w, 'New item');
      await shot(page, 'empty-new-item', w, theme);
      await page.keyboard.press('Escape');
      await ctx.close();
      continue;
    }

    await go(page, '#/menu');
    await shot(page, 'items', w, theme);
    await go(page, `#/menu?category=${catId('Rice')}`);
    await shot(page, 'items-category', w, theme);
    await page.click('button[aria-label="Tiles"]');
    await shot(page, 'items-tiles', w, theme);
    await page.click('button[aria-label="List"]');
    await go(page, `#/menu/items/${itemId('Nasi lemak')}`);
    await page.waitForTimeout(500);
    await shot(page, 'item-sheet', w, theme);
    await page.click('[role="dialog"] button[aria-expanded]:has-text("More options")');
    await page.evaluate(() => document.querySelector('[role="dialog"] .ro-scroll')?.scrollBy(0, 520));
    await shot(page, 'item-sheet-more', w, theme);
    await page.keyboard.press('Escape');
    await go(page, `#/menu/items/${itemId('Beef rendang with rice')}`);
    await shot(page, 'item-sheet-86', w, theme);
    await page.keyboard.press('Escape');
    await go(page, `#/menu?item=new&category=${catId('Drinks')}`);
    await shot(page, 'item-new', w, theme);
    await page.keyboard.press('Escape');
    await go(page, `#/menu?category=${catId('Drinks')}`);
    await page.locator('button[aria-label="Edit Drinks"]:visible').first().click({ force: true });
    await shot(page, 'category-dialog', w, theme);
    await page.click('[role="dialog"] button[aria-expanded]:has-text("More options")');
    await shot(page, 'category-dialog-more', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/menu?tab=modifiers');
    await shot(page, 'modifiers', w, theme);
    await page.click('button:has-text("Add-ons")');
    await page.waitForTimeout(300);
    await page.click('[role="dialog"] button[aria-label^="More options for Fried egg"]');
    await shot(page, 'group-dialog', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/menu?tab=hours');
    await shot(page, 'hours', w, theme);
    await page.click('button:has-text("Breakfast")');
    await shot(page, 'menu-dialog', w, theme);
    await page.keyboard.press('Escape');
    await page.click('button:has-text("Happy hour")');
    await shot(page, 'window-dialog', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/menu?tab=routing');
    await shot(page, 'routing', w, theme);
    await page.click('button:has-text("Grill")');
    await shot(page, 'station-dialog', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/menu?tab=86');
    await shot(page, 'board-86', w, theme);
    await page.click('button[aria-label="More 86 choices for Teh tarik"]');
    await shot(page, 'board-86-menu', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/menu');
    await headerAction(page, w, 'Import');
    await shot(page, 'import-dialog', w, theme);
    await page.click('[role="dialog"] button:has-text("Read a menu")');
    await shot(page, 'import-read', w, theme);
    await page.click('[role="dialog"] button:has-text("Back")');
    await page.click('[role="dialog"] button:has-text("CSV file")');
    const csv = 'category,name,price\r\nDrinks,Teh tarik,5.00\r\nDesserts,Kuih lapis,4.00\r\nSnacks,Keropok,3.50\r\nRice,,9.00\r\n';
    await page.setInputFiles('[role="dialog"] input[type="file"]', { name: 'menu.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.waitForTimeout(900);
    await shot(page, 'import-csv', w, theme);
    await page.keyboard.press('Escape');

    if (imp !== '') {
      await go(page, `#/menu/imports/${imp}`);
      await shot(page, 'import-page', w, theme);
    }
    await go(page, '#/home');
    await shot(page, 'home', w, theme);
    await go(page, '#/inbox');
    await shot(page, 'inbox', w, theme);
    await ctx.close();
  }
}
await browser.close();
console.log(`${count} screenshots in ${OUT}`);
if (errors.length > 0) {
  console.log(errors.length + ' problems:');
  for (const e of [...new Set(errors)].slice(0, 60)) console.log('  ' + e);
} else console.log('no console errors, no overflow');
