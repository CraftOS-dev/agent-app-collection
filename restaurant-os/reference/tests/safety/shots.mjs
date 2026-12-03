/**
 * Screenshots of every food safety page, dialog and print view in light and
 * dark at 1440, 1024 (touch) and 390, with console error and overflow checks.
 *   node shots.mjs <out dir> [--empty] [--widths=1440,1024,390] [--themes=light,dark] [--port=3250] [--only=a,b]
 * Run after shotprep.mjs (or on a set-up empty database with --empty).
 */
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const OUT = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : './shots';
const PORT = arg('port', '3250');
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
  await page.waitForTimeout(450);
  const vp = page.viewportSize();
  let grew = false;
  if (full || w === 390) {
    const H = await page.evaluate(() => {
      const m = document.getElementById('ro-main');
      const d = document.querySelector('[role=dialog] .ro-scroll');
      return Math.max(m ? m.scrollHeight + 80 : 0, d ? d.scrollHeight + 140 : 0, document.documentElement.scrollHeight);
    });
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
  const boxes = await page.evaluate(() =>
    [...document.querySelectorAll('.ro-panel, [role="dialog"]')]
      .filter((el) => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'auto')
      .filter((el) => el.querySelector('.ro-scroll.overflow-x-auto') === null)
      .map((el) => `${el.tagName}.${String(el.className).slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`)
      .slice(0, 3),
  );
  if (boxes.length > 0) errors.push(`${name}.${w}.${theme}: too wide ${boxes.join(' | ')}`);
}

async function go(page, hash) {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await page.waitForTimeout(900);
}

/** A header action: on a phone the page header folds actions into More. */
async function headerAction(page, label) {
  const direct = page.locator(`header button:has-text("${label}")`).first();
  if (await direct.isVisible().catch(() => false)) await direct.click();
  else {
    await page.click('header button[aria-label="More"]');
    await page.waitForTimeout(250);
    await page.locator(`header .ro-head-more button:has-text("${label}")`).first().click();
  }
  await page.waitForTimeout(500);
}

const browser = await chromium.launch();
const login = await api('auth.login', { email: 'owner@restaurant.test', password: 'demo-pass-1' });
const token = login.token;
let ids = {};
if (!EMPTY) {
  const today = await api('safety.today', {}, token);
  const runs = (await api('runs.list', { from: '2026-11-01' }, token)).runs;
  const labels = (await api('labels.list', {}, token)).labels;
  const lists = (await api('checklists.list', {}, token)).checklists;
  ids = {
    cleaning: today.checklists.find((c) => c.name === 'Daily cleaning')?.run,
    signed: today.checklists.find((c) => c.name === 'Allergen briefing')?.run,
    missed: runs.find((r) => r.status === 'missed')?.id,
    batch: labels.find((l) => l.name === 'Sambal')?.batch,
    plan: (await api('haccp.get', {}, token)).active?.id,
    draftList: lists.find((c) => c.status === 'draft')?.id,
  };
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
    await page.waitForTimeout(1500);

    if (EMPTY) {
      for (const [name, hash] of [
        ['empty-today', '#/safety'],
        ['empty-checklists', '#/safety/checklists'],
        ['empty-temps', '#/safety/temps'],
        ['empty-labels', '#/safety/labels'],
        ['empty-haccp', '#/safety/haccp'],
        ['empty-certs', '#/safety/certificates'],
        ['empty-allergens', '#/safety/allergens'],
        ['empty-records', '#/safety/records'],
        ['empty-home', '#/home'],
      ]) {
        await go(page, hash);
        await shot(page, name, w, theme);
      }
      await go(page, '#/safety');
      await page.locator('button:has-text("Add a fridge or freezer")').first().click();
      await page.waitForTimeout(400);
      await shot(page, 'empty-point-new', w, theme);
      await page.keyboard.press('Escape');
      await ctx.close();
      continue;
    }

    await go(page, '#/home');
    await shot(page, 'home', w, theme, true);
    await go(page, '#/safety');
    await shot(page, 'today', w, theme, true);
    await page.locator('button:has-text("Walk-in fridge")').first().click();
    await page.waitForTimeout(400);
    await shot(page, 'reading', w, theme);
    await page.keyboard.type('7.2');
    await page.waitForTimeout(300);
    await shot(page, 'reading-out', w, theme);
    await page.keyboard.press('Escape');
    await headerAction(page, 'Log temperature');
    await shot(page, 'log-picker', w, theme);
    await page.keyboard.press('Escape');

    await go(page, `#/safety/run/${ids.cleaning}`);
    await shot(page, 'run-open', w, theme, true);
    await page.locator('li button:has-text("No")').nth(2).click();
    await page.waitForTimeout(400);
    await shot(page, 'run-no', w, theme);
    await page.keyboard.press('Escape');
    await go(page, `#/safety/run/${ids.signed}`);
    await shot(page, 'run-signed', w, theme);
    await go(page, `#/safety/run/${ids.missed}`);
    await shot(page, 'run-missed', w, theme);

    await go(page, '#/safety/checklists');
    await shot(page, 'checklists', w, theme);
    await go(page, `#/safety/checklists?checklist=${ids.draftList}`);
    await shot(page, 'checklist-draft', w, theme);
    await page.keyboard.press('Escape');
    await go(page, '#/safety/checklists');
    await page.locator('ul li button:has-text("Opening checks")').first().click();
    await page.waitForTimeout(500);
    await shot(page, 'checklist-sheet', w, theme);
    await page.keyboard.press('Escape');
    await headerAction(page, 'New checklist');
    await shot(page, 'checklist-new', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/safety/temps');
    await shot(page, 'temps', w, theme, true);
    await page.locator('[role="row"], .ro-table-row').filter({ hasText: 'Reach-in' }).first().click().catch(() => undefined);
    await page.waitForTimeout(400);
    await shot(page, 'temps-log', w, theme);
    await page.keyboard.press('Escape');
    await headerAction(page, 'Add point');
    await page.locator('[role="radio"]:has-text("Hot hold")').first().click();
    await page.waitForTimeout(200);
    await shot(page, 'point-new', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/safety/labels');
    await shot(page, 'labels', w, theme, true);
    await headerAction(page, 'Print label');
    await page.locator('[role="dialog"] button:has-text("Choose an item or recipe")').first().click();
    await page.waitForTimeout(200);
    await page.keyboard.type('Sambal');
    await page.waitForTimeout(200);
    await page.locator('[role="option"]:has-text("Sambal"), [role="listbox"] button:has-text("Sambal")').first().click();
    await page.waitForTimeout(800);
    await shot(page, 'label-print', w, theme);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await go(page, '#/safety/haccp');
    await shot(page, 'haccp-draft', w, theme, true);
    await page.locator('[role="radio"]:has-text("Active")').first().click().catch(() => undefined);
    await page.waitForTimeout(400);
    await shot(page, 'haccp-active', w, theme);
    await page.locator('[role="radio"]:has-text("Draft")').first().click().catch(() => undefined);
    await page.waitForTimeout(300);
    await page.locator('button[aria-label="Change step"]').last().click();
    await page.waitForTimeout(400);
    await shot(page, 'haccp-step', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/safety/certificates');
    await shot(page, 'certs', w, theme, true);
    await page.locator('.ro-table-row, [role="row"]').filter({ hasText: 'Typhoid' }).first().click().catch(() => undefined);
    await page.waitForTimeout(400);
    await shot(page, 'cert-edit', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/safety/allergens');
    await shot(page, 'allergens', w, theme, true);
    await page.locator('tr:has-text("Nasi lemak"):visible, li button:has-text("Nasi lemak"):visible').first().click();
    await page.waitForTimeout(400);
    await shot(page, 'allergen-row', w, theme);
    await page.keyboard.press('Escape');

    await go(page, '#/safety/records');
    await shot(page, 'records', w, theme, true);
    await page.locator('li button[aria-expanded]').first().click();
    await page.waitForTimeout(300);
    await shot(page, 'records-open', w, theme);

    if (w !== 390 || theme === 'light') {
      await go(page, `#/print/safety/labels?batch=${ids.batch}`);
      await shot(page, 'print-labels-50', w, theme);
      await go(page, `#/print/safety/labels?batch=${ids.batch}&size=58`);
      await shot(page, 'print-labels-58', w, theme);
      await go(page, '#/print/safety/allergens');
      await shot(page, 'print-allergens', w, theme, true);
      await go(page, '#/print/safety/records');
      await shot(page, 'print-records', w, theme, true);
      await go(page, `#/print/safety/haccp?plan=${ids.plan}`);
      await shot(page, 'print-haccp', w, theme, true);
    }
    await ctx.close();
  }
}
await browser.close();
console.log(`${count} screenshots in ${OUT}`);
if (errors.length > 0) {
  console.log(errors.length + ' problems:');
  for (const e of errors.slice(0, 60)) console.log('  ' + e);
  process.exit(1);
}
console.log('no console errors, nothing wider than the window');
