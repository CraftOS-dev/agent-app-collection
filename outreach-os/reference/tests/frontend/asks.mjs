// Your AI agent's asks, live (scratch only, writes): the request rows are set pending, claimed, rejected and
// left a minute, and every screen that shows an ask must follow: Sent, Working on it, Stopped (the row's error,
// Ask again), Not started yet (after 60 s, Ask again), and Home's Waiting for you rows.
//   APP=<scratch app dir> node asks.mjs
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { BASE, PORT, chromium, open, settle, shot } from './lib.mjs';

const APP = process.env.APP;
if (!APP) throw new Error('APP=<scratch app dir> is required');
const { client } = await import(pathToFileURL(join(APP, 'tools/dev/api.mjs')).href);
const { simulate } = await import(pathToFileURL(join(APP, 'tools/dev/agent_sim.mjs')).href);
const api = client({ port: PORT, app: APP });
const token = readFileSync(join(APP, '.agent-token'), 'utf8').trim();
const H = { 'X-A2App-Token': token, 'content-type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const setRow = async (id, body) => {
  const r = await fetch(`http://127.0.0.1:${PORT}/api/collections/agent_requests/records/${id}`, { method: 'PATCH', headers: H, body: JSON.stringify(body) });
  if (r.status >= 400) throw new Error('agent_requests ' + id + ' ' + r.status + ' ' + (await r.text()));
};
const rows = async () => (await (await fetch(`http://127.0.0.1:${PORT}/api/collections/agent_requests/records?perPage=200&sort=-created`, { headers: H })).json()).items ?? [];

let fails = 0;
const ok = (c, m) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m);
  if (!c) fails++;
};
const STOP = 'Your AI agent stopped: the company sites could not be read. Ask again later.';

const T0 = Date.now();
await api.op('setup.init', { timezone: 'Asia/Tokyo' }).catch(() => undefined);
await api.op('settings.update', { send_start: '00:00', send_end: '23:59', send_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], gap_minutes: 1 });
// A person in Review first (the agent simulator prepares them), for Ask for changes later.
const m0 = await api.op('outreach.create', { goal: 'Podcast guests' });
await api.op('people.add', { outreach: m0.outreach.id, text: 'Ivan Horak <ivan@moravaservis.example>' });
await api.op('outreach.start', { outreach: m0.outreach.id });
for (let i = 0; i < 4; i++) await simulate({ port: PORT, app: APP }, { only: (r) => r.trigger === 'prepare_people' });
const made = await api.op('outreach.create', { goal: 'Logistics CTOs in Japan\nRoute planning for freight companies.' });
const oid = made.outreach.id;
await api.op('people.add', { outreach: oid, text: 'Aiko Tanaka <aiko@acmefreight.example>\nKenji Sato <kenji@tokai.example>' });
await api.op('outreach.start', { outreach: oid });
await api.op('people.find', { outreach: oid, audience: 'CTOs of freight companies in Japan', count: 5 });
// The prepare trigger frees up when the first outreach's ask lands (the minute job at the latest).
let list = await rows();
for (let i = 0; i < 80 && !list.some((r) => r.trigger === 'prepare_people' && r.status === 'pending'); i++) {
  await sleep(1000);
  list = await rows();
}
console.log('prepare pending after ' + Math.round((Date.now() - T0) / 1000) + ' s');
const prep = list.find((r) => r.trigger === 'prepare_people' && r.status === 'pending');
const find = list.find((r) => r.trigger === 'find_people');
ok(prep !== undefined && find !== undefined, 'prepare_people and find_people were asked (' + list.map((r) => r.trigger + ':' + r.status).join(', ') + ')');

const browser = await chromium.launch({ headless: true });
const { page, errors } = await open(browser, { width: 1440, height: 900 });
const state = (sel) => page.evaluate((s) => [...document.querySelectorAll(s + ' [data-oo-ask]')].map((e) => e.getAttribute('data-oo-ask') + ':' + e.textContent).join(' | '), sel);

// 1. Sent (pending, under a minute): the track's chip, and the find line under Find people.
const chipOf = () => page.evaluate(() => (document.querySelector('[data-oo-chip]')?.getAttribute('data-oo-chip') ?? '') + ':' + (document.querySelector('[data-oo-chip]')?.textContent ?? ''));
await page.goto(BASE + '#/outreach/' + oid + '?tab=people');
await settle(page, 1200);
let s = await state('main');
ok(/sent:Sent/.test(s) && /^sent:/.test(await chipOf()), 'outreach page shows Sent (find line, chip): ' + s + ' / ' + (await chipOf()));
await shot(page, 'ask_sent', false);

// 2. Working on it (claimed): the chip turns, live, no reload; the research station has no Ask again.
await setRow(prep.id, { status: 'claimed', claimed_by: 'test' });
await page.waitForFunction(() => document.querySelector('[data-oo-chip="working"]') !== null, null, { timeout: 6000 }).catch(() => undefined);
ok(/^working:.*Working on it/.test(await chipOf()), 'prepare claimed: chip Working on it: ' + (await chipOf()));
await page.locator('[data-oo-station="research"]').click();
await page.waitForTimeout(500);
let pop = (await page.locator('[data-oo-popover="research"]').textContent()) ?? '';
ok(/Working on it/.test(pop) && !/Ask again/.test(pop), 'research popover: Working on it, no Ask again: ' + pop);
await page.keyboard.press('Escape');

// 3. Stopped (rejected with an error): chip and badge, the error as given with Ask again; Home gets the row.
await setRow(prep.id, { status: 'rejected', error: STOP });
await page.waitForFunction(() => document.querySelector('[data-oo-chip="stopped"]') !== null, null, { timeout: 6000 }).catch(() => undefined);
ok(/^stopped:/.test(await chipOf()) && (await page.locator('[data-oo-agent-badge="stopped"]').count()) === 1, 'prepare rejected: chip Stopped, red badge on its station: ' + (await chipOf()));
await page.locator('[data-oo-chip]').click();
await page.waitForTimeout(500);
pop = (await page.locator('[data-oo-popover]').textContent()) ?? '';
ok(pop.includes(STOP) && /Ask again/.test(pop), 'the chip opens the station with the error and Ask again: ' + pop);
await shot(page, 'ask_stopped', false);
await page.keyboard.press('Escape');
const waitingText = () => page.evaluate(() => [...document.querySelectorAll('section')].find((x) => x.querySelector('h2')?.textContent?.startsWith('Waiting for you'))?.textContent ?? '');
await page.goto(BASE + '#/');
await settle(page, 1500);
let home = await waitingText();
ok(/Your AI agent stopped on Prepare people for Logistics CTOs in Japan/.test(home) && /Ask again/.test(home), 'Home Waiting for you has the stopped row with Ask again: ' + home);
ok(!/24 hours/.test(await page.evaluate(() => document.body.textContent ?? '')), 'no 24-hour wording on Home');
await shot(page, 'ask_home_stopped', false);

// 4. Not started yet: the find request left pending a minute.
const left = 62000 - (Date.now() - Date.parse(find.created.replace(' ', 'T')));
if (left > 0) {
  console.log(`waiting ${Math.ceil(left / 1000)} s for Not started yet...`);
  await sleep(left);
}
await page.goto(BASE + '#/outreach/' + oid + '?tab=people');
await settle(page, 1200);
s = await state('main');
ok(/waiting:Not started yetAsk again/.test(s), 'after a minute find shows Not started yet with Ask again: ' + s);
await shot(page, 'ask_waiting', false);
await page.goto(BASE + '#/');
await settle(page, 1500);
home = await waitingText();
ok(/Your AI agent has not started Find people for Logistics CTOs in Japan/.test(home), 'Home Waiting for you has the not-started row: ' + home);
await shot(page, 'ask_home_waiting', false);

// 5. Ask again from Home (the same operation): a new request replaces the old one and the row leaves.
const again = page.locator('section', { has: page.locator('h2', { hasText: /^Waiting for you$/ }) }).locator('button', { hasText: 'Ask again' }).last();
const before = (await rows()).length;
await again.click();
await sleep(2000);
const after = await rows();
ok(after.length > before, 'Ask again fired a new request (' + before + ' -> ' + after.length + ')');
home = await waitingText();
ok(!/has not started Find people/.test(home), 'the not-started row left Waiting for you: ' + home);
// A second ask under 10 s: the server's plain words, as given.
const prepAgain = page.locator('section', { has: page.locator('h2', { hasText: /^Waiting for you$/ }) }).locator('button', { hasText: 'Ask again' }).first();
await prepAgain.click();
await sleep(600);
await page.goto(BASE + '#/outreach/' + oid + '?tab=people');
await settle(page, 1000);
const twice = page.locator('main [data-oo-ask] button', { hasText: 'Ask again' }).first();
if ((await twice.count()) > 0) {
  await twice.click();
  await sleep(700);
  const toastText = await page.evaluate(() => [...document.querySelectorAll('[role="alert"], [role="status"]')].map((e) => e.textContent).join(' | '));
  console.log('second ask under 10 s: ' + toastText.slice(0, 200));
}

// 5b. agent.cannot on the record: Stopped with the agent's reason, Ask again.
const newFind = after.find((r) => r.trigger === 'find_people' && r.status === 'pending');
if (newFind !== undefined) {
  await setRow(newFind.id, { status: 'claimed', claimed_by: 'test' });
  await api.op('agent.cannot', { trigger: 'find_people', record: oid, reason: 'Could not find public emails for CTOs of freight companies in Japan.' }, { as: 'agent' });
  await page.goto(BASE + '#/outreach/' + oid + '?tab=people');
  await settle(page, 1200);
  s = await state('main');
  ok(/stopped:[^|]*Could not find public emails[^|]*Ask again/.test(s), 'agent.cannot shows Stopped with the reason and Ask again: ' + s);
  await shot(page, 'ask_cannot', false);
}

// 6. Review: Ask for changes on a card: Sent, Working on it, Stopped unlocks the card with Ask again.
const cards = await api.op('emails.list', { status: 'review' });
const c = cards.cards.find((x) => x.type === 'person');
if (c !== undefined) {
  await api.op('emails.redraft', { person: c.person.id, instruction: 'Shorter, mention the Osaka route' });
  await sleep(300);
  const red = (await rows()).find((r) => r.trigger === 'redraft_email' && r.status === 'pending');
  await page.goto(BASE + '#/review');
  await settle(page, 1200);
  // The parked card is last: walk to it.
  for (let i = 0; i < 6; i++) {
    if ((await page.locator('[data-oo-card] [data-oo-ask]').count()) > 0) break;
    await page.keyboard.press('j');
    await page.waitForTimeout(250);
  }
  s = await state('[data-oo-card]');
  ok(/sent:Sent|waiting/.test(s), 'review card parked shows Sent: ' + s);
  if (red !== undefined) {
    await setRow(red.id, { status: 'claimed', claimed_by: 'test' });
    await page.waitForFunction(() => document.querySelector('[data-oo-card] [data-oo-ask="working"]') !== null, null, { timeout: 6000 }).catch(() => undefined);
    s = await state('[data-oo-card]');
    ok(/working:Working on it/.test(s), 'review card claimed shows Working on it: ' + s);
    await setRow(red.id, { status: 'rejected', error: STOP });
    await page.waitForFunction(() => document.querySelector('[data-oo-card] [data-oo-ask="stopped"]') !== null, null, { timeout: 6000 }).catch(() => undefined);
    s = await state('[data-oo-card]');
    const approve = await page.locator('[data-oo-card] footer button', { hasText: 'Approve' }).first().isEnabled().catch(() => false);
    ok(s.includes(STOP) && /Ask again/.test(s) && approve, 'review card rejected: error, Ask again, and the card is unlocked: ' + s);
    await shot(page, 'ask_review_stopped', false);
  }
} else ok(false, 'no review card to test');

// 7. The record wins: the work landed (find-done) and then the row was rejected: Done, not Stopped.
await sleep(10500);
await api.op('people.find', { outreach: oid, audience: 'CTOs of freight companies in Japan', count: 3 });
await sleep(500);
const fr = (await rows()).find((r) => r.trigger === 'find_people' && r.status === 'pending');
if (fr !== undefined) {
  await setRow(fr.id, { status: 'claimed', claimed_by: 'test' });
  await api.op('people.find-done', { outreach: oid, found: 0 }, { as: 'agent' });
  await setRow(fr.id, { status: 'rejected', error: 'Your AI agent ended without finishing this request.' });
  await page.goto(BASE + '#/');
  await settle(page, 600);
  await page.goto(BASE + '#/outreach/' + oid + '?tab=people');
  await settle(page, 1500);
  await page.waitForFunction(() => document.querySelector('main [data-oo-ask="done"]') !== null, null, { timeout: 8000 }).catch(() => undefined);
  s = await state('main');
  ok(/done:Done/.test(s) && !s.includes('ended without finishing'), 'landed work wins over a rejected row (Done): ' + s);
} else ok(false, 'no find request for the precedence check');

ok(errors.filter((e) => !/409/.test(e)).length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails === 0 ? 'asks ok' : `${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
