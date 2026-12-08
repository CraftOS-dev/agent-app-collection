// Screenshots of every kernel page and device view (scratch test).
//   node shots.mjs <base url> <out dir> [--only=name,...] [--widths=1440,1024,390] [--themes=light,dark] [--setup]
// Member pages sign in as the owner; device pages pair a register through the API.
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3242';
const OUT = process.argv[3] ?? './shots';
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const ONLY = arg('only', '').split(',').filter((x) => x !== '');
const WIDTHS = arg('widths', '1440,1024,390').split(',').map(Number);
const THEMES = arg('themes', 'light,dark').split(',');
const EMAIL = arg('email', 'owner@example.com');
const PASSWORD = arg('password', 'password1');
const SETUP = process.argv.includes('--setup');
const PIN = arg('pin', '2222');
const MGR = arg('mgr', 'Siti');
const MGRPIN = arg('mgrpin', '1234');
fs.mkdirSync(OUT, { recursive: true });

async function api(name, params = {}, headers = {}) {
  const [g, v] = name.split('.');
  const get = ['app.status', 'app.shell', 'outlets.list', 'devices.list', 'staff.list', 'devices.tiles'].includes(name);
  const url = new URL(`${BASE}/api/ops/${g}/${v}`);
  if (get) for (const [k, val] of Object.entries(params)) url.searchParams.set(k, String(val));
  const res = await fetch(url, { method: get ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE, ...headers }, body: get ? undefined : JSON.stringify(params) });
  const j = await res.json();
  if (!res.ok) throw new Error(`${name}: ${res.status} ${JSON.stringify(j)}`);
  return j;
}

const errors = [];
function watch(page, label) {
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${label}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`));
}

async function shot(page, name, w, theme) {
  if (ONLY.length > 0 && !ONLY.some((o) => name.startsWith(o))) return;
  await page.waitForTimeout(500);
  const file = path.join(OUT, `${name}.${w}.${theme}.png`);
  await page.screenshot({ path: file, fullPage: w === 390 || name.includes('full') });
  // Horizontal overflow check: nothing wider than the window.
  const over = await page.evaluate(() => {
    const out = [];
    const W = document.documentElement.clientWidth;
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > W + 1 && getComputedStyle(el).position !== 'fixed') {
        let p = el.parentElement;
        let clipped = false;
        while (p !== null) {
          const s = getComputedStyle(p);
          if (s.overflowX === 'auto' || s.overflowX === 'hidden' || s.overflowX === 'scroll') {
            clipped = true;
            break;
          }
          p = p.parentElement;
        }
        if (!clipped) out.push(`${el.tagName}.${String(el.className).slice(0, 60)} right=${Math.round(r.right)}`);
      }
    }
    return out.slice(0, 3);
  });
  if (over.length > 0) errors.push(`${name}.${w}.${theme}: overflow ${over.join(' | ')}`);
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.ro-panel, [role="table"], [role="dialog"]')].filter((el) => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`).slice(0, 3));
  if (boxes.length > 0) errors.push(`${name}.${w}.${theme}: too wide ${boxes.join(' | ')}`);
}

async function go(page, hash) {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await page.waitForTimeout(700);
}

const browser = await chromium.launch();
for (const theme of THEMES) {
  for (const w of WIDTHS) {
    const h = w === 390 ? 844 : w === 1024 ? 768 : 900;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
    const page = await ctx.newPage();
    watch(page, `${w}.${theme}`);
    await page.goto(BASE + '/#/', { waitUntil: 'load' });
    await page.waitForTimeout(800);
    if (SETUP) {
      await shot(page, 'setup-1', w, theme);
      await page.fill('input[aria-label="Business name"]', 'Mamak Corner');
      await page.click('button[role="radio"]:has-text("Both")');
      await shot(page, 'setup-1b', w, theme);
      await page.click('button:has-text("Continue")');
      await page.waitForTimeout(400);
      await page.click('button[role="option"]:has-text("Malaysia")');
      await page.waitForTimeout(500);
      await shot(page, 'setup-2', w, theme);
      await page.click('button[aria-expanded]:has-text("More options")');
      await shot(page, 'setup-2-more-full', w, theme);
      await page.click('button[aria-expanded]:has-text("More options")');
      await page.click('button[role="option"]:has-text("United States")');
      await page.waitForTimeout(500);
      await shot(page, 'setup-2-unverified-full', w, theme);
      await page.click('button[role="option"]:has-text("Malaysia")');
      await page.waitForTimeout(500);
      await page.click('button:has-text("Continue")');
      await page.waitForTimeout(300);
      await shot(page, 'setup-3', w, theme);
      await ctx.close();
      continue;
    }
    // Before sign-in.
    await shot(page, 'welcome', w, theme);
    await go(page, '#/signin');
    await shot(page, 'signin', w, theme);
    await go(page, '#/signup');
    await shot(page, 'signup', w, theme);
    await go(page, '#/pair/AB12CD');
    await shot(page, 'pair', w, theme);
    // Sign in as the owner.
    await go(page, '#/signin');
    await page.fill('input[type="email"]', EMAIL);
    await page.fill('input[type="password"]', PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForTimeout(1200);
    const shell = await page.evaluate(() => window.localStorage.getItem('ro.session'));
    const sh = await api('app.shell', {}, { Authorization: shell ?? '' });
    const outlet = sh.outlet;
    const pages = [
      ['home', '#/home'],
      ['inbox', '#/inbox'],
      ['inbox-agent', '#/inbox?view=agent'],
      ['inbox-alerts', '#/inbox?view=alerts'],
      ['inbox-done', '#/inbox?view=done'],
      ['settings-business', '#/settings/business'],
      ['settings-outlets', '#/settings/outlets'],
      ['outlet-details', `#/settings/outlets/${outlet}`],
      ['outlet-tax', `#/settings/outlets/${outlet}?tab=tax`],
      ['outlet-payments', `#/settings/outlets/${outlet}?tab=payments`],
      ['outlet-receipt', `#/settings/outlets/${outlet}?tab=receipt`],
      ['outlet-hours', `#/settings/outlets/${outlet}?tab=hours`],
      ['outlet-kitchen', `#/settings/outlets/${outlet}?tab=kitchen`],
      ['settings-staff', '#/settings/staff'],
      ['settings-roles', '#/settings/staff?view=roles'],
      ['settings-devices', '#/settings/devices'],
      ['settings-agent', '#/settings/agent'],
      ['settings-members', '#/settings/members'],
      ['settings-data', '#/settings/data'],
      ['settings-account', '#/settings/account'],
      ['print', '#/print/zztest/receipt'],
      ['print-a4', '#/print/zztest/receipt?paper=a4'],
    ];
    for (const [name, hash] of pages) {
      await go(page, hash);
      await shot(page, name, w, theme);
    }
    // Dialogs.
    await go(page, '#/settings/staff');
    await page.click('button:has-text("Add staff")');
    await shot(page, 'dialog-staff-add', w, theme);
    await page.keyboard.press('Escape');
    await go(page, '#/settings/staff?view=roles');
    await page.click('button:has-text("Server")');
    await shot(page, 'dialog-role', w, theme);
    await page.keyboard.press('Escape');
    await go(page, '#/settings/devices');
    await page.click('button:has-text("Add device")');
    await shot(page, 'dialog-device-add', w, theme);
    await page.fill('input[aria-label="Name"]', 'Bar register');
    await page.click('button[role="dialog"] button:has-text("Add device"), [role="dialog"] button:has-text("Add device")');
    await page.waitForTimeout(800);
    await shot(page, 'dialog-device-code', w, theme);
    await page.keyboard.press('Escape');
    if (w !== 390) {
      await page.keyboard.press('Control+k');
      await page.keyboard.type('ra');
      await page.waitForTimeout(500);
      await shot(page, 'search', w, theme);
      await page.keyboard.press('Escape');
    } else {
      await go(page, '#/home');
      await page.click('nav[aria-label="Quick"] button');
      await shot(page, 'phone-drawer', w, theme);
    }
    await ctx.close();
    // A paired register.
    const ownerTok = shell ?? '';
    const add = await api('devices.add', { outlet, name: 'Front counter 2', kind: 'register' }, { Authorization: ownerTok });
    const pair = await api('devices.pair', { code: add.code });
    const dctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
    await dctx.addInitScript((tok) => window.localStorage.setItem('ro.device', tok), pair.device_token);
    const dpage = await dctx.newPage();
    watch(dpage, `${w}.${theme}.device`);
    await dpage.goto(BASE + '/#/', { waitUntil: 'load' });
    await dpage.waitForTimeout(1000);
    await shot(dpage, 'device-lock', w, theme);
    await dpage.click('button:has-text("Raj")');
    await shot(dpage, 'device-pin', w, theme);
    for (const k of '9999') await dpage.click(`button[aria-label="${k}"]`);
    await dpage.keyboard.press('Enter');
    await dpage.waitForTimeout(400);
    await shot(dpage, 'device-pin-wrong', w, theme);
    for (const k of PIN) await dpage.click(`button[aria-label="${k}"]`);
    await dpage.keyboard.press('Enter');
    await dpage.waitForTimeout(1000);
    await shot(dpage, 'device-in', w, theme);
    await dpage.click('button:has-text("Void a fired line")');
    await dpage.waitForTimeout(600);
    await shot(dpage, 'device-approval', w, theme);
    const mg = dpage.locator(`[role="dialog"] button[role="radio"]:has-text("${MGR}")`);
    if ((await mg.count()) > 0) await mg.click();
    await dpage.locator('[role="dialog"] [role="radiogroup"][aria-label="Reason"] button').first().click();
    for (const k of '1111') await dpage.click(`[role="dialog"] button[aria-label="${k}"]`);
    await dpage.keyboard.press('Enter');
    await dpage.waitForTimeout(600);
    await shot(dpage, 'device-approval-wrong', w, theme);
    for (const k of MGRPIN) await dpage.click(`[role="dialog"] button[aria-label="${k}"]`);
    await dpage.keyboard.press('Enter');
    await dpage.waitForTimeout(800);
    await dpage.click('button[aria-label="This device"]');
    await shot(dpage, 'device-prefs', w, theme);
    await dctx.close();
  }
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'errors.txt'), errors.join('\n'));
console.log(errors.length === 0 ? 'no console errors, no overflow' : errors.join('\n'));
