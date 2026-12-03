/**
 * Screenshots of every stock page, sheet and dialog in light and dark at
 * 1440, 1024 (touch) and 390 wide, with console errors and overflow checks.
 *   node shots.mjs <out dir> [--empty] [--widths=1440,1024,390] [--themes=light,dark] [--port=3249] [--only=a,b]
 * --empty: a set-up database with no stock. Otherwise run after flows.mjs and shotprep.mjs.
 */
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const OUT = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : './shots';
const PORT = arg('port', '3249');
const BASE = `http://127.0.0.1:${PORT}`;
const WIDTHS = arg('widths', '1440,1024,390').split(',').map(Number);
const THEMES = arg('themes', 'light,dark').split(',');
const ONLY = arg('only', '').split(',').filter((x) => x !== '');
const EMPTY = process.argv.includes('--empty');
fs.mkdirSync(OUT, { recursive: true });

async function api(name, params = {}, token = '') {
  const [g, v] = name.split('.');
  const url = new URL(`${BASE}/api/ops/${g}/${v}`);
  const get = !['auth.login'].includes(name);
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
  await page.waitForTimeout(500);
  const vp = page.viewportSize();
  let grew = false;
  if (full || w === 390) {
    const H = await page.evaluate(() => { const m = document.getElementById('ro-main'); const d = document.querySelector('[role=dialog] .ro-scroll'); return Math.max(m ? m.scrollHeight + 80 : 0, d ? d.scrollHeight + 140 : 0); });
    if (vp !== null && H > vp.height) {
      await page.setViewportSize({ width: vp.width, height: Math.min(H, 4200) });
      await page.waitForTimeout(250);
      grew = true;
    }
  }
  await page.screenshot({ path: path.join(OUT, `${name}.${w}.${theme}.png`) });
  if (grew && vp !== null) await page.setViewportSize(vp);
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
  await page.waitForTimeout(800);
}

async function headerAction(page, w, label) {
  if (w === 390) {
    await page.click('header button[aria-label="More"]');
    await page.waitForTimeout(200);
  }
  await page.click(`header button:has-text("${label}")`);
  await page.waitForTimeout(500);
}

const browser = await chromium.launch();
const login = await api('auth.login', { email: 'owner@restaurant.test', password: 'demo-pass-1' });
const token = login.token;
let ids = {};
if (!EMPTY) {
  const items = (await api('stock.items', {}, token)).items;
  const sups = (await api('suppliers.list', {}, token)).suppliers;
  const orders = (await api('orders.list', { status: '' }, token)).orders;
  const invoices = (await api('invoices.list', { status: '' }, token)).invoices;
  const counts = (await api('counts.list', {}, token)).counts;
  const rec = await api('recipes.list', {}, token);
  ids = {
    beef: items.find((i) => i.name === 'Beef mince')?.id,
    wine: items.find((i) => i.name === 'House red')?.id,
    meat: sups.find((s) => s.name === 'Meat Co')?.id,
    draft: orders.find((o) => o.status === 'draft')?.id,
    sent: orders.find((o) => o.status === 'sent')?.id,
    partial: orders.find((o) => o.status === 'received' || o.status === 'closed')?.id,
    invoice: invoices.find((i) => i.status === 'read' || i.status === 'matched')?.id,
    posted: invoices.find((i) => i.status === 'posted')?.id,
    count: counts.find((c) => c.status === 'open')?.id,
    burger: rec.dishes.find((d) => d.name === 'Burger')?.item,
    salad: rec.dishes.find((d) => d.name === 'Salad')?.item,
    sauce: rec.prep[0]?.stock_item,
    base: rec.base[0]?.recipe,
    grill: undefined,
  };
  const eng = await api('engineering.report', {}, token);
  ids.grill = eng.categories.find((c) => c.name === 'Grill')?.category;
  ids.dog = eng.categories.find((c) => c.name === 'Grill')?.items.find((x) => x.name === 'Dog dumplings')?.item;
  console.log(JSON.stringify(ids));
}

for (const theme of THEMES) {
  for (const w of WIDTHS) {
    const h = w === 390 ? 844 : w === 1024 ? 768 : 900;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
    const page = await ctx.newPage();
    watch(page, `${w}.${theme}`);
    await page.goto(BASE + '/#/signin', { waitUntil: 'load' });
    await page.waitForTimeout(900);
    await page.fill('input[type="email"]', 'owner@restaurant.test');
    await page.fill('input[type="password"]', 'demo-pass-1');
    await page.click('button[type="submit"]');
    await page.waitForTimeout(1400);

    if (EMPTY) {
      for (const [name, hash] of [
        ['empty-overview', '#/stock'],
        ['empty-items', '#/stock/items'],
        ['empty-recipes', '#/stock/recipes'],
        ['empty-suppliers', '#/stock/suppliers'],
        ['empty-orders', '#/stock/orders'],
        ['empty-invoices', '#/stock/invoices'],
        ['empty-counts', '#/stock/counts'],
        ['empty-waste', '#/stock/waste'],
        ['empty-variance', '#/stock/variance'],
        ['empty-engineering', '#/stock/engineering'],
        ['empty-prep', '#/stock/prep'],
        ['empty-home', '#/home'],
      ]) {
        await go(page, hash);
        await shot(page, name, w, theme);
      }
      await go(page, '#/stock/items?item=new');
      await shot(page, 'empty-item-new', w, theme);
      await page.keyboard.press('Escape');
      await go(page, '#/stock/recipes?base=new');
      await shot(page, 'empty-base-new', w, theme);
      await page.keyboard.press('Escape');
      await ctx.close();
      continue;
    }

    await go(page, '#/stock');
    await shot(page, 'overview', w, theme, true);
    await page.locator('section ul li button[aria-expanded]').first().click().catch(() => undefined);
    await shot(page, 'overview-reason', w, theme);
    await go(page, '#/stock/items');
    await shot(page, 'items', w, theme);
    await go(page, '#/stock/items?tab=moves');
    await shot(page, 'items-moves', w, theme);
    await go(page, '#/stock/items?tab=transfers');
    await shot(page, 'items-transfers', w, theme);
    await go(page, `#/stock/items?item=${ids.beef}`);
    await shot(page, 'item-sheet', w, theme);
    await page.click('[role="dialog"] button[aria-expanded]:has-text("More options")');
    await page.waitForTimeout(250);
    await shot(page, 'item-sheet-more', w, theme);
    await page.evaluate(() => document.querySelector('[role="dialog"] .ro-scroll')?.scrollBy(0, 900));
    await shot(page, 'item-sheet-bottom', w, theme);
    await page.keyboard.press('Escape');
    await go(page, `#/stock/items?item=${ids.wine}`);
    await page.click('[role="dialog"] button[aria-expanded]:has-text("More options")');
    await shot(page, 'item-sheet-units', w, theme);
    await page.keyboard.press('Escape');
    await go(page, '#/stock/items?item=new');
    await shot(page, 'item-new', w, theme);
    await page.keyboard.press('Escape');
    await go(page, '#/stock/items');
    await headerAction(page, w, 'Import');
    await shot(page, 'import', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/stock/recipes');
    await shot(page, 'recipes', w, theme);
    await go(page, '#/stock/recipes?tab=prep');
    await shot(page, 'recipes-prep', w, theme);
    await go(page, '#/stock/recipes?tab=base');
    await shot(page, 'recipes-base', w, theme);
    await go(page, `#/stock/recipes?item=${ids.burger}`);
    await page.waitForTimeout(600);
    await shot(page, 'builder', w, theme);
    await page.click('[role="dialog"] input[role="combobox"]');
    await page.keyboard.type('to');
    await page.waitForTimeout(300);
    await shot(page, 'builder-typing', w, theme);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await go(page, `#/stock/recipes?item=${ids.salad}`);
    await page.waitForTimeout(600);
    await shot(page, 'builder-missing', w, theme);
    await page.keyboard.press('Escape');
    await go(page, `#/stock/recipes?prep=${ids.sauce}`);
    await page.waitForTimeout(600);
    await page.click('[role="dialog"] button[aria-expanded]:has-text("More options")');
    await shot(page, 'builder-prep-more', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/stock/suppliers');
    await shot(page, 'suppliers', w, theme);
    await go(page, `#/stock/suppliers?supplier=${ids.meat}`);
    await shot(page, 'supplier-sheet', w, theme);
    await page.keyboard.press('Escape');
    await go(page, '#/stock/suppliers');
    await headerAction(page, w, 'New supplier');
    await shot(page, 'supplier-new', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/stock/orders?status=all');
    await shot(page, 'orders', w, theme);
    await go(page, `#/stock/orders?order=${ids.draft}`);
    await shot(page, 'order-draft', w, theme);
    await page.keyboard.press('Escape');
    await go(page, `#/stock/orders?order=${ids.sent}`);
    await shot(page, 'order-sent', w, theme);
    await page.keyboard.press('Escape');
    if (ids.partial) {
      await go(page, `#/stock/orders?order=${ids.partial}`);
      await shot(page, 'order-received', w, theme);
      await page.keyboard.press('Escape');
    }
    await go(page, `#/stock/orders/${ids.sent}/receive`);
    await shot(page, 'receive', w, theme);
    await page.locator('button:has-text("Damaged")').first().click();
    await shot(page, 'receive-damaged', w, theme);
    await go(page, `#/print/stock/order/${ids.sent}`);
    await shot(page, 'print-order', w, theme);

    await go(page, '#/stock/invoices?status=all');
    await shot(page, 'invoices', w, theme);
    await go(page, `#/stock/invoices/${ids.invoice}`);
    await page.waitForTimeout(600);
    await shot(page, 'invoice-match', w, theme, true);
    await go(page, `#/stock/invoices/${ids.posted}`);
    await shot(page, 'invoice-posted', w, theme);
    await go(page, '#/stock/invoices');
    await headerAction(page, w, 'Upload invoice');
    await shot(page, 'invoice-upload', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/stock/counts');
    await shot(page, 'counts', w, theme);
    await headerAction(page, w, 'Start count');
    await shot(page, 'count-start', w, theme);
    await page.keyboard.press('Escape');
    await go(page, `#/stock/counts/${ids.count}`);
    await shot(page, 'count', w, theme);

    await go(page, '#/stock/waste');
    await shot(page, 'waste', w, theme, true);
    await go(page, '#/stock/variance');
    await shot(page, 'variance', w, theme, true);
    await go(page, `#/stock/engineering?category=${ids.grill}`);
    await shot(page, 'engineering', w, theme, true);
    await go(page, `#/stock/engineering?category=${ids.grill}&item=${ids.dog}`);
    await shot(page, 'engineering-dish', w, theme);
    await page.keyboard.press('Escape');
    await go(page, '#/stock/prep');
    await shot(page, 'prep', w, theme);

    await go(page, `#/menu/items/${ids.burger}`);
    await page.waitForTimeout(500);
    await page.click('[role="dialog"] button[aria-expanded]:has-text("More options")');
    await page.waitForTimeout(500);
    await shot(page, 'menu-cost-panel', w, theme);
    await page.keyboard.press('Escape');
    await go(page, '#/home');
    await page.waitForTimeout(800);
    await shot(page, 'home', w, theme, true);
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('main, main *')) if (el.scrollHeight > el.clientHeight + 20 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = el.scrollHeight;
      window.scrollTo(0, document.body.scrollHeight);
    });
    await shot(page, 'home-bottom', w, theme);
    await ctx.close();
  }
}
await browser.close();
console.log(`${count} screenshots in ${OUT}`);
if (errors.length > 0) {
  console.log('PROBLEMS:\n' + [...new Set(errors)].slice(0, 60).join('\n'));
  process.exitCode = 1;
} else console.log('no console errors, nothing wider than the window');
