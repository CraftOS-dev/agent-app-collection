// The owner's live state (TRACK.md): one draft outreach, 0 people, a find request nobody picked up. Home and the
// Outreach page show real data only (no sample people), the agent chip and the Added badge go from Sent to Not
// started yet after a minute, the Added popover offers Ask again, and Ask again fires a new request.
//   APP=<scratch app dir> (fresh database) node empty_draft.mjs
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { BASE, PORT, chromium, open, settle, shot } from './lib.mjs';

const APP = process.env.APP;
const { client } = await import(pathToFileURL(join(APP, 'tools/dev/api.mjs')).href);
const api = client({ port: PORT, app: APP });
const token = readFileSync(join(APP, '.agent-token'), 'utf8').trim();
const rows = async () => (await (await fetch(`http://127.0.0.1:${PORT}/api/collections/agent_requests/records?perPage=200&sort=-created`, { headers: { 'X-A2App-Token': token } })).json()).items ?? [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m);
  if (!c) fails++;
};

await api.op('setup.init', { timezone: 'Asia/Tokyo' }).catch(() => undefined);
const made = await api.op('outreach.create', { goal: 'Freight CTOs in Japan' });
const oid = made.outreach.id;
await api.op('people.find', { outreach: oid, audience: 'CTOs of freight companies in Japan', count: 10 });
const t0 = Date.now();
await sleep(500);
ok((await rows()).some((r) => r.trigger === 'find_people' && r.status === 'pending'), 'find_people asked and pending');

const browser = await chromium.launch({ headless: true });
for (const scheme of ['light', 'dark']) {
  const { page, errors, ctx } = await open(browser, { width: 1440, height: 900, scheme });
  await page.goto(BASE + '#/');
  await settle(page, 1500);
  ok((await page.locator('[data-oo-track="demo"]').count()) === 0 && (await page.locator('[data-oo-track="live"]').count()) === 1, `${scheme}: Home shows the live track, no sample people`);
  const chip = (await page.locator('[data-oo-chip]').textContent()) ?? '';
  ok(/Your AI agent(Sent|Not started yet)/.test(chip), `${scheme}: chip: ${chip}`);
  ok((await page.locator('[data-oo-agent-badge]').count()) === 1, `${scheme}: one agent badge on the track (Added)`);
  ok((await page.locator('[data-oo-station="added"] ~ * button, [data-oo-track] button', { hasText: 'New outreach' }).count()) >= 1, `${scheme}: Added carries New outreach`);
  if (scheme === 'light') await shot(page, 'draft_home_sent_1440_light', false);
  if (scheme === 'light') {
    const left = 62000 - (Date.now() - t0);
    if (left > 0) await sleep(left);
  }
  await page.goto(BASE + '#/');
  await settle(page, 1500);
  const chip2 = (await page.locator('[data-oo-chip]').textContent()) ?? '';
  ok(/Not started yet/.test(chip2), `${scheme}: after a minute the chip says ${chip2}`);
  ok((await page.locator('[data-oo-agent-badge="waiting"]').count()) === 1, `${scheme}: Added badge is Not started yet`);
  await page.locator('[data-oo-chip]').click();
  await page.waitForTimeout(600);
  const pop = (await page.locator('[data-oo-popover="added"]').textContent()) ?? '';
  ok(/Not started yet/.test(pop) && /Ask again/.test(pop), `${scheme}: the chip opens Added with Ask again: ${pop}`);
  await shot(page, `draft_home_popover_1440_${scheme}`, false);
  await page.keyboard.press('Escape');
  await page.goto(BASE + '#/outreach/' + oid);
  await settle(page, 1500);
  ok((await page.locator('[data-oo-track="live"]').count()) === 1, `${scheme}: the Outreach page shows the live track`);
  await page.locator('[data-oo-station="added"]').click();
  await page.waitForTimeout(600);
  const pop2 = (await page.locator('[data-oo-popover="added"]').textContent()) ?? '';
  // people.find starts a draft (the server answers started): Start shows only while it is still a draft.
  const draft = (await api.op('outreach.get', { outreach: oid })).outreach.status === 'draft';
  ok((draft ? /Start/.test(pop2) : !/Start/.test(pop2)) && /Add people/.test(pop2) && /Ask again/.test(pop2), `${scheme}: Outreach page Added: ${draft ? 'Start, ' : ''}Add people, Ask again: ${pop2}`);
  await shot(page, `draft_one_popover_1440_${scheme}`, false);
  if (scheme === 'dark') {
    const before = (await rows()).length;
    await page.locator('[data-oo-popover="added"] button', { hasText: 'Ask again' }).click();
    await sleep(1500);
    ok((await rows()).length > before, 'Ask again fired a new request');
    await page.waitForTimeout(800);
    const chip3 = (await page.locator('[data-oo-chip]').textContent()) ?? '';
    ok(/Sent/.test(chip3), 'after Ask again the chip says ' + chip3);
  }
  ok(errors.length === 0, `${scheme}: no console errors` + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}
await browser.close();
console.log(fails === 0 ? 'empty draft ok' : `${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
