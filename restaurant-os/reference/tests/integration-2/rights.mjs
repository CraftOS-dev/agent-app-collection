// No 403 for a member without a module's rights: members of each seeded role (server, cook, host,
// cashier, bartender) open Home, the Inbox and every place in their sidebar; the shell runs a
// module's Inbox section hook and a Home widget only for a viewer its perm allows, so no
// operation answers 403 (stock, reach, team and every other module's sections and widgets).
// Fresh database, with some data in each module so the sections have something to read.
//   node rights.mjs <app dir> <port>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const appDir = resolve(process.argv[2] ?? '.');
const port = Number(process.argv[3] ?? 3256);
const BASE = 'http://127.0.0.1:' + port;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const results = [];
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 500) : ''));
};
const O = { as: 'owner' };
await api.setup();
const roles = await api.op('roles.list', {}, O);
const shell = await api.op('app.shell', {}, O);
const codes = ['server', 'cook', 'host', 'cashier', 'bartender', 'manager'];
const browser = await chromium.launch();
for (const code of codes) {
  const email = `${code}@restaurant.test`;
  const su = await api.op('auth.signup', { name: code.charAt(0).toUpperCase() + code.slice(1) + ' Member', email, password: 'demo-pass-1' }, { as: 'anon' });
  await api.op('members.update', { member: su.member.id, role: roles.find((r) => r.code === code).id }, { as: 'owner', pin: true });
  const login = await api.op('auth.login', { email, password: 'demo-pass-1' }, { as: 'anon' });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), login.token);
  const page = await ctx.newPage();
  const denied = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/ops/') && r.status() === 403) denied.push(r.url().replace(BASE, ''));
  });
  await page.goto(BASE + '/#/home', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  const links = await page.$$eval('nav a[href^="#/"]', (as) => [...new Set(as.map((a) => a.getAttribute('href')))]);
  for (const href of ['#/inbox', ...links]) {
    await page.evaluate((h) => (window.location.hash = h), href);
    await page.waitForTimeout(1300);
  }
  t(`a ${code} member opens Home, the Inbox and ${links.length} places with no 403`, denied.length === 0, denied.slice(0, 8));
  await ctx.close();
}
await browser.close();
t('stock, reach and team are shipped for this check', ['stock', 'reach', 'team'].every((m) => shell.modules.includes(m) || (m === 'reach' && shell.modules.includes('guests'))), shell.modules);
const failed = results.filter((r) => !r.ok);
console.log('\nintegration-2 rights: ' + (results.length - failed.length) + '/' + results.length + ' passed');
if (failed.length > 0) {
  console.log('failed: ' + failed.map((f) => f.name).join('; '));
  process.exitCode = 1;
}
