/**
 * Home's funnel (owner request 2026-11-16): app.home.funnel (added,
 * qualified, researched, approved, contacted, replied, interested, meeting:
 * people whose furthest step, from the milestones, is that step or a later
 * one, so it never widens going down), app.home.dropped
 * (closed people by the last step they reached and their closed stage) and
 * app.home.outreach_counts (total, running, stopped = paused + done, draft;
 * archived left out). An empty database first, then the demo seed, each
 * figure checked against the database directly, then a COPY of the live
 * database (the original is only read).
 *
 *   node reference/tests/backend/home_funnel.mjs
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { boot, check, summary, PORT, BRIDGE } from './harness.mjs';

const LIVE_COPY_FROM = process.argv[2] || 'C:/Users/zfoong/Desktop/agent/code/git/CraftBot/_agentapp_migration_backup/outreach_os_before_qualify_20261116/data.db';
/** The furthest step of each person, as SQL (the same order as the funnel, last first). */
const FURTHEST = "CASE WHEN stage = 'meeting' THEN 7 WHEN won_at != '' THEN 6 WHEN first_sent_at != '' AND replied_at != '' THEN 5 WHEN first_sent_at != '' THEN 4 WHEN approved_at != '' THEN 3 WHEN researched_at != '' THEN 2 WHEN qualified_at != '' OR asked_at != '' OR drafted_at != '' THEN 1 ELSE 0 END";
const nonIncreasing = (f) => f.every((x, i) => i === 0 || f[i - 1].count >= x.count);
/** The funnel straight from the database: people whose furthest step is that step or later. */
const fromDb = (db) => {
  const rows = db.prepare('SELECT ' + FURTHEST + " AS s FROM people WHERE outreach IN (SELECT id FROM outreaches WHERE status != 'archived')").all();
  return [0, 1, 2, 3, 4, 5, 6, 7].map((k) => rows.filter((r) => r.s >= k).length);
};
const lostBound = (h) => h.funnel.slice(0, -1).every((f, i) => h.dropped.filter((x) => x.after === f.key).reduce((a, x) => a + x.count, 0) <= f.count - h.funnel[i + 1].count);

let t = await boot({ name: 'home_funnel' });
const { api } = t;
const KEYS = 'added,qualified,researched,approved,contacted,replied,interested,meeting';

try {
  // An empty database.
  const h0 = await api.op('app.home');
  check('empty: eight steps in order, all zero', h0.funnel.map((x) => x.key).join() === KEYS && h0.funnel.every((x) => x.count === 0 && typeof x.label === 'string' && x.label !== ''), h0.funnel);
  check('empty: nobody dropped, no outreaches', h0.dropped.length === 0 && ['total', 'running', 'stopped', 'draft'].every((k) => h0.outreach_counts[k] === 0), { dropped: h0.dropped, counts: h0.outreach_counts });
  const d = (await api.op('outreach.create', { goal: 'A draft' })).outreach;
  await api.op('people.add', { outreach: d.id, text: 'a@one.example\nb@two.example' });
  const h1 = await api.op('app.home');
  check('one draft with 2 people: added 2, the rest 0; counted as a draft', h1.funnel[0].count === 2 && h1.funnel.slice(1).every((x) => x.count === 0) && h1.outreach_counts.total === 1 && h1.outreach_counts.draft === 1, { funnel: h1.funnel, counts: h1.outreach_counts });
  const arch = (await api.op('outreach.create', { goal: 'Archived' })).outreach;
  await api.op('people.add', { outreach: arch.id, text: 'c@three.example' });
  await api.op('outreach.archive', { outreach: arch.id });
  const h2 = await api.op('app.home');
  check('an archived outreach and its people are left out', h2.funnel[0].count === 2 && h2.outreach_counts.total === 1, { funnel: h2.funnel[0], counts: h2.outreach_counts });

  // The demo seed.
  execFileSync('node', [join(t.dir, 'tools', 'dev', 'seed_demo.mjs'), t.dir, String(PORT), String(BRIDGE), '--fresh'], { stdio: 'ignore' });
  const h = await api.op('app.home');
  const db = t.sql();
  const live = "outreach IN (SELECT id FROM outreaches WHERE status != 'archived')";
  const n = (cond) => db.prepare('SELECT COUNT(*) AS n FROM people WHERE ' + live + ' AND ' + cond).get().n;
  const want = fromDb(db);
  const legacy = n("qualified_at = '' AND researched_at != ''");
  const status = Object.fromEntries(db.prepare("SELECT status, COUNT(*) AS n FROM outreaches GROUP BY status").all().map((r) => [r.status, r.n]));
  db.close();
  check('demo: every step equals the database (reached that step or a later one)', h.funnel.map((x) => x.count).join() === want.join(), { got: h.funnel.map((x) => x.count), want });
  check('demo: the funnel never widens going down', nonIncreasing(h.funnel) && h.funnel.every((x) => x.count > 0), h.funnel.map((x) => x.key + ':' + x.count));
  check('demo: people researched before the screen count as past Qualify (Qualified >= Researched)', legacy > 0 && h.funnel[1].count >= h.funnel[2].count, { legacy, funnel: h.funnel.map((x) => x.count) });
  check('demo: the totals agree (added = Home people)', h.funnel[0].count === h.totals.people && h.funnel[4].count === h.totals.contacted && h.funnel[7].count === h.totals.meetings, { funnel: h.funnel[0].count, people: h.totals.people });
  const drop = (after, stage) => (h.dropped.find((x) => x.after === after && x.stage === stage) || { count: 0 }).count;
  check('dropped: the screen rules people out after Added (not a fit)', drop('added', 'not_a_fit') === 5, h.dropped);
  check('dropped: no reply after Contacted', drop('contacted', 'no_reply') > 0, h.dropped);
  check('dropped: every closed person counted once, labelled, in funnel order', h.dropped.reduce((a, x) => a + x.count, 0) === h.outcomes.reduce((a, x) => a + x.count, 0) && h.dropped.every((x) => x.label !== '' && KEYS.split(',').includes(x.after)) && h.dropped.every((x, i, a) => i === 0 || KEYS.indexOf(a[i - 1].after) <= KEYS.indexOf(x.after)), h.dropped);
  const idx = (k) => KEYS.split(',').indexOf(k);
  check('dropped after a step never exceeds the people lost at that step', idx('added') === 0 && lostBound(h), { funnel: h.funnel.map((x) => x.count), dropped: h.dropped });
  check('outreach counts: 4, running 2, stopped 1 (the paused one), draft 1', h.outreach_counts.total === 4 && h.outreach_counts.running === 2 && h.outreach_counts.stopped === 1 && h.outreach_counts.draft === 1 && h.outreach_counts.total === (status.running || 0) + (status.paused || 0) + (status.done || 0) + (status.draft || 0), h.outreach_counts);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}

// A COPY of the live database (taken before the screen): every migration runs on the copy, then the same checks.
if (existsSync(LIVE_COPY_FROM)) {
  t = await boot({ name: 'home_funnel_live', db: LIVE_COPY_FROM });
  try {
    const h = await t.api.op('app.home');
    const db = t.sql();
    const want = fromDb(db);
    db.close();
    check('live copy: the funnel equals the database', h.funnel.map((x) => x.count).join() === want.join(), { got: h.funnel.map((x) => x.count), want });
    check('live copy: the funnel never widens going down', nonIncreasing(h.funnel) && h.funnel[0].count > 0, h.funnel.map((x) => x.key + ':' + x.count));
    check('live copy: Qualified >= Researched (people researched before the screen passed it)', h.funnel[1].count >= h.funnel[2].count, h.funnel.map((x) => x.count));
    check('live copy: every closed person in dropped, within the people lost at each step', h.dropped.reduce((a, x) => a + x.count, 0) === h.outcomes.reduce((a, x) => a + x.count, 0) && lostBound(h), h.dropped);
  } catch (err) {
    check('live copy: no exception', false, String(err.stack || err));
  } finally {
    t.stop();
  }
} else console.log('home_funnel: no live copy at ' + LIVE_COPY_FROM + ' (skipped)');
summary('home_funnel');
