// Quick look (scratch helper): screenshots of routes as a member.
//   node peek.mjs <app dir> <port> <out dir> <w> <theme> <name=route> ...
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg, out, wArg, theme, ...routes] = process.argv.slice(2);
const { client } = await import(pathToFileURL(path.join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg), app: appDir });
const who = process.env.WHO || 'owner@restaurant.test';
const login = await api.login(who);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const w = Number(wArg);
const ctx = await browser.newContext({ viewport: { width: w, height: Number(process.env.H || (w === 390 ? 3600 : 1700)) }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
await ctx.addInitScript((t) => window.localStorage.setItem('ro.session', t), login.token);
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => {
  if (m.type() === 'error') errs.push(m.text());
});
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
for (const r of routes) {
  const name = r.slice(0, r.indexOf('='));
  const route = r.slice(r.indexOf('=') + 1);
  await page.goto(`http://127.0.0.1:${portArg}/#${route}`);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(out, `${name}.${w}.${theme}.png`), fullPage: true });
}
console.log(errs.length ? errs.join('\n') : 'no console errors');
await browser.close();
