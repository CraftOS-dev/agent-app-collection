/**
 * AUTOPILOT.md frontend checks (A2 to A6): the /outreach overview (Outreaches
 * and All leads tabs, figure strip, one live card per outreach, Pause and
 * Resume), the header autopilot chip, the Brief's sample email (tag, Rewrite,
 * editing) and attachments (upload, carried-by segmented control, remove,
 * chips on Review cards), the change log with Undo (Plan and analysis and
 * the Overview's latest 3), the Overview's lead target bar, the Settings
 * rows and New outreach's "How many leads". 1440 and 390, light and dark;
 * console clean. Needs the demo seed on PORT (default 3202).
 *
 *   APP=<scratch app dir> node autopilot.mjs            the demo seed
 *   APP=<scratch app dir> EMPTY=1 node autopilot.mjs    an empty database (the overview and New outreach only)
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BASE, PORT, chromium, open, settle, shot, tallShot, theme } from './lib.mjs';

const APP = process.env.APP ?? fileURLToPath(new URL('../app/', import.meta.url));
const { client } = await import(pathToFileURL(join(APP, 'tools/dev/api.mjs')).href);
const api = client({ port: PORT, app: APP });
const fails = [];
const check = (ok, what) => {
  if (!ok) fails.push(what);
  console.log((ok ? 'ok   ' : 'FAIL ') + what);
};

const browser = await chromium.launch({ headless: true });
const empty = process.env.EMPTY === '1';

if (empty) {
  for (const [w, s] of [[1440, 'light'], [390, 'dark']]) {
    const { page, errors, ctx } = await open(browser, { width: w, height: 900, scheme: s, mobile: w < 500 });
    await page.goto(BASE + '#/outreach');
    await settle(page, 300);
    await theme(page, 'craftbot', s);
    await page.waitForTimeout(800);
    await shot(page, `ap_empty_outreach_${w}_${s}`);
    check((await page.locator('[data-oo-first-run]').count()) === 1, `${w} ${s}: empty /outreach shows the first run`);
    await page.goto(BASE + '#/new');
    await settle(page, 300);
    check((await page.getByRole('textbox', { name: 'How many leads' }).inputValue()) === '50', `${w} ${s}: How many leads defaults to 50`);
    await shot(page, `ap_empty_new_${w}_${s}`);
    check(errors.length === 0, `${w} ${s}: console clean ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  if (fails.length > 0) process.exit(1);
  process.exit(0);
}

await api.op('settings.update', { demo: false });
const home = await api.op('app.home', {});
const one = home.outreaches.find((o) => o.name.startsWith('Logistics CTOs'));
const paused = home.outreaches.find((o) => o.status === 'paused');
// The autopilot keeps working while the checks run: read its state fresh for each check.
const ap = async () => (await api.op('outreach.get', { outreach: one.id, brief: true })).outreach.autopilot;

// A file to attach.
const dir = fileURLToPath(new URL('./shots/', import.meta.url));
mkdirSync(dir, { recursive: true });
const pdf = dir + 'Fieldnote one-pager.pdf';
writeFileSync(pdf, '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n' + 'x'.repeat(240000));

for (const [w, s] of [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']]) {
  const tag = `${w}_${s}`;
  const { page, errors, ctx } = await open(browser, { width: w, height: 900, scheme: s, mobile: w < 500 });

  // A5: the overview.
  await page.goto(BASE + '#/outreach');
  await settle(page, 300);
  await theme(page, 'craftbot', s);
  await page.waitForTimeout(1200);
  const cards = page.locator('[data-oo-outreach-card]');
  check((await cards.count()) === home.outreaches.filter((o) => o.status !== 'archived').length, `${tag}: one card per outreach`);
  check((await page.locator('[data-oo-overview-strip]').count()) === 1, `${tag}: figure strip`);
  const words = await page.locator(`[data-oo-outreach-card="${one.id}"] [data-oo-state-words]`).innerText();
  check(words === (await ap()).label, `${tag}: state words "${words}"`);
  check((await page.locator(`[data-oo-outreach-card="${one.id}"] [data-oo-target-bar]`).count()) === 1, `${tag}: target bar`);
  check((await page.getByRole('tab', { name: /Outreaches/ }).getAttribute('aria-selected')) === 'true', `${tag}: Outreaches is the default tab`);
  await tallShot(page, `ap_overview_${tag}`);
  await page.getByRole('tab', { name: /All leads/ }).click();
  await settle(page, 400);
  await page.locator('[data-oo-people], table').first().waitFor({ timeout: 8000 }).catch(() => {});
  check((await page.locator('[data-oo-outreach-card]').count()) === 0 && (await page.getByRole('table').count()) + (await page.locator('[data-oo-people]').count()) > 0, `${tag}: All leads shows the table`);
  await page.getByRole('tab', { name: /Outreaches/ }).click();
  await settle(page, 300);

  // A6: the header chip; Overview: target bar and latest changes.
  await page.goto(BASE + `#/outreach/${one.id}`);
  await settle(page, 600);
  const chip = page.locator('[data-oo-autopilot-chip]:visible');
  check((await chip.count()) === 1 && (await chip.innerText()).replace(/\s+/g, ' ').trim() === `Autopilot: ${(await ap()).label}`, `${tag}: header chip "${(await chip.innerText().catch(() => '')).replace(/\s+/g, ' ')}"`);
  check((await page.locator('[data-oo-overview] [data-oo-target-bar]').count()) === 1, `${tag}: Overview lead target bar`);
  const latest = page.locator('[data-oo-overview] [data-oo-change-log] [data-oo-change]');
  await latest.first().waitFor({ timeout: 8000 }).catch(() => {});
  check((await latest.count()) === 3, `${tag}: Overview shows the latest 3 changes`);
  await shot(page, `ap_header_${tag}`, false);
  await tallShot(page, `ap_outreach_overview_${tag}`);

  // A2 + A4: Brief.
  await page.goto(BASE + `#/outreach/${one.id}?tab=brief`);
  await settle(page, 600);
  const sample = page.locator('[data-oo-sample-email]');
  check((await sample.count()) === 1, `${tag}: sample email block`);
  check((await sample.locator('[data-oo-sample-by="agent"]').innerText()).trim().toLowerCase() === 'drafted by your ai agent', `${tag}: Drafted by your AI agent tag`);
  check((await sample.getByRole('button', { name: 'Rewrite' }).count()) === 1 || (await sample.locator('[data-oo-ask]').count()) > 0, `${tag}: Rewrite (or its request state)`);
  if (w === 1440 && s === 'light') {
    // Upload, carried by, chips on Review, remove.
    await page.locator('[data-oo-attachments] input[type=file]').setInputFiles(pdf);
    await page.locator('[data-oo-attachment]').first().waitFor({ timeout: 10000 });
    check((await page.locator('[data-oo-attachment]').count()) === 1, `${tag}: upload lists the file`);
    await page.getByRole('radio', { name: 'Every email' }).first().click();
    await settle(page, 500);
    const list = await api.op('attachments.list', { outreach: one.id });
    check(list.attachments[0]?.attach_to === 'all', `${tag}: Every email saved`);
    // The Rewrite request.
    await sample.getByRole('button', { name: 'Rewrite' }).click();
    await settle(page, 800);
    const o = await api.op('outreach.get', { outreach: one.id, brief: true });
    check(o.outreach.agent.plan_outreach !== undefined && o.outreach.agent.plan_outreach !== null, `${tag}: Rewrite asked for the sample email`);
  }
  await tallShot(page, `ap_brief_${tag}`);
  await sample.screenshot({ path: `${dir}ap_sample_${tag}.png` });

  // A3: Plan and analysis.
  await page.goto(BASE + `#/outreach/${one.id}?tab=plan`);
  await settle(page, 600);
  const log = page.locator('[data-oo-change-log]');
  check((await log.count()) === 1, `${tag}: What your AI agent changed`);
  if (w === 1440 && s === 'light') {
    // The first row that can still be undone (the autopilot keeps working while the checks run).
    const row = log.locator('[data-oo-change]').filter({ has: page.getByRole('button', { name: 'Undo' }) }).first();
    const id = await row.getAttribute('data-oo-change');
    await row.getByRole('button', { name: 'Undo' }).click();
    await page.waitForTimeout(900);
    check((await log.locator(`[data-oo-change="${id}"]`).getAttribute('data-oo-undone')) === 'yes', `${tag}: Undo strikes the row`);
  }
  await tallShot(page, `ap_plan_${tag}`);

  // A6: Settings rows.
  await page.goto(BASE + `#/outreach/${one.id}?tab=settings`);
  await settle(page, 600);
  check((await page.getByRole('textbox', { name: 'Lead target' }).inputValue()) === String((await ap()).lead_target), `${tag}: Lead target row ${await page.getByRole('textbox', { name: 'Lead target' }).inputValue()}`);
  check((await page.getByRole('textbox', { name: 'Review results every N emails' }).count()) === 1, `${tag}: Review results row`);
  if (w === 1440 && s === 'light') {
    const t = page.getByRole('textbox', { name: 'Lead target' });
    await t.fill('60');
    await t.press('Enter');
    await page.waitForTimeout(900);
    const o = await api.op('outreach.get', { outreach: one.id, brief: true });
    check(o.outreach.autopilot?.lead_target === 60, `${tag}: Lead target saved`);
    await api.op('outreach.update', { outreach: one.id, lead_target: 50 });
  }
  await shot(page, `ap_settings_${tag}`);

  // A4: Review chips.
  await page.goto(BASE + `#/review?outreach=${one.id}`);
  await settle(page, 800);
  if (w === 1440 && s === 'light') check((await page.locator('[data-oo-attachment-chips]').count()) > 0, `${tag}: attachment chips on the Review card`);
  await shot(page, `ap_review_${tag}`);

  // A6: New outreach.
  await page.goto(BASE + '#/new');
  await settle(page, 300);
  check((await page.getByRole('textbox', { name: 'How many leads' }).inputValue()) === '50', `${tag}: How many leads defaults to 50`);
  await shot(page, `ap_new_${tag}`);

  // Pause and Resume on the overview card (the paused outreach).
  if (w === 1440 && s === 'light' && paused) {
    await page.goto(BASE + '#/outreach');
    await settle(page, 600);
    const card = page.locator(`[data-oo-outreach-card="${paused.id}"]`);
    await card.getByRole('button', { name: 'Resume' }).click();
    await page.waitForTimeout(900);
    check((await api.op('outreach.get', { outreach: paused.id, brief: true })).outreach.status === 'running', `${tag}: Resume from the card`);
    await card.getByRole('button', { name: 'Pause' }).click();
    await page.waitForTimeout(900);
    check((await api.op('outreach.get', { outreach: paused.id, brief: true })).outreach.status === 'paused', `${tag}: Pause from the card`);
  }

  // A1 on Home: an outreach out of people to find (three empty finds) asks for Keep looking.
  if (w === 1440 && s === 'light') {
    const other = home.outreaches.find((o) => o.status === 'running' && o.id !== one.id);
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(join(APP, 'pb/pb_data/data.db'));
    const ap = JSON.parse(db.prepare('SELECT autopilot FROM outreaches WHERE id = ?').get(other.id).autopilot || '{}');
    db.prepare('UPDATE outreaches SET autopilot = ? WHERE id = ?').run(JSON.stringify({ ...ap, empty_finds: 3 }), other.id);
    db.close();
    await page.goto(BASE + '#/');
    await settle(page, 900);
    const row = page.getByRole('button', { name: 'Keep looking' });
    check((await row.count()) === 1, `${tag}: Home asks to keep looking for ${other.name}`);
    await page.goto(BASE + '#/outreach');
    await settle(page, 600);
    check((await page.locator(`[data-oo-outreach-card="${other.id}"] [data-oo-state-words]`).innerText()) === 'Out of people to find', `${tag}: the card says Out of people to find`);
    await page.goto(BASE + '#/');
    await settle(page, 900);
    await shot(page, `ap_home_keep_looking_${tag}`, false);
    await row.click();
    await page.waitForTimeout(1200);
    check((await api.op('outreach.get', { outreach: other.id, brief: true })).outreach.autopilot?.empty_finds === 0, `${tag}: Keep looking forgets the empty finds`);
  }

  check(errors.length === 0, `${tag}: console clean ${errors.join(' | ')}`);
  await ctx.close();
}
await browser.close();
console.log(fails.length === 0 ? 'ALL OK' : `${fails.length} failed`);
if (fails.length > 0) process.exit(1);
