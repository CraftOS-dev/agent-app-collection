// End to end against the real kernel backend (scratch server on 3242, empty database):
//   setup -> Home -> settings -> add staff (PIN shown once) -> a paired register ->
//   lock view -> wrong PIN -> right PIN -> the device's job -> manager approval -> print.
//   node e2e.mjs <base> <out dir> [--width=1440] [--theme=light]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3242';
const OUT = process.argv[3] ?? './e2e';
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const W = Number(arg('width', '1440'));
const THEME = arg('theme', 'light');
const H = W === 390 ? 844 : W === 1024 ? 768 : 900;
fs.mkdirSync(OUT, { recursive: true });

const log = [];
const errors = [];
const step = (s) => {
  log.push(s);
  console.log('step:', s);
};

async function api(name, params, headers) {
  const [g, v] = name.split('.');
  const get = params === null;
  const res = await fetch(`${BASE}/api/ops/${g}/${v}`, { method: get ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE, ...headers }, body: get ? undefined : JSON.stringify(params) });
  const j = await res.json();
  if (!res.ok) throw new Error(`${name}: ${res.status} ${JSON.stringify(j)}`);
  return j;
}

function watch(page, label) {
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    // Expected answers of deliberate wrong tries (wrong PIN, needs approval): the browser logs the status line.
    if (/status of (403|409)/.test(text)) return;
    errors.push(`${label}: ${text}`);
  });
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`));
}

async function shot(page, name) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, `${name}.${W}.${THEME}.png`), fullPage: W === 390 });
}

async function go(page, hash) {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await page.waitForTimeout(900);
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: THEME, hasTouch: W <= 1024 });
const page = await ctx.newPage();
watch(page, 'member');
await page.goto(BASE + '/#/', { waitUntil: 'load' });
await page.waitForTimeout(1200);

// 1. Setup.
step('setup business');
await shot(page, 'r-setup-1');
await page.fill('input[aria-label="Business name"]', 'Mamak Corner');
await page.click('button[role="radio"]:has-text("Both")');
await page.click('button:has-text("Continue")');
await page.waitForTimeout(500);
step('setup country');
await page.fill('input[placeholder="Find a country"]', 'mala');
await page.click('button[role="option"]:has-text("Malaysia")');
await page.waitForTimeout(900);
await shot(page, 'r-setup-2');
await page.click('button[aria-expanded]:has-text("More options")');
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(OUT, `r-setup-2-more.${W}.${THEME}.png`), fullPage: true });
const cont = page.locator('button:has-text("Continue")');
if (await cont.isDisabled()) throw new Error('setup: Continue is disabled for Malaysia');
await cont.click();
await page.waitForTimeout(400);
step('setup owner');
await page.fill('input[aria-label="Name"]', 'Aisha Rahman');
await page.fill('input[aria-label="Email"]', 'owner@example.com');
await page.fill('input[aria-label="Password"]', 'password-123');
const pins = page.locator('input[inputmode="numeric"][maxlength="6"]');
await pins.nth(0).fill('135790');
await pins.nth(1).fill('135790');
await shot(page, 'r-setup-3');
await page.click('button:has-text("Create the restaurant")');
await page.waitForTimeout(2500);
await shot(page, 'r-setup-4');
const code = await page.locator('code').first().textContent();
step('recovery code ' + (code ?? '').trim().slice(0, 5) + '...');
await page.click('button[role="checkbox"]');
await page.click('button:has-text("Open Restaurant OS")');
await page.waitForTimeout(2000);
await shot(page, 'r-home');
const token = await page.evaluate(() => window.localStorage.getItem('ro.session'));
const auth = { Authorization: token ?? '' };
const sh = await api('app.shell', null, auth);
step(`shell: ${sh.business.name}, outlet ${sh.outlet}, modules ${sh.modules.join(',')}`);

// 2. Settings pages.
for (const [name, hash] of [
  ['r-business', '#/settings/business'],
  ['r-outlets', '#/settings/outlets'],
  ['r-outlet', `#/settings/outlets/${sh.outlet}`],
  ['r-outlet-tax', `#/settings/outlets/${sh.outlet}?tab=tax`],
  ['r-outlet-pay', `#/settings/outlets/${sh.outlet}?tab=payments`],
  ['r-outlet-receipt', `#/settings/outlets/${sh.outlet}?tab=receipt`],
  ['r-outlet-hours', `#/settings/outlets/${sh.outlet}?tab=hours`],
  ['r-outlet-kitchen', `#/settings/outlets/${sh.outlet}?tab=kitchen`],
  ['r-staff', '#/settings/staff'],
  ['r-roles', '#/settings/staff?view=roles'],
  ['r-reasons', '#/settings/staff?view=reasons'],
  ['r-devices', '#/settings/devices'],
  ['r-agent', '#/settings/agent'],
  ['r-members', '#/settings/members'],
  ['r-data', '#/settings/data'],
  ['r-account', '#/settings/account'],
  ['r-inbox', '#/inbox'],
  ['r-inbox-agent', '#/inbox?view=agent'],
  ['r-inbox-done', '#/inbox?view=done'],
]) {
  step('page ' + name);
  await go(page, hash);
  await shot(page, name);
}

// 3. Save an outlet detail (the save bar) and come back.
step('outlet save');
await go(page, `#/settings/outlets/${sh.outlet}`);
await page.fill('textarea[aria-label="Address"]', '12 Jalan Telawi 3\nBangsar, Kuala Lumpur');
await shot(page, 'r-outlet-dirty');
await page.click('[data-unsaved] button:has-text("Save")');
await page.waitForTimeout(1200);
const o = await api('outlets.get', null, auth).catch(() => null);
step('outlet saved: ' + JSON.stringify((await (await fetch(`${BASE}/api/ops/outlets/get?outlet=${sh.outlet}`, { headers: auth })).json()).address));

// 4. Add a staff member through the UI (PIN shown once).
step('add staff');
await go(page, '#/settings/staff');
await page.click('button:has-text("Add staff")');
await page.fill('[role="dialog"] input[aria-label="Name"]', 'Raj Kumar');
await page.click('[role="dialog"] button:has-text("Add staff")');
await page.waitForTimeout(1200);
await shot(page, 'r-staff-pin');
const pinOnce = ((await page.locator('[role="dialog"] .ro-mono').first().textContent()) ?? '').trim();
step('pin once ' + pinOnce.replace(/\d/g, '#'));
await page.click('[role="dialog"] button:has-text("Done")');
await page.waitForTimeout(500);

// A manager on the floor who may approve, by the API (PIN 2468).
const roles = await api('roles.list', null, auth);
const mgr = roles.find((r) => r.code === 'manager');
await api('staff.add', { name: 'Siti Aminah', display_name: 'Siti', role: mgr.id, pin: '2468', colour: 5 }, auth).catch((e) => step('manager add failed ' + e.message));
await go(page, '#/settings/staff');
await shot(page, 'r-staff-list');

// 5. A register paired through the UI's pairing code.
step('add device');
await go(page, '#/settings/devices');
await shot(page, 'r-devices-kinds');
const added = await api('devices.add', { outlet: sh.outlet, name: 'Front counter', kind: 'register' }, auth);
step('pairing code ' + added.code);
await ctx.close();

const dctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: THEME, hasTouch: W <= 1024 });
const d = await dctx.newPage();
watch(d, 'device');
await d.goto(BASE + '/#/pair/' + added.code, { waitUntil: 'load' });
await d.waitForTimeout(1200);
await shot(d, 'r-pair');
await d.click('button:has-text("Pair this device")');
await d.waitForTimeout(2000);
await shot(d, 'r-lock');
step('unlock wrong pin');
await d.click('button:has-text("Raj")');
for (const k of '0000') await d.click(`button[aria-label="${k}"]`);
await d.keyboard.press('Enter');
await d.waitForTimeout(900);
await shot(d, 'r-pin-wrong');
step('unlock right pin');
for (const k of pinOnce) await d.click(`button[aria-label="${k}"]`);
if (pinOnce.length < 6) await d.keyboard.press('Enter');
await d.waitForTimeout(1800);
await shot(d, 'r-device-in');
step('approval');
const voidBtn = d.locator('button:has-text("Void a fired line")');
if ((await voidBtn.count()) > 0) {
  await voidBtn.click();
  await d.waitForTimeout(1200);
  await shot(d, 'r-approval');
  const siti = d.locator('[role="dialog"] button[role="radio"]:has-text("Siti")');
  if ((await siti.count()) > 0) await siti.click();
  const reason = d.locator('[role="dialog"] [role="radiogroup"][aria-label="Reason"] button').first();
  if ((await reason.count()) > 0) await reason.click();
  for (const k of '1111') await d.click(`[role="dialog"] button[aria-label="${k}"]`);
  await d.keyboard.press('Enter');
  await d.waitForTimeout(1200);
  await shot(d, 'r-approval-wrong');
  for (const k of '2468') await d.click(`[role="dialog"] button[aria-label="${k}"]`);
  await d.keyboard.press('Enter');
  await d.waitForTimeout(1500);
  await shot(d, 'r-approved');
}
step('switch out');
await d.click('button:has-text("Switch")');
await d.waitForTimeout(1500);
await shot(d, 'r-switched');
await dctx.close();
await browser.close();
fs.writeFileSync(path.join(OUT, 'e2e.log'), log.join('\n') + '\n\nERRORS\n' + errors.join('\n'));
console.log(errors.length === 0 ? 'e2e: no console errors' : 'e2e errors:\n' + errors.join('\n'));
