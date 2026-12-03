/**
 * Screenshots of the fiscal screens on a fresh database with the mock providers: Settings,
 * Outlets, Fiscal (a German outlet on the TSE with an outage, a German outlet without one, a
 * Malaysian outlet on MyInvois), the register stopped at an outlet without its TSE, Money,
 * E-invoices (a month with its consolidated draft, buyers' and over-limit e-invoices, a refund
 * note), Money, Month close (reviewed by your AI agent), receipts (German with the TSE fields, a
 * TSE failure, Malaysian with the e-invoice QR), and the public e-invoice request (open and done),
 * in light and dark at 1440, 1024 (touch) and 390 (the public page also at 360), checking for
 * console errors, dashes, missing copy and anything wider than the window.
 *   node shots.mjs <app dir> <port> <mock port> <out dir>
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';

const [appDir, portArg, mockArg, OUT] = process.argv.slice(2);
const port = Number(portArg || 3253);
const BASE = `http://127.0.0.1:${port}`;
const MOCK = `http://127.0.0.1:${mockArg}`;
fs.mkdirSync(OUT, { recursive: true });
const { client } = await import(pathToFileURL(path.join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const O = { as: 'owner' };
const P = { as: 'owner', pin: true };
const A = { as: 'agent' };
const mock = (p, b) => fetch(MOCK + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b || {}) });

// ---- seed
const s = await api.setup({ business: 'Demo Kitchen' });
const my = s.outlet.id;
const ber = (await api.op('outlets.add', { name: 'Berlin Mitte', country: 'DE', city: 'Berlin', code: 'BER', address: 'Torstrasse 101' }, O)).id;
const ham = (await api.op('outlets.add', { name: 'Hamburg Schanze', country: 'DE', city: 'Hamburg', code: 'HAM' }, O)).id;
const mains = await api.op('categories.add', { name: 'Mains' }, O);
const drinks = await api.op('categories.add', { name: 'Drinks' }, O);
const item = async (name, cat, prices, tax) => (await api.op('items.add', { name, category: cat, price: Object.values(prices)[0], outlet_prices: JSON.stringify(Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, { default: v }]))), tax_class: tax }, O)).id;
const schnitzel = await item('Wiener Schnitzel', mains.id, { [ber]: '18.90', [ham]: '18.90', [my]: '24.90' }, 'food');
const nasi = await item('Nasi lemak ayam', mains.id, { [my]: '21.90', [ber]: '14.50', [ham]: '14.50' }, 'food');
const cola = await item('Cola', drinks.id, { [ber]: '4.50', [ham]: '4.50', [my]: '6.50' }, 'drink');
const banquet = await item('Banquet for 40', mains.id, { [my]: '10500.00' }, 'food');
for (const o of [my, ber, ham]) await api.op('menus.add', { outlet: o, name: 'All day' }, O);

// Germany: Berlin on the mock TSE.
await api.op('fiscal.connect', { outlet: ber, provider: 'fiskaly', api_key: 'test-key', api_secret: 'test-secret' }, P);
const sell = async (outlet, lines, tender) => {
  const c = await api.op('checks.open', { outlet, mode: 'counter', lines }, O);
  const p = await api.op('checks.pay', { check: c.id, payments: [{ tender, amount_minor: c.totals.total_minor, ref: 'ec' }], expected_version: c.version }, O);
  return p.sale;
};
await sell(ber, [{ item: schnitzel, qty: 1 }, { item: cola, qty: 1 }], 'girocard');
await sell(ber, [{ item: nasi, qty: 2 }], 'card');
const tb = await api.op('test.tables', { outlet: ber }, O);
let chk = await api.op('checks.open', { outlet: ber, table: tb.tables.T3, covers: 2 }, O);
chk = await api.op('checks.add-lines', { check: chk.id, lines: [{ item: schnitzel, qty: 2 }, { item: cola, qty: 2 }], expected_version: chk.version }, O);
await api.op('checks.fire', { check: chk.id, expected_version: chk.version }, O);
chk = await api.op('checks.get', { check: chk.id }, O);
const deSale = (await api.op('checks.pay', { check: chk.id, payments: [{ tender: 'cash' === 'x' ? 'cash' : 'girocard', amount_minor: chk.totals.total_minor, ref: 'ec' }], expected_version: chk.version }, O)).sale;
await mock('/_down', { prefix: '/fiskaly', on: true });
const deFailed = await sell(ber, [{ item: cola, qty: 1 }], 'card');
await mock('/_down', { prefix: '/fiskaly', on: false });
await new Promise((r) => setTimeout(r, 31000));
await sell(ber, [{ item: schnitzel, qty: 1 }], 'card');

// Malaysia: Bangsar on the mock MyInvois.
await api.op('fiscal.connect', { outlet: my, provider: 'myinvois', env: 'sandbox', client_id: 'my-client', client_secret: 'my-secret', tin: 'C1234567890', brn: '201901234567', sst: 'W10-1808-32000123', msic: '56101', activity: 'Restaurants', name: 'Demo Kitchen Sdn. Bhd.', phone: '+60312345678', email: 'accounts@demo.test', address1: '12 Jalan Telawi 3', city: 'Kuala Lumpur', postcode: '59100', state: '14' }, P);
const mys = [];
for (const [q, tender] of [[1, 'card'], [2, 'duitnow_qr'], [1, 'tng'], [3, 'card'], [2, 'card'], [1, 'grabpay']]) mys.push(await sell(my, [{ item: nasi, qty: q }, { item: cola, qty: 1 }], tender));
const big = await sell(my, [{ item: banquet, qty: 1 }], 'card');
await api.op('einvoices.request', { token: mys[1].token, name: 'Tan Wei Ming', tin: 'IG12345678901', id_type: 'NRIC', id_value: '880101015555', phone: '+60123456789', email: 'wm@example.test', address: '8 Jalan Bukit', city: 'Petaling Jaya', postcode: '46000', state: '10' }, { as: 'anon' });
for (const x of mys.slice(2, 5)) await api.op('test.sale-day', { sale: x.id, day: '2026-10-' + (10 + mys.indexOf(x)) }, O);
const reqDoc = (await api.op('einvoices.list', { outlet: my }, O)).documents.filter((d) => d.sale === mys[1].id)[0];
await api.op('test.einvoice-age', { einvoice: reqDoc.id, hours: 80 }, O);
await api.op('sales.refund', { sale: mys[1].id, lines: [{ key: mys[1].lines[1].key, qty: 1 }], tender: 'card' }, O);
await api.op('einvoices.prepare', { outlet: my, month: '2026-10' }, O);
const pa = await api.op('fiscal.period-ask', { outlet: my, month: '2026-10' }, O);
await api.op('fiscal.period-save', { period: pa.id, summary: 'October traded 3 receipts; the consolidated e-invoice is due on 7 November.', items: JSON.stringify([
  { area: 'consolidation', state: 'todo', text: 'Submit the consolidated e-invoice of 2026-10 (3 receipts) by 2026-11-07' },
  { area: 'einvoices', state: 'attention', text: 'Refund note R-RN-000003 for receipt R-000002 waits to be submitted' },
  { area: 'days', state: 'done', text: 'Every trading day of October is closed' },
  { area: 'tips', state: 'done', text: 'No tip runs waiting for approval' },
  { area: 'counts', state: 'todo', text: 'No closing stock count posted for October: count before posting the variance' },
]) }, A);
const owner = (await api.login('owner@restaurant.test')).token;
const myOpen = mys[5];

const problems = [];
const THEMES = ['light', 'dark'];
const WIDTHS = [1440, 1024, 390];
const sizeOf = (w) => ({ width: w, height: w <= 390 ? 844 : w === 1024 ? 768 : 900 });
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
  const keys = await page.evaluate(() => (document.body.innerText.match(/\b(fiscal|pub)\.[a-z_.]+/g) || []).slice(0, 5));
  if (keys.length > 0) problems.push(`${name}: missing copy ${keys.join(', ')}`);
}

async function shot(page, name, w, theme, full = true) {
  await page.waitForTimeout(700);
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
    const go = async (hash, outlet) => {
      if (outlet !== undefined) {
        await page.goto(`${BASE}/#/home`, { waitUntil: 'load' });
        await page.evaluate((o) => window.localStorage.setItem('ro.ui', JSON.stringify({ rail: false, outlet: o })), outlet);
      }
      await page.goto(`${BASE}/#${hash}`, { waitUntil: 'load' });
      if (outlet !== undefined) await page.reload({ waitUntil: 'load' });
      await page.waitForTimeout(1300);
    };
    await go(`/settings/outlets/${ber}?tab=fiscal`);
    await shot(page, 'settings-fiscal-de', w, theme);
    const more = page.getByRole('button', { name: 'More options' }).first();
    if ((await more.count()) > 0) {
      await more.click();
      await page.waitForTimeout(900);
      await shot(page, 'settings-fiscal-de-more', w, theme);
    } else problems.push(`${w}.${theme}: no More options on the Berlin fiscal tab`);
    await go(`/settings/outlets/${ham}?tab=fiscal`);
    await shot(page, 'settings-fiscal-de-blocked', w, theme);
    await go(`/settings/outlets/${my}?tab=fiscal`);
    await shot(page, 'settings-fiscal-my', w, theme);
    await go('/register', ham);
    await shot(page, 'register-blocked', w, theme, false);
    const ext = page.getByRole('button', { name: 'A certified till is used alongside' }).first();
    if ((await ext.count()) > 0) {
      await ext.click();
      await page.waitForTimeout(600);
      await shot(page, 'register-blocked-external-dialog', w, theme, false);
      await page.keyboard.press('Escape');
    } else problems.push(`${w}.${theme}: no till alongside button on the blocked register`);
    await go('/money?tab=einvoices&month=2026-10', my);
    await shot(page, 'money-einvoices-oct', w, theme);
    await go('/money?tab=einvoices');
    await shot(page, 'money-einvoices-now', w, theme);
    await go('/money?tab=close&month=2026-10');
    await shot(page, 'money-month-close', w, theme);
    await go(`/print/register/receipt/${deSale.id}`, ber);
    await shot(page, 'receipt-de-tse', w, theme);
    await go(`/print/register/receipt/${deFailed.id}`);
    await shot(page, 'receipt-de-tse-failed', w, theme);
    await go(`/print/register/receipt/${myOpen.id}`, my);
    await shot(page, 'receipt-my-einvoice', w, theme);
    await page.evaluate(() => window.localStorage.setItem('ro.ui', JSON.stringify({ rail: false, outlet: '' })));
    await ctx.close();
  }
  // The public request page: no session, phones first.
  for (const w of [1440, 1024, 390, 360]) {
    const ctx = await browser.newContext({ viewport: sizeOf(w), colorScheme: theme, hasTouch: w <= 1024, isMobile: w <= 390 });
    const page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && problems.push(`public ${w}.${theme}: ${m.text()}`));
    page.on('pageerror', (e) => problems.push(`public ${w}.${theme}: pageerror ${e.message}`));
    await page.goto(`${BASE}/#/p/einvoice/${myOpen.token}`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    await shot(page, 'public-request-open', w, theme);
    await page.goto(`${BASE}/#/p/einvoice/${mys[1].token}`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    await shot(page, 'public-request-done', w, theme);
    await page.goto(`${BASE}/#/p/einvoice/${mys[3].token}`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    await shot(page, 'public-request-closed', w, theme);
    await ctx.close();
  }
}
await browser.close();
console.log(`${shots} screenshots in ${OUT}`);
if (problems.length > 0) {
  console.log('PROBLEMS:\n' + [...new Set(problems)].join('\n'));
  process.exitCode = 1;
} else console.log('no console errors, nothing wider than the window, no dashes, no missing copy');
