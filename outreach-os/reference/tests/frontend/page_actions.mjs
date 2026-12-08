// Every action of the outreach page's tabs (OUTREACH_PAGE.md checks), against the scratch backend: groups
// (new, edit, pause, resume, duplicate, delete, accept, find people), people (move to group, research, stop,
// remove), the brief (save on blur, preview follows), suggestions (apply shows the change, dismiss), plan and
// results asks, results range and CSV, settings override and reset, emails (approve, send me a test).
// Mutates the scratch data: re-seed afterwards.   ONE=<outreach id> node page_actions.mjs
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { BASE, PORT, chromium, open, settle } from './lib.mjs';

const ONE = process.env.ONE ?? '';
const APP = process.env.APP;
if (!APP) throw new Error('APP=<scratch app dir> is required');
const { client } = await import(pathToFileURL(join(APP, 'tools/dev/api.mjs')).href);
const api = client({ port: PORT, app: APP });
// Demo mode never asks your AI agent: turn it off (scratch copy with the mock bridge).
await api.op('settings.update', { demo: false });
// A new plan version from your AI agent: one suggested group and two suggestions to decide.
await api.op(
  'plans.save',
  {
    outreach: ONE,
    kind: 'plan',
    sections: JSON.stringify(['goal', 'audience', 'method', 'messaging', 'risks', 'success'].map((key) => ({ key, body: 'Section ' + key + ' of the second plan.' }))),
    groups: JSON.stringify([{ name: 'Operations directors, logistics', criteria: { roles: ['Director of Operations'], industries: ['Logistics'], seniority: ['director'] }, angle: 'Fewer hours on site reports for their teams.', target: 10 }]),
    suggestions: JSON.stringify([
      { reason: 'Follow-up 2 brings no replies so far; a third follow-up adds one more chance.', figures: { follow_up_2_replies: 0, sent: 6 }, action: { type: 'setting', key: 'followups', value: 3 } },
      { reason: 'The replied first emails average 74 words against 131 for the rest.', figures: { replied_words: 74, unreplied_words: 131 }, action: { type: 'brief', field: 'length', value: 'short' } },
    ]),
  },
  { as: 'agent' },
);
const browser = await chromium.launch({ headless: true });
const { page, errors } = await open(browser, { width: 1440, height: 900 });
let bad = 0;
const check = (ok, what) => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const tab = async (t) => {
  await page.goto(BASE + '#/outreach/' + ONE + (t === 'overview' ? '' : '?tab=' + t));
  await settle(page, 1200);
};
const seen = (loc, ms = 4000) => loc.first().waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
const gone = (loc, ms = 4000) => loc.first().waitFor({ state: 'detached', timeout: ms }).then(() => true, () => false);
/** The console errors since the last call (and clears them). */
const fresh = () => errors.splice(0, errors.length);
const card = (name) => page.locator('article[data-oo-group]').filter({ has: page.getByText(name, { exact: true }) });
const menu = async (name, item) => {
  await page.getByRole('button', { name: `More for ${name}` }).first().click();
  await page.getByRole('menuitem', { name: item }).click();
};

// Target groups
await tab('groups');
await page.getByRole('button', { name: 'New group' }).click();
await page.getByRole('textbox', { name: 'Group name' }).fill('Test group, actions');
await page.getByRole('textbox', { name: 'Angle' }).fill('Shorter reports for their field teams.');
await page.locator('[data-oo-group-editor]').getByRole('button', { name: 'Save' }).click();
check(await seen(card('Test group, actions')), 'groups: New group adds a card');
await menu('Test group, actions', 'Edit');
await page.getByRole('textbox', { name: 'Group name' }).fill('Test group, edited');
await page.locator('[data-oo-group-editor]').getByRole('button', { name: 'Save' }).click();
check(await seen(card('Test group, edited')), 'groups: Edit renames the card');
await menu('Test group, edited', 'Pause');
check(await seen(page.locator('article[data-oo-group="paused"]').filter({ hasText: 'Test group, edited' })), 'groups: Pause marks it paused');
await menu('Test group, edited', 'Resume');
check(await seen(page.locator('article[data-oo-group="active"]').filter({ hasText: 'Test group, edited' })), 'groups: Resume makes it active');
const before = await page.locator('article[data-oo-group]').filter({ hasText: 'Test group, edited' }).count();
await menu('Test group, edited', 'Duplicate');
await seen(page.locator('article[data-oo-group]').filter({ hasText: 'Test group, edited' }).nth(before), 5000);
const after = await page.locator('article[data-oo-group]').filter({ hasText: 'Test group, edited' }).count();
check(after === before + 1, `groups: Duplicate adds a copy (${before} to ${after})`);
for (let i = 0; i < after; i++) {
  const name = (await page.locator('article[data-oo-group]').filter({ hasText: 'Test group, edited' }).first().locator('header').innerText()).split('\n')[0].trim();
  await menu(name, 'Delete');
  const ok = page.getByRole('dialog').getByRole('button', { name: 'Delete' });
  if (await seen(ok, 1500)) await ok.click();
  await page.waitForTimeout(900);
}
check((await page.locator('article[data-oo-group]').filter({ hasText: 'Test group, edited' }).count()) === 0, 'groups: Delete removes the empty groups');
const suggested = page.locator('article[data-oo-group="suggested"]').first();
if ((await suggested.count()) > 0) {
  const name = (await suggested.locator('header').innerText()).split('\n')[0].trim();
  await suggested.getByRole('button', { name: 'Accept' }).click();
  check(await seen(page.locator('article[data-oo-group="active"]').filter({ hasText: name })), 'groups: Accept turns the suggested group active');
} else check(false, 'groups: no suggested group to accept');
const first = page.locator('article[data-oo-group="active"]').first();
await first.getByRole('button', { name: 'Find people' }).click();
check(await seen(first.locator('[data-oo-ask]')), 'groups: Find people shows its request state');
{ const e = fresh(); check(e.length === 0, 'groups: Find people answers' + (e.length ? ': ' + e.join(' | ') : '')); }

// People
await tab('people');
const boxes = page.locator('[role="row"] input[type="checkbox"], [role="row"] [role="checkbox"]');
await boxes.nth(1).click();
await boxes.nth(2).click();
check(await seen(page.getByRole('button', { name: 'Move to group' })), 'people: selecting rows shows the bulk bar');
await page.getByRole('button', { name: 'Move to group' }).click();
const items = page.getByRole('menuitem');
const gname = (await items.first().innerText()).trim();
await items.first().click();
await page.waitForTimeout(1200);
check((await page.locator('[role="row"]').filter({ hasText: gname }).count()) >= 2, `people: Move to group puts them in ${gname}`);
await boxes.nth(3).click();
await page.getByRole('button', { name: 'Research', exact: true }).last().click();
await page.waitForTimeout(1200);
{ const e = fresh(); check(e.length === 0, 'people: Research on a selection answers' + (e.length ? ': ' + e.join(' | ') : '')); }
const rows0 = await page.locator('[role="row"]').count();
console.log('rows before remove', rows0);
await boxes.nth(rows0 - 2).click();
await page.getByRole('button', { name: 'Stop', exact: true }).click();
await page.waitForTimeout(1200);
{ const e = fresh(); check(e.length === 0, 'people: Stop on a selection answers' + (e.length ? ': ' + e.join(' | ') : '')); }
// Remove: a person nothing was sent to yet (Added, Research or Review); the others are stopped instead.
await page.locator('[role="row"]').filter({ hasText: /Added|Research|Review/ }).first().locator('input[type="checkbox"], [role="checkbox"]').click();
await page.getByRole('button', { name: 'Remove', exact: true }).click();
const rm = page.getByRole('dialog').getByRole('button', { name: 'Remove' });
if (await seen(rm, 1500)) await rm.click();
await page.waitForTimeout(1500);
{ const n = await page.locator('[role="row"]').count(); check(n === rows0 - 1, `people: Remove takes the person out of the table (${rows0} to ${n})`); }

// Brief
await tab('brief');
const offer = page.locator('[data-oo-brief] textarea').nth(1);
await offer.fill('A free design partner year of the reporting API.');
await offer.blur();
check(await seen(page.locator('[data-oo-brief-preview]').getByText('A free design partner year of the reporting API.')), 'brief: the preview follows the offer');
await tab('brief');
check((await page.locator('[data-oo-brief] textarea').nth(1).inputValue()) === 'A free design partner year of the reporting API.', 'brief: the offer is saved on blur');

// Plan and analysis: suggestions, asks
await tab('plan');
const open1 = page.locator('[data-oo-suggestion="open"]').filter({ hasText: 'Follow-ups' }).first();
if ((await open1.count()) > 0) {
  await open1.getByRole('button', { name: 'Apply' }).click();
  check(await seen(page.locator('[data-oo-suggestion="applied"]').filter({ hasText: 'Applied by you' })), 'suggestions: Apply strikes it through with who and when');
} else check(false, 'suggestions: no Follow-ups suggestion to apply');
const open2 = page.locator('[data-oo-suggestion="open"]').first();
await open2.getByRole('button', { name: 'Dismiss' }).click();
check(await seen(page.locator('[data-oo-suggestion="dismissed"]')), 'suggestions: Dismiss strikes it through');
await page.getByRole('button', { name: 'Update the plan' }).click();
check(await seen(page.getByText(/Sent|Working on it/)), 'plan: Update the plan shows its request state');
// The plan ask is not a track station: the chip names it as text and opens this tab; no station carries it.
await page.waitForFunction(() => /Plan the outreach/.test(document.querySelector('[data-oo-chip]')?.textContent ?? ''), null, { timeout: 4000 }).catch(() => undefined);
const chip = (await page.locator('[data-oo-chip]').textContent()) ?? '';
const pend = (await api.op('outreach.get', { outreach: ONE })).agent.pending;
console.log('pending order: ' + pend.map((x) => x.trigger + '@' + x.station).join(', '));
const planAsk = pend.find((x) => x.trigger === 'plan_outreach');
check(planAsk !== undefined && planAsk.station === 'plan', `plan: agent.pending has the plan ask on station plan (${planAsk?.station})`);
check(/Plan the outreach/.test(chip) || pend.indexOf(planAsk) > 0, `plan: the agent chip names the plan ask (${chip})`);
if (/Plan the outreach/.test(chip)) {
  await page.goto(BASE + '#/outreach/' + ONE + '?tab=overview');
  await settle(page, 900);
  await page.locator('[data-oo-chip]').click();
  await page.waitForTimeout(500);
  check((await page.evaluate(() => location.hash)).includes('tab=plan'), 'plan: the chip opens Plan and analysis');
  await tab('plan');
}
const analyse = page.getByRole('button', { name: 'Analyse the results' });
if (await analyse.isEnabled()) {
  await analyse.click();
  await page.waitForTimeout(1200);
  const e = fresh();
  check(e.length === 0, 'plan: Analyse the results answers' + (e.length ? ': ' + e.join(' | ') : ''));
}

// Settings: the applied suggestion shows, then an override and its reset
await tab('settings');
const fu = page.locator('[data-oo-outreach-settings] [role="radio"][aria-checked="true"], [data-oo-outreach-settings] [aria-pressed="true"]').first();
check(((await fu.innerText().catch(() => '')) ?? '').trim() === '3', 'settings: the applied suggestion set Follow-ups to 3');
const row = page.locator('[data-oo-outreach-settings] > *').filter({ hasText: 'Stop the company when someone replies' });
await row.getByRole('switch').click();
check(await seen(row.getByRole('button', { name: 'Reset' })), 'settings: a change shows Reset');
await row.getByRole('button', { name: 'Reset' }).click();
check(await seen(row.getByText('Global')), 'settings: Reset goes back to Global');

// Results: range and CSV
await tab('results');
await page.getByRole('radio', { name: '14 days' }).or(page.getByRole('button', { name: '14 days' })).first().click();
await page.waitForTimeout(1000);
check(page.url().includes('results'), 'results: range 14 days');
const dl = page.waitForEvent('download', { timeout: 5000 }).then((d) => d.suggestedFilename(), () => '');
await page.getByRole('button', { name: 'People CSV' }).click();
const file = await dl;
check(file.endsWith('.csv'), `results: People CSV downloads ${file}`);

// Emails: approve, send me a test
await tab('emails');
const item = page.locator('[data-oo-email-person] button[aria-expanded]').filter({ hasText: 'Waiting for review' }).first();
await item.click();
await page.getByRole('button', { name: 'Send me a test' }).first().click();
await page.waitForTimeout(1200);
{ const e = fresh(); check(e.length === 0, 'emails: Send me a test answers' + (e.length ? ': ' + e.join(' | ') : '')); }
const people0 = await page.locator('[data-oo-email-person]').count();
await page.getByRole('button', { name: 'Approve', exact: true }).first().click();
await page.waitForTimeout(1800);
check((await page.locator('[data-oo-email-person]').count()) === people0 - 1, 'emails: Approve moves the person out of Review');

check(errors.length === 0, 'console clean' + (errors.length > 0 ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(bad === 0 ? 'page actions ok' : `${bad} problems`);
process.exit(bad === 0 ? 0 : 1);
