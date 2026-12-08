/**
 * Bug hunt B1 (the blocker), ported from SCR/bug-hunt/e2e/dup_prepare.mjs:
 * prepare_people fired twice for the same batch after the plan landed
 * (plans.save wrote back its stale copy of the outreach after a nested tick
 * had written the prepare ask). Now every ask is one key written on what is
 * stored, and a save never rewrites what it did not change.
 *
 *   node reference/tests/backend/bh_dup_prepare.mjs
 */
import { boot, check, summary, PORT } from './harness.mjs';
import { mk, wait } from './bh_common.mjs';

const t = await boot({ name: 'bh_dup_prepare' });
const { api } = t;
const H = mk(t);
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
const floor = () => wait(10700);
const prepares = (oid) => H.reqs().filter((r) => r.trigger === 'prepare_people' && r.params.outreach_id === oid);
try {
  await api.op('setup.init', { timezone: 'UTC' });
  await api.op('settings.update', { send_start: '00:00', send_end: '23:59', send_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], gap_minutes: 1, review_before_send: true, followups: 1, wait_days: 1, daily_limit: 100, agent: { prepare_auto: true, replies_auto: true } });
  const P = (await api.op('outreach.create', { goal: 'Dup test', lead_target: 5 })).outreach;
  await api.op('people.add', { outreach: P.id, text: 'Aiko Tanaka <aiko@acme.example>, Acme\nBob Stone <bob@globex.example>, Globex\nCara Diaz <cara@initech.example>, Initech\nDan Wu <dan@umbrella.example>, Umbrella' });
  await api.op('outreach.start', { outreach: P.id });
  await floor();
  await t.run('agent');
  await sim({ only: (r) => r.trigger === 'qualify_people' });
  await floor();
  await t.run('agent');
  check('nobody prepared while the plan is out', prepares(P.id).length === 0, prepares(P.id).length);
  const planRun = await sim({ only: (r) => r.trigger === 'plan_outreach' });
  check('the plan run saved', planRun.length === 1 && planRun[0].ok, planRun);
  await floor();
  await t.run('agent');
  await floor();
  await t.run('agent');
  const list = prepares(P.id);
  const entry = JSON.parse(H.q('SELECT agent FROM outreaches WHERE id = ?', P.id)[0].agent).prepare_people;
  check('B1: prepare_people fired once for the batch, not twice', list.length === 1, list.map((r) => r.id + ' ' + r.params.person_ids));
  check('B1: the outreach keeps that ask (the plan landing did not erase it)', !!entry && entry.request === (list[0] || {}).id && !entry.done_at, entry);
  check('B1: no duplicate pending request', H.duplicates().length === 0, H.duplicates());
  // The plan's own ask landed too (both keys of the same record kept).
  const planEntry = JSON.parse(H.q('SELECT agent FROM outreaches WHERE id = ?', P.id)[0].agent).plan_outreach;
  check('B1: the plan ask landed beside it', !!planEntry && planEntry.done_at !== '', planEntry);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('bh_dup_prepare');
