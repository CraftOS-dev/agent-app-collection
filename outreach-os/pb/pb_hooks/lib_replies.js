/// <reference path="../pb_data/types.d.ts" />
/**
 * Replies (SPEC 3.3): messages from someone else found in a person's
 * thread. kind (human, auto_reply, bounce) is decided by headers; the label
 * of a person's reply is your AI agent's (or yours):
 *
 *   interested, question -> the person is interested
 *   referral -> referred (closed: they pointed to someone else, who is added)
 *   meeting -> meeting; not_now -> later; not_interested -> not interested
 *   unsubscribe -> opted out (and the address on do-not-contact)
 *   other -> stays replied, and needs you
 *
 * Answers your AI agent drafts always wait for you in Review.
 */

const LABELS = ['interested', 'question', 'meeting', 'referral', 'not_now', 'not_interested', 'unsubscribe', 'other'];
const ANSWERED = ['interested', 'question', 'meeting', 'referral'];
const BUCKETS = ['needs_you', 'interested', 'meeting', 'question', 'later', 'not_interested', 'opted_out', 'auto', 'bounce', 'all'];
const TARGET = { interested: 'interested', question: 'interested', referral: 'referred', meeting: 'meeting', not_now: 'later', not_interested: 'not_interested', unsubscribe: 'opted_out', other: 'replied' };

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

function ref(app, value) {
  const u = L('lib_util');
  const r = u.byId(app, 'replies', String(value || '').trim());
  if (r === null) throw u.fail(404, 'That reply no longer exists.', 'not_found', { param: 'reply' });
  return r;
}

/** The SQL condition of a bucket (on replies r). */
function bucketSql(b) {
  switch (b) {
    case 'needs_you':
      return "r.kind = 'human' AND r.needs_you = TRUE AND r.handled = FALSE";
    case 'interested':
      return "r.label = 'interested'";
    case 'meeting':
      return "r.label = 'meeting'";
    case 'question':
      return "r.label IN ('question','referral')";
    case 'later':
      return "r.label = 'not_now'";
    case 'not_interested':
      return "r.label = 'not_interested'";
    case 'opted_out':
      return "r.label = 'unsubscribe'";
    case 'auto':
      return "r.kind = 'auto_reply'";
    case 'bounce':
      return "r.kind = 'bounce'";
    default:
      return '1 = 1';
  }
}

/** A reply as lists and the thread show it; withBody adds the whole text (capped at 20,000 characters when stored). */
function out(app, r, names, withBody) {
  const u = L('lib_util');
  const pid = r.getString('person');
  const key = 'p:' + pid;
  if (names[key] === undefined) {
    const p = u.byId(app, 'people', pid);
    names[key] = p !== null ? { id: p.id, name: p.getString('name'), email: p.getString('email'), company: p.getString('company'), stage: p.getString('stage') } : { id: pid, name: '', email: '', company: '', stage: '' };
  }
  const oid = r.getString('outreach');
  const okey = 'o:' + oid;
  if (names[okey] === undefined) {
    const o = u.byId(app, 'outreaches', oid);
    names[okey] = { id: oid, name: o !== null ? o.getString('name') : '' };
  }
  const answer = u.one(app, "SELECT id, status FROM emails WHERE reply = {:r} AND kind = 'answer' AND status != 'cancelled' ORDER BY created DESC LIMIT 1", { id: '', status: '' }, { r: r.id });
  const o = {
    id: r.id,
    person: names[key],
    outreach: names[okey],
    kind: r.getString('kind'),
    label: r.getString('label'),
    summary: r.getString('summary'),
    snippet: r.getString('snippet'),
    subject: r.getString('subject'),
    from_email: r.getString('from_email'),
    from_name: r.getString('from_name'),
    received_at: u.iso(r.getString('received_at')),
    needs_you: r.getBool('needs_you'),
    handled: r.getBool('handled'),
    thread_id: r.getString('thread_id'),
    answer: answer !== null ? { id: answer.id, status: answer.status } : null,
    agent: L('lib_agent').view(r),
  };
  if (withBody) o.body = r.getString('body');
  return o;
}

/** replies.list: by bucket (the rail), newest first, with the count of every bucket. */
function list(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const bucket = u.oneOf(p, 'bucket', BUCKETS, 'all');
  const limit = u.int(p, 'limit', 50, 1, 200);
  const offset = u.cursor(p);
  const oref = u.str(p, 'outreach', '');
  const bind = {};
  let scope = " AND r.outreach IN (SELECT id FROM outreaches WHERE status != 'archived')";
  if (oref !== '') {
    scope = ' AND r.outreach = {:o}';
    bind.o = L('lib_outreach').ref(app, oref).id;
  }
  // --since 7d, 24h or a day: replies received since then (the counts too).
  const sinceMs = u.since(app, p, 'since');
  if (sinceMs !== null) {
    scope += ' AND r.received_at >= {:since}';
    bind.since = u.dbTime(sinceMs);
  }
  const w = ' WHERE ' + bucketSql(bucket) + scope;
  const total = u.count(app, 'SELECT COUNT(*) AS n FROM replies r' + w, bind);
  const ids = u.rows(app, 'SELECT r.id AS id FROM replies r' + w + ' ORDER BY r.received_at DESC, r.id LIMIT ' + limit + ' OFFSET ' + offset, { id: '' }, bind);
  const names = {};
  const replies = ids.map((x) => out(app, app.findRecordById('replies', x.id), names));
  const counts = {};
  for (const b of BUCKETS) counts[b] = u.count(app, 'SELECT COUNT(*) AS n FROM replies r WHERE ' + bucketSql(b) + scope, bind);
  return { replies: replies, counts: counts, total: total, since: sinceMs !== null ? new Date(sinceMs).toISOString() : '', next_cursor: offset + replies.length < total ? String(offset + replies.length) : '' };
}

/** replies.get: the reply in full, with the whole conversation (our emails and theirs, in order) and the person. */
function get(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = ref(app, u.req(p, 'reply'));
  const names = {};
  const reply = out(app, r, names, true);
  reply.message_id = r.getString('message_id');
  const person = app.findRecordById('people', r.getString('person'));
  const thread = [];
  for (const e of u.findMany(app, 'emails', "person = {:p} && status = 'sent'", 'sent_at', 0, { p: person.id })) {
    thread.push({ type: 'ours', id: e.id, kind: e.getString('kind'), step: e.getInt('step'), subject: L('lib_emails').subjectOf(app, e, person), body: e.getString('body'), at: u.iso(e.getString('sent_at')) });
  }
  for (const x of u.findMany(app, 'replies', 'person = {:p}', 'received_at', 0, { p: person.id })) {
    thread.push({ type: 'theirs', id: x.id, kind: x.getString('kind'), label: x.getString('label'), from_email: x.getString('from_email'), from_name: x.getString('from_name'), subject: x.getString('subject'), body: x.getString('body'), summary: x.getString('summary'), at: u.iso(x.getString('received_at')) });
  }
  thread.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const answers = u.findMany(app, 'emails', "reply = {:r} && kind = 'answer'", 'created', 0, { r: r.id }).map((e) => L('lib_people').emailOut(app, e));
  const o = app.findRecordById('outreaches', person.getString('outreach'));
  return { reply: reply, thread: thread, answers: answers, person: L('lib_people').row(app, person, {}), research: L('lib_people').researchOf(person), outreach: { id: o.id, name: o.getString('name'), goal: o.getString('goal'), website: o.getString('website') } };
}

/** The reply label a person's stage stands for (for the latest reply's bucket). */
const STAGE_LABEL = { interested: 'interested', meeting: 'meeting', later: 'not_now', not_interested: 'not_interested', opted_out: 'unsubscribe', referred: 'referral' };

/**
 * Move the person as the label says. Your AI agent never moves a person
 * down (meeting to interested, interested or meeting back to replied): the
 * reply then takes the label of where the person stands, so the Replies
 * buckets agree with the stage. You (relabel) move the person to the label.
 * Answers the label stored.
 */
function applyLabel(ctx, reply, person, label, byYou) {
  const S = L('lib_stage');
  const app = ctx.app;
  const target = TARGET[label];
  const st = person.getString('stage');
  let stored = label;
  let moveTo = target;
  if (!byYou) {
    if (target === 'interested' && st === 'meeting') {
      stored = 'meeting';
      moveTo = st;
    } else if (target === 'replied' && (st === 'interested' || st === 'meeting')) moveTo = st;
  }
  if (stored !== reply.getString('label')) {
    reply.set('label', stored);
    app.save(reply);
  }
  if (moveTo === st) return { moved: false, label: stored };
  if (S.isClosed(moveTo)) L('lib_emails').cancelUnsent(app, person, 'Labelled ' + label.replace('_', ' '), false);
  else L('lib_emails').cancelUnsent(app, person, 'They replied', false);
  S.move(ctx, person, moveTo, { verb: 'labelled', label: stored, reason: S.isClosed(moveTo) ? 'Reply labelled ' + L('lib_activity').LABELS[stored] : '' });
  if (stored === 'unsubscribe' && person.getString('email_norm') !== '') L('lib_dnc').add(ctx, person.getString('email_norm'), 'Asked not to be contacted');
  return { moved: true, label: stored };
}

/** After you mark an outcome: the person's latest reply from them takes the matching label (Replies buckets agree with the stage). */
function alignLatest(ctx, person) {
  const u = L('lib_util');
  const app = ctx.app;
  const want = STAGE_LABEL[person.getString('stage')];
  if (want === undefined) return null;
  const r = u.findMany(app, 'replies', "person = {:p} && kind = 'human'", '-received_at', 1, { p: person.id })[0];
  if (r === undefined) return null;
  const cur = r.getString('label');
  // Question and referral are kinds of interested: they stay as they are.
  if (want === 'interested' && (cur === 'question' || cur === 'referral' || cur === 'interested')) return r;
  if (cur === want) return r;
  r.set('label', want);
  r.set('needs_you', false);
  app.save(r);
  return r;
}

/** replies.label (your AI agent): the label, a one-line summary and, for interested, question, meeting and referral, the answer draft. */
function label(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = ref(app, u.req(p, 'reply'));
  L('lib_agent').checkRequest(ctx, p, r, ['handle_replies']);
  if (r.getString('kind') !== 'human') throw u.fail(409, 'Only replies from a person are labelled (this one is ' + r.getString('kind') + ').', 'not_human');
  const lab = u.oneOf(p, 'label', LABELS, '');
  if (lab === '') throw u.fail(400, 'label is one of: ' + LABELS.join(', '), 'missing_param', { param: 'label' });
  const summary = u.squash(u.text(p, 'summary', 300, ''));
  if (summary === '') throw u.fail(400, 'summary is required: one line on what they said.', 'missing_param', { param: 'summary' });
  const body = u.text(p, 'answer_body', 5000, '');
  if (body !== '' && ANSWERED.indexOf(lab) < 0) throw u.fail(400, 'answer_body is for interested, question, meeting and referral replies.', 'invalid_param', { param: 'answer_body' });
  const person = app.findRecordById('people', r.getString('person'));
  r.set('label', lab);
  r.set('summary', summary);
  r.set('needs_you', lab === 'other');
  if (lab === 'unsubscribe' || lab === 'not_interested') r.set('handled', true);
  app.save(r);
  const applied = applyLabel(ctx, r, person, lab, false);
  if (!applied.moved) L('lib_activity').write(ctx, { verb: 'labelled', person: person, label: applied.label });
  let answer = null;
  if (body !== '') answer = L('lib_emails').answerDraft(ctx, r, app.findRecordById('people', person.id), body);
  L('lib_agent').landed(app, 'handle_replies', app.findRecordById('replies', r.id));
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'replies', record: r.id, summary: 'Labelled the reply from ' + L('lib_activity').who(person) + ': ' + lab });
  const fresh = app.findRecordById('people', person.id);
  return { reply: r.id, label: applied.label, person: person.id, stage: fresh.getString('stage'), answer: answer !== null ? { id: answer.id, status: answer.getString('status') } : null, next: answer !== null ? 'The answer waits for the person in Review.' : 'Done.' };
}

/** replies.relabel (people): change the label (one click). */
function relabel(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = ref(app, u.req(p, 'reply'));
  if (r.getString('kind') !== 'human') throw u.fail(409, 'Only replies from a person have a label.', 'not_human');
  const lab = u.oneOf(p, 'label', LABELS, '');
  if (lab === '') throw u.fail(400, 'label is one of: ' + LABELS.join(', '), 'missing_param', { param: 'label' });
  const person = app.findRecordById('people', r.getString('person'));
  r.set('label', lab);
  r.set('needs_you', false);
  app.save(r);
  const applied = applyLabel(ctx, r, person, lab, true);
  if (!applied.moved) L('lib_activity').write(ctx, { verb: 'labelled', person: person, label: applied.label });
  // You answered the question your AI agent was asked: nothing more to ask.
  const e = L('lib_agent').entry(r, 'handle_replies');
  if (e && (e.queued_at || (e.request && !e.done_at))) L('lib_agent').patch(app, app.findRecordById('replies', r.id), 'handle_replies', { queued_at: '', done_at: e.request ? u.nowIso() : '' });
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'replies', record: r.id, summary: 'Relabelled the reply from ' + L('lib_activity').who(person) + ': ' + lab });
  return { reply: out(app, app.findRecordById('replies', r.id), {}) };
}

/** replies.answer (people): your own answer, sent in the next free slot. */
function answer(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = ref(app, u.req(p, 'reply'));
  if (r.getString('kind') !== 'human') throw u.fail(409, 'Only replies from a person are answered.', 'not_human');
  const body = u.text(p, 'body', 5000, '');
  if (u.squash(body) === '') throw u.fail(400, 'body is required: your answer, plain text.', 'missing_param', { param: 'body' });
  const person = app.findRecordById('people', r.getString('person'));
  const e = L('lib_emails').answerDraft(ctx, r, person, body.trim(), true);
  e.set('status', 'scheduled');
  e.set('due_at', u.nowIso());
  e.set('written_by', 'you');
  app.save(e);
  L('lib_emails').refreshNext(app, person);
  r.set('needs_you', false);
  r.set('handled', true);
  app.save(r);
  L('lib_activity').write(ctx, { verb: 'answered', person: person });
  L('lib_audit').note(ctx, { collection: 'replies', record: r.id, summary: 'Answered ' + L('lib_activity').who(person) });
  return { email: L('lib_people').emailOut(app, e), reply: out(app, r, {}) };
}

/** replies.draft (people): ask your AI agent to read the reply and draft an answer (handle_replies), when none exists. */
function draft(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = ref(app, u.req(p, 'reply'));
  if (r.getString('kind') !== 'human') throw u.fail(409, 'Only replies from a person are answered.', 'not_human');
  const has = u.count(app, "SELECT COUNT(*) AS n FROM emails WHERE reply = {:r} AND kind = 'answer' AND status != 'cancelled'", { r: r.id });
  if (has > 0) throw u.fail(409, 'This reply has an answer already (Review, or the thread).', 'has_answer');
  if (r.getString('label') !== '') {
    // A labelled reply asked again: your AI agent labels it again with the answer.
    r.set('label', '');
    app.save(r);
  }
  const agent = L('lib_agent').want(ctx, 'handle_replies', r, {}, 'you');
  L('lib_audit').note(ctx, { collection: 'replies', record: r.id, summary: 'Asked your AI agent to draft an answer' });
  return { reply: r.id, agent: agent };
}

/** replies.done: nothing more to do with this reply. */
function done(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = ref(app, u.req(p, 'reply'));
  r.set('handled', true);
  r.set('needs_you', false);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'replies', record: r.id, summary: 'Reply done' });
  return { reply: out(app, r, {}) };
}

module.exports = { alignLatest: alignLatest, STAGE_LABEL: STAGE_LABEL, LABELS: LABELS, BUCKETS: BUCKETS, TARGET: TARGET, ref: ref, out: out, list: list, get: get, label: label, relabel: relabel, answer: answer, draft: draft, done: done, applyLabel: applyLabel };
