/**
 * Sending and watching rules (SPEC 7.3 to 7.6, 11): daily limit, gap and
 * send hours (fake clock), do-not-contact at send time, a provider failure
 * (Google error and the 200-with-error shape), Gmail offline, bounce and
 * auto-reply decided by headers, an off-thread reply, an HTML-only reply,
 * no reply after the last wait, duplicate and running-outreach skips.
 *
 *   node reference/tests/backend/mail_rules.mjs
 */
import { boot, check, summary, openWindow, DAY, HOUR, PORT, planned } from './harness.mjs';

const t = await boot({ name: 'mail_rules' });
const { api, mock } = t;
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = () => simulate({ port: PORT, app: t.dir }, {});
let offset = 0;
const setClock = async (ms) => {
  offset = ms;
  await t.clock(offset);
};
const advance = (ms) => setClock(offset + ms);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const person = (email) => api.op('people.get', { person: email });
const send = async () => (await t.run('send_due')).result;

try {
  await api.op('setup.init', { timezone: 'UTC' });
  await openWindow(api, { daily_limit: 2, followups: 1, gap_minutes: 1 });
  const A = (await api.op('outreach.create', { goal: 'Outreach A\nThe ask.' })).outreach;
  await planned(api, A.id);
  const people = ['ann@alpha.io', 'ben@beta.io', 'cat@gamma.io', 'dan@blocked.io', 'fail@example.com', 'eve@delta.io'];
  await api.op('people.add', { outreach: A.id, people: people.map((e) => ({ email: e, name: e.split('@')[0].toUpperCase() })) });
  await api.op('outreach.start', { outreach: A.id });
  // The screen first (everyone kept), then the research batches.
  await sim();
  await sim();
  await wait(11000);
  await t.run('agent');
  await sim();
  const approved = await api.op('emails.approve-all', { outreach: A.id });
  check('six people approved', approved.approved === 6, approved);

  // Intake skips: duplicate in the outreach, another running outreach, do-not-contact.
  await api.op('dnc.add', { value: 'blocked.io', reason: 'Asked not to be contacted' });
  const B = (await api.op('outreach.create', { goal: 'Outreach B' })).outreach;
  await planned(api, B.id);
  await api.op('outreach.start', { outreach: B.id }).catch(() => null);
  const pre = await api.op('people.preview', { outreach: B.id, text: 'ann@alpha.io\nzed@blocked.io\nnew@new.io\nnew@new.io' });
  const reasons = pre.skipped.map((s) => s.reason);
  check('preview: in another running outreach (named)', reasons.includes('Already in Outreach A, which is running'), reasons);
  check('preview: do-not-contact domain', reasons.includes('On the do-not-contact list'), reasons);
  check('preview: listed twice', reasons.includes('Listed twice') && pre.added === 1, pre);
  await api.op('people.add', { outreach: B.id, text: 'new@new.io' });
  const again = await api.op('people.add', { outreach: B.id, text: 'new@new.io' });
  check('add: already in this outreach', again.added === 0 && again.skipped[0].reason === 'Already in this outreach', again);

  // Daily limit and gap.
  const r1 = await send();
  const r2 = await send();
  check('first send goes, the second waits for the gap', !!r1.sent && r2.held === 'gap', [r1, r2]);
  await advance(2 * 60000);
  const r3 = await send();
  await advance(2 * 60000);
  const r4 = await send();
  check('two sent, then the daily limit holds', !!r3.sent && r4.held === 'limit', [r3, r4]);
  const home = await api.op('app.home');
  check('home says the limit holds', home.steps.sent.hold === 'limit' && home.steps.sent.today === 2, home.steps.sent);

  // Send hours: a window of 09:00 to 10:00 UTC, the clock at 12:00 tomorrow, then 09:30.
  await api.op('settings.update', { send_start: '09:00', send_end: '10:00', daily_limit: 25 });
  const base = new Date(Date.now() + DAY);
  const noon = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), 12, 0);
  await setClock(noon - Date.now());
  check('outside the send hours: held', (await send()).held === 'hours');
  await setClock(noon - 2.5 * HOUR - Date.now());
  const sends = [];
  for (let i = 0; i < 8; i++) {
    const r = await send();
    sends.push(r);
    await advance(2 * 60000);
  }
  check('inside the send hours: sending resumes', sends.some((r) => r.sent), sends);
  const dan = await person('dan@blocked.io');
  check('do-not-contact checked again at send time: skipped, never sent', dan.person.stage === 'skipped' && dan.person.closed_reason === 'On the do-not-contact list' && !(await mock.sent()).some((s) => s.to.indexOf('dan@') >= 0), dan.person);
  const failRow = await person('fail@example.com');
  check('a Google error marks the email failed with the reason', failRow.emails[0].status === 'failed' && failRow.emails[0].error.indexOf('Invalid To header') >= 0, failRow.emails[0]);
  const failedList = await api.op('emails.list', { status: 'review' });
  check('Review lists failed emails (Retry)', failedList.failed.some((f) => f.person.email === 'fail@example.com'), failedList.failed.length);
  const retried = await api.op('emails.retry', { email: failRow.emails[0].id });
  check('retry schedules it again', retried.email.status === 'scheduled');

  // The 200-with-error shape and Gmail offline.
  await mock.mode('send', 'error', 'Failed: quota exceeded');
  await advance(2 * 60000);
  const e1 = await send();
  const fr = await person('fail@example.com');
  check('the 200-with-error answer is a failure, logged from the answer', e1.failed && fr.emails[0].status === 'failed' && fr.emails[0].error.indexOf('quota exceeded') >= 0, [e1, fr.emails[0].error]);
  await mock.mode('send', 'ok');
  await mock.mode('all', 'offline');
  const ms = await api.op('mail.status');
  check('offline: Connect Gmail in CraftBot', ms.connected === false && ms.error.indexOf('Connect Gmail in CraftBot') === 0, ms);
  check('offline: the sender holds (mail)', (await send()).held === 'mail');
  await mock.mode('all', 'ok');
  check('back online', (await api.op('mail.status')).connected === true);

  // Bounce and auto-reply, decided by headers.
  const ann = await person('ann@alpha.io');
  const ben = await person('ben@beta.io');
  await mock.inbox({ thread_id: ann.person.thread_id, kind: 'bounce', from: 'ann@alpha.io', hours_ago: -(offset / HOUR) });
  await mock.inbox({ thread_id: ben.person.thread_id, kind: 'auto', from: 'ben@beta.io', from_name: 'Ben', hours_ago: -(offset / HOUR) });
  const sw = (await t.run('sweep')).result;
  check('sweep: one bounce, one auto-reply', sw.bounce === 1 && sw.auto === 1 && sw.human === 0, sw);
  const ann2 = await person('ann@alpha.io');
  check('bounce: person bounced, unsent cancelled, on do-not-contact', ann2.person.stage === 'bounced' && ann2.emails.every((e) => e.status !== 'scheduled') && (await api.op('dnc.list')).entries.some((d) => d.value === 'ann@alpha.io' && d.reason === 'Bounced'), ann2.person);
  const ben2 = await person('ben@beta.io');
  check('auto-reply: recorded, the follow-up goes on', ben2.person.stage === 'contacted' && ben2.emails.find((e) => e.step === 1).status === 'scheduled' && ben2.replies[0].kind === 'auto_reply', ben2.emails.map((e) => e.status));
  check('auto-replies bucket', (await api.op('replies.list', { bucket: 'auto' })).total === 1);
  check('no handle_replies fire for a bounce or an auto-reply', !(await mock.fires()).some((f) => f.trigger === 'handle_replies'));

  // Off-thread reply (HTML only), found by the address search.
  const cat = await person('cat@gamma.io');
  check('cat contacted', cat.person.stage === 'contacted', cat.person.stage);
  await mock.inbox({ off_thread: true, kind: 'html', from: 'cat@gamma.io', from_name: 'Cat', subject: 'Your note', body: '<p>Hello,</p><p>Yes, <b>interested</b>.</p>', hours_ago: -(offset / HOUR) });
  const sw2 = (await t.run('sweep', { off_thread: true })).result;
  check('off-thread reply found by search', sw2.off_thread && sw2.off_thread.found === 1, sw2);
  const cat2 = await person('cat@gamma.io');
  check('off-thread reply linked to the person, who replied', cat2.person.stage === 'replied' && cat2.replies.length === 1 && cat2.replies[0].thread_id !== cat.person.thread_id, cat2.person.stage);
  const cr = await api.op('replies.get', { reply: cat2.replies[0].id });
  check('HTML-only body read as text', cr.reply.body.indexOf('interested') >= 0 && cr.reply.body.indexOf('<') < 0, cr.reply.body);

  // No reply after the last wait: ben's follow-up 1 is the last step (followups 1).
  await advance(5 * DAY);
  await api.op('settings.update', { send_start: '00:00', send_end: '23:59' });
  let fu = null;
  for (let i = 0; i < 6 && fu === null; i++) {
    const r = await send();
    if (r.sent && r.step === 1) fu = r;
    await advance(2 * 60000);
  }
  check('follow-up sent after the wait', fu !== null);
  await advance(5 * DAY);
  await t.run('sweep');
  const ben3 = await person('ben@beta.io');
  check('no reply after the last wait', ben3.person.stage === 'no_reply' && ben3.person.closed_from === 'followup', ben3.person);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('mail_rules');
