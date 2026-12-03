// The public feedback page in a real browser on a 360 px phone (BUILD_SPEC
// 0.4, review requests never gate): the outlet's public review links are on
// the screen before a score, after a score of 1, 2, 3, 4 and 5, and for a
// guest who never answers; one tap records the score; the e-receipt and the
// printed receipt carry the feedback link and the review links. Run on a
// set-up outlet with review sites (after seed or shots).
//   node feedback_e2e.mjs <app dir> <port>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3248);
const BASE = 'http://127.0.0.1:' + port;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const O = { as: 'owner' };

const links = (await api.op('reach.links', { outlet: (await api.op('outlets.list', {}, O))[0].id }, { as: 'anon' })).links;
t('the outlet has public review links to show', links.length >= 1, links);
const items = await api.op('menu.grid', {}, O);
const item = items.items[0].id;
const sales = [];
for (let i = 0; i < 6; i++) {
  const c = await api.op('checks.open', { mode: 'counter', lines: [{ item, qty: 1 }] }, O);
  const paid = await api.op('checks.pay', { check: c.id, payments: [{ tender: 'card', ref: 'e2e' }] }, O);
  const sale = await api.op('sales.get', { sale: paid.sale.id }, O);
  const r = await api.op('reach.receipt', { token: sale.token }, { as: 'anon' });
  sales.push({ id: sale.id, receipt: sale.token, feedback: r.feedback });
}

const errors = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
const visible = async () => {
  let n = 0;
  for (const l of links) if (await page.locator(`a[href="${l.url}"]`).isVisible().catch(() => false)) n++;
  return n;
};

await page.goto(BASE + '/#/p/feedback/' + sales[0].feedback, { waitUntil: 'load' });
await page.getByRole('radiogroup').waitFor({ timeout: 10000 });
t('a guest who never answers sees every public review link', (await visible()) === links.length);
for (let s = 1; s <= 5; s++) {
  await page.goto(BASE + '/#/p/feedback/' + sales[s].feedback, { waitUntil: 'load' });
  await page.getByRole('radiogroup').waitFor({ timeout: 10000 });
  const before = await visible();
  await page.getByRole('radio', { name: s + ' of 5' }).click();
  await page.waitForTimeout(700);
  const after = await visible();
  const pub = await api.op('feedback.public', { token: sales[s].feedback }, { as: 'anon' });
  t(`score ${s}: the links are there before (${before}) and after (${after}), and one tap records it`, before === links.length && after === links.length && pub.score === s, { before, after, score: pub.score });
  if (s === 2) {
    await page.getByRole('textbox').fill('Soup was cold');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.waitForTimeout(700);
    const thanks = await page.getByRole('heading', { name: 'Thank you' }).isVisible();
    const pub2 = await api.op('feedback.public', { token: sales[s].feedback }, { as: 'anon' });
    t('the comment is sent and the links stay after Thank you', thanks && pub2.comment === 'Soup was cold' && (await visible()) === links.length, { thanks, c: pub2.comment });
  }
}
const n = await api.op('notifications.list', {}, O);
const list = n.notifications ?? n.items ?? [];
t('a score of 1 or 2 also reached a manager privately', list.filter((x) => x.kind === 'feedback').length >= 2, list.slice(0, 3).map((x) => x.title));

await page.goto(BASE + '/#/register/receipt/' + sales[0].receipt, { waitUntil: 'load' });
await page.waitForTimeout(1500);
const fbLink = await page.locator(`a[href$="#/p/feedback/${sales[0].feedback}"]`).isVisible().catch(() => false);
t('the e-receipt carries the feedback link and the review links', fbLink && (await visible()) === links.length, { fbLink });
await ctx.close();

const ctx2 = await browser.newContext({ viewport: { width: 400, height: 1400 } });
const tok = (await api.login('owner@restaurant.test')).token;
await ctx2.addInitScript((x) => window.localStorage.setItem('ro.session', x), tok);
const p2 = await ctx2.newPage();
p2.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await p2.goto(BASE + '/#/print/register/receipt/' + sales[0].id, { waitUntil: 'load' });
await p2.waitForTimeout(2000);
const printed = await p2.evaluate((u) => document.body.innerText.includes(u), links[0].url);
const qr = await p2.locator('img[alt="How was your visit?"]').count();
t('the printed receipt carries the feedback QR code and the review links', printed && qr === 1, { printed, qr });
await ctx2.close();
await browser.close();
t('no console errors', errors.length === 0, errors.slice(0, 5));
done('feedback e2e');
