/**
 * The track's data (TRACK.md T5): your AI agent's asks as one entry per
 * request with its station, outreach name and people, scoped to Home (every
 * outreach not archived) or one outreach, newest first, only asks of the last
 * 24 hours not landed (a refused one with its error); the station figures in
 * steps; people.list by outreach and column together with the outreach name,
 * the time in the step and the next step at its real slot.
 *
 *   node reference/tests/backend/track_t5.mjs
 */
import { boot, check, summary, openWindow, HOUR, PORT, planned } from './harness.mjs';

const t = await boot({ name: 'track_t5' });
const { api } = t;
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
let offset = 0;
const advance = async (ms) => {
  offset += ms;
  await t.clock(offset);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ag = (name, params) => api.op(name, params, { as: 'agent' });
const facts = [{ text: 'a', url: 'https://x.io/a' }, { text: 'b', url: 'https://x.io/b' }, { text: 'c', url: 'https://x.io/c' }];

try {
  await api.op('setup.init', { timezone: 'UTC' });
  await openWindow(api);

  // A draft outreach with 0 people and a find request: on Added.
  const F = (await api.op('outreach.create', { goal: 'Find draft', audience: 'Heads of operations' })).outreach;
  await planned(api, F.id);
  const fr = await api.op('people.find', { outreach: F.id, count: 5 });
  const h1 = await api.op('app.home');
  const fa = h1.agent.pending.find((x) => x.trigger === 'find_people');
  check('find_people on Added: request, outreach name, count, no people', fa && fa.station === 'added' && fa.request === fr.agent.request && fa.outreach === F.id && fa.outreach_name === 'Find draft' && fa.count === 5 && fa.people.length === 0 && fa.error === '' && fa.queued === false, h1.agent.pending);
  check('steps carry the Added figure', h1.steps.added.queued === 0 && h1.steps.interested.now === 0 && h1.steps.review.answers === 0);

  // A running outreach: prepare_people on Research with its people, then on Draft once research is saved.
  const R = (await api.op('outreach.create', { goal: 'Running one' })).outreach;
  await planned(api, R.id);
  await api.op('people.add', { outreach: R.id, text: 'Ana Ito <ana@one.io>, One, COO\nbo@two.io' });
  check('Added figure counts the queued people', (await api.op('outreach.get', { outreach: R.id })).steps.added.queued === 2);
  await wait(11000);
  await api.op('outreach.start', { outreach: R.id });
  // The screen first: qualify_people on Qualify with both people; once it lands, prepare_people.
  const qa = (await api.op('app.home')).agent.pending.find((x) => x.trigger === 'qualify_people');
  check('qualify_people on Qualify with both people', qa && qa.station === 'qualify' && qa.people.length === 2 && qa.request !== '', qa);
  await sim({ only: (r) => r.trigger === 'qualify_people' });
  const h2 = await api.op('app.home');
  const pa = h2.agent.pending.find((x) => x.trigger === 'prepare_people');
  check('prepare_people on Research with both people', pa && pa.station === 'research' && pa.people.length === 2 && pa.outreach_name === 'Running one' && pa.request !== '', pa);
  check('newest first', h2.agent.pending[0].trigger === 'prepare_people' && h2.agent.pending[1].trigger === 'find_people', h2.agent.pending.map((x) => x.trigger));
  const og = await api.op('outreach.get', { outreach: R.id });
  check('outreach.get: only its own asks', og.agent.pending.length === 1 && og.agent.pending[0].trigger === 'prepare_people', og.agent.pending);
  for (const e of ['ana@one.io', 'bo@two.io']) await ag('people.research-save', { person: e, summary: 'Runs ops.', facts: facts });
  const pa2 = (await api.op('app.home')).agent.pending.find((x) => x.trigger === 'prepare_people');
  check('research saved for the whole batch: the ask moves to Draft', pa2 && pa2.station === 'draft', pa2);

  // people.list by outreach and column together, with the outreach name, the time in the step and the next step.
  await sim({ only: (r) => r.trigger === 'prepare_people' });
  check('the prepare ask landed: gone from pending', !(await api.op('app.home')).agent.pending.some((x) => x.trigger === 'prepare_people'));
  const rl = await api.op('people.list', { outreach: R.id, column: 'review' });
  check('people.list outreach + column: the two in Review of that outreach', rl.people.length === 2 && rl.people.every((p) => p.outreach === R.id && p.outreach_name === 'Running one' && p.stage_at !== '' && p.next && p.next.status === 'draft'), rl.people);
  await api.op('emails.approve-all', { outreach: R.id });
  await api.op('mail.status');
  const sl = await api.op('people.list', { outreach: R.id, column: 'scheduled' });
  check('the next step comes with its real slot (day)', sl.people.length === 2 && sl.people.every((p) => p.next && p.next.kind === 'step' && p.next.step === 0 && p.next.at !== '' && p.next_at === p.next.at), sl.people.map((p) => p.next));
  const other = await api.op('people.list', { outreach: F.id, column: 'scheduled' });
  check('another outreach, same column: none of these', other.people.length === 0 && other.total === 0);

  // Ask for changes on Review, and a refused (agent.cannot) ask: Stopped with its reason.
  const G = (await api.op('outreach.create', { goal: 'Rewrite one' })).outreach;
  await planned(api, G.id);
  await api.op('people.add', { outreach: G.id, text: 'cy@three.io' });
  await wait(11000);
  await api.op('outreach.start', { outreach: G.id });
  await sim({ only: (r) => r.trigger === 'qualify_people' });
  await wait(11000);
  await t.run('agent');
  await sim({ only: (r) => r.trigger === 'prepare_people' });
  await wait(11000);
  const rd = await api.op('emails.redraft', { person: 'cy@three.io', instruction: 'Shorter.' });
  const ra = (await api.op('app.home')).agent.pending.find((x) => x.trigger === 'redraft_email');
  check('redraft_email on Review with its person', ra && ra.station === 'review' && ra.request === rd.agent.request && ra.people.length === 1 && ra.outreach_name === 'Rewrite one', ra);
  await ag('agent.cannot', { trigger: 'find_people', record: F.id, reason: 'Out of credits' });
  const fc = (await api.op('app.home')).agent.pending.find((x) => x.trigger === 'find_people');
  check('a refused ask stays listed with its reason (Stopped)', fc && fc.error === 'Out of credits', fc);

  // Archived outreaches leave Home; asks older than 24 hours leave the list.
  await api.op('outreach.archive', { outreach: G.id });
  check('an archived outreach leaves Home', !(await api.op('app.home')).agent.pending.some((x) => x.outreach === G.id));
  await advance(25 * HOUR);
  check('asks older than 24 hours leave the list', (await api.op('app.home')).agent.pending.length === 0, (await api.op('app.home')).agent.pending);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('track_t5');
