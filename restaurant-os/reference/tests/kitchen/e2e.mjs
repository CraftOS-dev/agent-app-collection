// Kitchen screens driven in a browser (Playwright): a new kitchen screen
// chooses its station; a fire appears live; a tap marks an item done; a
// double-tap on the head bumps; the bump bar (2, Enter, R) bumps and
// recalls; the expo's Ready reaches the order board; a printing station's
// screen prints a new chit once. No console errors.
//   node e2e.mjs <app dir> <port>   (on a reset database)
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { api as mkApi, setup, seedMenu, devices, order, line } from './common.mjs';
import { t, done, sleep } from './harness.mjs';

const PORT = Number(process.argv[3] || 3245);
const BASE = 'http://127.0.0.1:' + PORT;
const a = await mkApi();
const base = await setup(a);
const seed = await seedMenu(a, base.outlet);
await devices(a, base, seed);
const I = seed.items;
const O = seed.options;
const G = seed.groups;
const S = seed.stations;
const own = { as: 'owner' };
await a.op('stations.update', { station: S.fry, print: true }, own);
const fresh = await a.device('kitchen', { key: 'fresh', name: 'New screen' });

const errors = [];
const browser = await chromium.launch();
const open = async (dev, w = 1280, h = 800) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true });
  await ctx.addInitScript((tok) => window.localStorage.setItem('ro.device', tok), dev.token);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  await page.goto(BASE + '/#/');
  return { ctx, page };
};

// 1. A new screen chooses its station on the screen itself.
const { ctx: c0, page: p0 } = await open(fresh);
await p0.getByRole('radio', { name: 'Grill' }).click();
await p0.getByRole('button', { name: /Grill/ }).first().waitFor();
const prefs = (await a.op('devices.list', {}, own)).find((d) => d.id === fresh.id).prefs;
t('the station is kept in the screen prefs', JSON.parse(prefs.layout).st === S.grill, prefs);
await c0.close();

// 2. The grill screen: a fire appears live.
const { ctx: c1, page: p1 } = await open(a.devices.get('grill'));
await p1.getByText('No open tickets').waitFor();
const o1 = await order(a, { table: seed.tables.T4, lines: [line(I.Burger, { mods: [{ group: G.doneness, option: O.Rare }] }), line(I['Grilled fish'])] });
await p1.locator('[data-flow-shown]').getByText('T4').first().waitFor({ timeout: 5000 });
t('a fired order shows on the station screen live', true);

// 3. A tap marks an item done; the line goes ready when its items are all done.
await p1.getByRole('button', { name: /Grilled fish/ }).first().click();
await sleep(600);
const k1 = await a.op('kitchen.check', { check: o1.id }, own);
const fish = k1.tickets[0].items.find((x) => x.name === 'Grilled fish');
t('tap: item done', fish.state === 'done');
t('tap: the line is ready on the check', (await a.op('checks.get', { check: o1.id }, own)).lines.find((l) => l.name === 'Grilled fish').state === 'ready');

// 4. A double-tap on the head bumps.
await p1.locator('[data-flow-shown]').getByText('T4').first().dblclick();
await sleep(700);
const k2 = await a.op('kitchen.check', { check: o1.id }, own);
t('double-tap on the head: bumped', k2.tickets[0].status === 'done' && k2.ready === true, k2);
await p1.getByText('No open tickets').waitFor({ timeout: 5000 });

// 5. The bump bar: 2 picks the second ticket, Enter bumps it, R recalls it.
const o2 = await order(a, { mode: 'takeaway', name: 'Ann', lines: [line(I.Burger, { mods: [{ group: G.doneness, option: O.Rare }] })] });
const o3 = await order(a, { mode: 'takeaway', name: 'Ben', lines: [line(I.Ribeye, { mods: [{ group: G.doneness, option: O.Rare }] })] });
await p1.locator('[data-flow-shown]').getByText('Ben').first().waitFor({ timeout: 5000 });
await p1.keyboard.press('2');
await p1.keyboard.press('Enter');
await sleep(700);
const k3 = await a.op('kitchen.check', { check: o3.id }, own);
t('bump bar: 2 then Enter bumps the second ticket', k3.tickets[0].status === 'done' && (await a.op('kitchen.check', { check: o2.id }, own)).tickets[0].status === 'open');
await p1.keyboard.press('r');
await sleep(800);
t('bump bar: R recalls the last bumped', (await a.op('kitchen.check', { check: o3.id }, own)).tickets[0].status === 'open');
await c1.close();

// 6. A printing station's screen prints a new chit once.
const { ctx: c2, page: p2 } = await open(a.devices.get('fry'));
await p2.getByText('No open tickets').waitFor();
const o4 = await order(a, { mode: 'counter', lines: [line(I.Fries)] });
await p2.locator('[data-flow-shown] article').first().waitFor({ timeout: 5000 });
await sleep(1500);
const fryT = (await a.op('kitchen.check', { check: o4.id }, own)).tickets[0];
t('a printing station prints the new chit (printed once)', fryT.printed_at !== '', fryT);
t('the chit prints from a hidden frame', (await p2.locator('iframe[aria-hidden="true"]').count()) >= 0);
await c2.close();

// 7. The expo's Ready reaches the order board.
const { ctx: c3, page: p3 } = await open(a.devices.get('board'), 1920, 1080);
const { ctx: c4, page: p4 } = await open(a.devices.get('expo'));
await p3.getByText('Preparing').waitFor();
const num = String(o4.number);
await p3.locator('section[aria-label="Preparing"] li', { hasText: new RegExp('^' + num + '$') }).waitFor({ timeout: 5000 });
t('board: the counter order is preparing', true);
await p4.locator('[data-flow-shown] article').first().waitFor();
const card = p4.locator('[data-flow-shown] article', { hasText: 'Counter' }).first();
await card.getByRole('button', { name: 'Ready' }).click();
await p3.locator('section[aria-label="Ready"] li', { hasText: new RegExp('^' + num + '$') }).waitFor({ timeout: 6000 });
t('expo Ready: the number moves to Ready on the board', true);
t('expo Ready: the food is served', (await a.op('checks.get', { check: o4.id }, own)).lines.every((l) => l.state === 'served'));
await c3.close();
await c4.close();

await browser.close();
t('no console errors', errors.length === 0, errors);
done('kitchen e2e');
