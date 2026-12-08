// The live floor in a real browser, each action checked through the API:
// seat a walk-in, move from the rail, move and merge by dragging a table,
// transfer, print, dirty, clean, block, the sections switch, a change made
// on another device showing up, the host stand device (bookings' Host stand) and Home's floor.
//   node live.mjs <app dir> <port>   (on a freshly reset database)
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { t, done, sleep } from './harness.mjs';
import { seed } from './seed.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3259);
const BASE = `http://127.0.0.1:${port}`;
const { api, staff, token, outlet } = await seed(appDir, port);
const live = () => api.op('floor.live', {}, { as: 'owner' });
const tbl = async (label) => (await live()).items.find((x) => x.label === label);

const browser = await chromium.launch();
const errors = [];
const watch = (page, tag) => {
  page.on('console', (m) => m.type() === 'error' && errors.push(tag + ': ' + m.text()));
  page.on('pageerror', (e) => errors.push(tag + ': pageerror ' + e.message));
};
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
watch(page, 'owner');
await page.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), token);
await page.goto(`${BASE}/#/service`, { waitUntil: 'load' });
await page.waitForSelector('[data-table]');
await sleep(500);
const tile = (label) => page.locator(`button[aria-label^="${label},"]`);
const centre = async (label) => {
  const b = await tile(label).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

// Seat a walk-in: 3 guests, the best table is chosen, one tap to seat.
await page.getByRole('button', { name: 'Seat walk-in' }).click();
const dlg = page.getByRole('dialog', { name: 'Seat walk-in' });
await dlg.getByRole('button', { name: '1', exact: true }).click();
await sleep(500);
const seatBtn = dlg.getByRole('button', { name: /^Seat at / });
const seatText = await seatBtn.innerText();
const sug0 = await api.op('tables.suggest', { covers: 1 }, { as: 'owner' });
const mainArea = (await live()).areas[0].id;
const sug = { best: sug0.tables.find((x) => x.area === mainArea) ?? sug0.best };
t('the walk-in dialog picks the best table that fits (this area first)', seatText.trim() === 'Seat at ' + sug.best.label, { seatText, best: sug.best.label });
await seatBtn.click();
await sleep(1000);
let w = await tbl(sug.best.label);
const secOwner = (await live()).sections.find((s) => s.tables.includes(w.id));
t('seated: 1 cover on the table, owned by the section server', w.state === 'seated' && w.check.covers === 1 && (secOwner === undefined || w.check.staff === secOwner.staff), w);
t('the seated table is selected in the rail', (await page.locator('aside h2').innerText()) === sug.best.label);

// Move from the rail: T8 to T9.
await tile('T8').click();
await page.getByRole('button', { name: 'Move', exact: true }).click();
await sleep(200);
t('pick mode shows the banner', await page.getByText('Move check').isVisible());
await tile('T9').click();
await sleep(1000);
t('moved T8 to T9 through checks.move', (await tbl('T8')).state === 'free' && (await tbl('T9')).state === 'seated');

// Drag T9 onto free T10: it lifts, lands, the check moves.
let a = await centre('T9');
let b = await centre('T10');
await page.mouse.move(a.x, a.y);
await page.mouse.down();
for (let i = 1; i <= 15; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 15, a.y + ((b.y - a.y) * i) / 15);
await sleep(100);
const ghostVisible = await page.locator('div.fixed.z-\\[90\\]').count();
await page.mouse.up();
await sleep(1200);
t('dragging a table lifts a copy under the pointer', ghostVisible === 1);
t('drop on a free table moves the check', (await tbl('T9')).state === 'free' && (await tbl('T10')).state === 'seated');

// Drag T10 onto T6 (has a check): merge.
a = await centre('T10');
b = await centre('T6');
const t6covers = (await tbl('T6')).check.covers;
await page.mouse.move(a.x, a.y);
await page.mouse.down();
for (let i = 1; i <= 15; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 15, a.y + ((b.y - a.y) * i) / 15);
await page.mouse.up();
await sleep(500);
const ask = page.getByRole('dialog', { name: /^T6 has check/ });
t('drop on an occupied table asks merge or share', await ask.isVisible());
await ask.getByRole('button', { name: 'Merge checks' }).click();
await sleep(1200);
t('merged: T10 free, T6 has both parties', (await tbl('T10')).state === 'free' && (await tbl('T6')).check.covers === t6covers + 3);

// Transfer T6 to Ben (the merge left T6 selected).
t('after a merge the table that kept the check is selected', (await page.locator('aside h2').innerText()) === 'T6');
await page.getByRole('button', { name: 'Transfer', exact: true }).click();
await page.getByRole('dialog').getByRole('button', { name: /Ben/ }).click();
await sleep(1000);
t('transfer: T6 now with Ben', (await tbl('T6')).check.staff === staff.Ben.id);

// Print check: the table turns printed and the register's print page opens.
await page.getByRole('button', { name: 'Print check' }).click();
await sleep(1000);
t('print check marks it printed', (await tbl('T6')).state === 'printed' && page.url().includes('#/print/register/check/'));
await page.goto(`${BASE}/#/service`);
await page.waitForSelector('[data-table]');
await sleep(400);

// Dirty, clean, block.
await tile('T9').click();
await page.getByRole('button', { name: 'Mark dirty' }).click();
await sleep(900);
t('mark dirty', (await tbl('T9')).state === 'dirty');
await page.getByRole('button', { name: 'Mark clean' }).click();
await sleep(900);
t('mark clean', (await tbl('T9')).state === 'free');
await page.getByRole('button', { name: 'Block', exact: true }).click();
await page.getByRole('dialog').getByRole('textbox').fill('Wobbly leg');
await page.getByRole('dialog').getByRole('button', { name: 'Block' }).click();
await sleep(900);
w = await tbl('T9');
t('block with a reason', w.state === 'blocked' && w.status_note === 'Wobbly leg', w);
await page.getByRole('button', { name: 'Unblock' }).click();
await sleep(900);
t('unblock', (await tbl('T9')).state === 'free');

// The sections switch puts each section's server on the free tables too.
const badgesOff = await page.locator('span.ro-mono.rounded-full.text-white').count();
await page.getByRole('switch', { name: 'Sections' }).click();
await sleep(300);
const badgesOn = await page.locator('span.ro-mono.rounded-full.text-white').count();
t('sections switch: more owner badges', badgesOn > badgesOff, { badgesOff, badgesOn });

// A change made on another device shows up here on its own.
await api.op('checks.open', { table: (await tbl('T13')).id, covers: 2 }, { as: 'owner' });
await sleep(2500);
t('realtime: T13 seated elsewhere shows seated here', (await tile('T13').getAttribute('aria-label')).includes('Seated'));

// Home leads with the live floor (01 FLOOR): a tap selects the table in place, its facts and actions
// beside the floor; "Open the floor" goes to the Floor.
await page.goto(`${BASE}/#/home`);
await sleep(1500);
const stage = page.locator('[data-home-floor]');
t('Home leads with the live floor', await stage.isVisible());
await stage.locator('button[aria-label^="T2,"]').click();
await sleep(800);
t('a tap on Home selects the table in place', page.url().includes('#/home') && (await stage.locator('aside h2').innerText()) === 'T2');
await page.getByRole('button', { name: 'Open the floor' }).click();
await sleep(800);
t('and "Open the floor" goes to the Floor', page.url().includes('#/service'));

// The host stand: since phase 2 the host device is the bookings module's Host stand
// (timeline, the live floor with its table actions, arriving and the waitlist). A paired
// host device with Hana switched in seats a walk-in and cleans a table from its floor.
const made = await api.op('devices.add', { outlet, name: 'Host stand', kind: 'host' }, { as: 'owner' });
const paired = await api.op('devices.pair', { code: made.code }, { as: 'anon' });
const unlocked = await api.op('devices.unlock', { staff: staff.Hana.id, pin: '4325' }, { as: { device: paired.device_token } });
const hctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
const host = await hctx.newPage();
watch(host, 'host');
await host.addInitScript(([d, sess]) => {
  window.localStorage.setItem('ro.device', d);
  window.localStorage.setItem('ro.device.session', sess);
}, [paired.device_token, unlocked.session_token]);
await host.goto(`${BASE}/#/`, { waitUntil: 'load' });
await host.waitForSelector('[data-table]');
await sleep(500);
const walkIn = host.getByRole('button', { name: 'Walk-in', exact: true });
const hb = await walkIn.boundingBox();
t('host stand: Walk-in is touch sized (48 px)', hb !== null && hb.height >= 48, hb);
await walkIn.click();
const hd = host.getByRole('dialog', { name: 'Walk-in' });
await hd.getByRole('radio', { name: '2', exact: true }).click();
await sleep(700);
const hs = await hd.getByRole('button', { name: /^Seat at / }).innerText();
await hd.getByRole('button', { name: /^Seat at / }).click();
await sleep(1200);
const hlabel = hs.trim().replace('Seat at ', '');
t('host seats a walk-in of 2', (await tbl(hlabel)).state === 'seated' && (await tbl(hlabel)).check.covers === 2, hlabel);
await host.locator('button[aria-label^="T5,"]').first().click();
await sleep(300);
await host.getByRole('button', { name: 'Mark clean' }).click();
await sleep(900);
t('host marks T5 clean', (await tbl('T5')).state === 'free');
const errs = errors.filter((e) => !/status of 40[49]/.test(e) && !/Failed to load resource/.test(e));
t('no console errors', errs.length === 0, errs);
await browser.close();
done('live floor');
