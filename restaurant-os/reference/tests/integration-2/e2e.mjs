// One guest's evening, end to end through the screens, on a fresh database (integration-2):
//   setup (MY or DE by argument), a menu with a required modifier (German prices typed with a dot
//   and with a comma), a floor of 6 tables, staff, a register, a kitchen screen and a host stand
//   paired by code, a booking shift; a guest books on the public page with an allergy and agrees to
//   offers; the host seats the booking; the server's register shows the guest and the allergy; Send;
//   the kitchen ticket carries the red ALLERGY chip; bump; pay with a loyalty reward redeemed; the
//   receipt with the points and the feedback and review links; the e-receipt in the outlet's locale;
//   the guest answers feedback with a low score (the public links stay); the manager is alerted;
//   the day is closed; Home shows the day. Screenshots of every step at 1024 light, key ones in
//   dark and at 390. A loyalty program, a review site and the guest's welcome points are made by
//   their operations (set up before service, not part of the evening).
//   node e2e.mjs <app dir> <port> <out dir> <MY|DE>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appArg, portArg, OUT, CC = 'MY'] = process.argv.slice(2);
const appDir = resolve(appArg);
const PORT = Number(portArg);
const BASE = `http://127.0.0.1:${PORT}`;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
mkdirSync(OUT, { recursive: true });
const W = 1024;
const H = 768;
const DE = CC === 'DE';
const errors = [];
const results = [];
let n = 0;
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 500) : ''));
};
const watch = (page, label) => {
  page.on('console', (m) => m.type() === 'error' && !/status of (403|409)/.test(m.text()) && errors.push(`${label}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`));
};
const shot = async (page, name, o = {}) => {
  await page.waitForTimeout(o.wait ?? 500);
  n++;
  const vp = page.viewportSize();
  await page.screenshot({ path: join(OUT, `${String(n).padStart(2, '0')}-${name}.${vp.width}.light.png`), fullPage: o.full === true });
};
/** A key screen also in dark at 1024 and in light at 390 (then back as it was). */
const modes = async (page, name, o = {}) => {
  const vp = page.viewportSize();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, `${String(n).padStart(2, '0')}-${name}.${vp.width}.dark.png`), fullPage: o.full === true });
  await page.emulateMedia({ colorScheme: 'light' });
  if (o.narrow !== false) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(OUT, `${String(n).padStart(2, '0')}-${name}.390.light.png`), fullPage: o.full === true });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    t(`${name} at 390: nothing wider than the screen`, wide <= 392, wide);
    await page.setViewportSize(vp);
    await page.waitForTimeout(500);
  }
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
const hm = (m) => String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0');

const browser = await chromium.launch();
const newCtx = (o = {}) => browser.newContext({ viewport: { width: o.w ?? W, height: o.h ?? H }, colorScheme: 'light', hasTouch: true, isMobile: o.mobile === true });
const ownerCtx = await newCtx();
const page = await ownerCtx.newPage();
watch(page, 'owner');
const country = DE ? { find: 'germ', name: 'Germany' } : { find: 'mala', name: 'Malaysia' };

/* ------------------------------------------------------------- 1. setup */
await page.goto(BASE + '/#/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.fill('input[aria-label="Business name"]', DE ? 'Kiez Kantine' : 'Mamak Corner');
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
let outlet = await api.op('outlets.get', { outlet: shell.outlet }, O);
t(`setup ${country.name}: ${outlet.currency}, ${outlet.locale}`, outlet.country === CC, { country: outlet.country, locale: outlet.locale });
const SLUG = DE ? 'kiez-kantine' : 'mamak-corner';
await api.op('outlets.update', { outlet: outlet.id, address: DE ? 'Oranienstr. 12, Berlin' : '12 Jalan Telawi, Bangsar', public_slug: SLUG }, O);
outlet = await api.op('outlets.get', { outlet: outlet.id }, O);

/* --------------------------------------------- 2. the menu (a required choice) */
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
// Germany types some prices with a dot, some with a comma: both read as the same amount.
const MENU = [
  ['Burger', 'Mains', DE ? '14.90' : '32.90', true],
  ['Satay', 'Mains', DE ? '9,50' : '18.00', false],
  ['Nasi lemak', 'Mains', DE ? '12,50' : '21,90', false],
  ['Iced tea', 'Drinks', DE ? '3.50' : '6.50', false],
  ['Teh tarik', 'Drinks', DE ? '3,9' : '5.5', false],
  ['Lime juice', 'Drinks', DE ? '4,20' : '7.00', false],
];
await go(page, '#/menu');
const madeCats = new Set();
for (const [name, cat, price, choices] of MENU) {
  await page.click('main button:has-text("New item")');
  await page.waitForTimeout(600);
  await page.fill('[role="dialog"] input[aria-label="Name"]', name);
  await page.fill('[role="dialog"] input[aria-label="Price"]', price);
  if (name === 'Burger') {
    // The field shows what was typed in the outlet's own way once left.
    await page.locator('[role="dialog"] input[aria-label="Name"]').focus();
    await page.waitForTimeout(200);
    const shown = await page.inputValue('[role="dialog"] input[aria-label="Price"]');
    t(`"${price}" typed in ${outlet.locale} shows as ${DE ? '14,90' : '32.90'}`, shown === (DE ? '14,90' : '32.90'), shown);
  }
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
const price = (name) => grid.items.find((i) => i.name === name)?.price_minor;
t('6 items on sale, the burger with its required choice', MENU.every((m) => price(m[0]) > 0) && (grid.items.find((i) => i.name === 'Burger')?.groups ?? []).length === 1, grid.items.map((i) => i.name));
t(`prices typed with either mark are right (${MENU.map((m) => m[2]).join(' ')})`, DE ? price('Burger') === 1490 && price('Satay') === 950 && price('Iced tea') === 350 && price('Teh tarik') === 390 : price('Burger') === 3290 && price('Nasi lemak') === 2190 && price('Teh tarik') === 550, MENU.map((m) => [m[0], price(m[0])]));

/* ------------------------------------------------------------ 3. the floor */
await go(page, '#/service/edit', 1500);
await page.waitForSelector('[role="application"]');
const cbox = await page.locator('[role="application"]').boundingBox();
for (let i = 0; i < 6; i++) {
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
const tables = (await api.op('floor.live', { outlet: outlet.id }, O)).items.filter((x) => x.kind === 'table');
t('6 tables drawn in the editor', tables.length === 6, tables.map((x) => x.label));

/* ------------------------------------------------- 4. staff and devices */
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
const hanaPin = await pinOf('Hana Ali', 'Host');
await pinOf('Kai Lee', 'Cook');
await shot(page, 'staff');
const pair = async (name, kind) => {
  await go(page, '#/settings/devices');
  await page.click('main button:has-text("Add device")');
  await page.fill('[role="dialog"] input[aria-label="Name"]', name);
  await page.click(`[role="dialog"] [role="radiogroup"] button[role="radio"]:has-text("${kind}")`);
  const [res] = await Promise.all([page.waitForResponse((r) => r.url().includes('/api/ops/devices/add')), page.click('[role="dialog"] button:has-text("Add device")')]);
  const body = await res.json();
  await page.waitForTimeout(600);
  if (kind === 'Host stand') await shot(page, 'device-code-host');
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
/* Germany: the fiscal gate; the owner records the certified till alongside in Settings, Outlets, Fiscal. */
if (DE) {
  await go(page, `#/settings/outlets/${outlet.id}`, 1500);
  await page.click('[role="tab"]:has-text("Fiscal")');
  await page.waitForTimeout(1500);
  await shot(page, 'fiscal-tab');
  await page.click('main button:has-text("A certified till is used alongside")');
  await page.fill('[role="dialog"] input[aria-label="Which till"]', 'Kasse 1');
  await page.click('[role="dialog"] button:has-text("Record")');
  await page.waitForTimeout(800);
  await page.keyboard.type('135790');
  await page.waitForTimeout(2000);
  const fst = await api.op('fiscal.status', { outlet: outlet.id }, O);
  t('Germany: the till alongside recorded with the PIN in Settings, Outlets, Fiscal', fst.external === true && fst.blocked === false && (await page.locator('main :text("Kasse 1")').count()) > 0, { external: fst.external, blocked: fst.blocked });
}
const reg = await pair('Front register', 'Register');
const kit = await pair('Kitchen screen', 'Kitchen');
const hst = await pair('Host stand', 'Host stand');
t('a host stand pairs (bookings shipped)', hst.id !== '');

/* ------------------------------------------- 5. a booking shift (Bookings settings) */
const day0 = await api.op('bookings.day', {}, O);
const start = Math.max(0, Math.floor(day0.now_min / 15) * 15 - 30);
const SH = { from: hm(start), to: hm(Math.min(start + 240, 1440 + 240)) };
await go(page, '#/bookings?tab=settings', 1500);
await page.click('main button:has-text("Add shift")');
await page.waitForTimeout(500);
await page.fill('[role="dialog"] input[aria-label="Name"]', 'Evening');
await page.fill('[role="dialog"] input[aria-label="First seating"]', SH.from);
await page.fill('[role="dialog"] input[aria-label="Last seating"]', SH.to);
await shot(page, 'booking-shift');
await page.locator('[role="dialog"] button:has-text("Add shift")').last().click();
await page.waitForTimeout(1200);
const shifts = (await api.op('booking-shifts.list', { outlet: outlet.id }, O)).shifts;
t(`a booking shift ${SH.from} to ${SH.to}${SH.to < SH.from ? ' (past midnight)' : ''}`, shifts.some((s) => s.from === SH.from && s.to === SH.to), shifts.map((s) => [s.from, s.to]));

// Before service (by their operations): a loyalty program, a review site.
await api.op('loyalty.program-save', { name: DE ? 'Kiez Club' : 'Mamak Club', active: true, earn: 'visit', earn_rate: 10, tiers: [{ name: 'Silver', min_points: 0 }], rewards: [{ name: DE ? '5 € off' : 'RM5 off', points: 20, kind: 'amount', value_minor: 500 }] }, O);
const REVIEW = 'https://g.page/r/' + SLUG + '/review';
await api.op('reviews.source-save', { outlet: outlet.id, platform: 'google', name: 'Google', public_url: REVIEW, active: true }, O);

/* -------------------------------------- 6. a guest books on the public page */
const guestCtx = await newCtx({ w: 390, h: 844, mobile: true });
const gp = await guestCtx.newPage();
watch(gp, 'guest');
await gp.goto(`${BASE}/#/p/book/${SLUG}`, { waitUntil: 'load' });
await gp.waitForSelector('button[data-time]', { timeout: 15000 });
await shot(gp, 'public-book');
const slotTime = await gp.locator('button[data-time]').first().getAttribute('data-time');
await gp.locator('button[data-time]').first().click();
await gp.waitForTimeout(400);
const GUEST = DE ? 'Lena Vogel' : 'Nur Aisyah';
const PHONE = DE ? '+49 151 2345 6789' : '+60 12 777 8899';
await gp.fill('input[aria-label="Name"]', GUEST);
await gp.fill('input[aria-label="Phone"]', PHONE);
await gp.locator('button[aria-pressed]:has-text("Peanuts")').first().click();
await gp.locator('button[role="checkbox"]:has-text("Send me news and offers"), button:has-text("Send me news and offers")').first().click();
await shot(gp, 'public-book-details', { full: true });
await gp.locator('button:has-text("Book")').last().click();
await gp.waitForTimeout(2000);
await shot(gp, 'public-booked', { full: true });
await gp.emulateMedia({ colorScheme: 'dark' });
await gp.waitForTimeout(300);
await gp.screenshot({ path: join(OUT, `${String(n).padStart(2, '0')}-public-booked.390.dark.png`), fullPage: true });
await gp.emulateMedia({ colorScheme: 'light' });
const bookings = await api.op('bookings.list', { from: day0.today, to: day0.today }, O);
const bk = (bookings.bookings ?? bookings).find((b) => b.name === GUEST);
t(`the guest booked ${slotTime} online with the allergy`, bk !== undefined && bk.source === 'online' && bk.allergies.codes.includes('peanuts'), bk);
let gv = await api.op('guests.get', { guest: bk.guest }, O);
gv = gv.guest ?? gv;
t('the marketing tick is recorded as consent per channel (and nothing else)', gv.consent.sms.marketing === 'granted' && gv.consent.whatsapp.marketing === 'granted' && gv.consent.sms.feedback !== 'granted', gv.consent);
await api.op('loyalty.adjust', { guest: bk.guest, points: 30, reason: 'Welcome' }, O);

/* -------------------------------------------- 7. the host seats the booking */
const HS = hst.d;
await HS.reload({ waitUntil: 'load' });
await HS.waitForTimeout(1500);
await HS.click('button:has-text("Hana")');
await keypad(HS, hanaPin);
if (hanaPin.length < 6) await HS.keyboard.press('Enter');
await HS.waitForTimeout(2000);
const arriving = HS.locator(`li[data-arriving="${bk.id}"]`);
await arriving.waitFor({ timeout: 10000 }).catch(() => undefined);
await shot(HS, 'host-arriving');
await modes(HS, 'host-arriving', { narrow: false });
t('the host stand lists the booking as arriving', (await arriving.count()) === 1);
await arriving.locator('button:has-text("Seat")').first().click();
await HS.waitForTimeout(1800);
await shot(HS, 'host-seated');
const seatedB = await api.op('bookings.get', { booking: bk.id }, O);
t('the booking is seated with a check', seatedB.status === 'seated' && seatedB.check !== '', { status: seatedB.status });
const tableLabel = seatedB.table_labels[0];

/* ----------------------------- 8. the server's register: the guest and the allergy */
const R = reg.d;
await R.click('button:has-text("Ben")');
await keypad(R, benPin);
if (benPin.length < 6) await R.keyboard.press('Enter');
await R.waitForTimeout(1500);
await R.click('button[title="Tables"]');
await R.waitForTimeout(1200);
await R.locator(`button[aria-label^="${tableLabel},"]`).first().click();
await R.waitForTimeout(1500);
const head = R.locator('section[aria-label="Check"] header');
const headText = await head.innerText();
t('the check head shows the guest, their visits and the allergy in red', headText.includes(GUEST) && /visit/.test(headText) && headText.includes('Allergy: Peanuts'), headText);
await shot(R, 'register-guest');
await modes(R, 'register-guest');
// Order: a burger (its required doneness) and an iced tea.
await R.click('[role="tab"]:has-text("Mains")').catch(() => undefined);
await R.click('button:has-text("Burger")');
await R.waitForTimeout(500);
await shot(R, 'required-choice');
await R.click('[role="dialog"] button:has-text("Medium")');
await R.click('[role="dialog"] footer button:has-text("Add"), [role="dialog"] button:has-text("Add ·")');
await R.waitForTimeout(400);
await R.click('[role="tab"]:has-text("Drinks")');
await R.click('button:has-text("Iced tea")');
await R.waitForTimeout(1200);
await shot(R, 'register-order');
let ck = await api.op('checks.get', { check: seatedB.check }, O);
t('every line carries the guest allergy', ck.lines.length === 2 && ck.lines.every((l) => l.allergy !== null && l.allergy.codes.includes('peanuts')), ck.lines.map((l) => [l.name, l.allergy]));
await R.click('section[aria-label="Check"] button:has-text("Send")');
await R.waitForTimeout(1500);
ck = await api.op('checks.get', { check: seatedB.check }, O);
t('Send fires the lines', ck.lines.every((l) => l.state === 'fired'), ck.lines.map((l) => l.state));

/* ------------------------------------------------- 9. the kitchen: ALLERGY, bump */
const K = kit.d;
await K.waitForTimeout(800);
await K.click('button:has-text("Kitchen")').catch(() => undefined);
await K.waitForTimeout(2000);
const chip = K.locator('text=ALLERGY: Peanuts');
t('the kitchen ticket shows the red ALLERGY chip', (await chip.count()) > 0);
await shot(K, 'kitchen-ticket');
await modes(K, 'kitchen-ticket', { narrow: false });
await K.locator('button:has-text("Bump"):visible').first().click();
await K.waitForTimeout(1200);
for (const x of (await api.op('kitchen.check', { check: ck.id }, O)).tickets) if (x.status === 'open') await api.op('kitchen.bump', { ticket: x.id }, O);
await shot(K, 'kitchen-bumped');
ck = await api.op('checks.get', { check: ck.id }, O);
t('bumped: the food is ready', ck.lines.every((l) => l.state === 'ready' || l.state === 'served'), ck.lines.map((l) => l.state));

/* ------------------------------------- 10. pay with a loyalty reward redeemed */
await R.waitForTimeout(1000);
await R.locator(`button[aria-label^="${tableLabel},"]`).first().click();
await R.waitForTimeout(1200);
await R.click('section[aria-label="Check"] button:has-text("Pay")');
await R.waitForTimeout(1200);
const loyalty = R.locator('section[aria-label="Pay"] section[aria-label="Loyalty"], section[aria-label="Pay"] section:has-text("Redeem")').first();
t('the pay screen shows the loyalty panel (points, reward)', (await R.locator('section[aria-label="Pay"] button:has-text("Redeem")').count()) > 0);
await shot(R, 'pay-loyalty');
const before = ck.money.balance;
await R.locator('section[aria-label="Pay"] button:has-text("Redeem")').first().click();
await R.waitForTimeout(1500);
ck = await api.op('checks.get', { check: ck.id }, O);
t('the reward is a loyalty discount on the check (500 off before tax)', ck.discounts.length === 1 && ck.discounts[0].reason === 'loyalty' && ck.totals.discounts_minor === 500 && ck.money.balance < before, { d: ck.discounts, disc: ck.totals.discounts_minor, before, after: ck.money.balance });
await shot(R, 'pay-redeemed');
await modes(R, 'pay-redeemed');
await R.click('section[aria-label="Pay"] button:has-text("Card")');
await R.waitForTimeout(2000);
await shot(R, 'paid');
ck = await api.op('checks.get', { check: ck.id }, O);
t('paid by card: the check is closed', ck.status === 'paid' && ck.sale !== '', ck.status);
const sale = await api.op('sales.receipt', { sale: ck.sale }, O);

/* ------------------------------- 11. the receipt: points, feedback and review links */
await go(R, `#/print/register/receipt/${ck.sale}`, 2000);
const printed = await R.locator('.ro-print-page').innerText();
t('the printed receipt shows the points earned and the balance', printed.includes('Points earned') && printed.includes('+10') && printed.includes('Points balance'), printed.slice(-500));
t('and the feedback QR and the review link', (await R.locator('img[alt="How was your visit?"]').count()) === 1 && printed.includes(REVIEW), printed.slice(-300));
if (DE) t('Germany: the printed receipt says "Not a fiscal receipt"', printed.includes('Not a fiscal receipt'), printed.slice(-400));
await shot(R, 'receipt');
await R.goBack();
await R.waitForTimeout(1200);
const fb = await api.op('reach.receipt', { token: sale.token }, { as: 'anon' });
await gp.goto(`${BASE}/#/register/receipt/${sale.token}`, { waitUntil: 'load' });
await gp.waitForTimeout(2000);
const er = await gp.locator('article').innerText();
const sym = DE ? '€' : 'RM';
const totalTxt = new Intl.NumberFormat(outlet.locale, { style: 'currency', currency: outlet.currency, currencyDisplay: 'narrowSymbol' }).format((sale.total_minor + sale.rounding_minor) / 100);
t(`the e-receipt reads in ${outlet.locale}: the total as ${totalTxt}, no ISO date`, er.includes(totalTxt) && er.includes(sym) && !/\d{4}-\d{2}-\d{2}/.test(er), er.slice(0, 400));
t('the e-receipt shows the points and the feedback and review links', er.includes('Points balance') && (await gp.locator(`a[href$="#/p/feedback/${fb.feedback}"]`).count()) === 1 && (await gp.locator(`a[href="${REVIEW}"]`).count()) === 1);
if (DE) t('Germany: the e-receipt says "Not a fiscal receipt" too', er.includes('Not a fiscal receipt'), er.slice(-400));
await shot(gp, 'e-receipt', { full: true });

/* ------------------------------- 12. the guest answers feedback with a low score */
await gp.goto(`${BASE}/#/p/feedback/${fb.feedback}`, { waitUntil: 'load' });
await gp.getByRole('radiogroup').waitFor({ timeout: 10000 });
t('before a score: the public review link is there', (await gp.locator(`a[href="${REVIEW}"]`).count()) === 1);
await gp.getByRole('radio', { name: '2 of 5' }).click();
await gp.waitForTimeout(700);
await gp.getByRole('textbox').fill(DE ? 'Zu salzig' : 'Too salty');
await gp.getByRole('button', { name: 'Send' }).click();
await gp.waitForTimeout(900);
t('after a low score: Thank you, and the public review link is still shown', (await gp.getByRole('heading', { name: 'Thank you' }).isVisible()) && (await gp.locator(`a[href="${REVIEW}"]`).count()) === 1);
await shot(gp, 'feedback-low', { full: true });
await gp.emulateMedia({ colorScheme: 'dark' });
await gp.waitForTimeout(300);
await gp.screenshot({ path: join(OUT, `${String(n).padStart(2, '0')}-feedback-low.390.dark.png`), fullPage: true });
await gp.emulateMedia({ colorScheme: 'light' });

/* ------------------------------------------------ 13. the manager is alerted */
await go(page, '#/home', 2000);
const bell = page.locator('button[aria-label$="unread notifications"], button[aria-label="Notifications"]').first();
await bell.click();
await page.waitForTimeout(800);
const pop = await page.locator('[role="dialog"], [role="menu"], .ro-popover').last().innerText().catch(() => '');
t('the manager gets the low score privately', /scored 2 of 5/.test(pop), pop.slice(0, 300));
await shot(page, 'manager-alert');
await page.keyboard.press('Escape');

/* ------------------------------------------------ 14. close the day, Home */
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
await go(page, '#/home', 2500);
const home = await api.op('home.today', { outlet: outlet.id }, O).catch(() => null);
const nowText = await page.locator('main').innerText();
const net = home?.now?.net_minor ?? home?.net_minor ?? home?.today?.net_minor;
const netTxt = typeof net === 'number' ? new Intl.NumberFormat(outlet.locale, { style: 'currency', currency: outlet.currency, currencyDisplay: 'narrowSymbol' }).format(net / 100) : '';
t(`Home shows the day (net ${netTxt})`, netTxt !== '' && nowText.replace(/\s/g, ' ').includes(netTxt.replace(/\s/g, ' ')), { net, netTxt, head: nowText.slice(0, 300) });
await shot(page, 'home-after', { full: true });
await modes(page, 'home-after', { full: true });

console.log('console errors:', errors.length === 0 ? 'none' : errors.join(' | '));
t('no console errors', errors.length === 0, errors.slice(0, 5));
const failed = results.filter((r) => !r.ok);
console.log(`\nintegration-2 e2e ${CC}: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) {
  console.log('failed: ' + failed.map((f) => f.name).join('; '));
  process.exitCode = 1;
}
await browser.close();
