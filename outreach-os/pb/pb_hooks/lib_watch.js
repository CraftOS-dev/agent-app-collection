/// <reference path="../pb_data/types.d.ts" />
/**
 * The watcher (SPEC 7.5; the minute job runs it every settings.sweep_minutes,
 * mail.sweep runs it now):
 *
 *   - Threads: people with a thread in contacted, following_up, replied,
 *     interested, meeting (and no_reply, later and stopped, so a late reply
 *     or a stopped colleague's own reply still counts) and activity in the
 *     last 30 days, oldest check first, 40 a run. A message counts only when
 *     it is from someone else (not labelled SENT or DRAFT, not from the
 *     connected address) and arrived after the first email went out; it is
 *     classified by its headers (lib_mime):
 *       bounce     -> the person is bounced, unsent steps cancelled, the address on do-not-contact
 *       auto_reply -> recorded; the follow-ups go on
 *       human      -> the person replied, unsent steps cancelled, colleagues
 *                     at the same company stopped (the setting; never free
 *                     mail), and your AI agent reads it (handle_replies) when
 *                     "Read and label replies automatically" is on
 *   - Off-thread replies (every third run): a search for mail from the people
 *     in contacted or following_up, 15 addresses a query.
 *   - No reply: contacted or following-up people with no unsent steps whose
 *     last wait has passed.
 *   - Running outreaches with nobody left to contact are done.
 */

const DAY_MS = 86400000;
const PER_RUN = 40;
const CHUNK = 15;
const SWEEP_STAGES = ['contacted', 'following_up', 'replied', 'interested', 'meeting', 'no_reply', 'later', 'stopped'];
/** People whose address the off-thread search looks for: contacted, not answered yet. */
const SEARCH_STAGES = ['contacted', 'following_up', 'no_reply', 'later', 'stopped'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** Gmail ids already known for a person (their sent emails and stored replies). */
function knownIds(app, personId) {
  const u = L('lib_util');
  const out = {};
  for (const r of u.rows(app, "SELECT gmail_id AS g FROM emails WHERE person = {:p} AND gmail_id != ''", { g: '' }, { p: personId })) out[r.g] = true;
  for (const r of u.rows(app, "SELECT gmail_id AS g FROM replies WHERE person = {:p} AND gmail_id != ''", { g: '' }, { p: personId })) out[r.g] = true;
  return out;
}

function isKnownAnywhere(app, gmailId) {
  const u = L('lib_util');
  return u.count(app, 'SELECT COUNT(*) AS n FROM replies WHERE gmail_id = {:g}', { g: gmailId }) + u.count(app, 'SELECT COUNT(*) AS n FROM emails WHERE gmail_id = {:g}', { g: gmailId }) > 0;
}

/**
 * Is this message one to read as theirs: not ours (labelled SENT or DRAFT,
 * or from the connected address) and newer than the person's first email?
 * Structure only: labels, the From address, the time.
 */
function theirs(app, person, msg) {
  const M = L('lib_mime');
  const u = L('lib_util');
  if (msg.labels.indexOf('SENT') >= 0 || msg.labels.indexOf('DRAFT') >= 0) return false;
  const me = String(L('lib_settings').current(app).mail.address || '').toLowerCase();
  if (me !== '' && M.parseAddress(M.header(msg.headers, 'From')).email === me) return false;
  const first = u.msOf(person.getString('first_sent_at'));
  if (Number.isFinite(first) && msg.internal_ms > 0 && msg.internal_ms <= first) return false;
  return true;
}

/** The body a reply keeps: the text, or Gmail's preview with a note when the charset cannot be read here. */
function bodyFor(msg) {
  if (msg.body_partial) return "[Only Gmail's preview could be read here: the message is written in " + (msg.body_charset || 'another charset') + '. Open it in Gmail for the whole text.]\n\n' + String(msg.snippet || '');
  return String(msg.body || '');
}

/**
 * Store one message from someone else as a reply of `person` and act on it
 * (inside one transaction). msg: lib_mail's shape (with body for human and
 * bounce). Answers the kind.
 */
function processMessage(app, person, msg, kind) {
  const u = L('lib_util');
  const M = L('lib_mime');
  let out = kind;
  app.runInTransaction((tx) => {
    const ctx = L('lib_ops').appCtx(tx);
    const p = tx.findRecordById('people', person.id);
    if (u.count(tx, 'SELECT COUNT(*) AS n FROM replies WHERE gmail_id = {:g}', { g: msg.id }) > 0) {
      out = 'known';
      return;
    }
    const from = M.parseAddress(M.header(msg.headers, 'From'));
    const r = u.newRecord(tx, 'replies');
    r.set('person', p.id);
    r.set('outreach', p.getString('outreach'));
    r.set('gmail_id', msg.id);
    r.set('thread_id', msg.thread_id);
    r.set('message_id', M.header(msg.headers, 'Message-ID'));
    r.set('from_email', u.clip(from.email, 254));
    r.set('from_name', u.clip(from.name, 200));
    r.set('received_at', msg.internal_ms > 0 ? new Date(msg.internal_ms).toISOString() : u.nowIso());
    r.set('subject', u.clip(M.decodeWords(M.header(msg.headers, 'Subject')), 1000));
    r.set('snippet', u.clip(msg.snippet || '', 1000));
    r.set('body', u.clip(bodyFor(msg), 20000));
    r.set('kind', kind);
    r.set('label', '');
    r.set('summary', '');
    r.set('needs_you', false);
    r.set('handled', kind !== 'human');
    r.set('agent', {});
    tx.save(r);
    // A person added without a name takes the name their reply is signed with (From display name, their own address).
    if (p.getString('name') === '' && from.name !== '' && from.email === p.getString('email_norm')) {
      p.set('name', u.clip(from.name, 200));
      tx.save(p);
    }
    onReply(ctx, p, r);
  });
  return out;
}

/** Act on a stored reply: bounce, auto-reply or a person's reply. */
function onReply(ctx, person, reply) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const kind = reply.getString('kind');
  const stage = person.getString('stage');
  if (kind === 'auto_reply') {
    L('lib_activity').write(ctx, { verb: 'auto_reply', person: person });
    return;
  }
  if (kind === 'bounce') {
    if (['contacted', 'following_up', 'scheduled', 'no_reply'].indexOf(stage) >= 0) {
      L('lib_emails').cancelUnsent(app, person, 'The address bounced', true);
      S.move(ctx, person, 'bounced', { verb: 'bounced', reason: 'The address bounced' });
      if (person.getString('email_norm') !== '') L('lib_dnc').add(ctx, person.getString('email_norm'), 'Bounced');
    } else L('lib_activity').write(ctx, { verb: 'bounced', person: person });
    return;
  }
  // A person's reply.
  if (S.ACTIVE.indexOf(stage) >= 0 || stage === 'no_reply' || stage === 'later' || stage === 'stopped') {
    L('lib_emails').cancelUnsent(app, person, 'They replied', false);
    S.move(ctx, person, 'replied', { verb: 'replied' });
    const set = L('lib_settings').forOutreach(app, person.getString('outreach'));
    if (set.stop_company_on_reply && person.getString('domain') !== '') stopColleagues(ctx, person);
  } else L('lib_activity').write(ctx, { verb: 'replied', person: person });
  const set = L('lib_settings').current(app);
  if (set.agent.replies_auto && !set.demo) {
    L('lib_agent').setEntry(app, reply, 'handle_replies', { request: '', at: '', by: 'app', done_at: '', error: '', queued_at: u.nowIso(), extra: {} });
  } else {
    reply.set('needs_you', true);
    app.save(reply);
  }
}

/** Colleagues at the same work domain in the same outreach, not yet answered: stopped. */
function stopColleagues(ctx, person) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const active = u.inList(S.ACTIVE, 's');
  const ids = u.rows(app, 'SELECT id FROM people WHERE outreach = {:o} AND domain = {:d} AND id != {:id} AND stage IN (' + active.sql + ')', { id: '' }, Object.assign({ o: person.getString('outreach'), d: person.getString('domain'), id: person.id }, active.bind));
  for (const r of ids) {
    const c = app.findRecordById('people', r.id);
    L('lib_emails').cancelUnsent(app, c, 'A colleague replied', true);
    S.move(ctx, c, 'stopped', { verb: 'stopped', reason: 'A colleague replied' });
    L('lib_agent').afterPerson(ctx, c);
  }
  return ids.length;
}

/**
 * Read one person's thread: new messages from someone else are classified,
 * stored and acted on. Answers { ok, new, human, bounce, auto, error }.
 */
function sweepPerson(app, person) {
  const u = L('lib_util');
  const M = L('lib_mime');
  const out = { ok: true, new: 0, human: 0, bounce: 0, auto: 0, error: '' };
  const tid = person.getString('thread_id');
  if (tid === '') return out;
  const t = L('lib_mail').thread(app, tid);
  u.exec(app, 'UPDATE people SET checked_at = {:t} WHERE id = {:id}', { t: u.nowIso(), id: person.id });
  if (!t.ok) {
    out.ok = false;
    out.error = t.error || '';
    return out;
  }
  const known = knownIds(app, person.id);
  for (const msg of t.messages) {
    if (msg.id === '' || known[msg.id] || !theirs(app, person, msg)) continue;
    const kind = M.classify(msg.headers);
    let full = msg;
    if (kind !== 'auto_reply') {
      const m = L('lib_mail').message(app, msg.id);
      if (!m.ok) {
        out.ok = false;
        out.error = m.error || '';
        continue;
      }
      full = Object.assign({}, msg, { body: m.message.body, body_partial: m.message.body_partial, body_charset: m.message.body_charset, headers: Object.keys(m.message.headers).length > 0 ? m.message.headers : msg.headers });
    }
    const done = processMessage(app, person, full, kind);
    if (done === 'known') continue;
    out.new++;
    if (kind === 'human') out.human++;
    else if (kind === 'bounce') out.bounce++;
    else out.auto++;
  }
  return out;
}

/**
 * Off-thread replies: mail from people contacted and not answered yet
 * (contacted, following_up, no_reply, later, stopped), 15 addresses a
 * query, only after the earliest first email of the chunk (after:<seconds>),
 * and each message only when it came after that person's first email.
 */
function searchOffThread(app) {
  const u = L('lib_util');
  const M = L('lib_mime');
  const st = u.inList(SEARCH_STAGES, 's');
  const people = u.rows(app, 'SELECT id, email_norm, first_sent_at AS f FROM people WHERE stage IN (' + st.sql + ") AND email_norm != '' AND first_sent_at != '' ORDER BY checked_at ASC LIMIT 300", { id: '', email_norm: '', f: '' }, st.bind);
  const out = { searched: 0, found: 0, human: 0, bounce: 0, auto: 0, error: '' };
  for (let i = 0; i < people.length; i += CHUNK) {
    const chunk = people.slice(i, i + CHUNK);
    const byEmail = {};
    let since = Infinity;
    for (const x of chunk) {
      byEmail[x.email_norm] = x.id;
      const f = u.msOf(x.f);
      if (Number.isFinite(f) && f < since) since = f;
    }
    const after = Number.isFinite(since) ? ' after:' + Math.floor(since / 1000) : '';
    const q = 'from:(' + chunk.map((x) => x.email_norm).join(' OR ') + ') newer_than:14d -in:sent' + after;
    const s = L('lib_mail').search(app, q, 50, '');
    out.searched++;
    if (!s.ok) {
      out.error = s.error || '';
      break;
    }
    for (const hit of s.messages) {
      if (isKnownAnywhere(app, hit.id)) continue;
      const m = L('lib_mail').message(app, hit.id);
      if (!m.ok) continue;
      const from = M.parseAddress(M.header(m.message.headers, 'From'));
      const pid = byEmail[from.email];
      if (pid === undefined) continue;
      const person = app.findRecordById('people', pid);
      if (!theirs(app, person, m.message)) continue;
      const kind = M.classify(m.message.headers);
      const got = processMessage(app, person, m.message, kind);
      if (got === 'known') continue;
      out.found++;
      if (got === 'human') out.human++;
      else if (got === 'bounce') out.bounce++;
      else out.auto++;
    }
  }
  return out;
}

/** Contacted and following-up people whose last wait passed with no reply and nothing left to send: no reply. */
function settleNoReply(app) {
  const u = L('lib_util');
  const now = u.nowMs();
  const per = {};
  const of = (oid) => {
    if (per[oid] === undefined) {
      const set = L('lib_settings').forOutreach(app, oid);
      per[oid] = { set: set, w: L('lib_settings').windowOfValues(set) };
    }
    return per[oid];
  };
  const rows = u.rows(
    app,
    "SELECT p.id AS id, p.outreach AS o, (SELECT COALESCE(MAX(sent_at), '') FROM emails WHERE person = p.id AND kind = 'step' AND status = 'sent') AS last, (SELECT COUNT(*) FROM emails WHERE person = p.id AND kind = 'step' AND status = 'sent') AS n FROM people p WHERE p.stage IN ('contacted','following_up') AND NOT EXISTS (SELECT 1 FROM emails x WHERE x.person = p.id AND x.kind = 'step' AND x.status IN ('draft','waiting','scheduled','sending','failed'))",
    { id: '', o: '', last: '', n: 0 },
  );
  let moved = 0;
  for (const r of rows) {
    const last = u.msOf(r.last);
    if (!Number.isFinite(last)) continue;
    const x = of(r.o);
    const due = x.w !== null ? L('lib_eng_days').followupDue(x.w, last, x.set.wait_days) : last + x.set.wait_days * DAY_MS;
    if (due > now) continue;
    app.runInTransaction((tx) => {
      const ctx = L('lib_ops').appCtx(tx);
      const p = tx.findRecordById('people', r.id);
      if (['contacted', 'following_up'].indexOf(p.getString('stage')) < 0) return;
      L('lib_stage').move(ctx, p, 'no_reply', { verb: 'no_reply', count: r.n, reason: 'No reply after ' + r.n + (r.n === 1 ? ' email' : ' emails') });
    });
    moved++;
  }
  return moved;
}

/** One full sweep. Answers what it did. */
function sweep(app, opts) {
  const u = L('lib_util');
  const o = opts || {};
  const set = L('lib_settings').current(app);
  const out = { threads: 0, new: 0, human: 0, bounce: 0, auto: 0, off_thread: null, no_reply: 0, done: 0, error: '' };
  const mailUp = set.demo ? false : set.mail.connected || L('lib_mail').profile(app, false).ok;
  if (mailUp) {
    const cutoff = u.dbTime(u.nowMs() - 30 * DAY_MS);
    const st = u.inList(SWEEP_STAGES, 's');
    const ids = u.rows(app, "SELECT id FROM people WHERE thread_id != '' AND stage IN (" + st.sql + ') AND MAX(stage_at, first_sent_at, followup_sent_at, replied_at) >= {:c} ORDER BY checked_at ASC, id LIMIT ' + PER_RUN, { id: '' }, Object.assign({ c: cutoff }, st.bind));
    for (const r of ids) {
      const person = app.findRecordById('people', r.id);
      const s = sweepPerson(app, person);
      out.threads++;
      out.new += s.new;
      out.human += s.human;
      out.bounce += s.bounce;
      out.auto += s.auto;
      if (!s.ok && out.error === '') out.error = s.error;
    }
    let n = 0;
    try {
      n = Number(app.store().get('oo_sweep_n') || 0) + 1;
    } catch {
      n = 1;
    }
    app.store().set('oo_sweep_n', n);
    if (o.offThread === true || n % 3 === 0) {
      out.off_thread = searchOffThread(app);
      // new, human, bounce and auto count everything found, in the threads and outside them.
      out.new += out.off_thread.found;
      out.human += out.off_thread.human;
      out.bounce += out.off_thread.bounce;
      out.auto += out.off_thread.auto;
    }
    L('lib_settings').setMail(app, { checked_at: u.nowIso(), error: out.error });
  } else if (set.demo) {
    L('lib_settings').setMail(app, { checked_at: u.nowIso() });
  }
  out.no_reply = settleNoReply(app);
  app.runInTransaction((tx) => {
    const ctx = L('lib_ops').appCtx(tx);
    out.done = L('lib_outreach').settleDone(ctx);
    L('lib_agent').tick(ctx);
  });
  return out;
}

/** The minute job: sweep when sweep_minutes passed since the last one. */
function cronSweep(app) {
  const u = L('lib_util');
  const set = L('lib_settings').current(app);
  const last = Number(app.store().get('oo_sweep_at') || 0);
  const every = Math.max(1, set.sweep_minutes) * 60000;
  if (last > 0 && Date.now() - last < every - 5000) return { skipped: true };
  app.store().set('oo_sweep_at', Date.now());
  return sweep(app, {});
}

/** mail.sweep: check the mailbox now. */
function opSweep(ctx) {
  const out = sweep(ctx.app, { offThread: true });
  ctx.app.store().set('oo_sweep_at', Date.now());
  return Object.assign(out, { mail: L('lib_mail').state(ctx.app) });
}

module.exports = { theirs: theirs, sweep: sweep, sweepPerson: sweepPerson, cronSweep: cronSweep, opSweep: opSweep, processMessage: processMessage, settleNoReply: settleNoReply, searchOffThread: searchOffThread, stopColleagues: stopColleagues, SWEEP_STAGES: SWEEP_STAGES };
