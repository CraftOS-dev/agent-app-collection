/**
 * Bug hunt B2, B3, B4, B5, B7, B8, ported from SCR/bug-hunt/e2e/refire.mjs
 * and extended:
 *   B2 a find fired again after 10 minutes and both answered: the replaced
 *      one is refused (--request), and finds never pass the lead target;
 *   B3 a find nobody picks up is fired again once, then nothing more (never
 *      a third ask, even a day later);
 *   B4 a paused outreach fires nothing (replies wait for Resume);
 *   B5 the first find of a New outreach is at most the lead target and waits
 *      for the plan;
 *   B7 every ask exposes sent_at (when it was really fired; none while queued);
 *   B8 undoing a change that came from a suggestion reopens the suggestion;
 *
 *   node reference/tests/backend/bh_refire.mjs
 */
import { randomBytes } from 'node:crypto';
import { boot, check, summary, PORT, DAY } from './harness.mjs';
import { mk, wait } from './bh_common.mjs';

const t = await boot({ name: 'bh_refire' });
const { api, mock } = t;
const H = mk(t);
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
const floor = () => wait(10700);
let off = 0;
const advance = async (ms) => {
  off += ms;
  await t.clock(off);
};
const finds = (oid) => H.reqs().filter((r) => r.trigger === 'find_people' && r.params.outreach_id === oid);
const keys = ['goal', 'audience', 'method', 'messaging', 'risks', 'success'];
const plan = (oid) => api.op('plans.save', { outreach: oid, kind: 'plan', sections: keys.map((k) => ({ key: k, body: 'x' })), brief: { sample_subject: 'Hi {company}', sample_email: 'Hi {first_name}, {hook}', offer: 'Reports in two minutes', proof_points: ['Two minutes a report'], call_to_action: 'A short call' } }, { as: 'agent' });
try {
  await api.op('setup.init', { timezone: 'UTC' });
  await api.op('settings.update', { send_start: '00:00', send_end: '23:59', send_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], gap_minutes: 1, review_before_send: false, followups: 1, wait_days: 1, daily_limit: 100, agent: { prepare_auto: true, replies_auto: true } });

  /* B2: a stalled find, fired again, then the agent answers both */
  const F = (await api.op('outreach.create', { goal: 'Refire test', audience: 'Ops leads in Spain', lead_target: 5 })).outreach;
  await plan(F.id);
  await api.op('outreach.start', { outreach: F.id });
  check('the find goes out with the lead target (5)', finds(F.id).length === 1 && finds(F.id)[0].params.count === 5, finds(F.id).map((r) => r.params));
  await floor();
  await advance(11 * 60000);
  await t.run('agent');
  check('not picked up in 10 minutes: fired again once', finds(F.id).length === 2, finds(F.id).length);
  const done = await sim({ only: (r) => r.params.outreach_id === F.id && r.trigger === 'find_people' });
  const people = H.q('SELECT COUNT(*) AS n FROM people WHERE outreach = ?', F.id)[0].n;
  const first = done.find((d) => d.id === finds(F.id)[0].id);
  check('B2: the replaced first request is refused (This ask was replaced by ...: end here)', first && first.ok === false && /This ask was replaced by .*: end here/.test(first.error), first);
  check('B2: never more people than the lead target', people <= 5, people);

  /* B3: nobody answers: fired again once, then never a third ask */
  const G = (await api.op('outreach.create', { goal: 'Stale test', audience: 'Ops leads in Italy', lead_target: 5 })).outreach;
  await plan(G.id);
  await floor();
  await api.op('outreach.start', { outreach: G.id });
  check('G: one find', finds(G.id).length === 1);
  await floor();
  await advance(11 * 60000);
  await t.run('agent');
  check('G: fired again once after 10 minutes', finds(G.id).length === 2, finds(G.id).length);
  await floor();
  await advance(DAY + 60000);
  await t.run('agent');
  await floor();
  await t.run('agent');
  const g = (await api.op('outreach.get', { outreach: G.id, brief: true })).outreach;
  check('B3: a day later nothing is asked a third time (Not started yet)', finds(G.id).length === 2 && g.agent.find_people && g.agent.find_people.stale === true, [finds(G.id).length, g.agent.find_people]);

  /* B5: the first find of a New outreach: at most the lead target, after the plan */
  const N = (await api.op('outreach.create', { goal: 'New outreach find mode', audience: 'Fleet managers in Poland', lead_target: 5 })).outreach;
  await floor();
  const nf = await api.op('people.find', { outreach: N.id, count: 10 });
  const nEntry = JSON.parse(H.q('SELECT agent FROM outreaches WHERE id = ?', N.id)[0].agent).find_people;
  check('B5: the find asks for at most the lead target (5, not 10)', nf.count === 5 && nEntry.extra.count === 5, [nf.count, nEntry]);
  check('B5: it waits for the plan (the plan goes first)', finds(N.id).length === 0 && H.reqs().some((r) => r.trigger === 'plan_outreach' && r.params.outreach_id === N.id), H.reqs().filter((r) => r.params.outreach_id === N.id).map((r) => r.trigger));
  /* B7: sent_at only once really fired */
  const nView = (await api.op('outreach.get', { outreach: N.id, brief: true })).outreach.agent;
  check('B7: a queued ask has no sent_at; a fired one has it', nView.find_people.queued === true && nView.find_people.sent_at === '' && nView.plan_outreach.sent_at !== '' && nView.plan_outreach.sent_at === nView.plan_outreach.at, nView);
  await plan(N.id);
  await floor();
  await t.run('agent');
  check('B5: after the plan the find goes out, count 5', finds(N.id).length === 1 && finds(N.id)[0].params.count === 5, finds(N.id).map((r) => r.params));

  /* B4: a paused outreach fires nothing, replies included; Resume fires them */
  const P = (await api.op('outreach.create', { goal: 'Attach test', lead_target: 5 })).outreach;
  await plan(P.id);
  const ok = (k) => ({ pass: true, reason: 'Passes ' + k, url: 'https://example.com/' + k });
  await api.op('people.add', { outreach: P.id, people: [{ name: 'Aiko Tanaka', email: 'aiko@acme.example', company: 'Acme', qualify: { score: 80, checks: { uses_it: ok('uses_it'), reachable: ok('reachable'), no_conflict: ok('no_conflict'), email_ok: ok('email_ok') } } }] }, { as: 'agent' });
  const cookie = await (async () => {
    const res = await fetch(t.base + '/', { redirect: 'manual' });
    await res.text();
    return res.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => c.startsWith('a2app_s_')).join('; ');
  })();
  const up = async (attach_to, name, type, bytes) => {
    const fd = new FormData();
    fd.set('outreach', P.id);
    if (attach_to) fd.set('attach_to', attach_to);
    fd.append('file', new Blob([bytes], { type }), name);
    const res = await fetch(t.base + '/api/ops/attachments/add', { method: 'POST', headers: { cookie }, body: fd });
    return res.status;
  };
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(5000), Buffer.from('\n%%EOF\n')]);
  check('uploads', [await up('', 'Deck.pdf', 'application/pdf', pdf), await up('all', 'prices.csv', 'text/csv', Buffer.from('a,b\n1,2\n')), await up('answers', 'faq.txt', 'text/plain', Buffer.from('faq'))].every((s) => s === 200));
  await floor();
  await api.op('outreach.start', { outreach: P.id });
  for (let i = 0; i < 3; i++) {
    await floor();
    await t.run('agent');
    await sim({ only: (r) => r.params.outreach_id === P.id });
  }
  for (let k = 0; k < 3; k++) {
    await advance(2 * 60000);
    await t.run('send_due');
  }
  const firstMail = (await mock.sent()).filter((s) => s.to.includes('aiko@'))[0];
  check('the first email carries the first and the every-email files', firstMail && firstMail.attachments.map((a) => a.name).sort().join() === 'Deck.pdf,prices.csv', firstMail && firstMail.attachments);
  await api.op('outreach.pause', { outreach: P.id });
  await mock.inbox({ thread_id: firstMail.threadId, from: 'aiko@acme.example', from_name: 'Aiko Tanaka', kind: 'human', body: 'Tell me more. #label=question', hours_ago: -(off / 3600000) - 0.01 });
  const before = H.reqs().length;
  await advance(60000);
  await t.run('sweep');
  await floor();
  await t.run('agent');
  check('B4: the reply is recorded while paused', H.q("SELECT COUNT(*) AS n FROM replies WHERE outreach = ? AND kind = 'human'", P.id)[0].n === 1);
  const ofP = () => H.reqs().slice(before).filter((r) => r.params.outreach_id === P.id || r.trigger === 'handle_replies');
  check('B4: a paused outreach fires nothing (no handle_replies)', ofP().length === 0, ofP().map((r) => r.trigger));
  await api.op('outreach.resume', { outreach: P.id });
  await floor();
  await t.run('agent');
  check('B4: Resume fires the waiting reply', H.reqs().slice(before).some((r) => r.trigger === 'handle_replies'), H.reqs().slice(before).map((r) => r.trigger));

  /* B8: undoing a change that came from a suggestion reopens it */
  const S = (await api.op('outreach.create', { goal: 'Undo test', audience: 'Ops leads', lead_target: 5 })).outreach;
  await plan(S.id);
  await floor();
  await api.op('outreach.start', { outreach: S.id });
  await api.op('plans.save', { outreach: S.id, kind: 'plan', sections: keys.map((k) => ({ key: k, body: 'y' })), suggestions: [{ reason: 'Rival staff never buy', action: { type: 'add_competitor', value: 'Rival Co' } }] }, { as: 'agent' });
  const sug = (await api.op('suggestions.list', { outreach: S.id })).suggestions.find((s) => s.action.type === 'add_competitor');
  check('the suggestion applied itself (running outreach)', sug.status === 'applied', sug);
  const ch = (await api.op('changes.list', { outreach: S.id, area: 'exclusions' })).changes[0];
  check('its change names the suggestion', ch.suggestion === sug.id, ch);
  await api.op('changes.undo', { change: ch.id });
  const sug2 = (await api.op('suggestions.list', { outreach: S.id })).suggestions.find((s) => s.id === sug.id);
  check('B8: Undo puts the suggestion back to open', sug2.status === 'open' && sug2.decided_by === '' && sug2.result === '', sug2);

} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('bh_refire');
