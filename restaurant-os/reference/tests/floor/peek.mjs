// Quick look: sign in as the owner and screenshot one hash route.
//   node peek.mjs <port> <hash> <out.png> [width] [theme]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';

const [port, hash, out, width = '1440', theme = 'light'] = process.argv.slice(2);
const BASE = `http://127.0.0.1:${port}`;
const login = await fetch(`${BASE}/api/ops/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify({ email: 'owner@restaurant.test', password: 'demo-pass-1' }) }).then((r) => r.json());
const w = Number(width);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : w === 1024 ? 768 : 900 }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
await page.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), login.token);
await page.goto(`${BASE}/#${hash}`, { waitUntil: 'load' });
await page.waitForTimeout(1800);
await page.screenshot({ path: out });
console.log(errors.length ? errors.join('\n') : 'no console errors');
await browser.close();
