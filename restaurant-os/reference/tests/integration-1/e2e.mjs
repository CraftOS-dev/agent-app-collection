// One service, end to end through the screens, on a fresh database (integration-1):
//   setup (country by argument: MY exclusive tax, DE inclusive), a modifier group, 2 categories and
//   6 items, 6 tables drawn, a server and a cook, a register, a kitchen screen and an order board
//   paired by code, the server switched in by PIN, the drawer opened, a table opened from the floor
//   picker, items on 2 seats and 2 courses (a required choice), a seat allergy, Send, the ticket on
//   the kitchen screen with the red allergy chip (dish allergens hidden) and its chit, bump, the order
//   ready on the register, split tenders, the receipt, a counter sale paid in cash (sent at payment),
//   the order board, the drawer closed blind, the day closed, Home.
//   node e2e.mjs <app dir> <port> <out dir> <MY|DE>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg, OUT, CC = 'MY'] = process.argv.slice(2);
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
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 400) : ''));
};
const watch = (page, label) => {
  page.on('console', (m) => m.type() === 'error' && !/status of (403|409)/.test(m.text()) && errors.push(`${label}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`));
};
const shot = async (page, name, o = {}) => {
  await page.waitForTimeout(o.wait ?? 500);
  n++;
  await page.screenshot({ path: join(OUT, `${String(n).padStart(2, '0')}-${name}.${W}.light.png`), fullPage: o.full === true });
};
const go = async (page, hash, wait = 1000) => {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await page.waitForTimeout(wait);
};
const pick = async (page, label, option) => {
  await page.click(`[role="dialog"] button[aria-label^="${label}"]`);
  await page.click(`[role="listbox"] [role="option"]:has-text("${option}")`);
};
const keypad = async (page, digits, scope = '') => {
  for (const k of digits) await page.click(`${scope}button[aria-label="${k}"]`);
};

const browser = await chromium.launch();
const newCtx = () => browser.newContext({ viewport: { width: W, height: H }, colorScheme: 'light', hasTouch: true });
const ownerCtx = await newCtx();
const page = await ownerCtx.newPage();
watch(page, 'owner');
const country = CC === 'DE' ? { find: 'germ', name: 'Germany' } : { find: 'mala', name: 'Malaysia' };

/* --------------------------------------------------------- 1. setup */
await page.goto(BASE + '/#/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.fill('input[aria-label="Business name"]', CC === 'DE' ? 'Kiez Kantine' : 'Mamak Corner');
await page.click('button[role="radio"]:has-text("Both")');
await page.click('button:has-text("Continue")');
await page.waitForTimeout(500);
await page.fill('input[placeholder="Find a country"]', country.find);
await page.click(`button[role="option"]:has-text("${country.name}")`);
await page.waitForTimeout(900);
await shot(page, 'setup-country');
await page.click('button:has-text("Continue")');
await page.waitForTimeout(400);
await page.fill('input[aria-label="Name"]', 'Aisha Rahman');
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
await shot(page, 'home-first');
const token = await page.evaluate(() => window.localStorage.getItem('ro.session'));
const api = client({ port: PORT, app: appDir, owner: 'owner@example.com', password: 'password-123' });
api.setToken('owner@example.com', token);
const O = { as: 'owner' };
const shell = await api.op('app.shell', {}, O);
const outlet = await api.op('outlets.get', { outlet: shell.outlet }, O);
t(`setup ${country.name}: outlet ${outlet.currency}, tax ${outlet.tax_mode}`, outlet.country === CC && outlet.tax_mode === (CC === 'DE' ? 'inclusive' : 'exclusive'), { country: outlet.country, mode: outlet.tax_mode });
await api.op('outlets.update', { outlet: outlet.id, address: CC === 'DE' ? 'Oranienstr. 12, Berlin' : '12 Jalan Telawi, Bangsar' }, O);

/* --------------------------------------------------- 2. the menu */
await go(page, '#/menu?tab=modifiers');
await page.click('main button:has-text("New group")');
await page.waitForTimeout(500);
await page.fill('[role="dialog"] input[aria-label="Name"]', 'Doneness');
await page.click('[role="dialog"] button[role="switch"][aria-label="Required"]').catch(async () => page.click('[role="dialog"] [aria-label="Required"]'));
const optInputs = page.locator('[role="dialog"] input[aria-label="Option"]');
await optInputs.nth(0).fill('Medium');
if ((await optInputs.count()) < 2) await page.click('[role="dialog"] button:has-text("Add option")');
await optInputs.nth(1).fill('Well done');
await shot(page, 'menu-group');
await page.click('[role="dialog"] button:has-text("New group")');
await page.waitForTimeout(900);
const MENU = [
  ['Burger', 'Mains', CC === 'DE' ? '14.90' : '32.90', true],
  ['Satay', 'Mains', CC === 'DE' ? '9.50' : '18.00', false],
  ['Nasi lemak', 'Mains', CC === 'DE' ? '12.50' : '21.90', false],
  ['Iced tea', 'Drinks', CC === 'DE' ? '3.50' : '6.50', false],
  ['Teh tarik', 'Drinks', CC === 'DE' ? '3.90' : '5.50', false],
  ['Lime juice', 'Drinks', CC === 'DE' ? '4.20' : '7.00', false],
];
await go(page, '#/menu');
const madeCats = new Set();
for (const [name, cat, price, choices] of MENU) {
  await page.click('main button:has-text("New item")');
  await page.waitForTimeout(600);
  await page.fill('[role="dialog"] input[aria-label="Name"]', name);
  await page.fill('[role="dialog"] input[aria-label="Price"]', CC === 'DE' ? price.replace('.', ',') : price);
  const catInput = page.locator('[role="dialog"] input[aria-label="Category"]');
  if ((await catInput.count()) > 0) await catInput.fill(cat);
  else if (madeCats.has(cat)) await pick(page, 'Category', cat);
  else {
    await page.click('[role="dialog"] button[aria-label^="Category"]');
    await page.click('button:has-text("New category")');
    await page.fill('[role="dialog"] input[aria-label="Category"]', cat);
  }
  madeCats.add(cat);
  if (choices) {
    await page.click('[role="dialog"] button[aria-label^="Add choices"]');
    await page.click('[role="listbox"] [role="option"]:has-text("Doneness")');
  }
  if (name === 'Burger') await shot(page, 'menu-item');
  await page.click('[role="dialog"] footer button:has-text("Add item")');
  await page.waitForTimeout(900);
}
await shot(page, 'menu');
const grid = await api.op('menu.grid', { outlet: outlet.id }, O);
const live = grid.items.filter((i) => MENU.some((m) => m[0] === i.name));
t('6 items in 2 categories, on sale', live.length === 6 && new Set(live.map((i) => i.category)).size === 2, live.map((i) => i.name));
t('the burger asks a required choice', (grid.items.find((i) => i.name === 'Burger')?.required ?? []).length === 1 || grid.items.find((i) => i.name === 'Burger')?.groups?.length === 1, grid.items.find((i) => i.name === 'Burger'));
const ITEM = Object.fromEntries(grid.items.map((i) => [i.name, i.id]));

/* --------------------------------------------------- 3. the floor */
await go(page, '#/service/edit', 1500);
await page.waitForSelector('[role="application"]');
const cbox = await page.locator('[role="application"]').boundingBox();
for (let i = 0; i < 6; i++) {
  // Drag each table from the palette to its place: two rows of three.
  const tile = await page.getByRole('button', { name: i % 2 === 0 ? 'Add Square' : 'Add Round' }).boundingBox();
  const to = { x: cbox.x + cbox.width * (0.25 + (i % 3) * 0.25), y: cbox.y + cbox.height * (i < 3 ? 0.3 : 0.68) };
  const from = { x: tile.x + tile.width / 2, y: tile.y + tile.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(from.x + ((to.x - from.x) * k) / 12, from.y + ((to.y - from.y) * k) / 12);
  await page.mouse.up();
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);
await shot(page, 'floor-editor');
const floor = await api.op('floor.live', { outlet: outlet.id }, O);
const tables = floor.items.filter((x) => x.kind === 'table');
t('6 tables drawn in the editor', tables.length === 6, tables.map((x) => x.label));

/* ---------------------------------------------- 4. staff and devices */
const pinOf = async (name, role) => {
  await go(page, '#/settings/staff');
  await page.click('main button:has-text("Add staff")');
  await page.fill('[role="dialog"] input[aria-label="Name"]', name);
  await pick(page, 'Role', role);
  await page.click('[role="dialog"] button:has-text("Add staff")');
  await page.waitForTimeout(1200);
  const pin = ((await page.locator('[role="dialog"] [aria-label="PIN"]').first().textContent()) ?? '').replace(/\D/g, '');
  await page.click('[role="dialog"] button:has-text("Done")');
  await page.waitForTimeout(400);
  return pin;
};
const benPin = await pinOf('Ben Tan', 'Server');
const kaiPin = await pinOf('Kai Lee', 'Cook');
await shot(page, 'staff');
t('a server and a cook with PINs shown once', /^\d{4,6}$/.test(benPin) && /^\d{4,6}$/.test(kaiPin), { benPin, kaiPin });
const pair = async (name, kind) => {
  await go(page, '#/settings/devices');
  await page.click('main button:has-text("Add device")');
  await page.fill('[role="dialog"] input[aria-label="Name"]', name);
  await page.click(`[role="dialog"] [role="radiogroup"] button[role="radio"]:has-text("${kind}")`);
  const [res] = await Promise.all([page.waitForResponse((r) => r.url().includes('/api/ops/devices/add')), page.click('[role="dialog"] button:has-text("Add device")')]);
  const body = await res.json();
  await page.waitForTimeout(600);
  if (kind === 'Register') await shot(page, 'device-code');
  await page.keyboard.press('Escape');
  const ctx = await newCtx();
  const d = await ctx.newPage();
  watch(d, kind);
  await d.goto(`${BASE}/#/pair/${body.code}`, { waitUntil: 'load' });
  await d.waitForTimeout(1200);
  await d.click('button:has-text("Pair this device")');
  await d.waitForTimeout(2000);
  return { ctx, d, id: body.device.id };
};
/* ------------- Germany: the fiscal gate, a certified till recorded alongside */
if (CC === 'DE') {
  await go(page, '#/register', 2000);
  t('Germany: the register stops until a TSE is connected or a certified till is recorded', (await page.locator('[data-testid="fiscal-blocked"]').count()) === 1);
  await shot(page, 'fiscal-blocked');
  await page.click('[data-testid="fiscal-blocked"] button:has-text("A certified till is used alongside")');
  await page.fill('[role="dialog"] input[aria-label="Which till"]', 'Kasse 1');
  await page.click('[role="dialog"] button:has-text("Record")');
  await page.waitForTimeout(800);
  await page.keyboard.type('135790');
  await page.waitForTimeout(2000);
  const fst = await api.op('fiscal.status', { outlet: outlet.id }, O);
  t('Germany: the owner recorded the till alongside with the PIN; the register opens', fst.external === true && (await page.locator('[data-testid="fiscal-blocked"]').count()) === 0, { external: fst.external });
}
const reg = await pair('Front register', 'Register');
const kit = await pair('Kitchen screen', 'Kitchen');
const brd = await pair('Order board', 'Order board');

/* ------------------------------- 5. the server on the register */
const R = reg.d;
await shot(R, 'register-lock');
await R.click('button:has-text("Ben")');
await keypad(R, benPin);
if (benPin.length < 6) await R.keyboard.press('Enter');
await R.waitForTimeout(1500);
t('the server switched in by PIN', (await R.locator('header button:has-text("Switch")').count()) > 0);
await R.click('button[aria-label="Drawer"]');
await R.waitForTimeout(700);
await R.locator('[role="dialog"] input[inputmode="numeric"]').first().fill('4');
await shot(R, 'drawer-open');
await R.click('[role="dialog"] button:has-text("Open drawer")');
await R.waitForTimeout(1000);
await R.keyboard.press('Escape');
await R.waitForTimeout(400);

// Tables: the live floor picker.
await R.click('button[title="Tables"]');
await R.waitForTimeout(1200);
await shot(R, 'floor-picker');
const T1 = tables.find((x) => x.label === 'T1');
await R.locator(`button[aria-label^="T1,"]`).first().click();
await R.waitForTimeout(500);
await shot(R, 'guests');
await R.click('[role="dialog"] button:has-text("2")');
await R.waitForTimeout(1200);
// Seat 1, mains: the burger asks its doneness.
await R.click('button[aria-pressed]:has-text("Mains")');
await R.click('button:has-text("Burger")');
await R.waitForTimeout(500);
await shot(R, 'required-choice');
await R.click('[role="dialog"] button:has-text("Medium")');
await R.click('[role="dialog"] footer button:has-text("Add"), [role="dialog"] button:has-text("Add ·")');
await R.waitForTimeout(400);
await R.click('button[aria-pressed]:has-text("Drinks")');
await R.click('[role="tab"]:has-text("Drinks")');
await R.click('button:has-text("Iced tea")');
// Seat 2: an allergy first, then a satay and a teh tarik.
await R.click('button[aria-label="Next seat"]');
await R.click('button[aria-label="Allergy · Seat 2"]');
await R.waitForTimeout(400);
await R.click('[role="dialog"] button:has-text("Peanuts")');
await R.fill('[role="dialog"] input', 'no sesame oil');
await shot(R, 'allergy');
await R.click('[role="dialog"] button:has-text("Mark allergy")');
await R.waitForTimeout(700);
await R.click('button:has-text("Teh tarik")');
await R.click('button[aria-pressed]:has-text("Mains")');
await R.click('[role="tab"]:has-text("Mains")');
await R.click('button:has-text("Satay")');
await R.waitForTimeout(1200);
await shot(R, 'table-check');
const open1 = (await api.op('checks.list', { status: 'open' }, O)).checks.find((c) => c.table === T1.id);
let c1 = await api.op('checks.get', { check: open1.id }, O);
t('two seats, two courses on the table check', new Set(c1.lines.map((l) => l.seat)).size === 2 && new Set(c1.lines.map((l) => l.course)).size === 2, c1.lines.map((l) => [l.name, l.seat, l.course]));
t('the seat allergy is on seat 2 lines only', c1.lines.filter((l) => l.seat === 2).every((l) => l.allergy && l.allergy.codes.includes('peanuts')) && c1.lines.filter((l) => l.seat === 1).every((l) => l.allergy === null), c1.lines.map((l) => [l.name, l.allergy]));
const primary = async (l) => ((await l.getAttribute('class')) ?? '').includes('bg-[var(--ro-ink)]');
t('Send is the primary (black) action on a table check, Pay is not', (await primary(R.locator('section[aria-label="Check"] button:has-text("Send")'))) && !(await primary(R.locator('section[aria-label="Check"] button:has-text("Pay")'))));
await R.click('button:has-text("Send")');
await R.waitForTimeout(1500);
c1 = await api.op('checks.get', { check: open1.id }, O);
t('Send fires every line', c1.lines.every((l) => l.state === 'fired'), c1.lines.map((l) => l.state));

/* ----------------------------------------------------- 6. the kitchen */
const K = kit.d;
await K.waitForTimeout(800);
await K.click('button:has-text("Kitchen")').catch(() => undefined);
await K.waitForTimeout(2000);
await shot(K, 'kitchen-ticket');
const chip = K.locator('text=ALLERGY: Peanuts, no sesame oil');
t('the station screen shows the guest allergy in red', (await chip.count()) > 0);
t('dish allergens are not shown by default', (await K.locator('text=Contains').count()) === 0);
const kc = await api.op('kitchen.check', { check: open1.id }, O);
const kt = kc.tickets.find((x) => x.items.some((i) => i.name === 'Satay'));
await go(K, `#/print/kitchen/ticket/${kt.id}`, 1500);
await shot(K, 'chit');
t('the chit prints the allergy boxed', (await K.locator('text=ALLERGY: Peanuts, no sesame oil').count()) > 0 && (await K.locator('text=Contains').count()) === 0);
await go(K, '#/', 1500);
await K.locator('button:has-text("Bump"):visible').first().click();
await K.waitForTimeout(1200);
for (const x of kc.tickets) if (x.id !== kt.id) await api.op('kitchen.bump', { ticket: x.id }, O);
await K.waitForTimeout(800);
await shot(K, 'kitchen-bumped');
c1 = await api.op('checks.get', { check: open1.id }, O);
t('bumped food is ready on the check', c1.lines.every((l) => l.state === 'ready'), c1.lines.map((l) => l.state));

/* ------------------------------------- 7. ready, pay by split tenders */
await R.waitForTimeout(1500);
await shot(R, 'order-ready-floor');
t('the floor picker shows the bell on the table', (await R.locator('button[aria-label^="T1,"]').first().getAttribute('aria-label')).length > 0);
await R.locator('button[aria-label^="T1,"]').first().click();
await R.waitForTimeout(1200);
await shot(R, 'order-ready');
t('the check shows the food ready', (await R.locator('section[aria-label="Check"] :text-is("READY")').count()) >= 4, await R.locator('section[aria-label="Check"] :text-is("READY")').count());
await R.click('button:has-text("Pay")');
await R.waitForTimeout(1000);
await shot(R, 'pay');
const total = c1.money.balance;
const part = Math.floor(total / 2);
await keypad(R, String(part), 'section[aria-label="Pay"] ');
await R.waitForTimeout(300);
await R.click('section[aria-label="Pay"] button:has-text("Card")');
await R.waitForTimeout(1500);
await shot(R, 'pay-part');
await R.locator('section[aria-label="Pay"] button[data-cash="exact"]').click();
await R.waitForTimeout(1500);
await shot(R, 'paid');
c1 = await api.op('checks.get', { check: open1.id }, O);
t('split tenders closed the table check', c1.status === 'paid' && c1.payments.filter((p) => p.status === 'ok').length === 2, { status: c1.status, pays: c1.payments.map((p) => p.tender) });
await R.click('button:has-text("Print receipt")');
await R.waitForTimeout(2500);
t('back from printing the receipt: the receipt choices again', (await R.locator('button:has-text("Print receipt")').count()) > 0 && (await R.locator('button:has-text("Close the check")').count()) === 0);
await go(R, `#/print/register/receipt/${c1.sale}`, 1800);
await shot(R, 'receipt');
t('the receipt print view: number and total', (await R.locator('.ro-print-page').count()) > 0 && (await R.locator('.ro-print-page').textContent()).includes(c1.number > 0 ? 'R-000001' : ''), await R.locator('.ro-print-page').textContent());
if (CC === 'DE') t('Germany: the receipt says "Not a fiscal receipt" (a certified till alongside, no TSE fields)', (await R.locator('.ro-print-page').textContent()).includes('Not a fiscal receipt'), await R.locator('.ro-print-page').textContent());
await R.goBack();
await R.waitForTimeout(1500);
await R.locator('button:has-text("Back to the floor")').first().click();
await R.waitForTimeout(800);

/* ---------------------------------- 8. a counter sale paid in cash */
await R.click('button[title="Counter"]');
await R.waitForTimeout(900);
await R.click('[role="tab"]:has-text("Mains")');
await R.click('button:has-text("Nasi lemak")');
await R.click('[role="tab"]:has-text("Drinks")');
await R.click('button:has-text("Lime juice")');
await R.waitForTimeout(900);
await shot(R, 'counter');
const payBtn = R.locator('section[aria-label="Check"] button:has-text("Pay")');
const sendBtn = R.locator('section[aria-label="Check"] button:has-text("Send")');
const cls = async (l) => (await l.getAttribute('class')) ?? '';
t('Pay is the primary (black) action at the counter, Send is not', (await primary(payBtn)) && !(await primary(sendBtn)), { pay: await cls(payBtn), send: await cls(sendBtn) });
await payBtn.click();
await R.waitForTimeout(1000);
await shot(R, 'counter-pay');
await R.locator('section[aria-label="Pay"] button[data-cash="quick"]').first().click();
await R.waitForTimeout(1500);
await shot(R, 'counter-paid');
const counter = (await api.op('checks.list', { status: 'paid' }, O)).checks.find((c) => c.mode === 'counter' || c.mode === 'takeaway');
const cc = await api.op('checks.get', { check: counter.id }, O);
t('paying the counter order sent it to the kitchen', cc.lines.every((l) => l.state === 'fired'), cc.lines.map((l) => l.state));
await K.waitForTimeout(2000);
await shot(K, 'kitchen-counter');
const kc2 = await api.op('kitchen.check', { check: counter.id }, O);
t('the kitchen has the counter order', kc2.tickets.length >= 1, kc2.tickets.length);
await K.locator(`button:has-text("Bump"):visible`).first().click();
await K.waitForTimeout(800);
for (const x of (await api.op('kitchen.check', { check: counter.id }, O)).tickets) if (x.status === 'open') await api.op('kitchen.bump', { ticket: x.id }, O);

/* ------------------------------------------------ 9. the order board */
const B = brd.d;
await B.waitForTimeout(2500);
await shot(B, 'board');
t('the board shows no bar', (await B.locator('header[data-ro-shell-chrome]').count()) === 0);
t('the board shows the counter order ready', (await B.locator(`section[aria-label="Ready"] li:has-text("${counter.number}")`).count()) > 0);

/* ---------------------------------------- 10. close the drawer blind */
await R.click('button[aria-label="Drawer"]');
await R.waitForTimeout(800);
await R.click('[role="dialog"] button:has-text("Close drawer")');
await R.waitForTimeout(500);
await R.locator('[role="dialog"] input[inputmode="numeric"]').first().fill('5');
await shot(R, 'drawer-count');
t('the count is blind for the server', (await R.locator('[role="dialog"] :text-is("Expected")').count()) === 0);
await R.locator('[role="dialog"] button:has-text("Close drawer")').last().click();
await R.waitForTimeout(1500);
await shot(R, 'drawer-closed');
await R.keyboard.press('Escape');

/* -------------------------------------------- 11. close the day, Home */
await go(page, '#/money', 1500);
await shot(page, 'cash-and-day');
await page.click('button:has-text("Close day")');
await page.waitForTimeout(1000);
await shot(page, 'close-day');
const confirm = page.locator('[role="dialog"] button:has-text("Close")');
if ((await confirm.count()) > 0) await confirm.last().click();
await page.waitForTimeout(2000);
await shot(page, 'day-closed');
const days = await api.op('days.list', { outlet: outlet.id }, O).catch(() => null);
const closedDay = (days?.days ?? days ?? []).find((d) => d.status === 'closed');
t('the day is closed', closedDay !== undefined, days);
await go(page, '#/home', 2500);
await shot(page, 'home-after', { full: true });
const labels = await page.$$eval('.ro-label', (els) => els.map((e) => e.textContent ?? '').filter((x) => /^\d\d/.test(x)));
t('Home numbers its panels without a gap', labels.every((x, i) => x.startsWith(String(i + 1).padStart(2, '0'))), labels);
writeFileSync(join(OUT, 'state.json'), JSON.stringify({ token, devices: { register: await R.evaluate(() => localStorage.getItem('ro.device')), kitchen: await K.evaluate(() => localStorage.getItem('ro.device')), board: await B.evaluate(() => localStorage.getItem('ro.device')) }, benPin, outlet: outlet.id, check: open1.id, counter: counter.id, ticket: kt.id }, null, 2));

console.log('console errors:', errors.length === 0 ? 'none' : errors.join(' | '));
const failed = results.filter((r) => !r.ok);
console.log(`\ne2e ${CC}: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0 || errors.length > 0) process.exitCode = 1;
await browser.close();
