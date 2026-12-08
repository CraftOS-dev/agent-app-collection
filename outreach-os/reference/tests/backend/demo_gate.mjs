/**
 * The demo gate (SPEC 7.3, 8, 11): with demo on, zero bridge calls of any
 * kind (no Gmail read or send, no trigger fire, no host nudge), over the
 * seed itself, the sender, the watcher, mail.status, a test send, Retry and
 * Find people, and three real minutes of the minute job.
 *
 *   node reference/tests/backend/demo_gate.mjs
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { boot, check, summary, openWindow, PORT, BRIDGE } from './harness.mjs';

const t = await boot({ name: 'demo_gate', realCron: true });
const { api, mock } = t;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  execFileSync('node', [join(t.dir, 'tools', 'dev', 'seed_demo.mjs'), t.dir, String(PORT), String(BRIDGE), '--fresh'], { stdio: 'inherit' });
  check('seed: zero bridge calls, zero fires', (await mock.calls()).count === 0 && (await mock.fires()).length === 0, await mock.calls());
  const st = await api.op('app.status');
  check('demo on; Gmail shows as the demo address', st.demo === true && st.mail.connected === true && st.mail.address === 'demo@example.com', st.mail);
  await openWindow(api);
  const s1 = (await t.run('send_due')).result;
  // The real minute job runs here: inside send hours it may have made the fake send a moment before (then this run waits out the gap).
  const db = t.sql();
  const lastSent = db.prepare("SELECT gmail_id FROM emails WHERE status = 'sent' ORDER BY sent_at DESC LIMIT 1").get();
  db.close();
  check('the sender records a fake send in demo (this run, or the minute job just before)', (s1.sent && s1.demo === true) || (s1.held === 'gap' && /^demo-\d+-/.test(lastSent.gmail_id)), { s1, lastSent });
  await api.op('mail.status');
  const sw = await api.op('mail.sweep');
  check('mail.sweep in demo reads nothing', sw.threads === 0 && sw.new === 0, sw);
  const review = await api.op('emails.list', { status: 'review' });
  const card = review.cards.find((c) => c.type === 'person');
  const test = await api.op('emails.send-test', { email: card.emails[0].id });
  check('a test send in demo goes nowhere', test.demo === true, test);
  const o = (await api.op('outreach.list')).outreaches.find((x) => x.status === 'running');
  const retry = await api.call('agent.retry', { trigger: 'prepare_people', record: o.id });
  check('Retry in demo is refused (demo)', retry.status === 409 && retry.body.code === 'demo', retry.body);
  const find = await api.call('people.find', { outreach: o.id, audience: 'Anyone', count: 3 });
  check('Find people in demo is refused (demo)', find.status === 409 && find.body.code === 'demo', find.body);
  const redraft = await api.call('emails.redraft', { person: card.id, instruction: 'Shorter' });
  check('Ask for changes in demo is refused (demo)', redraft.status === 409 && redraft.body.code === 'demo', redraft.body);
  const added = await api.op('people.add', { outreach: o.id, text: 'late@newco.io' });
  check('people added to a running demo outreach: queued, nobody asked', added.added === 1 && (await mock.fires()).length === 0);

  // Three real minutes of the minute job.
  const before = (await api.op('app.status')).cron.agent || '';
  let runs = 0;
  let last = before;
  const until = Date.now() + 200000;
  while (runs < 3 && Date.now() < until) {
    await wait(5000);
    const c = (await api.op('app.status')).cron.agent || '';
    if (c !== last) {
      runs++;
      last = c;
    }
  }
  check('three minute jobs ran', runs >= 3, runs);
  const calls = await mock.calls();
  check('demo: zero bridge calls of any kind after all of it', calls.count === 0, calls);
  check('demo: zero fires', (await mock.fires()).length === 0);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('demo_gate');
