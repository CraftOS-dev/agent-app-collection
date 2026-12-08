/**
 * The whole flow, review on and review off (SPEC 11): add people, start,
 * prepare fired, your AI agent's work (agent_sim), review, approve, send in
 * the window, the follow-up due after the wait and sent in the same thread
 * with the right headers, a reply found by the watcher, follow-ups
 * cancelled, labelled, an answer drafted, reviewed and sent with
 * In-Reply-To. Japanese subject and body round-trip through the raw MIME.
 *
 *   node reference/tests/backend/flow.mjs
 */
import { boot, check, summary, openWindow, DAY, PORT, planned } from './harness.mjs';

const t = await boot({ name: 'flow' });
const { api, mock } = t;
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
let offset = 0;
const advance = async (ms) => {
  offset += ms;
  await t.clock(offset);
};

try {
  console.log('flow: review on');
  await api.op('setup.init', { timezone: 'UTC' });
  await openWindow(api, { sender_name: '山田 太郎', signature: 'Taro Yamada\nAcme' });
  const o = (await api.op('outreach.create', { goal: '物流のご提案\nWe help logistics teams write site reports in two minutes.' })).outreach;
  await planned(api, o.id);
  check('outreach named from the goal first line', o.name === '物流のご提案', o.name);
  const add = await api.op('people.add', { outreach: o.id, text: 'Aiko Tanaka <aiko@acme.co.jp>, Acme, CTO\nbob@globex.io\nbob@globex.io\nnot-an-address@\nCarl <carl@acme.co.jp>' });
  check('people added (3) with skips named', add.added === 3 && add.skipped.length === 2, add);
  check('duplicate skip says Listed twice', add.skipped.some((s) => s.reason === 'Listed twice'), add.skipped);
  check('no fire before Start', (await mock.fires()).length === 0);
  const st = await api.op('outreach.start', { outreach: o.id });
  check('start fires the screen (qualify_people) once', (await mock.fires()).length === 1 && (await mock.fires())[0].trigger === 'qualify_people' && st.agent && st.agent.pending === true, st.agent);
  // Your AI agent screens them (everyone kept); the research is asked when the screen lands.
  const screened = await sim({ only: (r) => r.trigger === 'qualify_people' });
  check('the screen landed and prepare_people was asked', screened.length === 1 && screened[0].ok && (await mock.fires()).filter((f) => f.trigger === 'prepare_people').length === 1, await mock.fires());
  const home1 = await api.op('app.home');
  check('3 people researching... batch of 3 at most', home1.steps.research.working === 3, home1.steps.research);

  // Your AI agent works: research and drafts (Japanese subject and body).
  const done = await sim({ bodyExtra: '日本語の本文です。' });
  check('agent sim did the batch', done.length === 1 && done[0].ok, done);
  const review = await api.op('emails.list', { status: 'review' });
  check('three Review cards with three steps each', review.total === 3 && review.cards.every((c) => c.type === 'person' && c.emails.length === 3), review.total);
  const card = review.cards.find((c) => c.person.email === 'aiko@acme.co.jp');
  const step0 = card.emails.find((e) => e.step === 0);
  await api.op('emails.edit', { email: step0.id, subject: '新しいオフィスについて: Acme', body: 'こんにちは田中様、\n\n新しい拠点の件でご連絡しました。来週15分ほどお時間をいただけますか。' });
  const g0 = await api.op('emails.get', { email: step0.id });
  check('edit marks the email edited', g0.email.edited === true);

  // Agent rules: approving is for people.
  const denied = await api.call('emails.approve', { person: card.person.id }, { as: 'agent' });
  check('agent cannot approve (agent_not_permitted)', denied.status === 403 && denied.body.code === 'agent_not_permitted', denied.body);

  await api.op('emails.approve', { person: card.person.id });
  const p1 = await api.op('people.get', { person: card.person.id });
  check('approve: step 0 scheduled, follow-ups waiting', p1.person.stage === 'scheduled' && p1.emails.filter((e) => e.kind === 'step').map((e) => e.status).join(',') === 'scheduled,waiting,waiting', p1.emails.map((e) => e.status));

  // Send in the window.
  const s1 = await t.run('send_due');
  check('sender sends the first email', s1.result && s1.result.sent === step0.id, s1);
  const sent = await mock.sent();
  const first = sent[sent.length - 1];
  check('Japanese subject round-trips (RFC 2047)', first.subject === '新しいオフィスについて: Acme' && /^=\?UTF-8\?B\?/.test(first.subject_raw), first.subject_raw);
  check('Japanese body round-trips with the signature', first.body.indexOf('新しい拠点の件で') >= 0 && first.body.indexOf('Taro Yamada') > 0, first.body);
  check('From has the encoded sender name', first.from === '山田 太郎 <me@outreach.test>', first.from);
  check('To is the person', first.to.indexOf('aiko@acme.co.jp') >= 0, first.to);
  const p2 = await api.op('people.get', { person: card.person.id });
  check('person contacted, thread and Message-ID kept', p2.person.stage === 'contacted' && p2.person.thread_id === first.threadId && p2.person.milestones.first_sent_at !== '', p2.person.stage);
  const fu1 = p2.emails.find((e) => e.kind === 'step' && e.step === 1);
  const due = Date.parse(fu1.due_at);
  check('follow-up 1 scheduled 4 send days later', fu1.status === 'scheduled' && due - Date.now() > 3.9 * DAY && due - Date.now() < 4.1 * DAY, fu1.due_at);
  const gap = await t.run('send_due');
  check('the gap holds the next send', gap.result && gap.result.held === 'gap', gap.result);

  // Follow-up 1 after the wait, in the thread.
  await advance(4 * DAY + 2 * 60000);
  await api.op('emails.approve', { person: review.cards.find((c) => c.person.email === 'bob@globex.io').person.id });
  let s2 = await t.run('send_due');
  if (s2.result && s2.result.kind === 'step' && s2.result.step === 0) {
    await advance(2 * 60000);
    s2 = await t.run('send_due');
  }
  check('follow-up 1 sent', s2.result && s2.result.step === 1, s2.result);
  const fsent = (await mock.sent()).filter((x) => x.to.indexOf('aiko@') >= 0);
  const f1 = fsent[1];
  check('follow-up in the same thread (threadId given)', f1 && f1.thread_given === first.threadId && f1.threadId === first.threadId, f1);
  const firstMid = (await mock.mailbox()).messages.find((m) => m.id === first.id).headers.find((h) => h.name === 'Message-ID').value;
  check('follow-up In-Reply-To and References = the first Message-ID', f1 && f1.in_reply_to === firstMid && f1.references === firstMid, f1 && [f1.in_reply_to, firstMid]);
  check('follow-up subject is Re: the first subject', f1 && f1.subject === 'Re: 新しいオフィスについて: Acme', f1 && f1.subject);
  const p3 = await api.op('people.get', { person: card.person.id });
  check('person following up', p3.person.stage === 'following_up', p3.person.stage);

  // A reply arrives; the watcher finds it.
  await mock.inbox({ thread_id: first.threadId, from: 'aiko@acme.co.jp', from_name: 'Aiko Tanaka', kind: 'human', body: 'ぜひお話ししたいです。#label=interested', hours_ago: -(offset / 3600000) - 0.1 });
  const sw = await t.run('sweep');
  check('watcher finds one human reply', sw.result && sw.result.human === 1, sw.result);
  const p4 = await api.op('people.get', { person: card.person.id });
  check('person replied, unsent follow-up cancelled', p4.person.stage === 'replied' && p4.emails.find((e) => e.step === 2).status === 'cancelled', p4.emails.map((e) => e.status));
  check('company stop: Carl at acme.co.jp stopped', (await api.op('people.get', { person: 'carl@acme.co.jp' })).person.stage === 'stopped');
  const fires2 = await mock.fires();
  check('handle_replies fired', fires2.some((f) => f.trigger === 'handle_replies'), fires2);
  const reply = (await api.op('replies.list', { bucket: 'all' })).replies[0];
  check('the reply is human, being read', reply.kind === 'human' && reply.agent.handle_replies && reply.agent.handle_replies.pending, reply);
  await sim({});
  const r2 = await api.op('replies.get', { reply: reply.id });
  check('labelled interested with a summary', r2.reply.label === 'interested' && r2.reply.summary !== '', r2.reply);
  check('thread lists ours and theirs in order', r2.thread.length === 3 && r2.thread[2].type === 'theirs', r2.thread.map((x) => x.type));
  const p5 = await api.op('people.get', { person: card.person.id });
  check('person interested (won_at set)', p5.person.stage === 'interested' && p5.person.next !== null && p5.person.milestones.won_at !== '', p5.person);
  const rv2 = await api.op('emails.list', { status: 'review' });
  const ans = rv2.cards.find((c) => c.type === 'answer');
  check('the answer waits in Review (review always)', !!ans && ans.email.status === 'draft', rv2.cards.map((c) => c.type));
  await api.op('emails.approve', { email: ans.email.id });
  await advance(2 * 60000);
  const s3 = await t.run('send_due');
  check('the answer is sent first', s3.result && s3.result.kind === 'answer', s3.result);
  const a = (await mock.sent()).slice(-1)[0];
  const replyMid = (await mock.mailbox()).messages.find((m) => m.headers.some((h) => h.name === 'From' && h.value.indexOf('aiko@acme.co.jp') >= 0)).headers.find((h) => h.name === 'Message-ID').value;
  check('answer In-Reply-To = the reply Message-ID, in the thread, to the sender', a.in_reply_to === replyMid && a.thread_given === first.threadId && a.to.indexOf('aiko@acme.co.jp') >= 0, a);
  check('answer References carry the first and the reply Message-IDs', a.references === firstMid + ' ' + replyMid, a.references);
  check('the reply is handled after the answer', (await api.op('replies.get', { reply: reply.id })).reply.handled === true);

  // Review off: drafts are scheduled straight away.
  console.log('flow: review off');
  await api.op('settings.update', { review_before_send: false });
  const o2 = (await api.op('outreach.create', { goal: 'Second outreach' })).outreach;
  await planned(api, o2.id);
  await api.op('people.add', { outreach: o2.id, people: [{ name: 'Dana Lee', email: 'dana@umbrella.io', company: 'Umbrella' }] });
  await api.op('outreach.start', { outreach: o2.id });
  // The first batch landed, so the trigger is free; the platform's 10 s cooldown (real time) may refuse the fire: the minute job fires it again.
  await new Promise((r) => setTimeout(r, 11000));
  await t.run('agent');
  await sim({});
  await sim({});
  const dana = await api.op('people.get', { person: 'dana@umbrella.io' });
  check('review off: drafts scheduled at once', dana.person.stage === 'scheduled' && dana.emails[0].status === 'scheduled', dana.person.stage);
  const home = await api.op('app.home');
  const sentCol = home.columns.find((c) => c.key === 'sent');
  check('home flow: Sent counts people sent (1); the approved ones wait (2)', sentCol.reached === 1 && sentCol.waiting === 2 && sentCol.now === 0, sentCol);
  check('home hides Review when review is off and nobody is in it', !home.columns.some((c) => c.key === 'review') && home.flows.some((f) => f.from === 'draft' && f.to === 'sent'), home.columns.map((c) => c.key));
  check('home feed has lines', home.feed.length > 5 && home.feed.every((f) => typeof f.text === 'string' && f.text !== ''), home.feed.slice(0, 3));
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('flow');
