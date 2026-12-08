// The register through its screens (Playwright) on a freshly reset scratch
// database: a counter sale tapped in and paid in cash with change; a table
// opened from the floor with guests, items on two seats, Send; a void of a
// sent item approved with a manager's PIN in the approval dialog; the
// customer display following the register.
//   node e2e.mjs <app dir> <port>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';
import { seedMenu } from './menuseed.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3244);
const BASE = 'http://127.0.0.1:' + port;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });

const s = await api.setup();
const outlet = s.outlet.id;
const seed = await seedMenu(api, outlet);
const roles = await api.op('roles.list', {}, { as: 'owner' });
const roleId = (code) => roles.filter((r) => r.code === code)[0].id;
const server = (await api.op('staff.add', { name: 'Sam Lee', display_name: 'Sam', role: roleId('server'), outlets: [outlet], pin: '2468' }, { as: 'owner' })).id;
await api.op('staff.add', { name: 'Mia Tan', display_name: 'Mia', role: roleId('manager'), outlets: [outlet], pin: '9753' }, { as: 'owner' });
const reg = await api.device('register', { name: 'Register 1' });
await api.unlock('register', server, '2468');
const disp = await api.device('display', { name: 'Display' });
await api.op('register.follow', { register: reg.id }, { as: 'device:display' });

const errors = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, hasTouch: true });
await ctx.addInitScript(([tok, ses]) => {
  window.localStorage.setItem('ro.device', tok);
  window.localStorage.setItem('ro.device.session', ses);
}, [reg.token, reg.session]);
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error' && !/status of (409|403)/.test(m.text())) errors.push(m.text());
});
const dctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await dctx.addInitScript((tok) => window.localStorage.setItem('ro.device', tok), disp.token);
const dpage = await dctx.newPage();
await dpage.goto(BASE + '/#/');

await page.goto(BASE + '/#/');
await page.getByRole('radio', { name: 'Counter' }).click();

// Open the drawer from the screen.
await page.getByRole('button', { name: 'Drawer' }).click();
await page.getByRole('textbox', { name: /RM 50\.00/ }).fill('2');
await page.getByRole('button', { name: 'Open drawer' }).click();
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
const cur = await api.op('shifts.current', {}, { as: 'device:register' });
t('drawer opened from the screen with a float of 100.00', cur.shift !== null && cur.shift.float_minor === 10000, cur.shift);

// A counter sale: tap two items, pay cash with change.
await page.getByRole('tab', { name: 'Mains' }).click();
await page.getByRole('button', { name: /Nasi lemak/ }).first().click();
await page.getByRole('button', { name: /Nasi lemak/ }).first().click();
await page.getByRole('tab', { name: 'Drinks' }).click();
await page.getByRole('button', { name: /Iced tea/ }).first().click();
await page.waitForTimeout(900);
const open1 = (await api.op('checks.list', {}, { as: 'device:register' })).checks;
const v1 = open1.length === 1 ? await api.op('checks.get', { check: open1[0].id }, { as: 'device:register' }) : null;
t('the taps became one check: two taps of one item are one line of 2', v1 !== null && v1.lines.length === 2 && v1.lines.some((l) => l.name === 'Nasi lemak' && l.qty === 2), v1 && v1.lines.map((l) => [l.name, l.qty]));
await dpage.waitForTimeout(1200);
const dtext = await dpage.textContent('body');
t('the customer display shows the order as it is rung', /Nasi lemak/.test(dtext) && /Iced tea/.test(dtext), dtext.slice(0, 200));
await page.getByRole('button', { name: 'Pay', exact: true }).click();
await page.getByRole('button', { name: /^RM 60\.00$/ }).click();
await page.waitForTimeout(900);
const body = await page.textContent('body');
t('paid: change due shown', /CHANGE DUE/.test(body), body.slice(0, 300));
const sales = (await api.op('sales.list', { outlet }, { as: 'owner' })).sales;
t('one sale written, paid in cash', sales.length === 1 && sales[0].tenders[0] === 'Cash', sales);
await dpage.waitForTimeout(1200);
t('the customer display thanks the guest with the change', /Thank you/.test(await dpage.textContent('body')));
await page.getByRole('button', { name: 'New order' }).click();

// Tables: open T2 from the floor with 3 guests, items on two seats, Send.
await page.getByRole('radio', { name: 'Tables' }).click();
await page.getByRole('button', { name: /^T2/ }).click();
await page.getByRole('button', { name: '3', exact: true }).first().click();
await page.waitForTimeout(600);
await page.getByRole('tab', { name: 'Starters' }).click();
await page.getByRole('button', { name: /Satay/ }).first().click();
await page.waitForTimeout(400);
await page.getByRole('button', { name: 'Next seat' }).click();
await page.getByRole('button', { name: /Tomato soup/ }).first().click();
await page.waitForTimeout(800);
let tc = (await api.op('checks.list', { table: seed.tables.T2 }, { as: 'device:register' })).checks[0];
let tv = await api.op('checks.get', { check: tc.id }, { as: 'device:register' });
t('table check with 3 guests and lines on seats 1 and 2', tv.covers === 3 && tv.lines.some((l) => l.seat === 1) && tv.lines.some((l) => l.seat === 2), tv.lines.map((l) => [l.name, l.seat]));
await page.getByRole('button', { name: 'Stay' }).click();
await page.waitForTimeout(700);
tv = await api.op('checks.get', { check: tc.id }, { as: 'device:register' });
t('Stay sent both lines and kept the check open', tv.lines.every((l) => l.state === 'fired'), tv.lines.map((l) => l.state));

// Void a sent item: the approval dialog takes Mia's PIN.
await page.getByRole('button', { name: /Satay/ }).first().click();
await page.getByRole('button', { name: 'Void', exact: true }).click();
await page.waitForTimeout(500);
const dlg = page.locator('[role=dialog]');
await dlg.getByText('Mia', { exact: true }).click();
await dlg.getByText('Kitchen error', { exact: true }).click();
for (const d of '9753') await page.keyboard.press(d);
await page.waitForTimeout(300);
const approve = page.getByRole('button', { name: 'Approve' });
if (await approve.isEnabled()) await approve.click().catch(() => undefined);
await page.waitForTimeout(1200);
tv = await api.op('checks.get', { check: tc.id }, { as: 'device:register' });
const satay = tv.lines.filter((l) => l.name === 'Satay')[0];
t('the void went through with the manager PIN; approver and reason kept', satay.state === 'void' && satay.approver === 'Mia', satay);

await browser.close();
t('no console errors', errors.length === 0, errors);
done('register e2e');
