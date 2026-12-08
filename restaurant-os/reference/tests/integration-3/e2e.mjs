// One Australian evening, end to end (integration-3), on a fresh database with the scratch hooks
// (hooks/: tables, the channels minute job): setup through the screens (Australia: GST in the
// prices, 5 cent cash rounding), the outlet's rule packs applied with the PIN (the card surcharge
// ban), a menu with a recipe-costed dish and a modifier option that takes stock (linked on the
// Recipes, Options screen), a delivery channel through the generic webhook (a signed order), it
// rings on the register and shows on the kitchen screen, the server accepts it, the kitchen cooks
// and bumps, ready reaches the platform (the mock records the status), a dine-in table paid in cash
// with the 5 cent rounding, a refund with Back to stock, waste logged from the kitchen screen's
// Stock panel by a cook, Home's labour readout after two punches, the drawer and the day closed.
// Screenshots of every step at 1024 light, key ones in dark and at 390.
//   node e2e.mjs <app dir> <port> <out dir>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import crypto from 'node:crypto';
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appArg, portArg, OUT] = process.argv.slice(2);
const appDir = resolve(appArg);
const PORT = Number(portArg);
const BASE = `http://127.0.0.1:${PORT}`;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
mkdirSync(OUT, { recursive: true });
const W = 1024;
const H = 768;
const errors = [];
const results = [];
let n = 0;
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 700) : ''));
};
const watch = (page, label) => {
  page.on('console', (m) => m.type() === 'error' && !/status of (401|403|409)/.test(m.text()) && errors.push(`${label}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`));
};
const shot = async (page, name, o = {}) => {
  await page.waitForTimeout(o.wait ?? 500);
  n++;
  const vp = page.viewportSize();
  await page.screenshot({ path: join(OUT, `${String(n).padStart(2, '0')}-${name}.${vp.width}.light.png`), fullPage: o.full === true });
};
const modes = async (page, name, o = {}) => {
  const vp = page.viewportSize();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, `${String(n).padStart(2, '0')}-${name}.${vp.width}.dark.png`), fullPage: o.full === true });
  await page.emulateMedia({ colorScheme: 'light' });
  if (o.narrow !== false) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(OUT, `${String(n).padStart(2, '0')}-${name}.390.light.png`), fullPage: o.full === true });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    t(`${name} at 390: nothing wider than the screen`, wide <= 392, wide);
    await page.setViewportSize(vp);
    await page.waitForTimeout(600);
  }
};
const go = async (page, hash, wait = 1000) => {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await page.waitForTimeout(wait);
};
const keypad = async (page, digits, scope = '') => {
  for (const k of digits) await page.click(`${scope}button[aria-label="${k}"]`);
};
const money = (minor) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(minor / 100);

// The delivery platform: records what Restaurant OS tells it.
const calls = [];
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    let json = null;
    try {
      json = JSON.parse(body);
    } catch {
      json = body;
    }
    calls.push({ path: req.url, sig: String(req.headers['x-ro-signature'] || ''), body: json, raw: body });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
  });
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const MOCK = 'http://127.0.0.1:' + mock.address().port;

/* The outlet's clock. The sales, two hours of punches, Home's labour readout and the day close all
 * land on one trading day, so the run needs that day well under way and far from its 04:00 cutoff,
 * whatever the hour on this machine (run at 04:28 in Sydney, punches from two hours back began on
 * the trading day before and Home's new day had no labour). Setup takes the browser's zone when the
 * country has it, so the browser runs on the Australian zone (UTC+8 to UTC+11) farthest from its
 * cutoff now, as safety/flows.mjs pins its zone. */
const AU_ZONES = ['Australia/Perth', 'Australia/Darwin', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Sydney'];
const minutesAt = (zone) => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  return Number(p.find((x) => x.type === 'hour').value) * 60 + Number(p.find((x) => x.type === 'minute').value);
};
const fromCutoff = (zone) => {
  const since = (minutesAt(zone) - 240 + 1440) % 1440;
  return Math.min(since, 1440 - since);
};
const ZONE = AU_ZONES.reduce((a, b) => (fromCutoff(b) > fromCutoff(a) ? b : a));
console.log('outlet clock: ' + ZONE + ', ' + String(Math.floor(minutesAt(ZONE) / 60)).padStart(2, '0') + ':' + String(minutesAt(ZONE) % 60).padStart(2, '0') + ' local');

const browser = await chromium.launch();
const newCtx = (o = {}) => browser.newContext({ viewport: { width: o.w ?? W, height: o.h ?? H }, colorScheme: 'light', hasTouch: true, isMobile: o.mobile === true, timezoneId: ZONE });
const ownerCtx = await newCtx();
const page = await ownerCtx.newPage();
watch(page, 'owner');

/* ------------------------------------------------- 1. setup: Australia */
await page.goto(BASE + '/#/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.fill('input[aria-label="Business name"]', 'Bondi Bites');
await page.click('button[role="radio"]:has-text("Both")');
await page.click('button:has-text("Continue")');
await page.waitForTimeout(500);
await page.fill('input[placeholder="Find a country"]', 'austra');
await page.click('button[role="option"]:has-text("Australia")');
await page.waitForTimeout(900);
await shot(page, 'setup-australia');
await page.click('button:has-text("Continue")');
await page.waitForTimeout(400);
await page.fill('input[aria-label="Name"]', 'Mia Clarke');
await page.fill('input[aria-label="Email"]', 'owner@example.com');
await page.fill('input[aria-label="Password"]', 'password-123');
const pins = page.locator('input[inputmode="numeric"][maxlength="6"]');
await pins.nth(0).fill('135790');
await pins.nth(1).fill('135790');
await page.click('button:has-text("Create the restaurant")');
await page.waitForTimeout(2500);
await page.click('button[role="checkbox"]');
await page.click('button:has-text("Open Restaurant OS")');
await page.waitForTimeout(2000);
const token = await page.evaluate(() => window.localStorage.getItem('ro.session'));
const api = client({ port: PORT, app: appDir, owner: 'owner@example.com', password: 'password-123' });
api.setToken('owner@example.com', token);
const O = { as: 'owner' };
const shell = await api.op('app.shell', {}, O);
let outlet = await api.op('outlets.get', { outlet: shell.outlet }, O);
t('setup Australia: AUD, en-AU, GST in the prices', outlet.country === 'AU' && outlet.currency === 'AUD' && outlet.tax_mode === 'inclusive', { c: outlet.country, cur: outlet.currency, mode: outlet.tax_mode });
t('the outlet runs on ' + ZONE + ' (the browser zone), at least an hour from its trading cutoff', outlet.timezone === ZONE && fromCutoff(ZONE) >= 60, { zone: outlet.timezone, minutes: fromCutoff(ZONE) });
await api.op('outlets.update', { outlet: outlet.id, address: '1 Campbell Parade, Bondi', public_slug: 'bondi-bites' }, O);

/* -------------------------------------- 2. the outlet's rule packs (PIN) */
await go(page, `#/settings/outlets/${outlet.id}`, 1500);
await page.click('[role="tab"]:has-text("Rules")');
await page.waitForTimeout(1500);
await shot(page, 'rules');
await page.click('main button:has-text("Apply")');
await page.waitForTimeout(1500);
await shot(page, 'rules-apply');
await page.locator('[role="dialog"] button:has-text("Apply")').last().click();
await page.waitForTimeout(800);
await page.keyboard.type('135790');
await page.keyboard.press('Enter').catch(() => undefined);
await page.waitForTimeout(2500);
await shot(page, 'rules-applied');
outlet = await api.op('outlets.get', { outlet: outlet.id }, O);
const stack = await api.op('outlet-packs.get', { outlet: outlet.id }, O);
t('the Australian pack applied with the PIN: 5 cent cash rounding, GST 10% in the prices', outlet.rounding.cash_step_minor === 5 && outlet.tax_mode === 'inclusive' && outlet.tax_rates.some((r) => r.rate_bp === 1000), { rounding: outlet.rounding, rates: outlet.tax_rates.map((r) => r.rate_bp), stack: JSON.stringify(stack).slice(0, 200) });
const visa = await api.op('outlet-packs.check', { outlet: outlet.id, option: 'card_surcharge', scope: 'visa' }, O);
t('the card surcharge ban is in force (Visa, RBA)', visa.forbidden === true, visa);
await modes(page, 'rules-applied', { full: false });

/* ----------------------------- 3. menu, stock, recipe, option with stock */
const st = await api.op('stations.list', { outlet: outlet.id }, O);
const stations = st.stations ?? st;
const kitchen = stations.find((x) => x.kind === 'prep');
const bar = stations.find((x) => x.kind === 'bar');
const mains = (await api.op('categories.add', { name: 'Mains', station: kitchen.id, course: 'mains' }, O)).id;
const drinks = (await api.op('categories.add', { name: 'Drinks', station: bar.id, course: 'drinks' }, O)).id;
const extras = await api.op('modifiers.add-group', { name: 'Extras', min: 0, max: 2, options: [{ name: 'Extra patty', price: '4.00' }] }, O);
const PATTY = extras.group.options[0].id;
const add = async (name, category, price, extra = {}) => (await api.op('items.add', { name, category, price, tax_class: category === drinks ? 'drink' : 'food', status: 'live', ...extra }, O)).id;
const BURGER = await add('Bondi burger', mains, '23.99', { modifier_groups: [extras.group.id] });
const FLAT = await add('Flat white', drinks, '4.80');
const COLA = await add('Cola can', drinks, '4.50');
const sItem = async (p) => api.op('stock-edit.add', Object.assign({ outlet: outlet.id }, p), O);
const beef = await sItem({ name: 'Beef patty', count_unit: 'each', cost: '3.20', kind: 'ingredient' });
const coffee = await sItem({ name: 'Coffee beans', count_unit: 'kg', cost: '60.00', kind: 'ingredient' });
const cola = await sItem({ name: 'Cola 375 ml can', count_unit: 'each', cost: '1.10', kind: 'drink' });
for (const x of [beef, coffee, cola]) await api.op('stock-edit.adjust', { item: x.id, outlet: outlet.id, qty: 40, reason: 'Opening stock' }, O);
await api.op('recipes.save', { item: BURGER, lines: JSON.stringify([{ stock_item: beef.id, qty: 1, unit: 'each' }, { name: 'Brioche bun', qty: 1, unit: 'each' }]), outlet: outlet.id }, O);
await api.op('recipes.save', { item: FLAT, lines: JSON.stringify([{ stock_item: coffee.id, qty: 18, unit: 'g' }]), outlet: outlet.id }, O);
await api.op('recipes.save', { item: COLA, lines: JSON.stringify([{ stock_item: cola.id, qty: 1, unit: 'each' }]), outlet: outlet.id }, O);
await go(page, '#/stock/recipes', 1500);
await shot(page, 'recipes-costed');
// The option that takes stock, linked on the screen.
await go(page, '#/stock/recipes?tab=options', 1500);
await page.locator('main [role="row"]:has-text("Extra patty"), main tr:has-text("Extra patty"), main li:has-text("Extra patty")').first().click();
await page.waitForTimeout(700);
await page.click('[role="dialog"] button[aria-label^="Takes from stock"]');
await page.click('[role="listbox"] [role="option"]:has-text("Beef patty")');
await page.locator('[role="dialog"] input[aria-label="Quantity"]').fill('1');
await shot(page, 'option-link');
await page.locator('[role="dialog"] button:has-text("Save")').last().click();
await page.waitForTimeout(1200);
await shot(page, 'options-linked');
const opts = await api.op('recipes.options', {}, O);
const pattyLink = opts.options.find((x) => x.option === PATTY);
t('the Extra patty option takes one beef patty (linked on the Options screen)', pattyLink && pattyLink.uses && pattyLink.uses.stock_item === beef.id && pattyLink.uses.qty === 1, pattyLink);
await go(page, `#/menu/items/${BURGER}`, 1800);
await page.locator('[role="dialog"] button:has-text("More options"), button:has-text("More options")').first().click().catch(() => undefined);
await page.waitForTimeout(900);
await shot(page, 'dish-cost');
const cost = await api.op('recipes.get', { item: BURGER, outlet: outlet.id }, O);
t('the burger has a plate cost (one cost still missing: the bun)', JSON.stringify(cost).includes('missing'), JSON.stringify(cost).slice(0, 300));

/* ------------------------------------------ 4. floor, staff, devices */
const tb = await api.op('zzi3.tables', { outlet: outlet.id }, O);
const roles = await api.op('roles.list', {}, O);
const role = (code) => roles.find((r) => r.code === code).id;
const ben = await api.op('staff.add', { name: 'Ben Tran', display_name: 'Ben', role: role('server'), pin: '4321', colour: 3 }, O);
const kai = await api.op('staff.add', { name: 'Kai Lee', display_name: 'Kai', role: role('cook'), pin: '5678', colour: 5 }, O);
await api.op('staff.update', { staff: ben.id, pay: JSON.stringify({ type: 'hourly', rate_minor: 3200, currency: 'AUD' }) }, O);
const pair = async (name, kind) => {
  const made = await api.op('devices.add', { outlet: outlet.id, name, kind }, O);
  const ctx = await newCtx();
  const d = await ctx.newPage();
  watch(d, kind);
  await d.goto(`${BASE}/#/pair/${made.code}`, { waitUntil: 'load' });
  await d.waitForTimeout(1200);
  await d.click('button:has-text("Pair this device")');
  await d.waitForTimeout(2000);
  return { ctx, d, id: made.device.id };
};
const reg = await pair('Front register', 'register');
const kit = await pair('Kitchen screen', 'kitchen');
const R = reg.d;
await R.click('button:has-text("Ben")');
await keypad(R, '4321');
await R.keyboard.press('Enter');
await R.waitForTimeout(1500);
await R.click('button[aria-label="Drawer"]');
await R.waitForTimeout(700);
await R.locator('[role="dialog"] input[inputmode="numeric"]').first().fill('4');
await R.click('[role="dialog"] button:has-text("Open drawer")');
await R.waitForTimeout(1000);
await R.keyboard.press('Escape');
await R.waitForTimeout(400);
const K = kit.d;
await K.waitForTimeout(800);
await K.click('button:has-text("Kitchen")').catch(() => undefined);
await K.waitForTimeout(1500);
await shot(R, 'register-no-channels');
t('without channels the register shows no channel strip and no Incoming', (await R.locator('button:has-text("Incoming")').count()) === 0);

/* -------------------------- 5. a delivery channel: the generic webhook */
const tenders = outlet.tenders.filter((x) => x.active !== false);
const cardT = tenders.find((x) => x.kind === 'card') ?? tenders[0];
const wh = await api.op('channels.connect', { outlet: outlet.id, provider: 'webhook', kind: 'delivery', name: 'Bondi Delivery', settings: { callback_url: MOCK + '/webhook' }, tender: cardT.code, auto_fire: true }, O);
await R.waitForTimeout(3000);
await shot(R, 'register-channel-strip');
t('with a channel the register top bar shows its pill and Incoming', (await R.locator('button:has-text("Bondi Delivery")').count()) === 1 && (await R.locator('button:has-text("Incoming")').count()) === 1);
const order = { event: 'order.created', order: { id: 'BD-7001', number: '7001', type: 'delivery', placed_at: new Date().toISOString(), customer: { name: 'Sam', phone: '+61400111222' }, items: [{ ref: BURGER, name: 'Bondi burger', qty: 1, unit_minor: 2399, mods: [{ ref: PATTY, name: 'Extra patty', qty: 1, unit_minor: 400 }] }, { ref: FLAT, name: 'Flat white', qty: 1, unit_minor: 480, mods: [] }], totals: { currency: 'AUD', total_minor: 3279 }, paid: true } };
const raw = JSON.stringify(order);
const hook = await fetch(`${BASE}/api/channels/hook/${wh.id}`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-RO-Signature': 'sha256=' + crypto.createHmac('sha256', wh.secret_once).update(raw).digest('hex') }, body: raw });
t('the signed order is taken (one check)', hook.status === 200, await hook.text());
await R.waitForTimeout(3500);
const sheet = R.locator('[role="dialog"]:has-text("New order")');
t('it rings on the register: the Incoming sheet opens by itself with the order', (await sheet.count()) > 0 && (await sheet.innerText()).includes('Bondi burger'), await R.locator('[role="dialog"]').allInnerTexts().catch(() => []));
await shot(R, 'register-incoming');
await modes(R, 'register-incoming');
await K.waitForTimeout(2500);
const kInc = K.locator('button:has-text("Incoming")');
t('and it shows on the kitchen station top bar (Incoming with the count)', (await kInc.count()) === 1 && /1/.test(await kInc.innerText()), await K.locator('header, div').first().innerText().catch(() => ''));
await shot(K, 'kitchen-incoming');
await K.keyboard.press('Escape').catch(() => undefined);
await R.locator('[role="dialog"] button:has-text("Accept")').first().click();
await R.waitForTimeout(2000);
let co = (await api.op('channel-orders.list', { outlet: outlet.id }, O));
co = (co.orders ?? co).find((x) => x.external_id === 'BD-7001');
t('accepted on the register: the order goes to the kitchen (preparing)', co.status === 'preparing', co.status);
await R.keyboard.press('Escape').catch(() => undefined);

/* ----------------------------------- 6. cook, bump, ready reaches the platform */
await K.waitForTimeout(2500);
await shot(K, 'kitchen-delivery-ticket');
await modes(K, 'kitchen-delivery-ticket', { narrow: false });
const bumps = K.locator('button:has-text("Bump"):visible');
for (let i = 0; i < 3 && (await bumps.count()) > 0; i++) {
  await bumps.first().click();
  await K.waitForTimeout(1000);
}
for (const x of (await api.op('kitchen.check', { check: co.check.id }, O)).tickets) if (x.status === 'open') await api.op('kitchen.bump', { ticket: x.id }, O);
co = await api.op('channel-orders.get', { order: co.id }, O);
t('bumped at every station: the channel order is ready (order.ready)', co.status === 'ready', co.status);
await api.op('zzi3.minute', {}, O);
await new Promise((r) => setTimeout(r, 500));
const readyCall = calls.find((c) => c.body && c.body.event === 'order.status' && JSON.stringify(c.body).includes('"ready"'));
t('ready reaches the platform: the mock records the signed status', readyCall !== undefined && readyCall.sig === 'sha256=' + crypto.createHmac('sha256', wh.secret_once).update(readyCall.raw).digest('hex'), calls.map((c) => c.body));
const pattyBefore = (await api.op('stock.item', { item: beef.id, outlet: outlet.id }, O)).here;
await api.op('channel-orders.done', { order: co.id, status: 'delivered' }, O);
const pattyAfter = (await api.op('stock.item', { item: beef.id, outlet: outlet.id }, O)).here;
t('handed over and paid by the platform: the burger and its extra patty take 2 patties', pattyBefore - pattyAfter === 2, { pattyBefore, pattyAfter });

/* ------------------------------- 7. a dine-in table paid in cash (rounding) */
await R.click('button[title="Tables"]');
await R.waitForTimeout(1200);
await R.locator('button[aria-label^="T1,"]').first().click();
await R.waitForTimeout(600);
await R.click('[role="dialog"] button:has-text("2")');
await R.waitForTimeout(1200);
await R.click('[role="tab"]:has-text("Mains")').catch(() => undefined);
await R.click('button:has-text("Bondi burger")');
await R.waitForTimeout(600);
if ((await R.locator('[role="dialog"]').count()) > 0) await R.click('[role="dialog"] footer button:has-text("Add"), [role="dialog"] button:has-text("Add ·")');
await R.waitForTimeout(400);
await R.click('[role="tab"]:has-text("Drinks")');
await R.click('button:has-text("Flat white")');
await R.click('button:has-text("Cola can")');
await R.waitForTimeout(1200);
await R.click('section[aria-label="Check"] button:has-text("Send")');
await R.waitForTimeout(1500);
const open1 = (await api.op('checks.list', { status: 'open' }, O)).checks.find((c) => c.table === tb.tables.T1);
let c1 = await api.op('checks.get', { check: open1.id }, O);
t('the table check: 23.99 + 4.80 + 4.50 = 33.29 with GST in the prices', c1.totals.total_minor === 3329 && c1.totals.tax_minor > 0, { total: c1.totals.total_minor, tax: c1.totals.tax_minor });
await R.locator('button[aria-label^="T1,"]').first().click().catch(() => undefined);
await R.waitForTimeout(1000);
await R.click('section[aria-label="Check"] button:has-text("Pay")');
await R.waitForTimeout(1200);
await shot(R, 'pay-cash-rounding');
await modes(R, 'pay-cash-rounding');
await R.locator('section[aria-label="Pay"] button[data-cash="exact"]').click();
await R.waitForTimeout(1800);
await shot(R, 'paid-cash');
c1 = await api.op('checks.get', { check: open1.id }, O);
const sale1 = await api.op('sales.get', { sale: c1.sale }, O);
t('paid in cash: 33.29 rounds to 33.30 (5 cent rounding on cash only)', c1.status === 'paid' && sale1.rounding_minor === 1 && sale1.total_minor + sale1.rounding_minor === 3330, { status: c1.status, rounding: sale1.rounding_minor, total: sale1.total_minor });

/* ---------------------------------------------- 8. a refund: Back to stock */
const cola0 = (await api.op('stock.item', { item: cola.id, outlet: outlet.id }, O)).here;
const pat0 = (await api.op('stock.item', { item: beef.id, outlet: outlet.id }, O)).here;
await go(page, `#/money/sales/${sale1.id}`, 1800);
await page.locator('main button:has-text("Refund")').first().click();
await page.waitForTimeout(1200);
await shot(page, 'refund-back-to-stock');
const dlg = page.locator('[role="dialog"]').last();
const backText = await dlg.innerText();
t('the refund dialog lists Back to stock per line', backText.includes('Back to stock') && backText.includes('Cola can') && backText.includes('Bondi burger'), backText.slice(0, 400));
const colaOn = await dlg.locator('button[role="switch"][aria-label="Cola can back to stock"]').getAttribute('aria-checked');
const burgerOn = await dlg.locator('button[role="switch"][aria-label="Bondi burger back to stock"]').getAttribute('aria-checked');
t('unopened goods start ticked (the cola can), a cooked dish does not (the burger)', colaOn === 'true' && burgerOn === 'false', { colaOn, burgerOn });
// Back to the card it was not paid with is fine here: the back office has no cash drawer open.
await dlg.locator('select[aria-label="Refund to"]').selectOption(cardT.code);
const reasonSel = dlg.locator('select[aria-label="Reason"]');
if ((await reasonSel.count()) > 0) await reasonSel.selectOption({ index: 1 });
await modes(page, 'refund-back-to-stock', { narrow: true });
await dlg.locator('button:has-text("Refund")').last().click();
await page.waitForTimeout(2000);
const cola1 = (await api.op('stock.item', { item: cola.id, outlet: outlet.id }, O)).here;
const pat1 = (await api.op('stock.item', { item: beef.id, outlet: outlet.id }, O)).here;
t('refunded: the cola can is back in stock, the patty is not', cola1 - cola0 === 1 && pat1 === pat0, { cola0, cola1, pat0, pat1 });
await shot(page, 'refunded');
await page.keyboard.press('Escape').catch(() => undefined);

/* -------------------------------- 9. waste from the kitchen screen (a cook) */
await K.click('button:has-text("Switch in")');
await K.waitForTimeout(800);
await K.click('button:has-text("Kai")');
await keypad(K, '5678');
await K.keyboard.press('Enter');
await K.waitForTimeout(1800);
await shot(K, 'kitchen-cook-in');
t('a cook switched in: Safety and Stock sit in the station top bar', (await K.locator('button[aria-label="Stock"]').count()) === 1 && (await K.locator('button[aria-label="Safety"]').count()) === 1);
await K.click('button[aria-label="Stock"]');
await K.waitForTimeout(1200);
await K.click('[role="dialog"] button[aria-label^="Stock item"]');
await K.click('[role="listbox"] [role="option"]:has-text("Beef patty")');
await K.locator('[role="dialog"] input[aria-label="Quantity"]').first().fill('2');
await K.click('[role="dialog"] button[role="radio"]:has-text("Dropped")');
await shot(K, 'kitchen-waste');
await modes(K, 'kitchen-waste');
await K.locator('[role="dialog"] button:has-text("Log")').last().click();
await K.waitForTimeout(1500);
const waste = await api.op('waste.list', { outlet: outlet.id }, O);
t('waste logged from the kitchen screen by the cook (2 beef patties, dropped)', waste.entries.some((e) => e.name.includes('Beef patty') && e.qty === 2 && e.reason === 'dropped'), waste.entries);
await K.click('[role="dialog"] button:has-text("Count")');
await K.waitForTimeout(800);
await shot(K, 'kitchen-stock-count');
await K.click('[role="dialog"] button:has-text("Prep list")');
await K.waitForTimeout(800);
await shot(K, 'kitchen-stock-prep');
await K.click('[role="dialog"] button[aria-label="Close"]');

/* ----------------------------------------- 10. labour on Home after two punches */
const nowParts = (ms) => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: outlet.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const g = (k) => p.find((x) => x.type === k).value;
  return g('year') + '-' + g('month') + '-' + g('day') + ' ' + g('hour') + ':' + g('minute');
};
// Two hours on the clock inside today's trading day (it began at the cutoff), never on the day before.
const home0 = await api.op('home.today', { outlet: outlet.id }, O);
const dayStart = home0.day + ' ' + (outlet.trading_cutoff || '04:00');
const twoHoursAgo = nowParts(Date.now() - 2 * 3600000);
await api.op('clock.edit', { outlet: outlet.id, staff: ben.id, kind: 'in', at: twoHoursAgo > dayStart ? twoHoursAgo : dayStart, reason: 'Kiosk was off' }, O);
await api.op('clock.edit', { outlet: outlet.id, staff: ben.id, kind: 'out', at: nowParts(Date.now() - 10 * 60000), reason: 'Kiosk was off' }, O);
await go(page, '#/home', 2500);
const home = await api.op('home.today', { outlet: outlet.id }, O);
const nowText = await page.locator('main').innerText();
t('Home shows labour as a share of net sales after two punches', home.labour !== null && home.labour.minor > 0 && /Labour/i.test(nowText) && home.labour.pct_bp !== null, home.labour);
await shot(page, 'home-labour');
await modes(page, 'home-labour');

/* ------------------------------------------------ 11. close the drawer and the day */
await R.click('button[aria-label="Drawer"]');
await R.waitForTimeout(800);
await R.click('[role="dialog"] button:has-text("Close drawer")');
await R.waitForTimeout(500);
await R.locator('[role="dialog"] input[inputmode="numeric"]').first().fill('5');
await R.locator('[role="dialog"] button:has-text("Close drawer")').last().click();
await R.waitForTimeout(1500);
await R.keyboard.press('Escape');
await go(page, '#/money', 1500);
await page.click('button:has-text("Close day")');
await page.waitForTimeout(1000);
await shot(page, 'close-day');
const confirm = page.locator('[role="dialog"] button:has-text("Close")');
if ((await confirm.count()) > 0) await confirm.last().click();
await page.waitForTimeout(2000);
const days = await api.op('days.list', { outlet: outlet.id }, O).catch(() => null);
t('the day is closed', (days?.days ?? days ?? []).some((d) => d.status === 'closed'), days);
await shot(page, 'day-closed');
await go(page, '#/money', 1500);
await shot(page, 'money-after-close');

mock.close();
console.log('console errors:', errors.length === 0 ? 'none' : errors.join(' | '));
t('no console errors', errors.length === 0, errors.slice(0, 5));
const failed = results.filter((r) => !r.ok);
console.log(`\nintegration-3 e2e AU: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) {
  console.log('failed: ' + failed.map((f) => f.name).join('; '));
  process.exitCode = 1;
}
await browser.close();
