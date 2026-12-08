/**
 * The final bug hunt's frontend items (final/BUG_FINDINGS.md), on the demo seed:
 *
 *   B6  All leads: the table scrolls sideways inside its panel (the page never does), the header follows,
 *       the first column stays; nothing is clipped.
 *   B7  An ask the app holds (no sent_at) reads "Queued": quiet, no Ask again, no Waiting for you row;
 *       "Not started yet" with Ask again only 60 s after sent_at. Until the backend answers sent_at, the
 *       answers are rewritten in the browser (page.route) to give each pending entry one.
 *   B9  The Approve all question closes, answered No, when the page changes.
 *   B10 Review: the Edit button and the E key both put the caret in the email's body.
 *   B11 New outreach: How many leads 0 becomes 5 (an empty field keeps 50).
 *
 * 1440 and 390, light and dark; console clean.   APP=<scratch app dir> node bugfix.mjs
 */
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BASE, PORT, chromium, open, settle, shot, theme } from './lib.mjs';

const APP = process.env.APP ?? fileURLToPath(new URL('../app/', import.meta.url));
const { client } = await import(pathToFileURL(join(APP, 'tools/dev/api.mjs')).href);
const api = client({ port: PORT, app: APP });
const fails = [];
const check = (ok, what) => {
  if (!ok) fails.push(what);
  console.log((ok ? 'ok   ' : 'FAIL ') + what);
};

await api.op('settings.update', { demo: false });
const home = await api.op('app.home', {});
const one = home.outreaches.find((o) => o.name.startsWith('Logistics CTOs'));
// Two asks out for the outreach (the plan and the analysis), so the screens have something to show.
await api.op('plans.request', { outreach: one.id }).catch(() => undefined);
await api.op('results.request', { outreach: one.id }).catch(() => undefined);

/** Give every pending agent entry in an answer a sent_at (ms ago), or take it away (null). */
function withSent(body, ago) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (v === null || typeof v !== 'object') return v;
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = walk(x);
    const entry = 'request' in o && 'error' in o && 'queued' in o && ('done_at' in o || 'trigger' in o);
    if (entry && (o.done_at ?? '') === '' && (o.request !== '' || o.queued === true)) {
      if (ago === null) delete o.sent_at;
      else o.sent_at = new Date(Date.now() - ago).toISOString();
    }
    return o;
  };
  return walk(body);
}

async function sentMode(page, ago) {
  await page.unroute('**/api/ops/**').catch(() => undefined);
  await page.route('**/api/ops/**', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    let body;
    try {
      body = await res.json();
    } catch {
      return route.fulfill({ response: res });
    }
    return route.fulfill({ response: res, json: withSent(body, ago) }).catch(() => undefined);
  });
}

const browser = await chromium.launch({ headless: true });
for (const [w, s] of [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']]) {
  const tag = `${w}_${s}`;
  const { page, errors, ctx } = await open(browser, { width: w, height: 900, scheme: s, mobile: w < 500 });
  await page.goto(BASE + '#/');
  await settle(page, 300);
  await theme(page, 'craftbot', s);

  // B6: All leads.
  for (const width of w > 500 ? [1280, w] : [w]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(BASE + '#/outreach?view=leads');
    await settle(page, 1500);
    const r = await page.evaluate(() => {
      const main = document.querySelector('#oo-main');
      const table = document.querySelector('[role="table"][aria-label="People"]');
      const body = table?.querySelector('.overflow-x-auto');
      return { page: main.scrollWidth - main.clientWidth, side: body ? body.scrollWidth - body.clientWidth : -1, desktop: body ? body.getBoundingClientRect().width > 0 : false };
    });
    check(r.page === 0, `${tag} @${width}: the page never scrolls sideways (${r.page})`);
    if (r.desktop) {
      const last = page.locator('[role="table"][aria-label="People"] [role="columnheader"]').filter({ hasText: 'Last activity' });
      const name = page.locator('[role="table"][aria-label="People"] .overflow-x-auto [role="row"] [role="cell"]').first();
      const before = await name.boundingBox();
      await page.evaluate(() => {
        const b = document.querySelector('[role="table"][aria-label="People"] .overflow-x-auto');
        b.scrollLeft = b.scrollWidth;
        b.dispatchEvent(new Event('scroll'));
      });
      await page.waitForTimeout(200);
      const panel = await page.locator('section[aria-label="People"]').boundingBox();
      const lb = await last.boundingBox();
      const after = await name.boundingBox();
      check(lb !== null && lb.x + lb.width <= panel.x + panel.width + 1 && lb.x >= panel.x, `${tag} @${width}: Last activity reachable inside the panel (scrolls ${r.side} px)`);
      check(before !== null && after !== null && Math.abs(before.x - after.x) <= 8, `${tag} @${width}: the first column stays put (row padding only, ${Math.round(before?.x ?? 0)} -> ${Math.round(after?.x ?? 0)})`);
      if (width === 1280 && s === 'light') await shot(page, `bf_leads_scrolled_${width}`, false);
    }
    await shot(page, `bf_leads_${width}_${s}`, false);
  }
  await page.setViewportSize({ width: w, height: 900 });

  // B7: Queued, Sent, Not started yet.
  for (const [mode, ago] of [['queued', null], ['sent', 20000], ['waiting', 120000]]) {
    await sentMode(page, ago);
    await page.goto(BASE + `#/outreach/${one.id}?tab=plan`);
    await settle(page, 1500);
    const asks = page.locator('[data-oo-ask]');
    const states = await asks.evaluateAll((els) => els.map((e) => e.getAttribute('data-oo-ask')));
    const again = await page.getByRole('button', { name: 'Ask again' }).count();
    check(states.length > 0 && states.every((x) => x === mode), `${tag}: ${mode === 'queued' ? 'no sent_at' : `sent ${ago / 1000} s ago`} reads ${states.join(', ')}`);
    check(mode === 'waiting' ? again > 0 : again === 0, `${tag}: Ask again ${mode === 'waiting' ? 'offered' : 'not offered'} (${again})`);
    if (mode !== 'sent') await shot(page, `bf_ask_${mode}_${tag}`, false);
    await page.goto(BASE + '#/');
    await settle(page, 1500);
    const rows = await page.getByText(/Your AI agent has not started/).count();
    check(mode === 'waiting' ? rows > 0 : rows === 0, `${tag}: ${mode}: Waiting for you rows for the asks ${rows}`);
  }
  await page.unroute('**/api/ops/**');

  // B9: the Approve all question goes when the page changes.
  await page.goto(BASE + `#/review?outreach=${one.id}`);
  await settle(page, 1200);
  const approveAll = page.getByRole('button', { name: /^Approve all/ });
  if ((await approveAll.count()) > 0 && (await approveAll.first().isVisible())) {
    const before = (await api.op('emails.list', { status: 'review', outreach: one.id })).cards?.length ?? null;
    await approveAll.first().click();
    await page.getByRole('dialog').waitFor({ timeout: 4000 });
    await page.evaluate(() => {
      window.location.hash = '#/replies';
    });
    await page.waitForTimeout(600);
    check((await page.getByRole('dialog').count()) === 0, `${tag}: the Approve all question closed on leaving Review`);
    const after = (await api.op('emails.list', { status: 'review', outreach: one.id })).cards?.length ?? null;
    check(before === after, `${tag}: nothing was approved (${before} -> ${after})`);
    if (w === 1440 && s === 'light') await shot(page, `bf_confirm_closed_${tag}`, false);
  } else check(w < 500, `${tag}: Approve all shown`);

  // B10: Edit and E put the caret in the body.
  if (w > 500) {
    await page.goto(BASE + '#/review');
    await settle(page, 1200);
    const focused = () => page.evaluate(() => (document.activeElement ? document.activeElement.tagName + ' ' + (document.activeElement.getAttribute('aria-label') ?? '') : ''));
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.waitForTimeout(400);
    const a = await focused();
    await page.keyboard.press('Escape');
    await page.locator('h1').first().click().catch(() => undefined);
    await page.waitForTimeout(300);
    await page.keyboard.press('e');
    await page.waitForTimeout(400);
    const b = await focused();
    check(a.startsWith('TEXTAREA') && a.includes('text') && a === b, `${tag}: Edit "${a}", E "${b}"`);
    await shot(page, `bf_edit_${tag}`, false);
    await page.keyboard.press('Escape');
  }

  // B11: How many leads 0 becomes 5.
  await page.goto(BASE + '#/new');
  await settle(page, 400);
  const t = page.getByRole('textbox', { name: 'How many leads' });
  await t.fill('0');
  await t.blur();
  check((await t.inputValue()) === '5', `${tag}: How many leads 0 -> ${await t.inputValue()}`);
  await t.fill('');
  await t.blur();
  check((await t.inputValue()) === '50', `${tag}: an empty field keeps 50 (${await t.inputValue()})`);
  await t.fill('0');
  await t.blur();
  await shot(page, `bf_leads_target_${tag}`, false);

  check(errors.length === 0, `${tag}: console clean ${errors.join(' | ')}`);
  await ctx.close();
}
await browser.close();
console.log(fails.length === 0 ? 'ALL OK' : `${fails.length} failed`);
process.exit(fails.length > 0 ? 1 : 0);
