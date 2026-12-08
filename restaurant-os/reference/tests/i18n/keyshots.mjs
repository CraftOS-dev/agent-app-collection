// English key pages before and after the languages work (pixel diff in diff.mjs).
//   node keyshots.mjs <port> <out dir> [width=1440] [theme=light]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.argv[2] ?? 3257);
const OUT = process.argv[3] ?? './before';
const W = Number(process.argv[4] ?? 1440);
const THEME = process.argv[5] ?? 'light';
const BASE = `http://127.0.0.1:${PORT}`;
fs.mkdirSync(OUT, { recursive: true });

async function api(name, params = {}, token = '') {
  const [g, v] = name.split('.');
  const get = ['app.shell', 'outlets.list', 'sales.list', 'checks.list'].includes(name);
  const url = new URL(`${BASE}/api/ops/${g}/${v}`);
  if (get) for (const [k, val] of Object.entries(params)) url.searchParams.set(k, String(val));
  const res = await fetch(url, { method: get ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE, ...(token ? { Authorization: token } : {}) }, body: get ? undefined : JSON.stringify(params) });
  const j = await res.json();
  if (!res.ok) throw new Error(`${name}: ${res.status} ${JSON.stringify(j)}`);
  return j;
}

const login = await api('auth.login', { email: 'owner@restaurant.test', password: 'demo-pass-1' });
const token = login.token;
const sh = await api('app.shell', {}, token);
const outlet = sh.outlet;
const errors = [];
const pages = [
  ['home', '#/home'],
  ['service', '#/service'],
  ['register', '#/register'],
  ['kitchen', '#/kitchen'],
  ['bookings', '#/bookings'],
  ['guests', '#/guests'],
  ['reach', '#/reach'],
  ['menu', '#/menu'],
  ['stock', '#/stock'],
  ['stock-items', '#/stock/items'],
  ['safety', '#/safety'],
  ['team', '#/team'],
  ['channels', '#/channels'],
  ['reports', '#/reports'],
  ['money', '#/money'],
  ['inbox', '#/inbox'],
  ['packs', '#/packs'],
  ['settings-business', '#/settings/business'],
  ['outlet-details', `#/settings/outlets/${outlet}`],
  ['settings-staff', '#/settings/staff'],
  ['settings-account', '#/settings/account'],
];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: 900 }, colorScheme: THEME, reducedMotion: 'reduce' });
await ctx.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), token);
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date('2026-11-19T10:30:00Z'));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
await page.goto(BASE + '/#/home', { waitUntil: 'load' });
await page.waitForTimeout(2500);
for (const [name, hash] of pages) {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await page.waitForTimeout(1800);
  await page.mouse.move(W - 5, 895);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'errors.txt'), errors.join('\n'));
console.log('shots', pages.length, 'errors', errors.length, errors.slice(0, 5).join(' | '));
