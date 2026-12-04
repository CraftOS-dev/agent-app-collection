// Research wherever people wait in Added with nothing working on them (scratch only, writes):
// A. the owner's live state: a draft with 10 queued people and no requests; B. a running outreach with queued
// people and no prepare ask (Prepare automatically off). Every place offers Research; pressing it asks and the
// request state shows.  APP=<scratch app dir> (fresh database) node research.mjs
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
const ten = Array.from({ length: 10 }, (_, i) => `Person ${i + 1} <p${i + 1}@freight${i + 1}.example>`).join('\n');

await api.op('setup.init', { timezone: 'Asia/Tokyo' }).catch(() => undefined);
// A. A draft with 10 people, no requests.
const a = await api.op('outreach.create', { goal: 'Freight CTOs in Japan' });
await api.op('people.add', { outreach: a.outreach.id, text: ten });
ok((await rows()).length === 0, 'A: no requests yet');

const browser = await chromium.launch({ headless: true });
const { page, errors } = await open(browser, { width: 1440, height: 900 });
const text = (sel) => page.locator(sel).first().textContent().catch(() => '');
await page.goto(BASE + '#/');
await settle(page, 1500);
ok(/Research 10/.test((await text('[data-oo-track]')) ?? ''), 'A Home: Research 10 under Added');
const waitingText = await page.evaluate(() => [...document.querySelectorAll('section')].find((x) => x.querySelector('h2')?.textContent?.startsWith('Waiting for you'))?.textContent ?? '');
ok(/10 people waiting for research, Freight CTOs in Japan/.test(waitingText) && /Research/.test(waitingText), 'A Home Waiting for you: ' + waitingText);
await shot(page, 'research_home_draft_1440_light', false);
await page.goto(BASE + '#/outreach/' + a.outreach.id);
await settle(page, 1500);
ok(/Research 10 people/.test((await text('header')) ?? ''), 'A Outreach page header: Research 10 people');
await page.locator('[data-oo-station="added"]').click();
await page.waitForTimeout(500);
ok(/Research 10/.test((await text('[data-oo-popover="added"]')) ?? ''), 'A Added popover: Research 10');
await page.keyboard.press('Escape');
await page.locator('[data-oo-station="research"]').click();
await page.waitForTimeout(500);
ok(/Research now/.test((await text('[data-oo-popover="research"]')) ?? ''), 'A Research popover: Research now');
await page.keyboard.press('Escape');
await shot(page, 'research_one_draft_1440_light', false);
// Press it under Added on the Outreach page: the draft starts and your AI agent is asked.
await page.locator('[data-oo-track] [data-oo-research]').first().click();
await sleep(2500);
const st = (await api.op('outreach.get', { outreach: a.outreach.id, brief: true })).outreach.status;
ok(st === 'running', 'A: Research started the draft (' + st + ')');
ok((await rows()).some((r) => r.trigger === 'prepare_people' && r.status === 'pending'), 'A: your AI agent was asked to research');
await page.waitForTimeout(1000);
const chip = (await text('[data-oo-chip]')) ?? '';
ok(/Sent|Working on it/.test(chip) && (await page.locator('[data-oo-track] [data-oo-research]').count()) === 0, 'A: the request state shows, no Research while it is on its way: ' + chip);
await shot(page, 'research_one_sent_1440_light', false);

// B. A running outreach with queued people and no prepare ask (Prepare automatically off).
await api.op('settings.update', { agent: { prepare_auto: false, replies_auto: true } });
const b = await api.op('outreach.create', { goal: 'Design partners for the ledger API' });
await api.op('people.add', { outreach: b.outreach.id, text: 'Ana Ruiz <ana@ledgerly.example>\nBo Chen <bo@paylane.example>\nCai Li <cai@coinbridge.example>' });
await api.op('outreach.start', { outreach: b.outreach.id });
await sleep(500);
await page.goto(BASE + '#/outreach/' + b.outreach.id);
await settle(page, 1500);
ok(/Research 3 people/.test((await text('header')) ?? ''), 'B Outreach page header: Research 3 people');
await page.goto(BASE + '#/');
await settle(page, 1500);
const homeWaiting = await page.evaluate(() => [...document.querySelectorAll('section')].find((x) => x.querySelector('h2')?.textContent?.startsWith('Waiting for you'))?.textContent ?? '');
ok(/3 people waiting for research, Design partners for the ledger API/.test(homeWaiting), 'B Home Waiting for you: ' + homeWaiting);
await shot(page, 'research_home_running_1440_light', false);
const before = (await rows()).length;
await page.locator('section', { has: page.locator('h2', { hasText: /^Waiting for you$/ }) }).locator('button', { hasText: 'Research' }).first().click();
await sleep(2000);
const bp = (await api.op('outreach.get', { outreach: b.outreach.id })).agent.pending.find((x) => x.trigger === 'prepare_people');
ok((await rows()).length > before || (bp !== undefined && bp.queued), 'B: Research from Waiting for you asked your AI agent (' + (bp === undefined ? 'none' : bp.queued ? 'queued behind the platform cooldown' : 'fired') + ')');
await page.goto(BASE + '#/outreach/' + b.outreach.id);
await settle(page, 1500);
const chipB = (await text('[data-oo-chip]')) ?? '';
ok(/Sent|Working on it/.test(chipB) && !/Research 3 people/.test((await text('header')) ?? ''), 'B: the request state shows and Research leaves the header: ' + chipB);
ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails === 0 ? 'research ok' : `${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
