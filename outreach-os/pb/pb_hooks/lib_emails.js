/// <reference path="../pb_data/types.d.ts" />
/**
 * Emails (SPEC 3.2): the steps of a person (step 0 the first email, steps
 * 1..N the follow-ups, N = settings.followups when they were written) and
 * the answers to replies.
 *
 *   draft      written, waiting for review
 *   waiting    approved follow-up; due when the step before it is sent
 *   scheduled  due_at set; the sender sends it in the next free slot
 *   sending    claimed by the sender (never sent twice)
 *   sent | failed | cancelled
 *
 * Approving a person: step 0 scheduled (due now), steps 1..N waiting.
 * Review off: the same, when the drafts are saved. Answers always wait for
 * you, whatever the setting.
 */

const UNSENT = ['draft', 'waiting', 'scheduled', 'failed'];
const STATUSES = ['draft', 'waiting', 'scheduled', 'sending', 'sent', 'failed', 'cancelled'];
const FIRST_WORDS = 200;
const FOLLOW_WORDS = 120;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

function emailRef(app, id) {
  const u = L('lib_util');
  const e = u.byId(app, 'emails', String(id || '').trim());
  if (e === null) throw u.fail(404, 'That email no longer exists.', 'not_found', { param: 'email' });
  return e;
}

/** The person's step emails that are not cancelled, by step. */
function steps(app, personId) {
  const u = L('lib_util');
  const out = {};
  for (const e of u.findMany(app, 'emails', "person = {:p} && kind = 'step' && status != 'cancelled'", 'created', 0, { p: personId })) out[e.getInt('step')] = e;
  return out;
}

/** next_at of a person: the earliest scheduled email ('' when none). */
function refreshNext(app, person) {
  const u = L('lib_util');
  const r = u.one(app, "SELECT COALESCE(MIN(due_at), '') AS d FROM emails WHERE person = {:p} AND status = 'scheduled'", { d: '' }, { p: person.id });
  const d = r === null ? '' : r.d;
  u.exec(app, 'UPDATE people SET next_at = {:d} WHERE id = {:p}', { d: d, p: person.id });
  person.set('next_at', d);
}

/** Cancel every unsent step of a person (and the unsent answers too when `answers`). */
function cancelUnsent(app, person, reason, answers) {
  const u = L('lib_util');
  const list = u.findMany(app, 'emails', "person = {:p} && (status = 'draft' || status = 'waiting' || status = 'scheduled' || status = 'failed')", 'created', 0, { p: person.id });
  let n = 0;
  for (const e of list) {
    if (e.getString('kind') === 'answer' && !answers) continue;
    e.set('status', 'cancelled');
    e.set('error', u.clip(reason || '', 1000));
    app.save(e);
    n++;
  }
  refreshNext(app, person);
  return n;
}

/** Approve a person's drafts: step 0 due now, the follow-ups waiting. */
function schedule(app, person) {
  const u = L('lib_util');
  const all = steps(app, person.id);
  for (const k of Object.keys(all)) {
    const e = all[k];
    if (['draft', 'waiting', 'scheduled'].indexOf(e.getString('status')) < 0) continue;
    if (e.getInt('step') === 0) {
      e.set('status', 'scheduled');
      e.set('due_at', u.nowIso());
    } else {
      e.set('status', 'waiting');
      e.set('due_at', '');
    }
    app.save(e);
  }
  refreshNext(app, person);
}

function checkBody(u, body, step, where) {
  const b = String(body === undefined || body === null ? '' : body).trim();
  if (b === '') throw u.fail(400, where + '.body is required (plain text).', 'invalid_param', { param: 'emails' });
  if (b.length > 5000) throw u.fail(400, where + '.body is too long (5,000 characters at most).', 'invalid_param', { param: 'emails' });
  const cap = step === 0 ? FIRST_WORDS : FOLLOW_WORDS;
  if (u.words(b) > cap) throw u.fail(400, where + '.body has ' + u.words(b) + ' words; ' + (step === 0 ? 'the first email' : 'a follow-up') + ' stays short (' + (step === 0 ? 'under 120' : 'under 60') + ' words; ' + cap + ' at most).', 'too_long', { param: 'emails' });
  return b;
}

/** emails.draft-save: a person's steps ({person, emails}) or the answer to a reply ({reply, body}). */
function draftSave(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  if (u.str(p, 'reply', '') !== '') return draftAnswer(ctx, p);
  const person = L('lib_people').ref(app, u.req(p, 'person'));
  L('lib_agent').checkRequest(ctx, p, person, ['prepare_people', 'redraft_email']);
  const S = L('lib_stage');
  const st = person.getString('stage');
  // Only people who passed the screen (or you kept anyway) get emails written.
  if (!L('lib_qualify').isKept(person)) throw u.fail(409, L('lib_activity').who(person) + (st === 'not_a_fit' ? ' is not a fit: nothing is written for them.' : ' has not passed the screen: nothing is written for them until they do.'), 'not_qualified', { stage: st });
  if (st === 'researching' || st === 'queued' || st === 'qualifying' || st === 'qualified') throw u.fail(409, 'Save the research for ' + L('lib_activity').who(person) + ' before the emails.', 'research_first');
  if (st !== 'drafting' && st !== 'review') throw u.fail(409, st === 'scheduled' ? 'The emails for ' + L('lib_activity').who(person) + ' are approved already; edit them in Review.' : 'There is nothing to write for ' + L('lib_activity').who(person) + ' now.', 'wrong_stage', { stage: st });
  const raw = u.list(p, 'emails');
  if (raw === undefined || raw.length === 0) throw u.fail(400, 'emails is a JSON list: [{"step":0,"subject":"...","body":"..."},{"step":1,"body":"..."}].', 'missing_param', { param: 'emails' });
  const set = L('lib_settings').forOutreach(app, person.getString('outreach'));
  const existing = steps(app, person.id);
  const first = Object.keys(existing).length === 0;
  const maxStep = first ? set.followups : Math.max.apply(null, Object.keys(existing).map(Number));
  const given = {};
  const removed = [];
  raw.forEach((x, i) => {
    u.keysOnly(x, ['step', 'subject', 'body', 'remove'], 'emails[' + i + ']');
    const step = Number(x.step);
    if (!Number.isInteger(step) || step < 0 || step > maxStep) throw u.fail(400, 'emails[' + i + '].step is 0 (the first email) to ' + maxStep + ' (follow-ups).', 'invalid_param', { param: 'emails' });
    if (given[step] !== undefined || removed.indexOf(step) >= 0) throw u.fail(400, 'Step ' + step + ' is given twice.', 'invalid_param', { param: 'emails' });
    // {"step":2,"remove":true}: that follow-up is not sent (asked in a rewrite); the first email stays.
    if (x.remove === true) {
      if (step === 0) throw u.fail(400, 'emails[' + i + ']: the first email cannot be removed; rewrite it instead.', 'invalid_param', { param: 'emails' });
      const cur = existing[step];
      if (cur === undefined || ['draft', 'waiting', 'scheduled'].indexOf(cur.getString('status')) < 0) throw u.fail(409, 'Step ' + step + ' has no unsent email to remove.', 'nothing_to_remove', { step: step });
      removed.push(step);
      return;
    }
    const body = checkBody(u, x.body, step, 'emails[' + i + ']');
    let subject = '';
    if (step === 0) {
      subject = u.squash(x.subject || '');
      if (subject === '' || subject.length > 200) throw u.fail(400, 'emails[' + i + '].subject is required for step 0 (one line, 200 characters at most).', 'invalid_param', { param: 'emails' });
    }
    given[step] = { subject: subject, body: body };
  });
  if (first) {
    const missing = [];
    for (let k = 0; k <= maxStep; k++) if (given[k] === undefined) missing.push(k);
    if (missing.length > 0) throw u.fail(400, 'Write every step the first time: steps 0 to ' + maxStep + ' (missing ' + missing.join(', ') + ').', 'missing_steps', { param: 'emails', missing: missing });
  }
  for (const step of removed) {
    const e = existing[step];
    e.set('status', 'cancelled');
    e.set('error', 'Removed in a rewrite');
    app.save(e);
  }
  if (removed.length > 0) refreshNext(app, person);
  const by = ctx.isAgent ? 'agent' : 'you';
  let n = 0;
  for (const k of Object.keys(given)) {
    const step = Number(k);
    let e = existing[step];
    if (e !== undefined && ['draft', 'waiting', 'scheduled'].indexOf(e.getString('status')) < 0) throw u.fail(409, 'Step ' + step + ' was ' + e.getString('status') + ' already.', 'sent_already', { step: step });
    if (e === undefined) {
      e = u.newRecord(app, 'emails');
      e.set('person', person.id);
      e.set('outreach', person.getString('outreach'));
      e.set('kind', 'step');
      e.set('step', step);
      e.set('status', 'draft');
    }
    e.set('subject', given[k].subject);
    e.set('body', given[k].body);
    e.set('written_by', by);
    e.set('edited', false);
    e.set('error', '');
    app.save(e);
    n++;
  }
  if (st === 'drafting') {
    if (set.review_before_send) S.move(ctx, person, 'review', { verb: 'drafted', count: n });
    else {
      S.move(ctx, person, 'scheduled', { verb: 'drafted', count: n });
      schedule(app, person);
    }
  } else if (ctx.isAgent && n > 0) {
    L('lib_activity').write(ctx, { verb: 'drafted', person: person, count: n });
  }
  if (ctx.isAgent) L('lib_agent').landed(app, 'redraft_email', person);
  L('lib_agent').afterPerson(ctx, person);
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'emails', record: person.id, summary: n + ' emails written for ' + L('lib_activity').who(person) });
  const fresh = app.findRecordById('people', person.id);
  const stage = fresh.getString('stage');
  const saved = Object.keys(steps(app, person.id))
    .map(Number)
    .sort((a, b) => a - b)
    .map((k) => {
      const e = steps(app, person.id)[k];
      return { id: e.id, step: k, status: e.getString('status') };
    });
  return { person: person.id, name: fresh.getString('name'), stage: stage, emails: saved, next: stage === 'review' ? 'The emails wait for the person in Review.' : stage === 'scheduled' ? 'Scheduled: the first email goes in the next free slot.' : 'Done.' };
}

/** The answer to a reply: one draft per reply, always waiting for you. */
function draftAnswer(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const reply = L('lib_replies').ref(app, u.req(p, 'reply'));
  if (reply.getString('kind') !== 'human') throw u.fail(409, 'Only replies from a person are answered.', 'not_human');
  const body = checkBody(u, p.body, 0, 'answer');
  const person = app.findRecordById('people', reply.getString('person'));
  const e = answerDraft(ctx, reply, person, body);
  return { email: { id: e.id, status: e.getString('status') }, reply: reply.id, next: 'The answer waits for the person in Review.' };
}

/** Write (or rewrite) the draft answer of a reply. */
function answerDraft(ctx, reply, person, body, quiet) {
  const u = L('lib_util');
  const app = ctx.app;
  if (['bounced', 'opted_out'].indexOf(person.getString('stage')) >= 0) throw u.fail(409, L('lib_activity').who(person) + ' is ' + person.getString('stage') + ': no answer can be sent.', 'wrong_stage');
  let e = u.findOne(app, 'emails', "reply = {:r} && kind = 'answer' && status = 'draft'", { r: reply.id });
  const fresh = e === null;
  if (fresh) {
    e = u.newRecord(app, 'emails');
    e.set('person', person.id);
    e.set('outreach', person.getString('outreach'));
    e.set('reply', reply.id);
    e.set('kind', 'answer');
    e.set('step', 0);
    e.set('status', 'draft');
    e.set('to_email', reply.getString('from_email') || person.getString('email_norm'));
  }
  e.set('body', body);
  e.set('written_by', ctx.isAgent ? 'agent' : 'you');
  e.set('edited', false);
  app.save(e);
  if (fresh && !quiet) L('lib_activity').write(ctx, { verb: 'answer_drafted', person: person });
  return e;
}

/** emails.edit (people): change an unsent email; it is marked edited by you. */
function edit(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const e = emailRef(app, u.req(p, 'email'));
  if (UNSENT.indexOf(e.getString('status')) < 0) throw u.fail(409, 'This email is ' + e.getString('status') + ': only unsent emails change.', 'not_editable');
  if (!u.has(p, 'subject') && !u.has(p, 'body')) throw u.fail(400, 'Give subject or body.', 'missing_param');
  if (u.has(p, 'subject')) {
    if (e.getString('kind') !== 'step' || e.getInt('step') !== 0) throw u.fail(400, 'Only the first email has its own subject (follow-ups and answers go as Re: in the same thread).', 'invalid_param', { param: 'subject' });
    const s = u.squash(u.text(p, 'subject', 200, ''));
    if (s === '') throw u.fail(400, 'subject cannot be empty.', 'invalid_param', { param: 'subject' });
    e.set('subject', s);
  }
  if (u.has(p, 'body')) e.set('body', checkBody(u, p.body, e.getString('kind') === 'step' ? e.getInt('step') : 0, 'email'));
  e.set('edited', true);
  app.save(e);
  const person = app.findRecordById('people', e.getString('person'));
  L('lib_activity').write(ctx, { verb: 'edited', person: person, step: e.getString('kind') === 'step' ? e.getInt('step') : 0 });
  L('lib_audit').note(ctx, { collection: 'emails', record: e.id, summary: 'Edited an email for ' + L('lib_activity').who(person) });
  return { email: L('lib_people').emailOut(app, e) };
}

/** Approve one person in Review. */
function approvePerson(ctx, person) {
  const u = L('lib_util');
  const app = ctx.app;
  if (person.getString('stage') === 'not_a_fit') throw u.fail(409, L('lib_activity').who(person) + ' is not a fit: nothing is sent to them.', 'not_a_fit');
  if (person.getString('stage') !== 'review') throw u.fail(409, L('lib_activity').who(person) + ' is not waiting for review (' + person.getString('stage') + ').', 'not_in_review');
  const all = steps(app, person.id);
  if (all[0] === undefined) throw u.fail(409, 'No first email to approve for ' + L('lib_activity').who(person) + '.', 'no_draft');
  L('lib_stage').move(ctx, person, 'scheduled', { verb: 'approved' });
  schedule(app, person);
}

/** emails.approve (people): a person's emails ({person}) or an answer ({email}). */
function approve(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const eid = u.str(p, 'email', '');
  if (eid !== '') {
    const e = emailRef(app, eid);
    if (e.getString('kind') === 'step') {
      const person = app.findRecordById('people', e.getString('person'));
      approvePerson(ctx, person);
      return { person: L('lib_people').row(app, person, {}) };
    }
    if (e.getString('status') !== 'draft') throw u.fail(409, 'This answer is ' + e.getString('status') + '.', 'not_draft');
    if (app.findRecordById('people', e.getString('person')).getString('stage') === 'not_a_fit') throw u.fail(409, 'This person is not a fit: nothing is sent to them.', 'not_a_fit');
    e.set('status', 'scheduled');
    e.set('due_at', u.nowIso());
    app.save(e);
    const person = app.findRecordById('people', e.getString('person'));
    refreshNext(app, person);
    L('lib_activity').write(ctx, { verb: 'approved', person: person, answer: true });
    L('lib_audit').note(ctx, { collection: 'emails', record: e.id, summary: 'Approved the answer to ' + L('lib_activity').who(person) });
    return { email: L('lib_people').emailOut(app, e) };
  }
  const person = L('lib_people').ref(app, u.req(p, 'person'));
  approvePerson(ctx, person);
  L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Approved the emails for ' + L('lib_activity').who(person) });
  return { person: L('lib_people').row(app, person, {}) };
}

/** emails.approve-all (people): every person of an outreach waiting in Review. */
function approveAll(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  let people = u.findMany(app, 'people', "outreach = {:o} && stage = 'review'", 'stage_at', 0, { o: o.id });
  // Only the people shown (the Emails tab's filter): their ids, or one group.
  const only = u.ids(p, 'people', 500);
  if (only !== undefined) people = people.filter((x) => only.indexOf(x.id) >= 0);
  const gref = u.str(p, 'group', '');
  if (gref !== '') {
    const gid = gref === 'ungrouped' ? '' : L('lib_groups').ref(app, gref).id;
    people = people.filter((x) => x.getString('group') === gid);
  }
  const A = L('lib_agent');
  let n = 0;
  let skipped = 0;
  for (const person of people) {
    if (steps(app, person.id)[0] === undefined) continue;
    // Being rewritten (Ask for changes, not landed yet): not approved with the old text.
    if (A.isPending(A.entry(person, 'redraft_email'))) {
      skipped++;
      continue;
    }
    approvePerson(ctx, person);
    n++;
  }
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Approved ' + n + ' people in ' + o.getString('name') + (skipped > 0 ? ' (' + skipped + ' being rewritten skipped)' : '') });
  return { approved: n, skipped: skipped, outreach: o.id };
}

/** emails.redraft (people): ask your AI agent to rewrite a person's emails (redraft_email). */
function redraft(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const person = L('lib_people').ref(app, u.req(p, 'person'));
  if (person.getString('stage') !== 'review') throw u.fail(409, 'Only emails waiting in Review can be rewritten.', 'not_in_review');
  const instruction = u.squash(u.text(p, 'instruction', 500, ''));
  if (instruction === '') throw u.fail(400, 'instruction is required: what to change, in one line.', 'missing_param', { param: 'instruction' });
  const agent = L('lib_agent').want(ctx, 'redraft_email', person, { instruction: instruction }, 'you');
  L('lib_activity').write(ctx, { verb: 'redraft', person: person });
  L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Asked for changes to the emails for ' + L('lib_activity').who(person) });
  return { person: person.id, agent: agent };
}

/** emails.skip (people): do not contact this person. */
function skip(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const person = L('lib_people').ref(app, u.req(p, 'person'));
  if (L('lib_stage').UNSENT.indexOf(person.getString('stage')) < 0) throw u.fail(409, 'An email went to ' + L('lib_activity').who(person) + ' already: stop them instead.', 'sent_already');
  cancelUnsent(app, person, 'Skipped by you', true);
  L('lib_stage').move(ctx, person, 'skipped', { verb: 'skipped', reason: 'Skipped by you' });
  L('lib_agent').afterPerson(ctx, person);
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Skipped ' + L('lib_activity').who(person) });
  return { person: L('lib_people').row(app, person, {}) };
}

/** emails.discard (people): drop a draft answer. */
function discard(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const e = emailRef(app, u.req(p, 'email'));
  if (e.getString('kind') !== 'answer') throw u.fail(400, 'Only a draft answer can be discarded; to drop a person\'s emails, skip the person.', 'not_answer');
  if (['draft', 'scheduled', 'failed'].indexOf(e.getString('status')) < 0) throw u.fail(409, 'This answer is ' + e.getString('status') + '.', 'not_draft');
  e.set('status', 'cancelled');
  e.set('error', 'Discarded by you');
  app.save(e);
  refreshNext(app, app.findRecordById('people', e.getString('person')));
  L('lib_audit').note(ctx, { collection: 'emails', record: e.id, summary: 'Discarded a draft answer' });
  return { email: L('lib_people').emailOut(app, e) };
}

/**
 * emails.retry (people): a failed email goes again in the next free slot.
 * When an earlier attempt may have reached Gmail (its own Message-ID is
 * kept), Sent is checked first: found, it is recorded as sent and nothing
 * goes again; Gmail not reachable, the retry waits (409) rather than risk a
 * second copy.
 */
function retry(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const e0 = emailRef(app, u.req(p, 'email'));
  if (e0.getString('status') !== 'failed') throw u.fail(409, 'Only failed emails are retried (this one is ' + e0.getString('status') + ').', 'not_failed');
  const mid = e0.getString('message_id');
  if (mid !== '' && e0.getString('send_key') !== '') {
    const v = L('lib_mail').findSent(app, mid);
    if (!v.ok) throw u.fail(409, 'Your Sent folder could not be checked (' + (v.error || 'Gmail is not reachable') + '), so it is not sent again yet: an earlier try may have gone out. Try again when Gmail is connected.', 'sent_unknown');
    if (v.found !== null) {
      let out = null;
      app.runInTransaction((tx) => {
        const x = tx.findRecordById('emails', e0.id);
        x.set('status', 'sending');
        tx.save(x);
        out = L('lib_send').record(Object.assign({}, ctx, { app: tx }), x.id, { ok: true, id: v.found.id, thread_id: v.found.thread_id, message_id: mid, recovered: true });
      });
      L('lib_audit').write(ctx, { op: 'emails.retry', collection: 'emails', record: e0.id, summary: 'Found in Sent: recorded as sent, not sent again' });
      return { email: L('lib_people').emailOut(app, app.findRecordById('emails', e0.id)), already_sent: true, result: out };
    }
  }
  app.runInTransaction((tx) => {
    const e = tx.findRecordById('emails', e0.id);
    if (e.getString('status') !== 'failed') return;
    e.set('status', 'scheduled');
    e.set('due_at', u.nowIso());
    e.set('error', '');
    e.set('send_key', '');
    e.set('message_id', '');
    e.set('claimed_at', '');
    tx.save(e);
    const person = tx.findRecordById('people', e.getString('person'));
    refreshNext(tx, person);
    L('lib_activity').write(Object.assign({}, ctx, { app: tx }), { verb: 'retried', person: person });
  });
  L('lib_audit').write(ctx, { op: 'emails.retry', collection: 'emails', record: e0.id, summary: 'Scheduled again' });
  return { email: L('lib_people').emailOut(app, app.findRecordById('emails', e0.id)), already_sent: false };
}

/** The subject an email goes with: step 0 its own; follow-ups and in-thread answers Re: the first subject; an answer to a reply in another thread Re: that reply's subject. */
function subjectOf(app, e, person) {
  if (e.getString('kind') === 'step' && e.getInt('step') === 0) return e.getString('subject');
  const first = steps(app, person.id)[0];
  const firstSubject = first !== undefined ? first.getString('subject') : '';
  if (e.getString('kind') === 'answer') {
    const r = L('lib_util').byId(app, 'replies', e.getString('reply'));
    if (r !== null && r.getString('thread_id') !== '' && r.getString('thread_id') !== person.getString('thread_id')) return 'Re: ' + r.getString('subject');
  }
  return 'Re: ' + firstSubject;
}

/** emails.send-test (people): send step 0 (or the email) to your own address now, "[Test]" in the subject. */
function sendTest(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const e = emailRef(app, u.req(p, 'email'));
  const person = app.findRecordById('people', e.getString('person'));
  const set = L('lib_settings').current(app);
  const prof = L('lib_mail').profile(app, false);
  if (!prof.ok || !prof.address) throw u.fail(409, prof.error || L('lib_mail').OFFLINE, 'mail_offline');
  const msg = { to: prof.address, to_name: set.sender_name, subject: '[Test] ' + subjectOf(app, e, person), text: e.getString('body') };
  const sender = L('lib_brief').senderOf(app, e.getString('outreach'));
  if (sender.sender_name !== '') msg.sender_name = sender.sender_name;
  if (sender.signature !== '') msg.signature = sender.signature;
  // The test carries the attachments this email would carry.
  const att = L('lib_attachments').forEmail(app, e.getString('outreach'), e.getString('kind'), e.getInt('step'));
  msg.attachments = att.files;
  if (att.error !== '') msg.attach_error = att.error;
  const r = L('lib_mail').send(app, msg);
  if (!r.ok) throw u.fail(r.reason === 'too_large' || r.reason === 'attachment' ? 409 : 502, 'The test email was not sent: ' + r.error, 'send_failed');
  u.exec(app, 'UPDATE emails SET test_sent_at = {:t} WHERE id = {:id}', { t: u.nowIso(), id: e.id });
  L('lib_bus').touch('emails');
  L('lib_activity').write(ctx, { verb: 'test_sent', person: person });
  L('lib_audit').write(ctx, { op: 'emails.send-test', collection: 'emails', record: e.id, summary: 'Test email sent to ' + prof.address });
  return { sent_to: prof.address, demo: r.demo === true, attachments: att.files.map((f) => f.name) };
}

/* -------------------------------------------------------------- reading */

/** emails.get: one email with its person. */
function get(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const e = emailRef(app, u.req(p, 'email'));
  const person = app.findRecordById('people', e.getString('person'));
  const out = L('lib_people').emailOut(app, e);
  out.subject_sent = subjectOf(app, e, person);
  return { email: out, person: L('lib_people').row(app, person, {}) };
}

/** Review cards: people with drafts, and draft answers, oldest first. */
function reviewCards(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const P = L('lib_people');
  const limit = u.int(p, 'limit', 30, 1, 100);
  const offset = u.cursor(p);
  const oref = u.str(p, 'outreach', '');
  const oid = oref !== '' ? L('lib_outreach').ref(app, oref).id : '';
  const bind = { o: oid };
  const scope = oid !== '' ? ' AND p.outreach = {:o}' : " AND p.outreach IN (SELECT id FROM outreaches WHERE status != 'archived')";
  // The queue by value: the highest screen score first (people not checked last), then the oldest.
  const score = "COALESCE(json_extract(CASE WHEN json_valid(p.qualify) THEN p.qualify END, '$.score'), -1)";
  const sql =
    "SELECT 'person' AS type, p.id AS id, COALESCE(NULLIF(p.drafted_at, ''), p.stage_at) AS at, " + score + " AS s FROM people p WHERE p.stage = 'review'" + scope +
    " UNION ALL SELECT 'answer' AS type, e.id AS id, e.created AS at, " + score + " AS s FROM emails e JOIN people p ON p.id = e.person WHERE e.kind = 'answer' AND e.status = 'draft'" + scope;
  const total = u.count(app, 'SELECT COUNT(*) AS n FROM (' + sql + ')', bind);
  const items = u.rows(app, 'SELECT type, id, at FROM (' + sql + ') ORDER BY s DESC, at ASC, id LIMIT ' + limit + ' OFFSET ' + offset, { type: '', id: '', at: '' }, bind);
  const names = {};
  const waits = {};
  const waitOf = (oid) => {
    if (waits[oid] === undefined) waits[oid] = L('lib_settings').forOutreach(app, oid).wait_days;
    return waits[oid];
  };
  const cards = items.map((it) => {
    if (it.type === 'person') {
      const person = app.findRecordById('people', it.id);
      const wait = waitOf(person.getString('outreach'));
      const all = steps(app, person.id);
      const emails = Object.keys(all)
        .map(Number)
        .sort((a, b) => a - b)
        .map((k) => Object.assign(P.emailOut(app, all[k]), { wait_days: k === 0 ? 0 : wait }));
      return { type: 'person', id: person.id, person: P.row(app, person, names), research: P.researchOf(person), emails: emails, agent: L('lib_agent').view(person) };
    }
    const e = app.findRecordById('emails', it.id);
    const person = app.findRecordById('people', e.getString('person'));
    const reply = u.byId(app, 'replies', e.getString('reply'));
    return { type: 'answer', id: e.id, email: P.emailOut(app, e), reply: reply !== null ? L('lib_replies').out(app, reply, names, true) : null, person: P.row(app, person, names) };
  });
  const failed = u.findMany(app, 'emails', "status = 'failed'" + (oid !== '' ? ' && outreach = {:o}' : ''), '-updated', 50, oid !== '' ? { o: oid } : {}).map((e) => {
    const person = app.findRecordById('people', e.getString('person'));
    return { email: P.emailOut(app, e), person: P.row(app, person, names) };
  });
  // Emails that go out today: their real slot falls on today (send days, hours, the daily limit, the gap).
  const day = u.today(app);
  const slot = L('lib_send').slotter(app);
  let scheduledToday = 0;
  for (const r of u.rows(app, "SELECT due_at AS d, outreach AS o FROM emails WHERE status = 'scheduled'" + (oid !== '' ? ' AND outreach = {:o}' : ''), { d: '', o: '' }, { o: oid })) {
    const t = slot(u.msOf(r.d), r.o);
    if (t !== null && u.dayOf(app, t) === day) scheduledToday++;
  }
  return { cards: cards, total: total, failed: failed, scheduled_today: scheduledToday, next_cursor: offset + cards.length < total ? String(offset + cards.length) : '' };
}

/** The Emails tab's filters: which people each one shows (SQL on people p). */
const VIEWS = {
  review: "(p.stage = 'review' OR EXISTS (SELECT 1 FROM emails x WHERE x.person = p.id AND x.kind = 'answer' AND x.status = 'draft'))",
  scheduled: "EXISTS (SELECT 1 FROM emails x WHERE x.person = p.id AND x.status IN ('scheduled','waiting','sending'))",
  sent: "EXISTS (SELECT 1 FROM emails x WHERE x.person = p.id AND x.status = 'sent')",
  failed: "EXISTS (SELECT 1 FROM emails x WHERE x.person = p.id AND x.status = 'failed')",
  writing: "p.stage IN ('researching','drafting')",
};

/**
 * emails.list --by person (the Emails tab): an outreach's people with
 * emails (or emails being written), each with their sequence on a day
 * line: step 0 is day 0; a sent email sits on the day it went out; an
 * unsent step on the day before it plus the wait. Filters (status):
 * review, scheduled, sent, failed, writing; counts of people for each.
 */
function byPerson(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const P = L('lib_people');
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const view = u.oneOf(p, 'status', Object.keys(VIEWS), '');
  const limit = u.int(p, 'limit', 30, 1, 100);
  const offset = u.cursor(p);
  const bind = { o: o.id };
  const any = "(EXISTS (SELECT 1 FROM emails x WHERE x.person = p.id AND x.status != 'cancelled') OR p.stage IN ('researching','drafting'))";
  const where = ['p.outreach = {:o}', any];
  const gref = u.str(p, 'group', '');
  if (gref !== '') {
    if (gref === 'ungrouped') where.push('COALESCE(p."group", \'\') = \'\'');
    else {
      where.push('p."group" = {:g}');
      bind.g = L('lib_groups').ref(app, gref).id;
    }
  }
  const counts = {};
  for (const k of Object.keys(VIEWS)) counts[k] = u.count(app, 'SELECT COUNT(*) AS n FROM people p WHERE ' + where.concat([VIEWS[k]]).join(' AND '), bind);
  counts.all = u.count(app, 'SELECT COUNT(*) AS n FROM people p WHERE ' + where.join(' AND '), bind);
  if (view !== '') where.push(VIEWS[view]);
  const w = ' WHERE ' + where.join(' AND ');
  const total = u.count(app, 'SELECT COUNT(*) AS n FROM people p' + w, bind);
  const ids = u.rows(app, 'SELECT p.id AS id FROM people p' + w + ' ORDER BY p.stage_at DESC, p.id LIMIT ' + limit + ' OFFSET ' + offset, { id: '' }, bind);
  const wait = L('lib_settings').forOutreach(app, o).wait_days;
  const names = {};
  const people = ids.map((r) => {
    const person = app.findRecordById('people', r.id);
    const all = u.findMany(app, 'emails', "person = {:p} && status != 'cancelled'", 'created', 0, { p: person.id });
    const stepsOf = all.filter((e) => e.getString('kind') === 'step').sort((a, b) => a.getInt('step') - b.getInt('step'));
    const answers = all.filter((e) => e.getString('kind') === 'answer');
    const start = stepsOf.length > 0 && stepsOf[0].getInt('step') === 0 ? u.msOf(stepsOf[0].getString('sent_at')) : NaN;
    let prevDay = 0;
    const line = stepsOf.map((e) => {
      const sent = u.msOf(e.getString('sent_at'));
      let day = e.getInt('step') === 0 ? 0 : prevDay + wait;
      if (e.getString('status') === 'sent' && Number.isFinite(sent) && Number.isFinite(start)) day = Math.round((sent - start) / 86400000);
      prevDay = day;
      return Object.assign(P.emailOut(app, e), { subject: subjectOf(app, e, person), day: day });
    });
    const ans = answers.map((e) => {
      const at = u.msOf(e.getString('sent_at') || e.getString('created'));
      return Object.assign(P.emailOut(app, e), { subject: subjectOf(app, e, person), day: Number.isFinite(start) && Number.isFinite(at) ? Math.max(0, Math.round((at - start) / 86400000)) : null });
    });
    return { person: P.row(app, person, names), emails: line.concat(ans), agent: L('lib_agent').view(person) };
  });
  return { outreach: o.id, people: people, counts: counts, total: total, wait_days: wait, next_cursor: offset + people.length < total ? String(offset + people.length) : '' };
}

/** emails.list: emails by status and kind (status review: the Review cards; by person: the Emails tab). */
function list(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  if (u.oneOf(p, 'by', ['email', 'person'], 'email') === 'person') return byPerson(ctx, p);
  const status = u.oneOf(p, 'status', STATUSES.concat(['review']), '');
  if (status === 'review') return reviewCards(ctx, p);
  const kind = u.oneOf(p, 'kind', ['step', 'answer'], '');
  const limit = u.int(p, 'limit', 50, 1, 200);
  const offset = u.cursor(p);
  const where = [];
  const bind = {};
  if (status !== '') {
    where.push('status = {:s}');
    bind.s = status;
  }
  if (kind !== '') {
    where.push('kind = {:k}');
    bind.k = kind;
  }
  const oref = u.str(p, 'outreach', '');
  if (oref !== '') {
    where.push('outreach = {:o}');
    bind.o = L('lib_outreach').ref(app, oref).id;
  }
  const w = where.length > 0 ? ' WHERE ' + where.join(' AND ') : '';
  const total = u.count(app, 'SELECT COUNT(*) AS n FROM emails' + w, bind);
  const order = status === 'scheduled' ? 'due_at ASC' : status === 'sent' ? 'sent_at DESC' : 'updated DESC';
  const ids = u.rows(app, 'SELECT id FROM emails' + w + ' ORDER BY ' + order + ', id LIMIT ' + limit + ' OFFSET ' + offset, { id: '' }, bind);
  const names = {};
  const emails = ids.map((r) => {
    const e = app.findRecordById('emails', r.id);
    const person = app.findRecordById('people', e.getString('person'));
    return Object.assign(L('lib_people').emailOut(app, e), { person: L('lib_people').row(app, person, names) });
  });
  return { emails: emails, total: total, next_cursor: offset + emails.length < total ? String(offset + emails.length) : '' };
}

module.exports = { UNSENT: UNSENT, STATUSES: STATUSES, steps: steps, refreshNext: refreshNext, cancelUnsent: cancelUnsent, schedule: schedule, draftSave: draftSave, answerDraft: answerDraft, edit: edit, approve: approve, approveAll: approveAll, redraft: redraft, skip: skip, discard: discard, retry: retry, sendTest: sendTest, subjectOf: subjectOf, get: get, list: list, emailRef: emailRef };
