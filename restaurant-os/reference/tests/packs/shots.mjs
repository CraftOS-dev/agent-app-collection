/**
 * Screenshots of the outlet Rules section, the Apply dialog, the rule packs
 * list and pack pages (active, dated, draft with unknowns, draft to
 * confirm, a check in progress) and the fill-in dialog, in light and dark at
 * 1440, 1024 (touch) and 390, with checks for console errors, dashes and
 * anything wider than the window. On a fresh database:
 *   node shots.mjs <app dir> <port> <out dir>
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';

const [appDir, portArg, OUT] = process.argv.slice(2);
const port = Number(portArg || 3253);
const BASE = `http://127.0.0.1:${port}`;
fs.mkdirSync(OUT, { recursive: true });
const { client } = await import(pathToFileURL(path.join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const O = { as: 'owner' };
const P = { as: 'owner', pin: true };

// ---- seed
const s = await api.setup();
const my = s.outlet.id;
await api.op('outlets.update', { outlet: my, service_charge: { rate_bp: 1000, applies: 'always', party_min: 6, taxable: false, label: 'Service charge' } }, O);
await api.op('outlet-packs.apply', { outlet: my }, P);
const la = (await api.op('outlets.add', { name: 'Silver Lake', country: 'US', region: 'CA', city: 'Los Angeles', taxes: [{ class: 'food', name: 'Sales tax', label: 'Tax', rate_bp: 950, mode: 'all' }] }, O)).id;
await api.op('outlets.update', { outlet: la, service_charge: { rate_bp: 1800, applies: 'party', party_min: 6, taxable: false, label: 'Service fee' } }, O);
const ny = (await api.op('outlets.add', { name: 'Tribeca', country: 'US', region: 'NY', city: 'New York', taxes: [{ class: 'food', name: 'Sales tax', label: 'Tax', rate_bp: 800, mode: 'all' }] }, O)).id;
await api.op('outlet-packs.settings', { outlet: ny, city: 'us-ny-nyc' }, P);
await api.op('outlet-packs.apply', { outlet: ny }, P);
const au = (await api.op('outlets.add', { name: 'Surry Hills', country: 'AU', region: 'NSW', city: 'Sydney' }, O)).id;
await api.op('packs.ask-check', { pack: 'gb', note: 'Did the National Living Wage change?' }, O);
const mx = (await api.op('outlets.add', { name: 'Polanco', country: 'MX', city: 'Mexico City', taxes: [{ class: 'food', name: 'IVA', label: 'IVA 16%', rate_bp: 1600, mode: 'all' }] }, O)).id;
await api.op('outlets.update', { outlet: mx, service_charge: { rate_bp: 1000, applies: 'always', party_min: 6, taxable: true, label: 'Propina' } }, O);
const cat = await api.op('categories.add', { name: 'Platos' }, O);
const taco = await api.op('items.add', { name: 'Tacos al pastor', category: cat.id, price: '100', outlet_prices: JSON.stringify({ [mx]: { default: '95.00' } }), tax_class: 'food' }, O);
await api.op('menus.add', { outlet: mx, name: 'Todo el dia' }, O);
const mxCheck = await api.op('checks.open', { outlet: mx, mode: 'counter', lines: [{ item: taco.id, qty: 2 }] }, O);
const list = await api.op('packs.list', {}, O);
const id = (code) => list.packs.filter((p) => p.code === code)[0].id;
const owner = (await api.login('owner@restaurant.test')).token;

const problems = [];
const THEMES = ['light', 'dark'];
const WIDTHS = [1440, 1024, 390];
const sizeOf = (w) => ({ width: w, height: w === 390 ? 844 : w === 1024 ? 768 : 900 });
let shots = 0;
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
          const st = getComputedStyle(p);
          if (st.overflowX === 'auto' || st.overflowX === 'hidden' || st.overflowX === 'scroll' || st.overflow === 'hidden') {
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
  const dash = await page.evaluate(() => /[\u2013\u2014]/.test(document.body.innerText));
  if (dash) problems.push(`${name}: an en or em dash on screen`);
  const keys = await page.evaluate(() => (document.body.innerText.match(/\bpacks\.[a-z_.]+/g) || []).slice(0, 5));
  if (keys.length > 0) problems.push(`${name}: missing copy ${keys.join(', ')}`);
}

async function shot(page, name, w, theme, full = true) {
  await page.waitForTimeout(800);
  await check(page, `${name}.${w}.${theme}`);
  await page.screenshot({ path: path.join(OUT, `${name}.${w}.${theme}.png`), fullPage: full });
  shots++;
}

for (const theme of THEMES) {
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: sizeOf(w), colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
    await ctx.addInitScript((t) => window.localStorage.setItem('ro.session', t), owner);
    const page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && problems.push(`${w}.${theme}: ${m.text()}`));
    page.on('pageerror', (e) => problems.push(`${w}.${theme}: pageerror ${e.message}`));
    const go = async (hash) => {
      await page.goto(`${BASE}/#${hash}`, { waitUntil: 'load' });
      await page.waitForTimeout(1200);
    };
    await go(`/settings/outlets/${my}?tab=rules`);
    await shot(page, 'rules-my-applied', w, theme);
    await go(`/settings/outlets/${la}?tab=rules`);
    await shot(page, 'rules-la-refused', w, theme);
    const apply = page.getByRole('button', { name: 'Apply', exact: true }).first();
    if ((await apply.count()) > 0 && (await apply.isVisible())) {
      await apply.click();
      await page.waitForTimeout(1200);
      await shot(page, 'rules-apply-dialog', w, theme, false);
      await page.keyboard.press('Escape');
    } else problems.push(`${w}.${theme}: no Apply button on the Los Angeles rules`);
    await go(`/settings/outlets/${au}?tab=rules`);
    await shot(page, 'rules-au', w, theme);
    await go(`/settings/outlets/${ny}?tab=rules`);
    await shot(page, 'rules-nyc', w, theme);
    await go('/packs');
    await shot(page, 'packs-list', w, theme);
    await go(`/packs/${id('us-ca-la')}`);
    await shot(page, 'pack-la', w, theme);
    await go(`/packs/${id('my')}`);
    await shot(page, 'pack-my', w, theme);
    await go(`/packs/${id('br')}`);
    await shot(page, 'pack-br-draft', w, theme);
    const fill = page.getByRole('button', { name: 'Fill in', exact: true }).first();
    if ((await fill.count()) > 0 && (await fill.isVisible())) {
      await fill.click();
      await page.waitForTimeout(800);
      await shot(page, 'pack-br-fill', w, theme, false);
      await page.keyboard.press('Escape');
    } else if (w !== 390) problems.push(`${w}.${theme}: no Fill in button on Brazil`);
    await go(`/packs/${id('ae-du')}`);
    await shot(page, 'pack-dubai-draft', w, theme);
    await go(`/packs/${id('gb')}`);
    await shot(page, 'pack-gb-asked', w, theme);
    await page.evaluate((o) => window.localStorage.setItem('ro.ui', JSON.stringify({ rail: false, outlet: o })), mx);
    await go(`/register?check=${mxCheck.id}`);
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(2000);
    await shot(page, 'register-mx-service-off', w, theme, false);
    await page.evaluate(() => window.localStorage.setItem('ro.ui', JSON.stringify({ rail: false, outlet: '' })));
    await ctx.close();
  }
}
await browser.close();
console.log(`${shots} screenshots in ${OUT}`);
if (problems.length > 0) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exitCode = 1;
} else console.log('no console errors, nothing wider than the window, no dashes, no missing copy');
