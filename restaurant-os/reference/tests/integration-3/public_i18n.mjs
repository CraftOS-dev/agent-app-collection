// Guest pages read through t() in the outlet's language (English until a catalog for it ships) and
// write days and money the outlet's way (integration-3, fix 8). A German outlet on a fresh database:
// the ordering page prints 8,90 €, a dish 86'd after it went in the cart shows the catalog's words
// ("is not available right now", not the server's), a missing name is the catalog's sentence, the
// booking page writes German day names, the e-receipt the German total, no ISO date anywhere; the
// page language is the one a catalog exists for. Germany's fiscal gate: the owner records a certified till
// alongside first, and the e-receipt says it is not a fiscal receipt.
//   node public_i18n.mjs <app dir> <port> <out dir>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appArg, portArg, OUT] = process.argv.slice(2);
const appDir = resolve(appArg);
const PORT = Number(portArg);
const BASE = `http://127.0.0.1:${PORT}`;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
mkdirSync(OUT, { recursive: true });
const api = client({ port: PORT, app: appDir });
const results = [];
const errors = [];
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 600) : ''));
};
const O = { as: 'owner' };
const s = await api.setup({ business: 'Kiez Kantine', outlet: { name: 'Mitte', country: 'DE', city: 'Berlin' } });
const outlet = s.outlet.id;
await api.op('outlets.update', { outlet, address: 'Torstr. 1, Berlin', public_slug: 'mitte' }, O);
// Germany's pack requires a signing device: the owner records the certified till used alongside (PIN), so checks open.
const fx = await api.op('fiscal.external', { outlet, on: true, note: 'Kasse 1' }, { as: 'owner', pin: true });
t('Germany: the certified till alongside is recorded, the register is open', fx.external === true && fx.blocked === false, { external: fx.external, blocked: fx.blocked });
const st = await api.op('stations.list', { outlet }, O);
const kitchen = (st.stations ?? st).find((x) => x.kind === 'prep');
const cat = (await api.op('categories.add', { name: 'Imbiss', station: kitchen.id, course: 'mains' }, O)).id;
const WURST = (await api.op('items.add', { name: 'Currywurst', category: cat, price: '8.90', tax_class: 'food', status: 'live' }, O)).id;
await api.op('items.add', { name: 'Pommes', category: cat, price: '3.50', tax_class: 'food', status: 'live' }, O);
await api.op('channels.connect', { outlet, provider: 'own', kind: 'online', name: 'Web' }, O);
await api.op('online.save', { outlet, public: { pickup: true, delivery: false, zones: [], slot_min: 15, days_ahead: 1 }, payment: { at_pickup: true, cash_on_delivery: false } }, O);
await api.op('booking-shifts.defaults', { outlet }, O);
await api.op('booking-settings.save', { outlet, public: JSON.stringify({ on: true }) }, O).catch(() => undefined);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light', hasTouch: true, isMobile: true, locale: 'en-US', timezoneId: 'America/New_York' });
const g = await ctx.newPage();
g.on('console', (m) => m.type() === 'error' && !/status of (4\d\d)/.test(m.text()) && errors.push(m.text()));
g.on('pageerror', (e) => errors.push('pageerror ' + e.message));

// The ordering page, on a phone set to American English in New York.
await g.goto(`${BASE}/#/p/order/mitte`, { waitUntil: 'load' });
await g.waitForTimeout(2000);
const body = await g.locator('body').innerText();
t('the ordering page writes money the outlet way (8,90 €), not the phone way ($ or 8.90)', body.includes('8,90') && body.includes('€') && !body.includes('8.90'), body.slice(0, 300));
t('the page language is the one with a catalog (English until German ships), set from the outlet', (await g.evaluate(() => document.documentElement.lang)) === 'en');
await g.screenshot({ path: join(OUT, '01-order-de.390.png') });
await g.locator('button:has-text("Currywurst")').first().click();
await g.waitForTimeout(700);
await g.locator('button:has-text("Add")').last().click();
await g.waitForTimeout(700);
// The kitchen runs out after the guest put it in the cart.
await api.op('eighty-six.set', { item: WURST, outlet, back: 'end_of_day', reason: 'Sold out' }, O);
await g.locator('button:has-text("Checkout"), button:has-text("View order"), button:has-text("Order")').last().click();
await g.waitForTimeout(2500);
const co = await g.locator('body').innerText();
t("a dish 86'd in the cart reads in the catalog's words (\"Currywurst is not available right now.\")", co.includes('Currywurst is not available right now.') && !co.includes('is 86'), co.slice(0, 600));
await g.screenshot({ path: join(OUT, '02-order-86.390.png'), fullPage: true });
const placed = await api.call('order.place', { slug: 'mitte', cart: [{ item: WURST, qty: 1 }], mode: 'pickup', name: '', phone: '+4915112345678' }, { as: 'anon' });
t('the server refuses with a code and param the page maps to its catalog (missing_param name)', placed.status === 400 && placed.body.code === 'missing_param' && placed.body.data.param === 'name', placed.body);

// The booking page: German day names, no ISO dates.
await g.goto(`${BASE}/#/p/book/mitte`, { waitUntil: 'load' });
await g.waitForTimeout(2500);
const bk = await g.locator('body').innerText();
t('the booking page writes days the German way (Mo., Di., ... and day-dot-month)', /\b(Mo|Di|Mi|Do|Fr|Sa|So)\.,? /.test(bk) && !/\d{4}-\d{2}-\d{2}/.test(bk), bk.slice(0, 400));
await g.screenshot({ path: join(OUT, '03-book-de.390.png'), fullPage: true });

// The e-receipt: the German total.
api.forget('owner@restaurant.test');
await api.op('eighty-six.clear', { item: WURST, outlet }, O);
const chk = await api.op('checks.open', { mode: 'takeaway', lines: [{ item: WURST, qty: 2 }] }, O);
const paid = await api.op('checks.pay', { check: chk.id, payments: [{ tender: 'card', amount_minor: chk.totals.total_minor, ref: 't' }], expected_total: chk.totals.total_minor }, O);
const sale = await api.op('sales.get', { sale: paid.sale.id }, O);
await g.goto(`${BASE}/#/register/receipt/${sale.token}`, { waitUntil: 'load' });
await g.waitForTimeout(2000);
const er = await g.locator('article').innerText();
t('the e-receipt total reads 17,80 € and no ISO date', er.includes('17,80') && !/\d{4}-\d{2}-\d{2}/.test(er), er.slice(0, 400));
t('the e-receipt says "Not a fiscal receipt" (the till alongside, no TSE fields)', er.includes('Not a fiscal receipt'), er.slice(-300));
await g.screenshot({ path: join(OUT, '04-ereceipt-de.390.png'), fullPage: true });

t('no console errors', errors.length === 0, errors.slice(0, 5));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\nintegration-3 public pages: ${results.length - failed.length}/${results.length} passed`);
process.exitCode = failed.length > 0 ? 1 : 0;
