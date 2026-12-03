// The device side against the real backend (after e2e.mjs set the business up): a paired register,
// Raj (a server) switches in, rings up a dish and sends it, then voids the fired line: the void needs
// a manager (the register's checks.void-line, approval rule void_fired), Siti approves (wrong PIN
// first, then right), the line is VOID; the check's print view, device prefs, Switch; then the back
// office's device list and the Devices add dialog with its code. Self-contained: the menu it needs
// is made through the menu's own operations, the approval goes through the real register screen.
//   node approval.mjs <base> <out dir> [--width=1024] [--theme=light]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3242';
const OUT = process.argv[3] ?? './approval';
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const W = Number(arg('width', '1024'));
const THEME = arg('theme', 'light');
const H = W === 390 ? 844 : W === 1024 ? 768 : 900;
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
let fails = 0;
const t = (name, ok, info) => {
  if (!ok) fails++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`);
};

async function api(name, params, headers = {}) {
  const [g, v] = name.split('.');
  const get = params === null || (typeof params === 'object' && params.__get === true);
  let url = `${BASE}/api/ops/${g}/${v}`;
  if (get && params !== null) {
    const q = new URLSearchParams();
    for (const [k, x] of Object.entries(params)) if (k !== '__get') q.set(k, String(x));
    url += '?' + q.toString();
  }
  const res = await fetch(url, { method: get ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE, ...headers }, body: get ? undefined : JSON.stringify(params) });
  const j = await res.json();
  if (!res.ok) throw new Error(`${name}: ${res.status} ${JSON.stringify(j)}`);
  return j;
}
function watch(page, label) {
  page.on('console', (m) => {
    if (m.type() === 'error' && !/status of (403|409)/.test(m.text())) errors.push(`${label}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`));
}
async function shot(page, name) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, `${name}.${W}.${THEME}.png`), fullPage: W === 390 });
}

const login = await api('auth.login', { email: 'owner@example.com', password: 'password-123' });
const auth = { Authorization: login.token };
const sh = await api('app.shell', null, auth);
const staff = await api('staff.list', null, auth);
const raj = staff.find((s) => s.name === 'Raj Kumar');
await api('staff.set-pin', { staff: raj.id, pin: '1357' }, auth);

// A dish to sell, through the menu's own operations (live at once).
const DISH = `Teh tarik ${W}`;
const stations = await api('stations.list', { __get: true, outlet: sh.outlet }, auth);
const prep = (stations.stations ?? stations).find((s) => s.kind === 'prep');
const cats = await api('categories.list', { __get: true }, auth).catch(() => []);
const catList = cats.categories ?? cats;
const cat = (Array.isArray(catList) ? catList.find((c) => c.name === 'Drinks') : undefined) ?? (await api('categories.add', { name: 'Drinks', station: prep?.id ?? '', course: 'drinks' }, auth));
await api('items.add', { name: DISH, category: cat.id, price: '4.50', tax_class: 'drink' }, auth);

const dev = await api('devices.add', { outlet: sh.outlet, name: `Register ${W}`, kind: 'register' }, auth);
const pair = await api('devices.pair', { code: dev.code });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: THEME, hasTouch: W <= 1024 });
await ctx.addInitScript((tok) => window.localStorage.setItem('ro.device', tok), pair.device_token);
const d = await ctx.newPage();
watch(d, 'device');
await d.goto(BASE + '/#/', { waitUntil: 'load' });
await d.waitForTimeout(1500);
await shot(d, 'a-lock');
await d.click('button:has-text("Raj")');
for (const k of '1357') await d.click(`button[aria-label="${k}"]`);
await d.keyboard.press('Enter');
await d.waitForTimeout(1500);
await shot(d, 'a-in');

// Ring the dish up on the counter and send it (Stay keeps the check on screen).
await d.locator('button[role="radio"][title="Counter"], button[role="radio"]:has-text("Counter")').first().click();
await d.waitForTimeout(500);
await d.locator(`button[aria-label="${DISH}"]`).first().click();
await d.waitForTimeout(900);
await d.locator('button:has-text("Stay")').first().click();
await d.waitForTimeout(1400);
const line = d.locator(`section[aria-label="Check"] button:has-text("${DISH}")`).first();
t('the dish is on the check and sent', (await line.count()) === 1 && (await line.innerText()).includes('SENT'), await line.innerText().catch(() => ''));

// Void the fired line: a server may not, so the manager approval dialog opens.
await line.click();
await d.waitForTimeout(400);
await d.locator('button:has-text("Void")').first().click();
await d.waitForTimeout(1200);
const dlg = d.locator('[role="dialog"]');
t('voiding a sent line asks for a manager', (await dlg.count()) > 0 && (await dlg.first().innerText()).includes('Siti'));
await shot(d, 'a-approval');
const siti = d.locator('[role="dialog"] button[role="radio"]:has-text("Siti")');
if ((await siti.count()) > 0) await siti.click();
const reason = d.locator('[role="dialog"] [role="radiogroup"][aria-label="Reason"] button').first();
if ((await reason.count()) > 0) await reason.click();
for (const k of '1111') await d.click(`[role="dialog"] button[aria-label="${k}"]`);
await d.keyboard.press('Enter');
await d.waitForTimeout(1500);
t('a wrong manager PIN keeps the dialog open', (await d.locator('[role="dialog"]').count()) > 0);
await shot(d, 'a-approval-wrong');
for (const k of '2468') await d.click(`[role="dialog"] button[aria-label="${k}"]`);
await d.keyboard.press('Enter');
await d.waitForTimeout(1800);
await shot(d, 'a-approved');
const voided = d.locator(`section[aria-label="Check"] button:has-text("${DISH}")`).first();
t('the right PIN voids the line (VOID)', (await voided.innerText()).includes('VOID'), await voided.innerText().catch(() => ''));
const audit = await api('audit.list', { __get: true }, auth);
const rows = audit.rows ?? audit.entries ?? audit.items ?? audit;
const row = (Array.isArray(rows) ? rows : []).find((x) => String(x.op ?? '').includes('void-line'));
t('the audit row names the approver', row !== undefined && JSON.stringify(row).includes('Siti'), row);

// The check's print view, then back.
await d.locator('button[aria-label="More"]').first().click();
await d.waitForTimeout(300);
await d.locator('[role="menuitem"]:has-text("Print check"), button:has-text("Print check")').first().click();
await d.waitForTimeout(1500);
t('the print view opens', d.url().includes('#/print/register/check/'), d.url());
await shot(d, 'a-print');
await d.goBack();
await d.waitForTimeout(1000);
await d.click('button[aria-label="This device"]');
await d.waitForTimeout(600);
await shot(d, 'a-prefs');
await d.click('[role="dialog"] button[role="radio"]:has-text("Large")');
await d.click('[role="dialog"] button:has-text("Save")');
await d.waitForTimeout(1200);
await shot(d, 'a-large');
await d.click('button:has-text("Switch")');
await d.waitForTimeout(1500);
t('Switch locks the register', (await d.locator('button:has-text("Raj")').count()) > 0);
await shot(d, 'a-switched');
await ctx.close();

// The back office: devices with one online, the add dialog and its pairing code.
const mctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: THEME, hasTouch: W <= 1024 });
await mctx.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), login.token);
const m = await mctx.newPage();
watch(m, 'member');
await m.goto(BASE + '/#/settings/devices', { waitUntil: 'load' });
await m.waitForTimeout(1500);
await shot(m, 'a-devices');
await m.click('button:has-text("Add device")');
await m.waitForTimeout(500);
await shot(m, 'a-device-add');
await m.fill('[role="dialog"] input[aria-label="Name"]', 'Bar register');
await m.click('[role="dialog"] button:has-text("Add device")');
await m.waitForTimeout(1200);
t('a new device shows its pairing code', /[A-Z0-9]{6}/.test(await m.locator('[role="dialog"]').first().innerText()));
await shot(m, 'a-device-code');
await m.keyboard.press('Escape');
await m.goto(BASE + '/#/home', { waitUntil: 'load' });
await m.waitForTimeout(1500);
await shot(m, 'a-home');
await m.goto(BASE + '/#/settings/data', { waitUntil: 'load' });
await m.waitForTimeout(1500);
await shot(m, 'a-audit');
await mctx.close();
await browser.close();
t('no console errors', errors.length === 0, errors);
console.log(fails === 0 ? 'approval: all passed, no console errors' : `approval: ${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
