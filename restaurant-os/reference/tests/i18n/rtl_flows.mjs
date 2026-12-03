// Right-to-left at work (Arabic): the floor editor moves a table the way the pointer goes, the
// register takes an order and opens the pay keypad (1 2 3 left to right), the kitchen bumps a ticket.
//   node rtl_flows.mjs <out dir>   (RO_APP, RO_PORT, RO_STATE: the app, port and seed state; defaults: the languages scratch copy)
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const HERE = 'C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros/i18n';
const OUT = process.argv[2] ?? `${HERE}/shots/flows`;
const BASE = 'http://127.0.0.1:' + (process.env.RO_PORT ?? 3257);
fs.mkdirSync(OUT, { recursive: true });
const st = JSON.parse(fs.readFileSync(process.env.RO_STATE ?? `${HERE}/seed-state.json`, 'utf8'));
const cat = JSON.parse(fs.readFileSync(`${process.env.RO_APP ?? HERE + '/app'}/tools/operations.catalog.json`, 'utf8'));
async function api(name, params = {}, headers = {}) {
  const [g, v] = name.split('.');
  const method = cat.operations.find((o) => o.name === name)?.executor.method ?? 'POST';
  const url = new URL(`${BASE}/api/ops/${g}/${v}`);
  if (method === 'GET') for (const [k, val] of Object.entries(params)) url.searchParams.set(k, typeof val === 'object' ? JSON.stringify(val) : String(val));
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', Origin: BASE, ...headers }, body: method === 'GET' ? undefined : JSON.stringify(params) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${name}: ${res.status} ${JSON.stringify(j).slice(0, 200)}`);
  return j;
}
let pass = 0;
let fail = 0;
const ok = (name, cond, got) => {
  if (cond) pass++;
  else fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  got ' + JSON.stringify(got)));
};
const login = await api('auth.login', { email: 'owner@restaurant.test', password: 'demo-pass-1' });
const OWNER = { Authorization: login.token };
await api('auth.update-profile', { prefs: { language: 'ar' } }, OWNER);
// Every device reads Arabic too (its own setting).
const devs = await api('devices.list', { outlet: st.outlet }, OWNER);
for (const d of Array.isArray(devs) ? devs : devs.devices) if (d.status !== 'removed') await api('devices.update', { device: d.id, prefs: JSON.stringify({ ...(d.prefs ?? {}), language: 'ar' }) }, OWNER);
const errors = [];
const browser = await chromium.launch();

// 1. The floor editor: drag T1 right by 120 px on screen; its x on the plan grows.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), login.token);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push('editor: ' + m.text()));
  page.on('pageerror', (e) => errors.push('editor: pageerror ' + e.message));
  const areas = await api('areas.list', { outlet: st.outlet }, OWNER);
  const area = (Array.isArray(areas) ? areas : areas.areas)[0];
  const before = await api('floor.items', { outlet: st.outlet, area: area.id }, OWNER);
  const t1b = (before.items ?? before).find((x) => x.label === 'T1');
  await page.goto(BASE + '/#/service/edit', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  ok('editor: the page is right to left', (await page.evaluate(() => document.documentElement.dir)) === 'rtl', null);
  const el = page.locator(`[data-id="${t1b.id}"]`).first();
  const box = await el.boundingBox();
  // Right while there is room, else left: either way the plan follows the pointer.
  const step = t1b.x < 400 ? 10 : -10;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + box.width / 2 + i * step, box.y + box.height / 2, { steps: 2 });
  await page.mouse.up();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, 'editor-moved.png') });
  const after = await api('floor.items', { outlet: st.outlet, area: area.id }, OWNER);
  const t1a = (after.items ?? after).find((x) => x.label === 'T1');
  ok(`editor: T1 moved ${step > 0 ? 'right' : 'left'} on the plan, as the pointer (x ${t1b.x} to ${t1a.x})`, step > 0 ? t1a.x > t1b.x + 40 : t1a.x < t1b.x - 40, { before: t1b.x, after: t1a.x });
  const box2 = await el.boundingBox();
  ok('editor: on screen it went the same way', step > 0 ? box2.x > box.x + 40 : box2.x < box.x - 40, { before: box.x, after: box2.x });
  await ctx.close();
}

// 2. The register: switch in, a counter order, the pay keypad.
{
  const tok = st.devtokens.register;
  const s = st.staff['Mei Ling'];
  const u = await api('devices.unlock', { staff: s.id, pin: s.pin }, { 'X-RO-Device': tok });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, hasTouch: true });
  await ctx.addInitScript(([d, ss]) => { window.localStorage.setItem('ro.device', d); window.localStorage.setItem('ro.device.session', ss); }, [tok, u.session_token]);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && !/status of (401|403|404|409)/.test(m.text()) && errors.push('register: ' + m.text()));
  page.on('pageerror', (e) => errors.push('register: pageerror ' + e.message));
  await page.goto(BASE + '/#/', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  // Counter mode (the first segment) and two dishes.
  await page.locator('[role="radiogroup"] button, [role="tablist"] button').filter({ hasText: 'كاونتر' }).first().click().catch(() => undefined);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, 'register-counter.png') });
  for (const [cat, name] of [['Small Plates', 'Roti Canai'], ['Drinks', 'Teh Tarik']]) {
    await page.locator('button, [role="tab"]').filter({ hasText: cat }).first().click();
    await page.waitForTimeout(400);
    const b = page.locator('button').filter({ hasText: name }).first();
    if ((await b.count()) > 0) await b.click();
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: path.join(OUT, 'register-check.png') });
  const pay = page.locator('button').filter({ hasText: 'الدفع' }).first();
  ok('register: the pay button reads in Arabic', (await pay.count()) > 0, null);
  if ((await pay.count()) > 0) {
    await pay.click();
    await page.waitForTimeout(1200);
    const cash = page.locator('button').filter({ hasText: 'نقد' }).first();
    if ((await cash.count()) > 0) await cash.click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, 'register-pay.png') });
    const keys = await page.evaluate(() => {
      const pad = [...document.querySelectorAll('[dir="ltr"]')].find((d) => d.classList.contains('grid') && d.querySelectorAll('button').length >= 10);
      if (!pad) return null;
      return [...pad.querySelectorAll('button')].slice(0, 3).map((b) => ({ t: b.textContent.trim(), x: Math.round(b.getBoundingClientRect().x) }));
    });
    ok('register: the keypad keeps 1 2 3 from left to right', keys !== null && keys[0].t === '1' && keys[1].t === '2' && keys[2].t === '3' && keys[0].x < keys[1].x && keys[1].x < keys[2].x, keys);
  }
  await ctx.close();
}

// 3. The kitchen: bump the oldest ticket.
{
  const tok = st.devtokens.kitchen;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  await ctx.addInitScript((d) => window.localStorage.setItem('ro.device', d), tok);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && !/status of (401|403|404|409)/.test(m.text()) && errors.push('kitchen: ' + m.text()));
  page.on('pageerror', (e) => errors.push('kitchen: pageerror ' + e.message));
  await page.goto(BASE + '/#/', { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  const bumps = page.locator('button:visible').filter({ hasText: 'إنهاء' });
  const open = async () => Number((/(\d+)\s*مفتوحة/.exec(await page.evaluate(() => document.body.innerText)) ?? [])[1] ?? -1);
  const n0 = await open();
  const first = await bumps.first().boundingBox();
  ok('kitchen: the oldest ticket sits at the right (reading start)', first !== null && first.x > 1000, first);
  await bumps.first().click();
  await page.waitForTimeout(2000);
  const n1 = await open();
  ok(`kitchen: bump in Arabic takes the ticket off (open ${n0} to ${n1})`, n0 > 0 && n1 === n0 - 1, { n0, n1 });
  await page.screenshot({ path: path.join(OUT, 'kitchen-bumped.png') });
  await ctx.close();
}
await browser.close();
ok('no console errors', errors.length === 0, errors.slice(0, 5));
console.log(`\n${pass}/${pass + fail} passed`);
process.exitCode = fail === 0 ? 0 : 1;
