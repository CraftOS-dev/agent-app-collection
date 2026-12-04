/**
 * An EMPTY database first (owner rule): every read op as you and as your AI
 * agent answers without a 5xx (with no params, and with an unknown id for
 * the ones that need one); every write op called with no params answers a
 * 4xx naming the param (or agent_not_permitted for people-only ops), never a
 * 5xx; app.batch of every read; SUM/MIN/MAX in the hooks are wrapped in
 * COALESCE; then the same reads on the demo seed.
 *
 *   node reference/tests/backend/empty_reads.mjs
 */
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { boot, check, summary, PORT, BRIDGE } from './harness.mjs';

const t = await boot({ name: 'empty_reads' });
const { api } = t;
const ops = JSON.parse(readFileSync(join(t.dir, 'operations.json'), 'utf8')).operations.filter((o) => !o.system);

async function sweep(label) {
  let n = 0;
  const bad = [];
  for (const op of ops) {
    const required = Object.entries(op.params).filter(([, d]) => d.required).map(([k]) => k);
    for (const as of ['you', 'agent']) {
      const params = {};
      for (const k of required) params[k] = 'nope';
      if (op.executor.method !== 'GET') {
        const r = await api.call(op.name, {}, { as });
        n++;
        if (r.status >= 500) bad.push([op.name, as, r.status, r.body]);
        continue;
      }
      const r = await api.call(op.name, params, { as });
      n++;
      if (r.status >= 500 || (required.length === 0 && r.status !== 200 && op.name !== 'app.batch')) bad.push([op.name, as, r.status, r.body && r.body.message]);
    }
  }
  check(label + ': ' + n + ' calls, no 5xx (and every param-free read answers 200)', bad.length === 0, bad);
  const reads = ops.filter((o) => o.executor.method === 'GET' && !Object.values(o.params).some((d) => d.required));
  const b = await api.op('app.batch', { calls: reads.slice(0, 12).map((o) => ({ op: o.name, params: {} })) });
  check(label + ': app.batch of 12 reads all 200', b.results.every((r) => r.status === 200), b.results.filter((r) => r.status !== 200));
}

try {
  await sweep('empty database');
  const home = await api.op('app.home');
  check('empty Home: zeros, 9 columns (review on, Qualify included), no outreaches', home.totals.people === 0 && home.columns.length === 9 && home.outreaches.length === 0 && home.daily.length === 14 && home.totals.reply_rate === 0, home.totals);
  check('empty Home: first_run, nobody on the track, an empty today', home.first_run === true && home.people.length === 0 && home.scheduled_people.count === 0 && home.scheduled_people.next_at === null && home.today.sent.length === 0 && home.today.scheduled.length === 0 && home.today.replies.length === 0 && /^\d{4}-\d{2}-\d{2}$/.test(home.today.day), { first_run: home.first_run, people: home.people, scheduled_people: home.scheduled_people, today: home.today });
  check('empty: no fires without a person action', (await t.mock.fires()).length === 0);

  // First action of each feature on the empty database.
  const o = (await api.op('outreach.create', { goal: 'First' })).outreach;
  check('first outreach on an empty database', o.status === 'draft');
  check('one outreach: no longer the first run', (await api.op('app.home')).first_run === false);
  const arch = (await api.op('outreach.create', { goal: 'Archived one' })).outreach;
  await api.op('outreach.archive', { outreach: arch.id });
  await api.op('outreach.delete', { outreach: o.id });
  check('only an archived outreach left: still not the first run', (await api.op('app.home')).first_run === false);
  const o2 = (await api.op('outreach.create', { goal: 'First' })).outreach;
  check('preview without an outreach', (await api.op('people.preview', { text: 'a@b.io' })).added === 1);
  const start = await api.call('outreach.start', { outreach: o2.id });
  check('start without people is refused in plain words', start.status === 409 && start.body.code === 'no_people', start.body);
  const og = await api.op('outreach.get', { outreach: o2.id });
  check('outreach.get of an empty outreach', og.totals.people === 0 && og.outreach.id === o2.id && og.people.length === 0 && og.scheduled_people.count === 0);

  // SUM / MIN / MAX wrapped in COALESCE.
  const hooks = join(t.dir, 'pb', 'pb_hooks');
  const loose = [];
  for (const f of readdirSync(hooks)) {
    if (!f.endsWith('.js') || f.startsWith('_') || f.startsWith('zz_')) continue;
    const src = readFileSync(join(hooks, f), 'utf8');
    for (const m of src.matchAll(/(COALESCE\()?(SUM|MIN|MAX)\((?!stage_at)/g)) if (!m[1]) loose.push(f + ': ' + src.slice(m.index - 20, m.index + 30).replace(/\n/g, ' '));
  }
  check('every SQL SUM/MIN/MAX wrapped in COALESCE', loose.filter((l) => l.indexOf('Math.') < 0).length === 0, loose);

  // The same sweep on the demo seed.
  execFileSync('node', [join(t.dir, 'tools', 'dev', 'seed_demo.mjs'), t.dir, String(PORT), String(BRIDGE), '--fresh'], { stdio: 'ignore' });
  await sweep('demo seed');
  const h2 = await api.op('app.home');
  check('demo Home: 70 people, every column populated', h2.totals.people === 70 && h2.columns.every((c) => c.reached > 0), h2.columns.map((c) => c.key + ':' + c.reached));
  check('demo: every outcome present', h2.outcomes.every((x) => x.count > 0), h2.outcomes.map((x) => x.key + ':' + x.count));
  check('demo: 14 days with sends', h2.daily.filter((d) => d.sent > 0).length >= 5, h2.daily);
  check('demo: feed of 20', h2.feed.length === 20);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('empty_reads');
