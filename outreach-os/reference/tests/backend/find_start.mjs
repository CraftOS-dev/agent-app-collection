/**
 * Starting an outreach whose people your AI agent is asked to find
 * (owner report 2026-11-16: "Add people first" with Find people selected),
 * under the autopilot (AUTOPILOT.md): the plan comes first, the preparer
 * waits for its sample email, and finding follows the plan on its own.
 *
 *   node reference/tests/backend/find_start.mjs
 */
import { boot, check, summary, planned } from './harness.mjs';

const t = await boot({ name: 'find_start' });
const { api, mock } = t;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  // New outreach in find mode: people.find starts the draft itself (owner, 2026-11-16: found people
  // must go straight on to research).
  const a = (await api.op('outreach.create', { goal: 'Interview logistics CTOs', audience: 'Logistics CTOs in Malaysia' })).outreach;
  const fa = await api.op('people.find', { outreach: a.id, audience: 'Logistics CTOs in Malaysia', count: 5 });
  check('find on a draft starts it', fa.started === true && (await api.op('outreach.get', { outreach: a.id })).outreach.status === 'running', fa);
  const ga0 = await api.op('outreach.get', { outreach: a.id });
  check('the autopilot asks for the plan too', !!ga0.outreach.agent.plan_outreach, ga0.outreach.agent);
  // The people it finds (each with its passing screen) wait for the plan's sample email, then go on to research.
  const ok = (k) => ({ pass: true, reason: 'Passes ' + k, url: 'https://example.com/' + k });
  const qualify = { score: 80, checks: { uses_it: ok('uses_it'), reachable: ok('reachable'), no_conflict: ok('no_conflict'), email_ok: ok('email_ok') } };
  await api.op('people.add', { outreach: a.id, people: [{ name: 'Ana Ruiz', email: 'ana@freight.example', qualify: qualify }, { name: 'Bo Chen', email: 'bo@cargo.example', qualify: qualify }] }, { as: 'agent' });
  const ga = await api.op('outreach.get', { outreach: a.id });
  check('found people wait for the plan (no research before the sample email)', !ga.outreach.agent.prepare_people && ga.outreach.autopilot.state === 'planning', ga.outreach.agent);
  await wait(10700);
  await planned(api, a.id);
  const ga2 = await api.op('outreach.get', { outreach: a.id });
  check('once the plan lands, they move on to research', !!(ga2.outreach.agent.prepare_people || {}).request, ga2.outreach.agent);
  await wait(10700);
  const again = await api.call('people.find', { outreach: a.id, count: 5 });
  check('finding again on a running outreach does not restart it', again.status === 200 && again.body.started === false, again.body);

  // A draft saved with an audience and no people: Start asks for the plan first, then finds on its own.
  const b = (await api.op('outreach.create', { goal: 'Second one', audience: 'Retail operations leaders in Japan', lead_target: 20 })).outreach;
  const sb = await api.call('outreach.start', { outreach: b.id });
  check('draft with an audience and no people starts', sb.status === 200 && sb.body.outreach.status === 'running', sb.body);
  check('Start answers the plan ask', sb.body.agent && sb.body.agent.pending === true, sb.body.agent);
  const gb = await api.op('outreach.get', { outreach: b.id });
  check('the plan is asked first, nothing found yet', !!gb.outreach.agent.plan_outreach && !gb.outreach.agent.find_people, gb.outreach.agent);
  await wait(10700);
  await planned(api, b.id);
  const gb2 = await api.op('outreach.get', { outreach: b.id });
  const askB = gb2.outreach.agent.find_people;
  check('after the plan, your AI agent is asked to find people for it (nobody pressed anything)', !!askB && (askB.pending || askB.queued), gb2.outreach.agent);

  // No people and no audience: refused in plain words, no operation names.
  const c = (await api.op('outreach.create', { goal: 'Third one' })).outreach;
  const sc = await api.call('outreach.start', { outreach: c.id });
  check('no people and no audience: refused', sc.status === 409 && sc.body.code === 'no_people', sc.body);
  check('the refusal names no operations', !/people\.(add|import|find)/.test(sc.body.message), sc.body.message);

  const fires = (await mock.fires()).filter((f) => f.name === 'find_people' || f.trigger === 'find_people');
  check('find_people fired for the first outreach', fires.length >= 1, fires);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('find_start');
