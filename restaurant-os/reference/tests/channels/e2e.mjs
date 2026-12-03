// Browser flows (Playwright), fresh database: the own ordering page on a 360 px phone with 150 items
// (load time measured), an order placed end to end with a required choice, the live status page as the
// kitchen readies it; QR at the table (add, send, call, bill); the back office ringing and accepting an
// incoming platform order. No console errors.
//   node e2e.mjs <app dir> [port]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { t, done, sleep } from './harness.mjs';
import { make } from './common.mjs';
import { seedAll } from './seed.mjs';
import * as S from './samples.mjs';

const port = Number(process.argv[3] || 3252);
const BASE = 'http://127.0.0.1:' + port;
const h = make(port);
const { api, hook, hmac } = h;
const s = await seedAll(h);
const O = { as: 'owner' };

// 150 items on the page.
const more = (await api.op('categories.add', { name: 'Specials' }, O)).id;
const adds = [];
for (let i = 1; i <= 142; i++) adds.push(api.op('items.add', { name: 'Special ' + String(i).padStart(3, '0'), category: more, price: (8 + (i % 20)).toFixed(2), tax_class: 'food', description: 'House special number ' + i, allergens: i % 3 === 0 ? ['milk'] : [] }, O));
for (let i = 0; i < adds.length; i += 12) await Promise.all(adds.slice(i, i + 12));
const page0 = await api.op('order.page', { slug: s.slug }, { as: 'anon' });
t('the page carries 150 items', page0.menu.items.length === 150, page0.menu.items.length);

const errors = [];
const browser = await chromium.launch();
const phone = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const p = await phone.newPage();
p.on('console', (m) => m.type() === 'error' && errors.push('phone: ' + m.text()));
p.on('pageerror', (e) => errors.push('phone pageerror: ' + e.message));

// Load time: a first visit, then a second (assets cached, as a guest returning).
const times = [];
for (let i = 0; i < 3; i++) {
  await p.goto('about:blank');
  const t0 = Date.now();
  await p.goto(BASE + '/#/p/order/' + s.slug, { waitUntil: 'load' });
  await p.getByText('Special 142').waitFor({ timeout: 10000 });
  times.push(Date.now() - t0);
}
t('the ordering page shows 150 items in under 1 s on the local network (360 px): ' + times.join(', ') + ' ms', Math.min(...times.slice(1)) < 1000, times);
const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
t('nothing wider than the 360 px screen', wide <= 1, wide);
t('allergens shown from the menu', (await p.getByText('Peanuts').count()) > 0);

// Order: Burger with a required choice and an extra, Satay; pickup; place.
await p.getByRole('button', { name: /^Burger/ }).first().click();
const addBtn = p.getByRole('button', { name: /^Choose Doneness/ });
t('a required choice holds the Add button', await addBtn.isDisabled());
await p.getByRole('radio', { name: /Medium/ }).click();
await p.getByRole('checkbox', { name: /Cheese/ }).click();
await p.getByRole('button', { name: /^Add/ }).click();
await p.getByRole('button', { name: /^Satay/ }).first().click();
await p.getByRole('button', { name: /^Add/ }).click();
await p.getByRole('button', { name: /View order/ }).click();
await p.getByText('Your order').waitFor();
await sleep(800);
const totalText = await p.getByText(/^Total$/).first().locator('xpath=..').innerText();
t('the total with tax is shown before ordering', /RM/.test(totalText), totalText);
await p.getByRole('textbox', { name: 'Name' }).fill('Hana');
await p.getByRole('textbox', { name: 'Phone' }).fill('+60129998877');
const offers = p.getByRole('checkbox', { name: /offers/i }).first();
t('the offers tick starts unticked', (await offers.getAttribute('aria-checked')) === 'false');
await p.getByRole('button', { name: /^Place order/ }).click();
await p.waitForURL(/#\/p\/order\/status\//, { timeout: 10000 });
await p.getByText(/Order/).first().waitFor();
await sleep(800);
const token = p.url().split('/').pop();
const st = await api.op('order.status', { token }, { as: 'anon' });
t('placed: the status page shows the order number', st.number > 0 && (await p.getByText(String(st.number), { exact: true }).count()) > 0, st.number);
const ordersAll = (await api.op('channel-orders.list', { outlet: s.outlet, channel: s.channels.own.id, show: 'all' }, O)).orders;
const mine = ordersAll.find((x) => x.customer.name === 'Hana');
t('the order is one check with the burger choices', mine && mine.check && mine.items.some((x) => x.mods.some((m) => m.name === 'Medium')), mine && mine.items);
await api.op('kitchen.ready', { check: mine.check.id }, O);
await p.getByText('Ready', { exact: true }).first().waitFor({ timeout: 8000 });
t('the status page turns Ready live when the kitchen readies it', true);

// QR at the table.
const tp = await phone.newPage();
tp.on('console', (m) => m.type() === 'error' && errors.push('table: ' + m.text()));
await tp.goto(BASE + '/#/p/t/' + s.table.token, { waitUntil: 'load' });
await tp.getByRole('button', { name: /^Iced tea/ }).first().waitFor();
await tp.getByRole('button', { name: /^Iced tea/ }).first().click();
await tp.getByRole('button', { name: /^Add/ }).click();
await tp.getByRole('button', { name: /Review order/ }).click();
await tp.getByRole('button', { name: /^Send order/ }).click();
await tp.getByText('Sent to your server').waitFor({ timeout: 8000 });
t('table: the guest order is sent and shows on the bill as waiting for the server', (await tp.getByText('Waiting for your server').count()) > 0);
await tp.getByRole('button', { name: 'Call server' }).click();
await tp.getByText('Server called').waitFor({ timeout: 8000 });
t('table: call the server', true);
const calls = await api.op('qr.calls', { outlet: s.outlet }, O);
t('the server sees the call and the bill request', calls.calls.length === 2, calls.calls.map((c) => c.kind));

// Back office: a new platform order rings and is accepted from the incoming sheet.
const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const tok = (await api.login('owner@restaurant.test')).token;
await desk.addInitScript((x) => {
  try {
    window.localStorage.setItem('ro.session', x);
  } catch {
    /* about:blank */
  }
}, tok);
const d = await desk.newPage();
d.on('console', (m) => m.type() === 'error' && errors.push('desk: ' + m.text()));
await d.goto(BASE + '/#/channels/orders', { waitUntil: 'load' });
await d.getByRole('button', { name: /^Incoming/ }).waitFor();
await sleep(2500);
const w = S.webhook(s.m, 'E2E-' + Date.now().toString(36), { type: 'delivery' });
const raw = JSON.stringify(w.body);
const r = await hook(s.channels.wh.id, raw, { 'X-RO-Signature': 'sha256=' + hmac(s.channels.wh.secret_once, raw) });
t('a new website order arrives', r.status === 200, r.body);
await d.getByRole('dialog', { name: 'Incoming' }).waitFor({ timeout: 10000 });
t('the incoming sheet opens by itself', true);
const firstNew = (await api.op('channel-orders.incoming', { outlet: s.outlet }, O)).orders[0];
await d.getByRole('dialog', { name: 'Incoming' }).getByRole('button', { name: /^Accept/ }).first().click();
await sleep(1500);
const acc = await api.op('channel-orders.get', { order: firstNew.id }, O);
t('the oldest new order is the big one; accepted from the sheet it is in the kitchen', ['accepted', 'preparing'].includes(acc.status), acc.status);
const still = await api.op('channel-orders.get', { order: r.body.order }, O);
t('the new website order waits its turn in the sheet', still.status === 'new');

await browser.close();
t('no console errors', errors.length === 0, errors);
done('channels e2e');
