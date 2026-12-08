// The key screens of the e2e in dark at 1024 and in light and dark at 390, after e2e.mjs on the same
// database (it reads <e2e out>/state.json): the floor picker, a table check with a seat allergy, the pay
// screen and its splits, the kitchen ticket, the order board, Home.
//   node keyshots.mjs <app dir> <port> <e2e out dir> <out dir>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg, E2E, OUT] = process.argv.slice(2);
const PORT = Number(portArg);
const BASE = `http://127.0.0.1:${PORT}`;
const st = JSON.parse(readFileSync(join(E2E, 'state.json'), 'utf8'));
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: PORT, app: appDir, owner: 'owner@example.com', password: 'password-123' });
api.setToken('owner@example.com', st.token);
mkdirSync(OUT, { recursive: true });
const errors = [];
const results = [];
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 300) : ''));
};
const browser = await chromium.launch();
/** What takes a payment: the tenders, the cash amounts, the keypad. */
const COMMIT = 'section[aria-label="Pay"] button.min-h-14, section[aria-label="Pay"] button[data-cash], section[aria-label="Pay"] [dir="ltr"] > button';

async function device(kind, W, H, theme) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: theme, hasTouch: true });
  await ctx.addInitScript((tok) => window.localStorage.setItem('ro.device', tok), st.devices[kind]);
  const p = await ctx.newPage();
  p.on('console', (m) => m.type() === 'error' && !/status of (403|409)/.test(m.text()) && errors.push(`${kind}: ${m.text()}`));
  p.on('pageerror', (e) => errors.push(`${kind}: pageerror ${e.message}`));
  await p.goto(BASE + '/#/', { waitUntil: 'load' });
  await p.waitForTimeout(1500);
  return { ctx, p };
}
const overflow = async (p) => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
const inView = async (p, sel) =>
  p.locator(sel).evaluateAll((els) => els.length > 0 && els.filter((e) => e.offsetParent !== null).every((e) => {
    const r = e.getBoundingClientRect();
    return r.bottom <= window.innerHeight + 0.5 && r.top >= 0 && r.height >= 47.5;
  }));

for (const [W, H, theme] of [
  [1024, 768, 'dark'],
  [390, 844, 'light'],
  [390, 844, 'dark'],
]) {
  const tag = `${W}.${theme}`;
  const shot = async (p, name) => {
    await p.waitForTimeout(500);
    await p.screenshot({ path: join(OUT, `${name}.${tag}.png`) });
    t(`${name} ${tag}: nothing wider than the window`, !(await overflow(p)));
  };
  // The register: switch in, the floor picker, a table check with a seat allergy, pay and its splits.
  const { ctx, p } = await device('register', W, H, theme);
  await p.click('button:has-text("Ben")');
  for (const k of st.benPin) await p.click(`button[aria-label="${k}"]`);
  if (st.benPin.length < 6) await p.keyboard.press('Enter');
  await p.waitForTimeout(1500);
  await p.click('button[title="Tables"]');
  await p.waitForTimeout(1500);
  await shot(p, 'floor-picker');
  const free = p.locator('button[aria-label*=", Free"]').first();
  await free.click();
  await p.waitForTimeout(500);
  await p.click('[role="dialog"] button:has-text("3")');
  await p.waitForTimeout(1200);
  await p.click('button[aria-label="Next seat"]');
  await p.click('button[aria-label="Allergy · Seat 2"]');
  await p.click('[role="dialog"] button:has-text("Peanuts")');
  await p.waitForTimeout(300);
  if (W === 390) await shot(p, 'allergy-dialog');
  await p.click('[role="dialog"] button:has-text("Mark allergy")');
  await p.waitForTimeout(600);
  await p.click('[role="tab"]:has-text("Mains")');
  await p.click('section[aria-label="Menu"] button:has-text("Satay")');
  await p.click('[role="tab"]:has-text("Drinks")');
  await p.click('section[aria-label="Menu"] button:has-text("Iced tea")');
  await p.waitForTimeout(1200);
  await shot(p, 'table-check');
  await p.click('section[aria-label="Check"] button:has-text("Pay")');
  await p.waitForTimeout(1200);
  await shot(p, 'pay');
  t(`pay ${tag}: every tender, cash amount and key in view, 48 px or more`, await inView(p, COMMIT));
  await p.click('section[aria-label="Pay"] [role="radiogroup"] button:has-text("Even"), section[aria-label="Pay"] button:has-text("Even")');
  await p.waitForTimeout(600);
  await shot(p, 'pay-even');
  t(`pay even ${tag}: "Split into" in view`, await inView(p, 'section[aria-label="Pay"] button:has-text("Split into")'));
  await p.click('section[aria-label="Pay"] button:has-text("Split into")');
  await p.waitForTimeout(1200);
  await shot(p, 'pay-even-share');
  t(`pay even share ${tag}: the tenders, cash amounts and keys in view`, await inView(p, COMMIT));
  await p.click('section[aria-label="Pay"] button:has-text("Items")');
  await p.waitForTimeout(600);
  await shot(p, 'pay-items');
  t(`pay by items ${tag}: "Split off and pay" in view`, await inView(p, 'section[aria-label="Pay"] button:has-text("Split off")'));
  await p.click('section[aria-label="Pay"] button:has-text("Whole")');
  await p.waitForTimeout(400);
  // Leave the check open and send it, for the kitchen ticket.
  await p.click('button[aria-label="Back to the check"]').catch(() => undefined);
  await p.waitForTimeout(500);
  const sendBtn = p.locator('section[aria-label="Check"] button:has-text("Send")');
  if ((await sendBtn.count()) > 0 && (await sendBtn.isEnabled())) await sendBtn.click();
  await p.waitForTimeout(1200);
  await ctx.close();

  const k = await device('kitchen', W, H, theme);
  await k.p.waitForTimeout(1500);
  await shot(k.p, 'kitchen');
  await k.ctx.close();
  const b = await device('board', W, H, theme);
  await shot(b.p, 'board');
  t(`board ${tag}: no bar`, (await b.p.locator('header[data-ro-shell-chrome]').count()) === 0);
  await b.ctx.close();

  const octx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: theme, hasTouch: W <= 1024 });
  await octx.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), st.token);
  const o = await octx.newPage();
  o.on('pageerror', (e) => errors.push(`owner: pageerror ${e.message}`));
  await o.goto(BASE + '/#/home', { waitUntil: 'load' });
  await o.waitForTimeout(2500);
  await shot(o, 'home');
  await o.goto(BASE + '/#/register', { waitUntil: 'load' });
  await o.waitForTimeout(2000);
  await o.click('button[title="Tables"]').catch(() => undefined);
  await o.waitForTimeout(1200);
  await shot(o, 'backoffice-register');
  await octx.close();
}
// Leave nothing open for later runs on this database: void the open checks.
for (const c of (await api.op('checks.list', { status: 'open' }, { as: 'owner' })).checks) await api.call('checks.void', { check: c.id, void_reason: 'mistake' }, { as: 'owner' });
console.log('console errors:', errors.length === 0 ? 'none' : errors.join(' | '));
const failed = results.filter((r) => !r.ok);
console.log(`\nkey shots: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0 || errors.length > 0) process.exitCode = 1;
await browser.close();
