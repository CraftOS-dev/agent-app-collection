// The screens' main jobs, end to end in a browser against a scratch copy with the demo seed (writes!
// scratch only, never the live app). Each step checks the screen and then the server.
//   APP=<scratch app dir> node flows.mjs
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { BASE, PORT, chromium, open, settle } from './lib.mjs';

const APP = process.env.APP;
if (!APP) throw new Error('APP=<scratch app dir> is required');
const { client } = await import(pathToFileURL(join(APP, 'tools/dev/api.mjs')).href);
const api = client({ port: PORT, app: APP });

const browser = await chromium.launch({ headless: true });
const { page, errors } = await open(browser, { width: 1440, height: 900 });
let fails = 0;
const ok = (cond, msg) => {
  if (cond) console.log('ok   ' + msg);
  else {
    fails++;
    console.log('FAIL ' + msg);
  }
};

/* 1. Review: A approves the card at once (optimistic), the server agrees. */
{
  const before = await api.op('emails.list', { status: 'review' });
  const first = before.cards[0];
  await page.goto(BASE + '#/review');
  await settle(page, 1200);
  const shown = await page.locator('[data-oo-card]').innerText();
  ok(shown.includes(first.person.name), `review shows the oldest card first (${first.person.name})`);
  const t0 = Date.now();
  await page.keyboard.press('a');
  await page.waitForFunction((name) => !(document.querySelector('[data-oo-card]')?.textContent ?? '').includes(name), first.person.name, { timeout: 3000 }).catch(() => undefined);
  const ms = Date.now() - t0;
  ok(ms < 600, `the next card is on screen ${ms} ms after A`);
  await page.waitForTimeout(800);
  const after = await api.op('emails.list', { status: 'review' });
  ok(!after.cards.some((c) => c.id === first.id), 'the server no longer lists the approved card');
}

/* 2. Review: edit the first email in place (E), the server keeps it, marked edited by you. */
{
  const cards = await api.op('emails.list', { status: 'review' });
  const card = cards.cards.find((c) => c.type === 'person');
  if (card !== undefined) {
    await page.goto(BASE + '#/review');
    await settle(page, 1000);
    while (!(await page.locator('[data-oo-card]').innerText()).includes(card.person.name)) {
      await page.keyboard.press('j');
      await page.waitForTimeout(150);
    }
    await page.keyboard.press('e');
    await page.waitForTimeout(200);
    const box = page.locator('[data-oo-card] textarea').first();
    await box.press('End');
    await box.type(' Thanks for reading.');
    await box.blur();
    await page.waitForTimeout(1000);
    const now = await api.op('people.get', { person: card.person.id });
    const e0 = now.emails.find((e) => e.kind === 'step' && e.step === 0);
    ok(e0 !== undefined && e0.body.endsWith('Thanks for reading.') && e0.edited === true, 'an in-place edit is saved and marked edited');
  } else ok(true, 'no person card to edit (skipped)');
}

/* 2b. Review: Ask for changes parks the card at the end, dimmed and locked, with the instruction.
   Demo mode never asks your AI agent, so demo is turned off first (scratch copy with the mock bridge). */
{
  await api.op('settings.update', { demo: false });
  const cards = await api.op('emails.list', { status: 'review' });
  const card = cards.cards.find((c) => c.type === 'person');
  if (card !== undefined) {
    await page.goto(BASE + '#/review');
    await settle(page, 1000);
    for (let i = 0; i < 20 && !(await page.locator('[data-oo-card]').innerText()).includes(card.person.name); i++) {
      await page.keyboard.press('j');
      await page.waitForTimeout(120);
    }
    await page.keyboard.press('c');
    await page.getByLabel('What should change?').fill('Shorter, and mention the Lisbon site');
    await page.getByLabel('What should change?').press('Enter');
    await page.waitForTimeout(900);
    const shown = await page.locator('[data-oo-card]').innerText();
    ok(!shown.includes(card.person.name) || cards.cards.length === 1, 'the redraft card leaves the front of the queue');
    for (let i = 0; i < 25 && !(await page.locator('[data-oo-card]').innerText()).includes(card.person.name); i++) {
      await page.keyboard.press('j');
      await page.waitForTimeout(120);
    }
    const parked = await page.locator('[data-oo-card]').innerText();
    ok(/Sent|Working on it|Not started yet/.test(parked) && parked.includes('Lisbon'), 'the parked card shows the ask live, with the instruction');
    ok(await page.getByRole('button', { name: /^Approve/ }).first().isDisabled(), 'Approve is locked while the redraft is on its way');
    const last = await page.evaluate(() => (document.body.innerText.match(/(\d+) \/ (\d+)/) ?? []).slice(1, 3).join('/'));
    const [i, n] = last.split('/');
    ok(i === n, `the parked card is last in the queue (${last})`);
  }
}

/* 2c. Approve all (n) shows when the queue's people belong to one outreach (here: a filter). */
{
  const cards = await api.op('emails.list', { status: 'review' });
  const p = cards.cards.find((c) => c.type === 'person' && !(c.agent?.redraft_email?.pending));
  if (p !== undefined) {
    await page.goto(BASE + '#/review?outreach=' + p.person.outreach);
    await settle(page, 1000);
    const label = await page.getByRole('button', { name: /^Approve all \(\d+\)$/ }).first().innerText().catch(() => '');
    ok(/Approve all \(\d+\)/.test(label), `the header offers ${label || 'nothing'}`);
  }
}

/* 3. Replies: one click relabels a reply. */
{
  const list = await api.op('replies.list', { bucket: 'all' });
  const r = list.replies.find((x) => x.kind === 'human');
  if (r !== undefined) {
    const target = r.label === 'meeting' ? 'question' : 'meeting';
    await page.goto(BASE + `#/replies?bucket=all&reply=${r.id}`);
    await settle(page, 1200);
    await page.locator('[role="radiogroup"][aria-label="Label"] button', { hasText: target === 'meeting' ? 'Meeting' : 'Question' }).click();
    await page.waitForTimeout(900);
    const got = await api.op('replies.get', { reply: r.id });
    ok(got.reply.label === target, `relabel ${r.label} to ${target}`);
  }
}

/* 4. New outreach: goal, pasted people with a bad row, the live preview, Start. */
let created = '';
{
  await page.goto(BASE + '#/new');
  await settle(page, 800);
  await page.getByLabel('What are you reaching out about?').fill('Warehouse managers in Osaka\nWe help warehouses cut pick errors. A 15 minute call?');
  await page.getByLabel('People', { exact: true }).fill('Ken Mori <ken.mori@osaka-wh.example>\nnot-an-address\nYui Abe, yui@kansai-logi.example, Kansai Logi, Site lead');
  await page.waitForTimeout(1400);
  const pv = await page.locator('text=to add').first().innerText().catch(() => '');
  ok(pv.startsWith('2 people'), `the preview counts 2 people (${pv})`);
  const skipped = await page.locator('text=skipped').count();
  ok(skipped > 0, 'the preview shows the skipped row');
  await page.getByRole('button', { name: 'Start outreach' }).click();
  await page.waitForFunction(() => /#\/outreach\/[a-z0-9]+/.test(location.hash), null, { timeout: 8000 }).catch(() => undefined);
  created = await page.evaluate(() => location.hash.split('/')[2]?.split('?')[0] ?? '');
  ok(created !== '', 'Start opens the new outreach');
  await settle(page, 1200);
  const o = created !== '' ? await api.op('outreach.get', { outreach: created }) : null;
  ok(o !== null && o.outreach.status === 'running' && o.totals.people === 2, 'the outreach runs with 2 people');
  ok((await page.locator('[data-oo-track]').count()) === 1, 'the outreach page shows its track');
}

/* 5. The one-line add on the outreach page's People tab. */
if (created !== '') {
  await page.getByRole('tab', { name: /^People/ }).click();
  await page.waitForTimeout(600);
  ok((await page.evaluate(() => location.hash)).includes('tab=people'), 'the People tab opens (in the URL)');
  const line = page.getByLabel('Add people');
  await line.fill('Sora Kato <sora@umeda-depot.example>');
  await line.press('Enter');
  await page.waitForTimeout(1200);
  const res = await page.locator('[role="status"]').first().innerText().catch(() => '');
  ok(res.includes('1 person added'), `the add line answers on screen (${res})`);
  const o = await api.op('outreach.get', { outreach: created });
  ok(o.totals.people === 3, 'the server has 3 people');
}

/* 6. A track station filters the people; a row opens the person sheet; Stop closes the person. */
{
  const runningId = (await api.op('outreach.list', {})).outreaches.find((x) => x.status === 'running' && x.by_column.sent > 0)?.id;
  if (runningId !== undefined) {
    await page.goto(BASE + '#/outreach/' + runningId);
    await settle(page, 1200);
    await page.locator('[data-oo-station="sent"]').first().click();
    await page.waitForTimeout(900);
    ok((await page.locator('[data-oo-popover="sent"] li').count()) > 0, 'a click on the Sent station opens its people');
    await page.keyboard.press('Escape');
    const outcome = page.locator('[data-oo-track] button[aria-label]').filter({ hasText: /No reply|Bounced|Stopped|Later|Opted out|Not interested|Skipped/ }).first();
    if ((await outcome.count()) > 0) {
      await outcome.click();
      await page.waitForTimeout(900);
      const hash = await page.evaluate(() => location.hash);
      ok(hash.includes('tab=people') && hash.includes('col=closed') && hash.includes('stage='), 'a click on an outcome opens the People tab filtered');
    }
    await page.goto(BASE + '#/outreach/' + runningId + '?tab=people&col=sent');
    await settle(page, 1200);
    const row = page.locator('[role="row"][tabindex]').first();
    const name = (await row.innerText()).split('\n')[0];
    await row.click();
    await page.waitForSelector('[role="dialog"][aria-modal="true"]');
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Stop' }).click();
    await page.waitForTimeout(1000);
    const sheet = await page.locator('[role="dialog"][aria-modal="true"]').innerText();
    ok(sheet.includes('Stopped'), `Stop shows ${name} as Stopped`);
  }
}

/* 7. Settings: the review switch saves and comes back. */
{
  await page.goto(BASE + '#/settings');
  await settle(page, 900);
  const sw = page.getByRole('switch', { name: 'Review emails before sending' });
  const was = (await sw.getAttribute('aria-checked')) === 'true';
  await sw.click();
  await page.waitForTimeout(800);
  const s1 = await api.op('settings.get', {});
  ok(s1.review_before_send === !was, 'the review switch saved');
  await sw.click();
  await page.waitForTimeout(800);
  const s2 = await api.op('settings.get', {});
  ok(s2.review_before_send === was, 'and back');
}

const real = errors.filter((e) => !e.startsWith('Failed to load resource'));
ok(real.length === 0, `no console errors${real.length > 0 ? ': ' + real.join(' | ') : ''}`);
await browser.close();
console.log(fails === 0 ? 'flows ok' : `${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
