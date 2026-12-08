// PINs on touch-only screens (no keyboard, every key tapped): the lock view of a register with
// 4, 5 and 6 digit PINs (the pad's OK key sends 4 and 5, the sixth digit sends at once), the
// manager approval dialog, the team's time clock (kiosk) and a guest-facing board's hidden
// settings, all without the keyboard's Enter. Fresh database.
//   node pin.mjs <app dir> <port> [out dir]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const appDir = resolve(process.argv[2] ?? '.');
const port = Number(process.argv[3] ?? 3256);
const OUT = process.argv[4] ?? join(appDir, '..', 'pin-shots');
mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:' + port;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const results = [];
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 400) : ''));
};
const O = { as: 'owner' };

const s = await api.setup();
const outlet = s.outlet.id;
const roles = await api.op('roles.list', {}, O);
const role = (code) => roles.find((r) => r.code === code).id;
const people = { Ana: ['server', '4321'], Bo: ['server', '54321'], Cy: ['server', '654321'], Mia: ['manager', '2468'] };
for (const [name, [code, pin]] of Object.entries(people)) await api.op('staff.add', { name: name + ' Lee', display_name: name, role: role(code), pin }, O);
const st = await api.op('stations.list', { outlet }, O);
const kitchen = (st.stations ?? st).find((x) => x.kind === 'prep');
const cat = await api.op('categories.add', { name: 'Drinks', station: kitchen.id }, O);
await api.op('items.add', { name: 'Kopi', category: cat.id, price: '3.50', tax_class: 'drink', status: 'live' }, O);
const shell = await api.op('app.shell', {}, O);
const pair = async (kind) => {
  const d = await api.op('devices.add', { outlet, name: 'Touch ' + kind, kind }, O);
  return (await api.op('devices.pair', { code: d.code }, { as: 'anon' })).device_token;
};

const browser = await chromium.launch();
const errors = [];
const screen = async (token, w = 1024, h = 768) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: w < 500 });
  await ctx.addInitScript((tok) => window.localStorage.setItem('ro.device', tok), token);
  const p = await ctx.newPage();
  p.on('console', (m) => m.type() === 'error' && !/status of (403|409)/.test(m.text()) && errors.push(m.text()));
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(BASE + '/#/', { waitUntil: 'load' });
  await p.waitForTimeout(1500);
  return p;
};
const tapKeys = async (p, digits, scope = '') => {
  for (const k of digits) await p.locator(`${scope}button[aria-label="${k}"]`).first().tap();
};
const switchedIn = async (p) => (await p.locator('header button:has-text("Switch")').count()) > 0;

/* -------------------------------------------- the register's lock view */
const reg = await screen(await pair('register'));
for (const [name, pin, how] of [['Ana', '4321', 'OK'], ['Bo', '54321', 'OK'], ['Cy', '654321', 'auto']]) {
  await reg.locator(`button:has-text("${name}")`).first().tap();
  await reg.waitForTimeout(300);
  await tapKeys(reg, pin);
  const ok = reg.locator('button[aria-label="OK"]');
  if (how === 'OK') {
    t(`${name} (${pin.length} digits): the OK key lights up`, (await ok.count()) === 1 && (await ok.isEnabled()));
    await ok.tap();
  }
  await reg.waitForTimeout(1500);
  t(`${name} switches in with ${pin.length} digits by touch only (${how === 'OK' ? 'OK key' : 'the sixth digit sends'})`, await switchedIn(reg));
  if (name === 'Ana') await reg.screenshot({ path: join(OUT, 'register-in.png') });
  if (name !== 'Cy') {
    await reg.locator('header button:has-text("Switch")').tap();
    await reg.waitForTimeout(1200);
  }
}
// The OK key waits for 4 digits.
await reg.locator('header button:has-text("Switch")').tap();
await reg.waitForTimeout(1200);
await reg.locator('button:has-text("Ana")').first().tap();
await tapKeys(reg, '43');
t('with 2 digits the OK key is off', !(await reg.locator('button[aria-label="OK"]').isEnabled()));
await reg.screenshot({ path: join(OUT, 'lock-two-digits.png') });
await tapKeys(reg, '21');
await reg.locator('button[aria-label="OK"]').tap();
await reg.waitForTimeout(1500);
t('Ana is in again', await switchedIn(reg));

/* --------------------------------------- the manager approval dialog */
await reg.locator('button[role="radio"]:has-text("Counter")').first().tap().catch(() => undefined);
await reg.waitForTimeout(400);
await reg.locator('button[aria-label="Kopi"]').first().tap();
await reg.waitForTimeout(900);
await reg.locator('button:has-text("Stay")').first().tap();
await reg.waitForTimeout(1400);
await reg.locator('section[aria-label="Check"] button:has-text("Kopi")').first().tap();
await reg.waitForTimeout(300);
await reg.locator('button:has-text("Void")').first().tap();
await reg.waitForTimeout(1200);
const mia = reg.locator('[role="dialog"] button[role="radio"]:has-text("Mia")');
if ((await mia.count()) > 0) await mia.tap();
const reason = reg.locator('[role="dialog"] [role="radiogroup"][aria-label="Reason"] button').first();
if ((await reason.count()) > 0) await reason.tap();
await tapKeys(reg, '2468', '[role="dialog"] ');
await reg.locator('[role="dialog"] button[aria-label="OK"]').tap();
await reg.waitForTimeout(1800);
const line = await reg.locator('section[aria-label="Check"] button:has-text("Kopi")').first().innerText();
t('a manager approves a void with a 4 digit PIN by touch (OK key)', line.includes('VOID'), line);
await reg.screenshot({ path: join(OUT, 'approval-done.png') });

/* ------------------------------------------------ the team's time clock */
if (shell.modules.includes('team')) {
  const kiosk = await screen(await pair('kiosk'));
  await kiosk.locator('button:has-text("Bo")').first().tap();
  await kiosk.waitForTimeout(300);
  await tapKeys(kiosk, '54321');
  await kiosk.locator('button[aria-label="OK"]').tap();
  await kiosk.waitForTimeout(1800);
  const txt = await kiosk.locator('body').innerText();
  t('the time clock signs Bo in with 5 digits by touch (OK key)', /Clock in/.test(txt), txt.slice(0, 300));
  await kiosk.screenshot({ path: join(OUT, 'kiosk-in.png') });
} else t('the time clock (team) is not shipped: skipped', true);

/* ------------------------------------------- a board's hidden settings */
const board = await screen(await pair('board'));
const corner = await board.locator('[data-ro-corner]').boundingBox();
await board.touchscreen.tap(corner.x + corner.width / 2, corner.y + corner.height / 2).catch(() => undefined);
await board.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
await board.mouse.down();
await board.waitForTimeout(3400);
await board.mouse.up();
await board.waitForTimeout(500);
await board.locator('[role="dialog"] button[role="radio"]:has-text("Mia")').tap();
await tapKeys(board, '2468', '[role="dialog"] ');
await board.locator('[role="dialog"] button[aria-label="OK"]').tap();
await board.waitForTimeout(1500);
t('a manager opens a board\'s settings with a 4 digit PIN by touch (OK key)', (await board.locator('[role="dialog"]:has-text("This device")').count()) > 0);
await board.screenshot({ path: join(OUT, 'board-settings.png') });

/* ---------------------------------------------------- a 390 handheld */
const hh = await screen(await pair('handheld'), 390, 844);
await hh.locator('button:has-text("Ana")').first().tap();
await tapKeys(hh, '4321');
const okBox = await hh.locator('button[aria-label="OK"]').boundingBox();
t('on a 390 handheld the OK key is in view and touch sized', okBox !== null && okBox.y + okBox.height <= 844 && okBox.height >= 48, okBox);
await hh.screenshot({ path: join(OUT, 'handheld-lock.png') });
await hh.locator('button[aria-label="OK"]').tap();
await hh.waitForTimeout(1500);
t('Ana is in on the handheld', await switchedIn(hh));

await browser.close();
t('no console errors', errors.length === 0, errors.slice(0, 5));
const failed = results.filter((r) => !r.ok);
console.log('\nintegration-2 pin: ' + (results.length - failed.length) + '/' + results.length + ' passed');
if (failed.length > 0) {
  console.log('failed: ' + failed.map((f) => f.name).join('; '));
  process.exitCode = 1;
}
