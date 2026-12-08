// Screenshots of the register's screens (BUILD_SPEC 14.3) on a freshly
// reset scratch database with the scratch-only seed op: the register in
// counter mode, a table check with seats and courses, the pay screen, an
// even split, the approval dialog, the handheld at 390, the customer
// display, the back-office register page, Cash and day (today, shifts,
// receipts, exceptions, history), a receipt (80 mm), the X report and the
// e-receipt; light and dark at 1440, 1024 and 390. Console errors and
// anything wider than the window are reported.
//   node shots.mjs <app dir> <port> <out dir> [--only=a,b] [--widths=1440,1024,390] [--themes=light,dark]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { seedMenu } from './menuseed.mjs';

const [appDir, portArg, outArg] = process.argv.slice(2);
const port = Number(portArg || 3244);
const OUT = outArg || './shots';
const BASE = 'http://127.0.0.1:' + port;
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const ONLY = arg('only', '').split(',').filter((x) => x !== '');
const WIDTHS = arg('widths', '1440,1024,390').split(',').map(Number);
const THEMES = arg('themes', 'light,dark').split(',');
fs.mkdirSync(OUT, { recursive: true });
const { client } = await import(pathToFileURL(path.join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });

/* ---------------------------------------------------------------- data */

const s = await api.setup();
const outlet = s.outlet.id;
await api.op('outlets.update', { outlet, code: 'BGS', address: '1 Jalan Telawi, Bangsar', tips: { enabled: true, presets_pct: [5, 10, 15], basis: 'pre_tax' }, service_charge: { rate_bp: 1000, applies: 'always', party_min: 6, taxable: true, label: 'Service charge' }, receipt: { header: ['Thank you for dining with us'], footer: ['See you again soon'], legends: [], show_tax_breakdown: true } }, { as: 'owner' });
const seed = await seedMenu(api, outlet);
const I = seed.items;
const O = seed.options;
const G = seed.groups;
const roles = await api.op('roles.list', {}, { as: 'owner' });
const roleId = (code) => roles.filter((r) => r.code === code)[0].id;
const server = (await api.op('staff.add', { name: 'Sam Lee', display_name: 'Sam', role: roleId('server'), outlets: [outlet], pin: '2468', colour: 3 }, { as: 'owner' })).id;
await api.op('staff.add', { name: 'Mia Tan', display_name: 'Mia', role: roleId('manager'), outlets: [outlet], pin: '9753', colour: 7 }, { as: 'owner' });

const reg = await api.device('register', { name: 'Register 1' });
await api.unlock('register', server, '2468');
const hand = await api.device('handheld', { name: 'Handheld 1' });
await api.unlock('handheld', server, '2468');
const disp = await api.device('display', { name: 'Customer display' });
const R = { as: 'device:register' };
await api.op('register.follow', { register: reg.id }, { as: 'device:display' });
await api.op('shifts.open', { float: { 5000: 2, 1000: 5, 100: 10 } }, R);

// History: a few sales, a void, a refund, an exception.
for (let i = 0; i < 4; i++) {
  const c = await api.op('checks.open', { mode: i % 2 ? 'takeaway' : 'counter', lines: [{ item: I['Nasi lemak'], qty: 1 + i }, { item: I['Iced tea'] }] }, R);
  await api.op('checks.pay', { check: c.id, payments: [{ tender: i % 2 ? 'card' : 'cash', ...(i % 2 ? {} : { tendered_minor: 10000 }) }] }, R);
}
const lastSale = (await api.op('sales.list', { outlet, limit: 1 }, { as: 'owner' })).sales[0];

// A table check with seats and two courses, starters sent, mains held.
const table = await api.op('checks.open', { table: seed.tables.T4, covers: 3 }, R);
await api.op('checks.add-lines', { check: table.id, seat: 1, lines: [{ item: I['Tomato soup'] }, { item: I.Ribeye, mods: [{ group: G.doneness, option: O.Medium }, { group: G.extras, option: O.Cheese }], note: 'Sauce on the side' }] }, R);
await api.op('checks.add-lines', { check: table.id, seat: 2, lines: [{ item: I.Satay }, { item: I.Burger, mods: [{ group: G.doneness, option: O.Rare }] }, { item: I.Beer, qty: 2 }] }, R);
await api.op('checks.add-lines', { check: table.id, seat: 3, lines: [{ item: I['Nasi lemak'] }, { item: I['Iced tea'] }] }, R);
let tv = await api.op('checks.hold', { check: table.id, course: 'mains' }, R);
tv = await api.op('checks.fire', { check: table.id }, R);
const sentSatay = tv.lines.filter((l) => l.name === 'Satay')[0];
await api.op('checks.discount', { check: table.id, line: tv.lines.filter((l) => l.name === 'Beer')[0].id, kind: 'pct', value: 10 }, R);
await api.op('register.focus', { check: table.id, phase: 'order' }, R);
// An agent draft and a tab.
await api.op('checks.open', { mode: 'takeaway', name: 'Phone: Mr Tan', lines: [{ item: I.Burger, mods: [{ group: G.doneness, option: O['Well done'] }] }] }, { as: 'agent' });
await api.op('checks.open', { mode: 'tab', name: 'Jordan at the bar', lines: [{ item: I.Beer, qty: 3 }] }, R);
const ex = await api.op('checks.open', { mode: 'counter', lines: [{ item: I.Cheesecake }, { item: I.Satay }] }, R);
const exf = await api.op('checks.fire', { check: ex.id }, R);
const mgr = (await api.op('staff.list', { outlet }, { as: 'owner' })).filter((x) => x.display_name === 'Mia')[0].id;
await api.op('checks.void-line', { check: ex.id, line: exf.lines.filter((l) => l.name === 'Satay')[0].id, approver: mgr, approver_pin: '9753', reason: 'kitchen_error' }, R);
await api.op('checks.comp', { check: ex.id, line: exf.lines.filter((l) => l.name === 'Cheesecake')[0].id, approver: mgr, approver_pin: '9753', reason: 'long_wait' }, R);
await api.op('checks.pay', { check: ex.id }, R);
// A second register: a shift closed short, and a closed trading day with figures on another outlet-day.
await api.device('register', { key: 'r2', name: 'Register 2' });
await api.unlock('r2', mgr, '9753');
await api.op('shifts.open', { float_minor: 20000 }, { as: 'device:r2' });
const r2c = await api.op('checks.open', { mode: 'takeaway', lines: [{ item: I.Burger, mods: [{ group: G.doneness, option: O.Medium }] }] }, { as: 'device:r2' });
await api.op('checks.pay', { check: r2c.id, payments: [{ tender: 'cash', tendered_minor: 5000 }] }, { as: 'device:r2' });
const r2x = await api.op('shifts.x', {}, { as: 'device:r2' });
await api.op('shifts.close', { counted_minor: r2x.report.expected_minor - 200 }, { as: 'device:r2' });

/* ------------------------------------------------------------- browser */

const errors = [];
function watch(page, label) {
  page.on('console', (m) => {
    if (m.type() === 'error' && !/the server responded with a status of (409|403)/.test(m.text())) errors.push(`${label}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`));
}

async function shot(page, name, w, theme, full) {
  await page.waitForTimeout(700);
  const file = path.join(OUT, `${name}.${w}.${theme}.png`);
  await page.screenshot({ path: file, fullPage: full === true });
  const over = await page.evaluate(() => {
    const out = [];
    const W = document.documentElement.clientWidth;
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > W + 1 && getComputedStyle(el).position !== 'fixed') {
        let p = el.parentElement;
        let clipped = false;
        while (p !== null) {
          const st = getComputedStyle(p);
          if (st.overflowX === 'auto' || st.overflowX === 'hidden' || st.overflowX === 'scroll') {
            clipped = true;
            break;
          }
          p = p.parentElement;
        }
        if (!clipped) out.push((el.className && String(el.className).slice(0, 60)) || el.tagName);
      }
    }
    return out.slice(0, 5);
  });
  if (over.length > 0) errors.push(`${name}.${w}.${theme}: overflow ${over.join(' | ')}`);
}

const want = (name) => ONLY.length === 0 || ONLY.some((o) => name.startsWith(o));
const uiKey = (staff, device) => `${staff}@${device}|${outlet}`;
const browser = await chromium.launch();
for (const theme of THEMES) {
  for (const w of WIDTHS) {
    const h = w === 390 ? 844 : w === 1024 ? 768 : 900;
    const mk = async (dev, ui) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
      await ctx.addInitScript(
        ([tok, ses, u]) => {
          window.localStorage.setItem('ro.device', tok);
          if (ses) window.localStorage.setItem('ro.device.session', ses);
          if (u) window.sessionStorage.setItem('ro_register_ui', JSON.stringify(u));
        },
        [dev.token, dev.session, ui],
      );
      const page = await ctx.newPage();
      watch(page, `${w}.${theme}`);
      return { ctx, page };
    };
    const regUi = (extra) => Object.assign({ mode: 'counter', check: '', seat: 1, course: '', pane: 'menu', away: false, owner: uiKey(server, reg.id), split: '' }, extra);

    if (want('reg-counter')) {
      const { ctx, page } = await mk(reg, regUi({}));
      await page.goto(BASE + '/#/');
      await page.getByRole('tab', { name: 'Mains' }).click();
      await page.getByRole('button', { name: /Nasi lemak/ }).first().click();
      await page.getByRole('tab', { name: 'Drinks' }).click();
      await page.getByRole('button', { name: /Iced tea/ }).first().click();
      await page.waitForTimeout(900);
      await shot(page, 'reg-counter', w, theme);
      if (w >= 1024) {
        await page.getByRole('tab', { name: 'Mains' }).click();
        await page.getByRole('button', { name: /Ribeye/ }).first().click();
        await shot(page, 'reg-modifiers', w, theme);
      }
      await ctx.close();
    }
    if (want('reg-table')) {
      const { ctx, page } = await mk(reg, regUi({ mode: 'tables', check: table.id }));
      await page.goto(BASE + '/#/');
      await shot(page, 'reg-table', w, theme);
      await page.getByRole('button', { name: 'More', exact: true }).click();
      await shot(page, 'reg-more', w, theme);
      await ctx.close();
    }
    if (want('reg-floor')) {
      const { ctx, page } = await mk(reg, regUi({ mode: 'tables', check: '', pane: 'floor' }));
      await page.goto(BASE + '/#/');
      await shot(page, 'reg-floor', w, theme);
      await ctx.close();
    }
    if (want('reg-pay')) {
      const { ctx, page } = await mk(reg, regUi({ mode: 'tables', check: table.id, pane: 'pay' }));
      await page.goto(BASE + '/#/');
      await shot(page, 'reg-pay', w, theme, w === 390);
      await ctx.close();
    }
    if (want('reg-split')) {
      const { ctx, page } = await mk(reg, regUi({ mode: 'tables', check: table.id, pane: 'pay', split: 'even' }));
      await page.goto(BASE + '/#/');
      await shot(page, 'reg-split', w, theme, w === 390);
      await ctx.close();
    }
    if (want('reg-approval')) {
      const { ctx, page } = await mk(reg, regUi({ mode: 'tables', check: table.id }));
      await page.goto(BASE + '/#/');
      await page.getByRole('button', { name: /Satay/ }).first().click();
      await page.getByRole('button', { name: 'Void', exact: true }).click();
      await page.waitForTimeout(600);
      await shot(page, 'reg-approval', w, theme);
      await ctx.close();
    }
    if (want('reg-checks')) {
      const { ctx, page } = await mk(reg, regUi({}));
      await page.goto(BASE + '/#/');
      await page.getByRole('button', { name: /Checks/ }).first().click();
      await shot(page, 'reg-checks', w, theme);
      await ctx.close();
    }
    if (want('reg-drawer')) {
      const { ctx, page } = await mk(reg, regUi({}));
      await page.goto(BASE + '/#/');
      await page.getByRole('button', { name: /Drawer/ }).first().click();
      await shot(page, 'reg-drawer', w, theme);
      await ctx.close();
    }
    if (want('handheld') && w === 390) {
      const { ctx, page } = await mk(hand, Object.assign(regUi({ mode: 'tables', check: table.id }), { owner: uiKey(server, hand.id) }));
      await page.goto(BASE + '/#/');
      await shot(page, 'handheld', w, theme);
      await ctx.close();
    }
    if (want('display')) {
      await api.op('register.focus', { check: table.id, phase: 'order' }, R);
      const { ctx, page } = await mk(disp, null);
      await page.goto(BASE + '/#/');
      await shot(page, 'display', w, theme);
      await ctx.close();
    }
    if (want('bo-') || want('money') || want('print') || want('ereceipt')) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
      const tok = api.tokens.get('owner@restaurant.test');
      await ctx.addInitScript((t) => window.localStorage.setItem('ro.session', t), tok);
      const page = await ctx.newPage();
      watch(page, `${w}.${theme}.owner`);
      if (want('bo-register')) {
        await page.goto(BASE + '/#/register');
        await shot(page, 'bo-register', w, theme);
      }
      for (const tab of ['today', 'shifts', 'receipts', 'exceptions', 'history']) {
        if (!want('money-' + tab)) continue;
        await page.goto(BASE + '/#/money' + (tab === 'today' ? '' : '?tab=' + tab));
        await shot(page, 'money-' + tab, w, theme, w === 390);
      }
      if (want('money-close')) {
        await page.goto(BASE + '/#/money');
        if (w < 768) await page.getByRole('button', { name: 'More', exact: true }).first().click();
        await page.getByRole('button', { name: 'Close day' }).first().click();
        await shot(page, 'money-close', w, theme);
      }
      if (want('money-sale')) {
        await page.goto(BASE + '/#/money/sales/' + lastSale.id);
        await shot(page, 'money-sale', w, theme, w === 390);
      }
      if (want('print-receipt')) {
        await page.goto(BASE + '/#/print/register/receipt/' + lastSale.id + '?paper=80');
        await shot(page, 'print-receipt', w, theme, true);
      }
      if (want('print-shift')) {
        const sh = (await api.op('shifts.list', { outlet }, { as: 'owner' })).shifts[0];
        await page.goto(BASE + '/#/print/register/shift/' + sh.id + '?paper=80');
        await shot(page, 'print-shift', w, theme, true);
      }
      if (want('print-check')) {
        await page.goto(BASE + '/#/print/register/check/' + table.id + '?paper=80');
        await shot(page, 'print-check', w, theme, true);
      }
      if (want('ereceipt')) {
        const rc = await api.op('sales.receipt', { sale: lastSale.id }, { as: 'owner' });
        await page.goto(BASE + '/#/register/receipt/' + rc.token);
        await shot(page, 'ereceipt', w, theme, true);
      }
      await ctx.close();
    }
  }
}
await browser.close();
console.log(errors.length === 0 ? 'no console errors, nothing too wide' : errors.join('\n'));
console.log('sentSatay', sentSatay.id, 'shots in', OUT);
