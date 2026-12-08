/**
 * Two outreaches at once on an empty database (AUTOPILOT.md A1, seen from the
 * screens): both are made and started on New outreach (one from a pasted
 * list, one with Find people), then nobody clicks. The agent simulator
 * answers the requests (plan, find, check fit, prepare) while the overview is
 * watched: both outreaches must leave Planning, gain kept leads and reach
 * Review at the same time, and requests for both must be out together.
 *
 *   APP=<scratch app dir> node parallel.mjs     (an empty database on PORT, demo off)
 */
import { spawn } from 'node:child_process';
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
const { page, errors, ctx } = await open(browser, { width: 1440, height: 900, scheme: 'light' });

async function create(goal, how, leads) {
  await page.goto(BASE + '#/new');
  await settle(page, 400);
  await page.getByRole('textbox', { name: 'What are you reaching out about?' }).fill(goal);
  if (how.paste) {
    await page.getByRole('textbox', { name: 'People' }).fill(how.paste);
    await page.waitForTimeout(1500);
  } else {
    await page.getByRole('radio', { name: 'Find people' }).click();
    await page.getByRole('textbox', { name: 'Who should it find?' }).fill(how.find);
  }
  const t = page.getByRole('textbox', { name: 'How many leads' });
  await t.fill(String(leads));
  await t.blur();
  await page.getByRole('button', { name: 'Start outreach' }).click();
  await page.waitForURL(/#\/outreach\/\w+/, { timeout: 15000 });
  return page.url().split('#/outreach/')[1].split('?')[0];
}

const a = await create('Fieldnote for warehouse teams\nA 20 minute call with operations leads.', { paste: 'aiko@acme.co.jp\nKenji Sato <kenji@tokai.jp>\nMaya Lin, maya@ledgerly.com, Ledgerly, CTO' }, 10);
const b = await create('Design partners for the reporting API\nFour teams to shape the API with us.', { find: 'Heads of engineering at mid size logistics software firms' }, 8);
console.log('outreaches', a, b);

// From here nobody clicks: the simulator plays your AI agent.
const sim = spawn(process.execPath, [join(APP, 'tools/dev/agent_sim.mjs'), APP, String(PORT), '--loop'], { stdio: ['ignore', 'pipe', 'pipe'] });
const fired = [];
sim.stdout.on('data', (d) => {
  for (const line of String(d).split('\n').filter(Boolean)) {
    try {
      for (const r of JSON.parse(line)) fired.push(r.trigger);
    } catch {
      /* a log line */
    }
  }
});

await page.goto(BASE + '#/outreach');
await settle(page, 600);
const seen = { [a]: new Set(), [b]: new Set() };
let together = 0;
let bothReview = false;
const started = Date.now();
let n = 0;
while (Date.now() - started < 240000) {
  const list = await api.op('outreach.list', {});
  const home = await api.op('app.home', {});
  const pend = new Set(home.agent.pending.map((p) => p.outreach));
  if (pend.has(a) && pend.has(b)) together++;
  const row = (id) => list.outreaches.find((o) => o.id === id);
  const ra = row(a);
  const rb = row(b);
  seen[a].add(ra.autopilot.state);
  seen[b].add(rb.autopilot.state);
  const t = Math.round((Date.now() - started) / 1000);
  console.log(`${String(t).padStart(3)}s  A ${ra.autopilot.label} (kept ${ra.autopilot.kept}, review ${ra.by_column.review ?? 0})  |  B ${rb.autopilot.label} (kept ${rb.autopilot.kept}, review ${rb.by_column.review ?? 0})  |  out for both: ${pend.has(a) && pend.has(b)}`);
  if (n % 6 === 0) await tallShot(page, `par_overview_${String(n).padStart(2, '0')}`);
  n++;
  if ((ra.by_column.review ?? 0) > 0 && (rb.by_column.review ?? 0) > 0 && ra.autopilot.kept >= 3 && rb.autopilot.kept >= 3) {
    bothReview = true;
    break;
  }
  await page.waitForTimeout(5000);
}
sim.kill();

const list = await api.op('outreach.list', {});
// The overview shows the payload: state words, agent status, target progress.
await page.reload();
await settle(page, 1200);
for (const id of [a, b]) {
  const o = list.outreaches.find((x) => x.id === id);
  const card = page.locator(`[data-oo-outreach-card="${id}"]`);
  check((await card.locator('[data-oo-state-words]').innerText()) === o.autopilot.label, `card state words "${o.autopilot.label}"`);
  check((await card.locator('[data-oo-target-bar]').innerText()).replace(/\s+/g, ' ').includes(`${o.autopilot.kept} / ${o.autopilot.lead_target}`), `card target ${o.autopilot.kept} / ${o.autopilot.lead_target}`);
}
check(seen[a].has('planning') || seen[a].size > 1, `A moved through ${[...seen[a]].join(', ')}`);
check(seen[b].size > 1, `B moved through ${[...seen[b]].join(', ')}`);
check(together > 0, `requests for both outreaches were out at the same time (${together} polls)`);
check(bothReview, 'both outreaches reached Review with kept leads, no clicks');
check(['plan_outreach', 'find_people', 'qualify_people', 'prepare_people'].every((t) => fired.includes(t)), `the agent answered ${[...new Set(fired)].join(', ')}`);
for (const [w, s] of [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']]) {
  await page.setViewportSize({ width: w, height: 900 });
  await page.goto(BASE + '#/outreach');
  await settle(page, 300);
  await theme(page, 'craftbot', s);
  await page.waitForTimeout(900);
  await tallShot(page, `real_overview_${w}_${s}`);
  await page.goto(BASE + `#/outreach/${a}?tab=brief`);
  await settle(page, 900);
  await shot(page, `real_header_${w}_${s}`, false);
  await tallShot(page, `real_brief_${w}_${s}`);
}
check(errors.length === 0, `console clean ${errors.join(' | ')}`);
await ctx.close();
await browser.close();
console.log(fails.length === 0 ? 'ALL OK' : `${fails.length} failed`);
process.exit(fails.length > 0 ? 1 : 0);
