/// <reference path="../pb_data/types.d.ts" />
/**
 * The sender (SPEC 7.4; the minute job send_due): one email per run.
 *
 *   1. Hold unless: a time zone is set, fewer than daily_limit emails went
 *      out today (the user's day), the last send was gap_minutes ago or more
 *      (5 seconds of slack for the minute job), and Gmail is connected (or
 *      this is the demo).
 *   2. Pick a scheduled email due now whose outreach runs, whose person is
 *      in a stage it may go to (never not_a_fit; a step email: not in a
 *      paused group), inside its outreach's send days and hours and under
 *      its outreach's daily share (outreaches.settings; unset = global);
 *      answers first, then the highest screen score, then the oldest.
 *   3. Check again: the address is not on the do-not-contact list; before a
 *      follow-up, read the thread first (a new message is handled and
 *      nothing is sent).
 *   4. Claim it in a transaction that checks the limit and the gap again
 *      (scheduled -> sending, a send key, the app's own Message-ID
 *      <send_key@domain> and the headers): a row already sending is never
 *      sent again.
 *   5. Send, then record what Gmail answered: sent with its ids; failed with
 *      the reason; or, when the answer was lost (a timeout, a 5xx), still
 *      sending: the next runs look for its Message-ID in Sent and record it
 *      sent when found, failed (safe to retry) when it is not there after 10
 *      minutes, "Unknown result, check your Sent folder" when Gmail cannot be
 *      asked. Retry looks in Sent again first (lib_emails.retry). Nothing is
 *      ever sent twice.
 *   6. The person moves only from the stage the email was sent for (a person
 *      stopped or skipped meanwhile stays so; the email is still recorded).
 * Failures do not retry on their own: Review shows them with Retry.
 */

const CHECK_AFTER_MS = 2 * 60 * 1000;
const GIVE_UP_MS = 10 * 60 * 1000;
const GAP_SLACK_MS = 5000;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** Emails sent (or being sent) since the start of the user's day (of one outreach when given). */
function sentToday(app, nowMs, outreachId) {
  const u = L('lib_util');
  const start = u.dayStartMs(app, L('lib_eng_days').localAt(u.zoneOf(app), nowMs).day);
  const scope = outreachId ? ' AND outreach = {:o}' : '';
  return u.count(app, "SELECT COUNT(*) AS n FROM emails WHERE ((status = 'sent' AND sent_at >= {:s}) OR (status = 'sending' AND claimed_at >= {:s}))" + scope, { s: u.dbTime(start), o: outreachId || '' });
}

function idOf(o) {
  if (o === null || o === undefined) return '';
  return typeof o === 'string' ? o : o.id;
}

/** The last send or claim (ms), 0 when none. */
function lastSendMs(app) {
  const u = L('lib_util');
  const r = u.one(app, "SELECT COALESCE(MAX(sent_at), '') AS s, (SELECT COALESCE(MAX(claimed_at), '') FROM emails WHERE status = 'sending') AS c FROM emails WHERE status = 'sent'", { s: '', c: '' });
  if (r === null) return 0;
  const a = u.msOf(r.s);
  const b = u.msOf(r.c);
  return Math.max(Number.isFinite(a) ? a : 0, Number.isFinite(b) ? b : 0);
}

/**
 * Why the sender holds now ('' = it may send): zone | mail | days | hours |
 * limit | share | gap. With the window details for Home. With an outreach
 * (record or id): its send days and hours, and its daily share (share: its
 * emails today reached it).
 */
function gate(app, nowMs, o) {
  const oid = idOf(o);
  const set = L('lib_settings').forOutreach(app, oid || null);
  const w = L('lib_settings').windowOfValues(set);
  const out = { hold: '', window_open: false, opens_at: 0, today: 0, limit: set.daily_limit, share: set.daily_share, outreach_today: 0, last_ms: 0, gap_until: 0 };
  if (w === null) {
    out.hold = 'zone';
    return out;
  }
  const at = L('lib_eng_days').windowAt(w, nowMs);
  out.window_open = at.open;
  out.opens_at = at.open ? nowMs : at.opens_at;
  out.today = sentToday(app, nowMs);
  out.outreach_today = oid && set.daily_share !== null ? sentToday(app, nowMs, oid) : 0;
  out.last_ms = lastSendMs(app);
  out.gap_until = out.last_ms > 0 ? out.last_ms + set.gap_minutes * 60000 : 0;
  if (!set.demo && !set.mail.connected) out.hold = 'mail';
  else if (!at.open) out.hold = at.reason === 'day' ? 'days' : 'hours';
  else if (out.today >= set.daily_limit) out.hold = 'limit';
  else if (oid && set.daily_share !== null && out.outreach_today >= set.daily_share) out.hold = 'share';
  else if (out.gap_until - GAP_SLACK_MS > nowMs) out.hold = 'gap';
  return out;
}

/** Scheduled emails the sender may send (outreach running, the person in a stage it may go to, a step email not in a paused group), in the order it sends them. */
const SENDABLE =
  " AND ((e.kind = 'step' AND e.step = 0 AND p.stage = 'scheduled' AND o.status = 'running')" +
  " OR (e.kind = 'step' AND e.step > 0 AND p.stage IN ('contacted','following_up') AND o.status = 'running')" +
  " OR (e.kind = 'answer' AND p.stage NOT IN ('bounced','opted_out','not_a_fit') AND o.status IN ('running','done')))" +
  " AND p.stage != 'not_a_fit'" +
  " AND (e.kind = 'answer' OR NOT EXISTS (SELECT 1 FROM groups g WHERE g.id = p.\"group\" AND g.status = 'paused'))";

/** The order the sender sends in: answers, then the highest screen score (people not checked last), then the oldest due. */
const ORDER = " ORDER BY CASE e.kind WHEN 'answer' THEN 0 ELSE 1 END, COALESCE(json_extract(CASE WHEN json_valid(p.qualify) THEN p.qualify END, '$.score'), -1) DESC, e.due_at, e.created";

const QUEUE =
  'SELECT e.id AS id, e.person AS person, e.outreach AS o, e.due_at AS due FROM emails e JOIN people p ON p.id = e.person JOIN outreaches o ON o.id = e.outreach' +
  " WHERE e.status = 'scheduled' AND e.due_at != ''" +
  SENDABLE +
  ORDER +
  ' LIMIT 500';

/** The emails due now, in the order the sender tries them (each outreach's own window and share decide). */
const PICK =
  'SELECT e.id AS id, e.outreach AS o FROM emails e JOIN people p ON p.id = e.person JOIN outreaches o ON o.id = e.outreach' +
  " WHERE e.status = 'scheduled' AND e.due_at != '' AND e.due_at <= {:now}" +
  SENDABLE +
  ORDER +
  ' LIMIT 200';

/**
 * Emails whose send answer was lost (still sending after two minutes): look
 * for them in Sent by their Message-ID. Found: sent. Not there after ten
 * minutes: failed, safe to retry. Gmail not reachable after ten minutes:
 * failed "Unknown result" (Retry looks in Sent again first).
 */
function unstick(app, nowMs) {
  const u = L('lib_util');
  const rows = u.rows(app, "SELECT id, claimed_at AS c, message_id AS m FROM emails WHERE status = 'sending' AND claimed_at != '' AND claimed_at < {:t}", { id: '', c: '', m: '' }, { t: u.dbTime(nowMs - CHECK_AFTER_MS) });
  const out = { found: 0, failed: 0, waiting: 0 };
  for (const r of rows) {
    const old = nowMs - u.msOf(r.c) >= GIVE_UP_MS;
    const v = L('lib_mail').findSent(app, r.m);
    if (v.ok && v.found !== null) {
      app.runInTransaction((tx) => {
        const c = L('lib_ops').appCtx(tx);
        record(c, r.id, { ok: true, id: v.found.id, thread_id: v.found.thread_id, message_id: r.m, recovered: true });
      });
      out.found++;
      continue;
    }
    if (!old) {
      out.waiting++;
      continue;
    }
    app.runInTransaction((tx) => {
      const c = L('lib_ops').appCtx(tx);
      const x = tx.findRecordById('emails', r.id);
      if (x.getString('status') !== 'sending') return;
      const reason = v.ok ? 'Not sent: it is not in your Sent folder. Press Retry.' : 'Unknown result, check your Sent folder';
      x.set('status', 'failed');
      x.set('error', reason);
      if (v.ok) x.set('message_id', '');
      tx.save(x);
      L('lib_activity').write(c, { verb: 'failed', person: tx.findRecordById('people', x.getString('person')), reason: reason });
      L('lib_emails').refreshNext(tx, tx.findRecordById('people', x.getString('person')));
    });
    out.failed++;
  }
  return out;
}

/** The minute job: send at most one email. Answers what happened. */
function sendDue(app) {
  const u = L('lib_util');
  const now = u.nowMs();
  const set = L('lib_settings').current(app);
  if (!set.demo && !set.mail.connected) L('lib_mail').profile(app, false);
  unstick(app, now);
  // What holds every outreach: no time zone, Gmail, the daily limit, the gap. The hours and days are each outreach's own.
  const g = gate(app, now);
  if (['zone', 'mail', 'limit', 'gap'].indexOf(g.hold) >= 0) return { held: g.hold };
  const due = u.rows(app, PICK, { id: '', o: '' }, { now: u.dbTime(now) });
  if (due.length === 0) return { held: g.hold || 'nothing' };
  const holds = {};
  for (const r of due) {
    if (holds[r.o] === undefined) holds[r.o] = gate(app, now, r.o).hold;
    if (holds[r.o] === '') return sendOne(app, r.id);
  }
  return { held: g.hold || holds[due[0].o] };
}

/** The message a picked email goes out as: { to, to_name, subject, text, thread_id, in_reply_to, references }. */
function messageOf(app, e, person) {
  const u = L('lib_util');
  const kind = e.getString('kind');
  const step = e.getInt('step');
  const to = kind === 'answer' ? e.getString('to_email') || person.getString('email_norm') : person.getString('email_norm');
  const msg = { to: to, to_name: person.getString('name'), subject: L('lib_emails').subjectOf(app, e, person), text: e.getString('body'), thread_id: '', in_reply_to: '', references: '' };
  // The outreach's brief may set its own sender name and signature.
  const sender = L('lib_brief').senderOf(app, e.getString('outreach'));
  if (sender.sender_name !== '') msg.sender_name = sender.sender_name;
  if (sender.signature !== '') msg.signature = sender.signature;
  // The outreach's attachments for this kind of email (the first, a follow-up, an answer).
  const att = L('lib_attachments').forEmail(app, e.getString('outreach'), kind, step);
  msg.attachments = att.files;
  if (att.error !== '') msg.attach_error = att.error;
  if (kind === 'step' && step > 0) {
    msg.thread_id = person.getString('thread_id');
    msg.in_reply_to = person.getString('first_message_id');
    msg.references = person.getString('first_message_id');
  } else if (kind === 'answer') {
    const reply = u.byId(app, 'replies', e.getString('reply'));
    if (reply !== null) {
      msg.thread_id = reply.getString('thread_id') || person.getString('thread_id');
      msg.in_reply_to = reply.getString('message_id');
      const refs = [];
      if (reply.getString('thread_id') === person.getString('thread_id') && person.getString('first_message_id') !== '') refs.push(person.getString('first_message_id'));
      if (reply.getString('message_id') !== '') refs.push(reply.getString('message_id'));
      msg.references = refs.join(' ');
      msg.to_name = reply.getString('from_name') || person.getString('name');
    } else msg.thread_id = person.getString('thread_id');
  }
  return msg;
}

/** Send one picked email (checks, claim, send, record). */
function sendOne(app, emailId) {
  const u = L('lib_util');
  let e = app.findRecordById('emails', emailId);
  let person = app.findRecordById('people', e.getString('person'));
  // Never to someone ruled out by the screen.
  if (person.getString('stage') === 'not_a_fit') return { held: 'not_a_fit', person: person.id };
  const kind = e.getString('kind');
  const step = e.getInt('step');
  const to = kind === 'answer' ? e.getString('to_email') || person.getString('email_norm') : person.getString('email_norm');
  // The do-not-contact list, checked again.
  if (L('lib_dnc').blocking(app, to) !== null) {
    app.runInTransaction((tx) => {
      const c = L('lib_ops').appCtx(tx);
      const pr = tx.findRecordById('people', person.id);
      L('lib_emails').cancelUnsent(tx, pr, 'On the do-not-contact list', true);
      if (!L('lib_stage').isClosed(pr.getString('stage')) && L('lib_stage').TALKING.indexOf(pr.getString('stage')) < 0) L('lib_stage').move(c, pr, 'skipped', { verb: 'skipped', reason: 'On the do-not-contact list' });
    });
    return { skipped: emailId, reason: 'dnc' };
  }
  // Before a follow-up: read the thread; a new message is handled and nothing is sent now.
  if (kind === 'step' && step > 0 && person.getString('thread_id') !== '') {
    const s = L('lib_watch').sweepPerson(app, person);
    if (s.ok && (s.human > 0 || s.bounce > 0)) return { held: 'reply', person: person.id };
    e = app.findRecordById('emails', emailId);
    if (e.getString('status') !== 'scheduled') return { held: 'changed' };
    person = app.findRecordById('people', e.getString('person'));
  }
  const msg = messageOf(app, e, person);
  const domain = L('lib_mail').idDomain(app);
  // Claim: the limit and the gap again, inside the transaction (overlapping runs never both send).
  let held = '';
  app.runInTransaction((tx) => {
    const x = tx.findRecordById('emails', emailId);
    if (x.getString('status') !== 'scheduled') {
      held = 'claimed';
      return;
    }
    const g = gate(tx, u.nowMs(), x.getString('outreach'));
    if (g.hold !== '') {
      held = g.hold;
      return;
    }
    const key = x.id + '-' + $security.randomString(10).toLowerCase();
    x.set('status', 'sending');
    x.set('claimed_at', u.nowIso());
    x.set('send_key', key);
    x.set('message_id', '<' + key + '@' + domain + '>');
    x.set('to_email', msg.to);
    x.set('in_reply_to', msg.in_reply_to);
    x.set('refs', msg.references);
    x.set('error', '');
    tx.save(x);
  });
  if (held !== '') return { held: held };
  e = app.findRecordById('emails', emailId);
  msg.message_id = e.getString('message_id');
  const r = L('lib_mail').send(app, msg);
  let result = null;
  app.runInTransaction((tx) => {
    const c = L('lib_ops').appCtx(tx);
    result = record(c, emailId, r);
  });
  L('lib_bus').touch('emails');
  return result;
}

/**
 * Record what Gmail answered for a claimed email: sent (move the person,
 * set the next follow-up's due time), failed, or unknown (left sending for
 * unstick). Also used when unstick finds the message in Sent.
 */
function record(ctx, emailId, r) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const e = app.findRecordById('emails', emailId);
  const person = app.findRecordById('people', e.getString('person'));
  const kind = e.getString('kind');
  const step = e.getInt('step');
  if (e.getString('status') !== 'sending') return { held: 'changed' };
  if (!r.ok && r.unknown) {
    e.set('error', u.clip(r.error || 'Unknown result: checking your Sent folder', 1000));
    app.save(e);
    return { unknown: emailId, error: r.error || '' };
  }
  if (!r.ok) {
    e.set('status', 'failed');
    e.set('error', u.clip(r.error || 'Not sent.', 1000));
    // A certain failure: nothing went out, so Retry needs no Sent check.
    e.set('message_id', '');
    app.save(e);
    L('lib_activity').write(ctx, { verb: 'failed', person: person, reason: r.error || '' });
    L('lib_emails').refreshNext(app, person);
    return { failed: emailId, error: r.error || '' };
  }
  // Found in Sent later: it went out when it was claimed.
  const now = r.recovered && e.getString('claimed_at') !== '' ? u.iso(e.getString('claimed_at')) : u.nowIso();
  const messageId = r.message_id || e.getString('message_id');
  e.set('status', 'sent');
  e.set('sent_at', now);
  e.set('gmail_id', r.id || '');
  e.set('thread_id', r.thread_id || '');
  e.set('message_id', messageId);
  e.set('error', '');
  app.save(e);
  const stage = person.getString('stage');
  if (kind === 'answer') {
    const reply = u.byId(app, 'replies', e.getString('reply'));
    if (reply !== null) {
      reply.set('handled', true);
      reply.set('needs_you', false);
      app.save(reply);
    }
    L('lib_activity').write(ctx, { verb: 'answer_sent', person: person });
  } else if (step === 0) {
    person.set('thread_id', r.thread_id || '');
    person.set('first_message_id', messageId);
    if (person.getString('first_sent_at') === '') person.set('first_sent_at', now);
    app.save(person);
    // Stopped or skipped while it was going out: recorded, the person stays as they are.
    if (stage === 'scheduled') S.move(ctx, person, 'contacted', { verb: 'sent' });
    else L('lib_activity').write(ctx, { verb: 'sent', person: person });
  } else {
    if (person.getString('followup_sent_at') === '') {
      person.set('followup_sent_at', now);
      app.save(person);
    }
    if (stage === 'contacted') S.move(ctx, person, 'following_up', { verb: 'followup_sent', step: step });
    else L('lib_activity').write(ctx, { verb: 'followup_sent', person: person, step: step });
  }
  const fresh = app.findRecordById('people', person.id);
  if (kind === 'step' && ['contacted', 'following_up'].indexOf(fresh.getString('stage')) >= 0) {
    const next = L('lib_emails').steps(app, person.id)[step + 1];
    if (next !== undefined && next.getString('status') === 'waiting') {
      const set = L('lib_settings').forOutreach(app, e.getString('outreach'));
      const w = L('lib_settings').windowOfValues(set);
      const due = w !== null ? L('lib_eng_days').followupDue(w, u.nowMs(), set.wait_days) : u.nowMs() + set.wait_days * 86400000;
      next.set('status', 'scheduled');
      next.set('due_at', new Date(due).toISOString());
      app.save(next);
    }
  }
  L('lib_emails').refreshNext(app, fresh);
  return { sent: emailId, kind: kind, step: step, gmail_id: r.id || '', thread_id: r.thread_id || '', demo: r.demo === true, recovered: r.recovered === true };
}

/**
 * The real send slots, as the sender will use them: slotter(app) answers
 * slot(dueMs, outreachId) -> the minute the email goes out (ms), or null
 * when nothing can be sent (no time zone, Gmail not connected). A slot is
 * the first minute at or after the due time, now and the end of the gap,
 * inside the outreach's send days and hours, on a day under the daily limit
 * and the outreach's daily share (today's counts are real; later days start
 * empty).
 */
function slotter(app) {
  const u = L('lib_util');
  const D = L('lib_eng_days');
  const now = u.nowMs();
  const base = L('lib_settings').current(app);
  if (L('lib_settings').windowOfValues(base) === null || (!base.demo && !base.mail.connected)) return () => null;
  const g = gate(app, now);
  const zone = base.timezone;
  const today = D.localAt(zone, now).day;
  const gapEnd = g.gap_until > 0 ? g.gap_until - GAP_SLACK_MS : 0;
  const per = {};
  const of = (oid) => {
    const k = oid || '';
    if (per[k] === undefined) {
      const set = L('lib_settings').forOutreach(app, k || null);
      const shareFull = k !== '' && set.daily_share !== null && sentToday(app, now, k) >= set.daily_share;
      per[k] = { w: L('lib_settings').windowOfValues(set), full: g.today >= base.daily_limit || shareFull };
    }
    return per[k];
  };
  return (dueMs, outreachId) => {
    const x = of(outreachId);
    let t = Math.max(Number.isFinite(dueMs) ? dueMs : now, now, gapEnd);
    for (let i = 0; i < 30; i++) {
      t = D.nextOpening(x.w, t);
      if (!t) return null;
      const day = D.localAt(zone, t).day;
      if (day === today && x.full) {
        t = D.utcOf(zone, D.addDays(day, 1), '00:00');
        continue;
      }
      return Math.ceil(t / 60000) * 60000;
    }
    return null;
  };
}

/**
 * Today's sends as the sender will make them: the queue in its order, one
 * email a slot, each slot at least the gap after the one before, inside
 * its outreach's send hours today, under the daily limit and its outreach's
 * daily share. Answers [{ at, email, person, outreach }] (empty when
 * nothing can be sent today).
 */
function todayPlan(app) {
  const u = L('lib_util');
  const D = L('lib_eng_days');
  const now = u.nowMs();
  const set = L('lib_settings').current(app);
  if (L('lib_settings').windowOfValues(set) === null || (!set.demo && !set.mail.connected)) return [];
  const g = gate(app, now);
  const zone = set.timezone;
  const today = D.localAt(zone, now).day;
  let left = set.daily_limit - g.today;
  let t = Math.max(now, g.gap_until > 0 ? g.gap_until - GAP_SLACK_MS : 0);
  const per = {};
  const of = (oid) => {
    if (per[oid] === undefined) {
      const eff = L('lib_settings').forOutreach(app, oid);
      per[oid] = { w: L('lib_settings').windowOfValues(eff), left: eff.daily_share === null ? Infinity : eff.daily_share - sentToday(app, now, oid) };
    }
    return per[oid];
  };
  const out = [];
  for (const r of u.rows(app, QUEUE, { id: '', person: '', o: '', due: '' })) {
    if (left <= 0) break;
    const x = of(r.o);
    if (x.left <= 0) continue;
    const open = D.nextOpening(x.w, Math.max(t, u.msOf(r.due)));
    if (!open || D.localAt(zone, open).day !== today) continue;
    const at = Math.ceil(open / 60000) * 60000;
    out.push({ at: at, email: r.id, person: r.person, outreach: r.o });
    t = at + set.gap_minutes * 60000;
    left--;
    x.left--;
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}

let _slot = null;
let _slotKey = '';

/**
 * The real slot of a stored due time of an outreach's email, as ISO text
 * ('' when none). The slot finder is reused while nothing changed (the
 * data version hooks.pb.js keeps) within the same second.
 */
function slotIso(app, due, outreachId) {
  const u = L('lib_util');
  const ms = u.msOf(due);
  if (!Number.isFinite(ms)) return '';
  let dv = '';
  try {
    dv = String(app.store().get('oo_dv') || '');
  } catch {
    dv = String(Date.now());
  }
  const key = dv + ':' + Math.floor(u.nowMs() / 1000);
  if (_slot === null || key !== _slotKey) {
    _slot = slotter(app);
    _slotKey = key;
  }
  const t = _slot(ms, outreachId || '');
  return t === null ? '' : new Date(t).toISOString();
}

module.exports = { todayPlan: todayPlan, slotter: slotter, slotIso: slotIso, gate: gate, sentToday: sentToday, lastSendMs: lastSendMs, sendDue: sendDue, sendOne: sendOne, unstick: unstick, record: record, messageOf: messageOf };
