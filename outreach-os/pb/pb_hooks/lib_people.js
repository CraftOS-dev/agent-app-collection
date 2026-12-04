/// <reference path="../pb_data/types.d.ts" />
/**
 * People (SPEC 7.6): intake (paste, list, CSV, your AI agent's finds),
 * reading them (list with the flow tabs, one person in full), changing
 * them (details, stop, mark an outcome, remove before anything was sent)
 * and your AI agent's research.
 *
 * Intake skips, with the reason: an invalid address, the same address
 * twice, someone already in this outreach, the do-not-contact list, and
 * someone in another running outreach. A row without an email is accepted
 * only from your AI agent or with a website or LinkedIn (your AI agent looks
 * for the address during the screen; none published: not a fit).
 *
 * The screen (QUALIFY.md, lib_qualify): people you add arrive queued and
 * are screened before anything is spent on them; people on the outreach's
 * competitor or large-company lists are ruled out by code at once. People
 * your AI agent finds arrive qualified, each with its passing record; a
 * found person without one, or under the threshold, is not added.
 */

const SOURCES = ['added', 'imported', 'found', 'referral'];
const PERSON_KEYS = ['name', 'email', 'company', 'role', 'website', 'linkedin', 'notes', 'source_url', 'qualify'];
const OUTCOMES = ['interested', 'meeting', 'not_interested', 'later', 'no_reply'];
/** The screen's score of a row in SQL (-1: not checked). */
const SCORE_SQL = "COALESCE(json_extract(CASE WHEN json_valid(qualify) THEN qualify END, '$.score'), -1)";
/** people.list sort orders (score: the highest score first, people not checked last). */
const SORTS = {
  recent: 'stage_at DESC, created DESC, id',
  name: "LOWER(COALESCE(NULLIF(name, ''), email)) ASC, id",
  company: "LOWER(company) ASC, LOWER(name) ASC, id",
  score: SCORE_SQL + ' DESC, stage_at DESC, id',
  added: 'created DESC, id',
};
const BULK = ['stop', 'research', 'remove', 'drop', 'check'];
const FIT_FILTERS = ['checked', 'unchecked', 'kept', 'dropped'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/* ------------------------------------------------------------ reading */

/** A person by id or exact email (most recent when several); 404 with close matches. */
function ref(app, value) {
  const u = L('lib_util');
  const v = String(value || '').trim();
  if (v === '') throw u.fail(400, 'person is required: the id or the exact email.', 'missing_param', { param: 'person' });
  const byId = u.byId(app, 'people', v);
  if (byId !== null) return byId;
  const e = L('lib_norm').email(v);
  if (e.indexOf('@') > 0) {
    const hit = u.one(app, 'SELECT id FROM people WHERE email_norm = {:e} ORDER BY created DESC LIMIT 1', { id: '' }, { e: e });
    if (hit !== null) return app.findRecordById('people', hit.id);
  }
  const close = u.rows(app, "SELECT id, name, email FROM people WHERE name LIKE {:q} ESCAPE '\\' OR email_norm LIKE {:q} ESCAPE '\\' ORDER BY created DESC LIMIT 5", { id: '', name: '', email: '' }, { q: u.like(v) });
  throw u.fail(404, 'No person "' + v + '".', 'not_found', { param: 'person', matches: close.map((r) => ({ id: r.id, name: r.name, email: r.email })) });
}

/** The next email of a person: { id, kind, step, status, at } or null. */
function nextEmail(app, personId) {
  const u = L('lib_util');
  const r = u.one(app, "SELECT id, outreach, kind, step, status, due_at FROM emails WHERE person = {:p} AND status IN ('scheduled','waiting','draft','sending','failed') ORDER BY CASE status WHEN 'sending' THEN 0 WHEN 'scheduled' THEN 1 WHEN 'failed' THEN 2 WHEN 'draft' THEN 3 ELSE 4 END, CASE kind WHEN 'answer' THEN 0 ELSE 1 END, step, due_at LIMIT 1", { id: '', outreach: '', kind: '', step: 0, status: '', due_at: '' }, { p: personId });
  return r === null ? null : { id: r.id, kind: r.kind, step: r.step, status: r.status, at: r.status === 'scheduled' ? L('lib_send').slotIso(app, r.due_at, r.outreach) : '' };
}

/** A person as a row (lists, cards). */
function row(app, p, names) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const oid = p.getString('outreach');
  let oname = '';
  if (names) {
    if (names[oid] === undefined) {
      const o = u.byId(app, 'outreaches', oid);
      names[oid] = o !== null ? o.getString('name') : '';
    }
    oname = names[oid];
  }
  const last = [p.getString('stage_at'), p.getString('first_sent_at'), p.getString('followup_sent_at'), p.getString('replied_at'), p.getString('won_at')].map(u.msOf).filter(Number.isFinite);
  return {
    id: p.id,
    outreach: oid,
    outreach_name: oname,
    name: p.getString('name'),
    email: p.getString('email'),
    company: p.getString('company'),
    role: p.getString('role'),
    website: p.getString('website'),
    linkedin: p.getString('linkedin'),
    source: p.getString('source'),
    stage: p.getString('stage'),
    column: S.columnOf(p.getString('stage')),
    closed_from: p.getString('closed_from'),
    closed_reason: p.getString('closed_reason'),
    qualify: qualifyOut(p),
    score: scoreOut(p),
    band: (L('lib_qualify').recordOf(p) || {}).band || '',
    next: nextEmail(app, p.id),
    next_at: L('lib_send').slotIso(app, p.getString('next_at'), oid),
    group: p.getString('group'),
    stage_at: u.iso(p.getString('stage_at')),
    last_at: last.length > 0 ? new Date(Math.max.apply(null, last)).toISOString() : u.iso(p.getString('created')),
    created: u.iso(p.getString('created')),
    agent: L('lib_agent').view(p),
  };
}

function researchOf(p) {
  const r = L('lib_util').jsonOf(p, 'research', {}) || {};
  return { summary: r.summary || '', facts: Array.isArray(r.facts) ? r.facts : [], hook: r.hook || '', saved_at: r.saved_at || '' };
}

/** The person's screen as screens read it, or null (Not checked). */
function qualifyOut(p) {
  const q = L('lib_qualify').recordOf(p);
  if (q === null) return null;
  return { verdict: q.verdict, score: Number.isFinite(q.score) ? q.score : null, band: q.band || '', checks: q.checks || {}, failed: Array.isArray(q.failed) ? q.failed : [], threshold: q.threshold || null, by: q.by || '', code: q.code === true, reason: q.reason || '', kept_by: q.kept_by || '', at: q.at || '' };
}

function scoreOut(p) {
  const q = L('lib_qualify').recordOf(p);
  return q !== null && Number.isFinite(q.score) ? q.score : null;
}

/** people.list: people of one outreach or all, by flow column, stage or search; scroll with cursor. */
function list(ctx, p) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const limit = u.int(p, 'limit', 50, 1, 200);
  const offset = u.cursor(p);
  const base = [];
  const bind = {};
  const outreach = u.str(p, 'outreach', '');
  if (outreach !== '') {
    base.push('outreach = {:o}');
    bind.o = L('lib_outreach').ref(app, outreach).id;
  } else base.push("outreach IN (SELECT id FROM outreaches WHERE status != 'archived')");
  const q = u.str(p, 'q', '');
  if (q !== '') {
    base.push("(name LIKE {:q} ESCAPE '\\' OR email_norm LIKE {:q} ESCAPE '\\' OR company LIKE {:q} ESCAPE '\\' OR role LIKE {:q} ESCAPE '\\')");
    bind.q = u.like(q);
  }
  // A group of the outreach, or 'ungrouped'.
  const group = u.str(p, 'group', '');
  if (group !== '') {
    if (group === 'ungrouped') base.push('COALESCE("group", \'\') = \'\'');
    else {
      base.push('"group" = {:g}');
      bind.g = L('lib_groups').ref(app, group).id;
    }
  }
  // The screen: checked (a record), unchecked (none: Not checked), kept, dropped.
  const fit = u.oneOf(p, 'fit', FIT_FILTERS, '');
  if (fit !== '') {
    const verdict = "COALESCE(json_extract(CASE WHEN json_valid(qualify) THEN qualify END, '$.verdict'), '')";
    base.push(fit === 'checked' ? verdict + " != ''" : fit === 'unchecked' ? verdict + " = ''" : fit === 'kept' ? verdict + " = 'keep'" : verdict + " = 'drop'");
  }
  const where = base.slice();
  const stage = u.oneOf(p, 'stage', S.STAGES, '');
  if (stage !== '') {
    where.push('stage = {:s}');
    bind.s = stage;
  }
  // As the flow: Sent is people whose first email went out; approved people waiting for their slot are their own tab (scheduled).
  const colKeys = S.COLUMNS.map((c) => c.key).concat(['scheduled', 'closed']).concat(S.OUTCOMES.map((o) => o.key));
  const column = u.oneOf(p, 'column', colKeys, '');
  if (column !== '') {
    const stages = column === 'closed' ? S.CLOSED : S.CLOSED.indexOf(column) >= 0 ? [column] : column === 'scheduled' ? ['scheduled'] : column === 'sent' ? ['contacted'] : S.COLUMNS.filter((c) => c.key === column)[0].stages;
    const inl = u.inList(stages, 'c');
    where.push('stage IN (' + inl.sql + ')');
    Object.assign(bind, inl.bind);
  }
  const w = ' WHERE ' + where.join(' AND ');
  const total = u.count(app, 'SELECT COUNT(*) AS n FROM people' + w, bind);
  const sort = u.oneOf(p, 'sort', Object.keys(SORTS), 'recent');
  const ids = u.rows(app, 'SELECT id FROM people' + w + ' ORDER BY ' + SORTS[sort] + ' LIMIT ' + limit + ' OFFSET ' + offset, { id: '' }, bind);
  const names = {};
  const people = ids.map((r) => row(app, app.findRecordById('people', r.id), names));
  // Tab counts: every column and Closed, with the outreach and search filters only.
  const counts = { closed: 0, scheduled: 0 };
  for (const c of S.COLUMNS) counts[c.key] = 0;
  const bw = ' WHERE ' + base.join(' AND ');
  for (const r of u.rows(app, 'SELECT stage, COUNT(*) AS n FROM people' + bw + ' GROUP BY stage', { stage: '', n: 0 }, bind)) {
    const col = S.columnOf(r.stage);
    if (S.isClosed(r.stage)) {
      counts.closed += r.n;
      counts[r.stage] = (counts[r.stage] || 0) + r.n;
    } else if (r.stage === 'scheduled') counts.scheduled += r.n;
    else if (col !== '') counts[col] += r.n;
  }
  counts.not_checked = u.count(app, 'SELECT COUNT(*) AS n FROM people' + bw + " AND first_sent_at = '' AND stage IN ('qualified','researching','drafting','review','scheduled') AND COALESCE(json_extract(CASE WHEN json_valid(qualify) THEN qualify END, '$.verdict'), '') = ''", bind);
  return { people: people, total: total, counts: counts, next_cursor: offset + people.length < total ? String(offset + people.length) : '' };
}

function emailOut(app, e) {
  const u = L('lib_util');
  return {
    id: e.id,
    kind: e.getString('kind'),
    step: e.getInt('step'),
    subject: e.getString('subject'),
    body: e.getString('body'),
    status: e.getString('status'),
    due_at: e.getString('status') === 'scheduled' ? L('lib_send').slotIso(app, e.getString('due_at'), e.getString('outreach')) : '',
    sent_at: u.iso(e.getString('sent_at')),
    to_email: e.getString('to_email'),
    reply: e.getString('reply'),
    written_by: e.getString('written_by'),
    edited: e.getBool('edited'),
    error: e.getString('error'),
    thread_id: e.getString('thread_id'),
    message_id: e.getString('message_id'),
    test_sent_at: u.iso(e.getString('test_sent_at')),
    created: u.iso(e.getString('created')),
  };
}

/** people.get: one person with the research, every email, the replies and the stage history. */
function get(ctx, p) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const person = ref(app, u.req(p, 'person'));
  const o = app.findRecordById('outreaches', person.getString('outreach'));
  const out = row(app, person, {});
  out.notes = person.getString('notes');
  out.source_url = person.getString('source_url');
  out.thread_id = person.getString('thread_id');
  out.milestones = S.milestones(person);
  const emails = u.findMany(app, 'emails', 'person = {:p}', 'created', 0, { p: person.id });
  emails.sort((a, b) => {
    const ka = a.getString('kind') === 'step' ? 0 : 1;
    const kb = b.getString('kind') === 'step' ? 0 : 1;
    if (ka !== kb) return ka - kb;
    if (ka === 0 && a.getInt('step') !== b.getInt('step')) return a.getInt('step') - b.getInt('step');
    return String(a.getString('created')) < String(b.getString('created')) ? -1 : 1;
  });
  const replies = u.findMany(app, 'replies', 'person = {:p}', 'received_at', 0, { p: person.id });
  const history = u.findMany(app, 'activity', 'person = {:p}', '-at', 100, { p: person.id }).map((r) => L('lib_activity').out(r));
  const set = L('lib_settings').forOutreach(app, o);
  return {
    person: out,
    research: researchOf(person),
    emails: emails.map((e) => emailOut(app, e)),
    replies: replies.map((r) => L('lib_replies').out(app, r, {}, true)),
    history: history,
    outreach: { id: o.id, name: o.getString('name'), goal: o.getString('goal'), website: o.getString('website'), status: o.getString('status') },
    brief: L('lib_brief').forAgent(o),
    group: L('lib_groups').forAgent(app, person.getString('group')),
    steps_to_write: set.followups + 1,
    wait_days: set.wait_days,
  };
}

/* ------------------------------------------------------------- intake */

/** Running outreaches (other than `exceptId`) holding this address: [{ id, name }]. */
function runningWith(app, email, exceptId) {
  const u = L('lib_util');
  return u.rows(app, "SELECT o.id AS id, o.name AS name FROM people p JOIN outreaches o ON o.id = p.outreach WHERE p.email_norm = {:e} AND o.status = 'running' AND o.id != {:x} LIMIT 1", { id: '', name: '' }, { e: email, x: exceptId || '-' });
}

/**
 * Check candidate rows for an outreach (null = no outreach yet, the New
 * outreach preview): { ok: [rows normalized], skipped: [{ row, email, reason }] }.
 */
function screen(ctx, outreach, candidates, opts) {
  const u = L('lib_util');
  const N = L('lib_norm');
  const app = ctx.app;
  const o = opts || {};
  const ok = [];
  const skipped = [];
  const seen = {};
  for (const c of candidates) {
    const rowNo = c.row || 0;
    const email = N.email(c.email || '');
    if (email !== '' && !N.validEmail(email)) {
      skipped.push({ row: rowNo, email: c.email, reason: 'Not a valid email address' });
      continue;
    }
    if (email === '' && !o.agent && !c.website && !c.linkedin) {
      skipped.push({ row: rowNo, email: '', reason: 'No email address' });
      continue;
    }
    if (email !== '') {
      if (seen[email]) {
        skipped.push({ row: rowNo, email: email, reason: 'Listed twice' });
        continue;
      }
      seen[email] = true;
      if (outreach !== null && u.count(app, 'SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND email_norm = {:e}', { o: outreach.id, e: email }) > 0) {
        skipped.push({ row: rowNo, email: email, reason: 'Already in this outreach' });
        continue;
      }
      const block = L('lib_dnc').blocking(app, email);
      if (block !== null) {
        skipped.push({ row: rowNo, email: email, reason: 'On the do-not-contact list' });
        continue;
      }
      const other = runningWith(app, email, outreach !== null ? outreach.id : '');
      if (other.length > 0) {
        skipped.push({ row: rowNo, email: email, reason: 'Already in ' + other[0].name + ', which is running' });
        continue;
      }
    }
    ok.push({
      row: rowNo,
      name: u.clip(u.squash(c.name || ''), 200),
      email: email,
      company: u.clip(u.squash(c.company || ''), 200),
      role: u.clip(u.squash(c.role || ''), 200),
      website: c.website ? u.clip(N.url(c.website), 500) : '',
      linkedin: c.linkedin ? u.clip(N.url(c.linkedin), 500) : '',
      notes: u.clip(String(c.notes || '').trim(), 2000),
      source_url: u.clip(String(c.source_url || '').trim(), 500),
      qualify: c.qualify,
    });
  }
  return { ok: ok, skipped: skipped };
}

/** Candidates from params: a JSON list `people` and/or pasted `text`. */
function candidatesOf(ctx, p, requireHeader) {
  const u = L('lib_util');
  const out = [];
  const skipped = [];
  const listed = u.list(p, 'people');
  if (listed !== undefined) {
    listed.forEach((x, i) => {
      u.keysOnly(x, PERSON_KEYS, 'people[' + i + ']');
      out.push(Object.assign({ row: i + 1 }, x));
    });
  }
  const text = u.text(p, 'text', 2000000, '');
  if (text !== '') {
    const parsed = L('lib_intake').parse(text, requireHeader === true);
    for (const r of parsed.rows) out.push(r);
    for (const e of parsed.errors) skipped.push(e);
  }
  return { candidates: out, skipped: skipped };
}

/** people.preview: what people.add would add and skip, without writing (the live preview). */
function preview(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const oref = u.str(p, 'outreach', '');
  const o = oref !== '' ? L('lib_outreach').ref(app, oref) : null;
  const c = candidatesOf(ctx, p, false);
  const s = screen(ctx, o, c.candidates, { agent: ctx.isAgent });
  const skipped = c.skipped.concat(s.skipped).sort((a, b) => a.row - b.row);
  return { added: s.ok.length, skipped: skipped, people: s.ok };
}

/** Insert screened rows into an outreach; answers the ids. */
function insert(ctx, o, rows, source, group) {
  const u = L('lib_util');
  const N = L('lib_norm');
  const app = ctx.app;
  const ids = [];
  for (const r of rows) {
    const rec = u.newRecord(app, 'people');
    const domain = r.email !== '' ? N.workDomain(r.email) : r.website !== '' && !N.isFreeMail(N.domain(r.website)) ? N.domain(r.website) : '';
    rec.set('outreach', o.id);
    rec.set('name', r.name);
    rec.set('email', r.email);
    rec.set('email_norm', r.email);
    rec.set('domain', domain);
    rec.set('company', r.company !== '' ? r.company : domain !== '' ? N.companyFromDomain(domain) : '');
    rec.set('role', r.role);
    rec.set('website', r.website);
    rec.set('linkedin', r.linkedin);
    rec.set('notes', r.notes);
    rec.set('source', source);
    rec.set('source_url', r.source_url);
    rec.set('stage', 'queued');
    rec.set('stage_at', u.nowIso());
    rec.set('research', {});
    rec.set('agent', {});
    rec.set('group', group ? group.id : '');
    if (r.record) {
      // Found by your AI agent with a passing screen: qualified at once.
      rec.set('stage', 'qualified');
      rec.set('qualify', r.record);
      rec.set('qualified_at', u.nowIso());
    }
    app.save(rec);
    ids.push(rec.id);
  }
  return ids;
}

function afterAdd(ctx, o, ids, verb) {
  const app = ctx.app;
  if (ids.length > 0) {
    L('lib_activity').write(ctx, { verb: verb, outreach: o, count: ids.length });
    L('lib_outreach').reopenIfDone(ctx, o);
    L('lib_agent').tick(ctx);
  }
  L('lib_audit').note(ctx, { collection: 'people', record: o.id, summary: (verb === 'imported' ? 'Imported ' : 'Added ') + ids.length + ' people to ' + o.getString('name') });
  return app;
}

/** people.add: people as a JSON list, or pasted text; skips are answered with their reasons. */
function add(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  if (o.getString('status') === 'archived') throw u.fail(409, o.getString('name') + ' is archived.', 'archived');
  const source = u.oneOf(p, 'source', SOURCES, ctx.isAgent ? 'found' : 'added');
  const group = L('lib_groups').forPeople(app, o.id, u.str(p, 'group', ''), true);
  // People your AI agent found for a find_people ask: the ask must still be the current one.
  if (source === 'found') L('lib_agent').checkRequest(ctx, p, group !== null ? group : o, ['find_people']);
  const c = candidatesOf(ctx, p, false);
  if (c.candidates.length === 0 && c.skipped.length === 0) throw u.fail(400, 'Give people (a JSON list of {name, email, company, role, website, linkedin, notes, source_url}) or text (one person per line).', 'missing_param', { param: 'people' });
  if (!ctx.isAgent && c.candidates.some((x) => x.qualify !== undefined)) throw u.fail(400, 'qualify is your AI agent\'s screen; people you add are screened after they are added.', 'invalid_param', { param: 'people' });
  const s = screen(ctx, o, c.candidates, { agent: ctx.isAgent });
  // Your AI agent's finds: only people who pass the screen, each with its record.
  const screened = ctx.isAgent && source === 'found' ? capToTarget(ctx, o, screenFound(ctx, o, s.ok)) : { ok: s.ok, skipped: [] };
  const ids = insert(ctx, o, screened.ok, source, group);
  // People you add (and referrals): code rules out the ones on the outreach's lists at once.
  const dropped = screened.ok.some((r) => r.record) ? 0 : L('lib_qualify').sweep(ctx, o, ids);
  afterAdd(ctx, o, ids, 'added');
  return { added: ids.length, not_a_fit: dropped, skipped: c.skipped.concat(s.skipped, screened.skipped).sort((a, b) => a.row - b.row), people: ids };
}

/**
 * Your AI agent's finds: each row needs its qualify {score, checks}, all
 * four checks passed, the score at the outreach's threshold, and nothing on
 * the outreach's lists. The others are not added (skipped with the reason).
 */
/** Your AI agent's finds never pass the lead target: the kept slots left (the highest scores first); the rest are skipped, named. */
function capToTarget(ctx, o, screened) {
  const AP = L('lib_autopilot');
  const c = AP.counts(ctx.app, o.id);
  const room = Math.max(0, AP.of(o).lead_target - c.kept - c.in_screen);
  if (screened.ok.length <= room) return screened;
  const order = screened.ok.slice().sort((a, b) => (b.record ? b.record.score : 0) - (a.record ? a.record.score : 0));
  const keep = order.slice(0, room);
  const skipped = screened.skipped.slice();
  for (const r of order.slice(room)) skipped.push({ row: r.row, email: r.email, reason: 'Not added: the lead target (' + AP.of(o).lead_target + ') is reached.' });
  return { ok: screened.ok.filter((r) => keep.indexOf(r) >= 0), skipped: skipped };
}

function screenFound(ctx, o, rows) {
  const u = L('lib_util');
  const Q = L('lib_qualify');
  const t = Q.targetingOf(o);
  const ok = [];
  const skipped = [];
  for (const r of rows) {
    const skip = (reason) => skipped.push({ row: r.row, email: r.email, reason: reason });
    if (r.qualify === undefined || r.qualify === null || typeof r.qualify !== 'object') {
      skip('Not added: no fit check. People you found need "qualify": {"score": 0 to 100, "checks": {uses_it, reachable, no_conflict, email_ok}}; people the user gave you go with --source added (they are screened after).');
      continue;
    }
    let c = null;
    try {
      u.keysOnly(r.qualify, ['score', 'checks', 'verdict'], 'qualify');
      c = Q.checksOf(u, r.qualify.checks, r.qualify.score, 'qualify.');
    } catch (err) {
      if (u.statusOf(err) >= 500) throw err;
      skip('Not added: ' + String((err && err.message) || err));
      continue;
    }
    if (r.qualify.verdict !== undefined && r.qualify.verdict !== 'keep') {
      skip('Not added: only people you keep are added.');
      continue;
    }
    const why = Q.keepRefusal(c, t.threshold);
    if (why !== '') {
      skip('Not added: ' + why.replace(' Use --verdict drop.', '').replace(' Use --verdict drop: fewer good people beats more weak ones.', ' Fewer good people beats more weak ones.'));
      continue;
    }
    const code = Q.codeReasonRow(t, r);
    if (code !== '') {
      skip('Not added: ' + code + '.');
      continue;
    }
    ok.push(Object.assign({}, r, { record: { verdict: 'keep', score: c.score, band: c.band, checks: c.checks, failed: [], threshold: t.threshold, by: 'agent', at: u.nowIso() } }));
  }
  return { ok: ok, skipped: skipped };
}

/** people.import: CSV files (multipart `file` from the screens, `paths` from your AI agent, or `csv` text); columns by header name. */
function importCsv(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  if (o.getString('status') === 'archived') throw u.fail(409, o.getString('name') + ' is archived.', 'archived');
  const texts = [];
  const uploaded = ctx.e ? u.uploaded(ctx.e, 'file') : null;
  if (uploaded !== null) texts.push(u.textInput(ctx, p, 'file', '', '', 5000000));
  const paths = u.paths(p, 'paths') || [];
  if (paths.length > 10) throw u.fail(400, 'paths takes at most 10 files.', 'invalid_param', { param: 'paths' });
  for (const path of paths) texts.push(toString($os.readFile(u.agentPath(ctx, String(path), 'paths'))));
  const csv = u.text(p, 'csv', 5000000, '');
  if (csv !== '') texts.push(csv);
  if (texts.length === 0 || texts.every((t) => t.trim() === '')) throw u.fail(400, 'Give the CSV: file (upload), paths (your AI agent: a JSON list of absolute paths) or csv (text).', 'missing_param', { param: 'file' });
  const rows = [];
  const errors = [];
  for (const t of texts) {
    const parsed = L('lib_intake').parse(t, true);
    for (const r of parsed.rows) rows.push(r);
    for (const e of parsed.errors) errors.push(e);
  }
  const s = screen(ctx, o, rows.map((r) => Object.assign({}, r, { qualify: undefined })), { agent: ctx.isAgent });
  const ids = insert(ctx, o, s.ok.map((r) => Object.assign({}, r, { qualify: undefined })), 'imported', L('lib_groups').forPeople(app, o.id, u.str(p, 'group', ''), true));
  const dropped = L('lib_qualify').sweep(ctx, o, ids);
  afterAdd(ctx, o, ids, 'imported');
  return { added: ids.length, not_a_fit: dropped, skipped: errors.concat(s.skipped).sort((a, b) => a.row - b.row), people: ids };
}

/* ------------------------------------------------------------ changes */

/** Has anything been sent to this person (or is being sent)? */
function anythingSent(app, personId) {
  return L('lib_util').count(app, "SELECT COUNT(*) AS n FROM emails WHERE person = {:p} AND (status IN ('sent','sending') OR sent_at != '')", { p: personId }) > 0;
}

/** people.update: details; the email only before anything was sent. */
function update(ctx, p) {
  const u = L('lib_util');
  const N = L('lib_norm');
  const app = ctx.app;
  const person = ref(app, u.req(p, 'person'));
  const changed = [];
  for (const k of ['name', 'company', 'role', 'notes']) {
    if (!u.has(p, k)) continue;
    person.set(k, k === 'notes' ? u.text(p, k, 2000, '') : u.squash(u.text(p, k, 200, '')));
    changed.push(k);
  }
  for (const k of ['website', 'linkedin']) {
    if (!u.has(p, k)) continue;
    const v = u.text(p, k, 500, '');
    person.set(k, v !== '' ? N.url(v) : '');
    changed.push(k);
  }
  if (u.has(p, 'email')) {
    const e = N.email(u.str(p, 'email', ''));
    if (e !== person.getString('email_norm')) {
      if (anythingSent(app, person.id)) throw u.fail(409, 'An email was sent to this person already; the address cannot change.', 'sent_already', { param: 'email' });
      checkNewEmail(ctx, person, e);
      person.set('email', e);
      person.set('email_norm', e);
      person.set('domain', N.workDomain(e));
      changed.push('email');
    }
  }
  if (changed.length === 0) throw u.fail(400, 'Nothing to change: give name, email, company, role, website, linkedin or notes.', 'missing_param');
  app.save(person);
  L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Changed ' + changed.join(', ') + ' of ' + L('lib_activity').who(person) });
  return { person: row(app, person, {}) };
}

function checkNewEmail(ctx, person, e) {
  const u = L('lib_util');
  const N = L('lib_norm');
  const app = ctx.app;
  if (!N.validEmail(e)) throw u.fail(400, '"' + e + '" is not a valid email address.', 'invalid_param', { param: 'email' });
  if (u.count(app, 'SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND email_norm = {:e} AND id != {:id}', { o: person.getString('outreach'), e: e, id: person.id }) > 0) throw u.fail(409, e + ' is already in this outreach.', 'duplicate', { param: 'email' });
  if (L('lib_dnc').blocking(app, e) !== null) throw u.fail(409, e + ' is on the do-not-contact list.', 'do_not_contact', { param: 'email' });
  const other = runningWith(app, e, person.getString('outreach'));
  if (other.length > 0) throw u.fail(409, e + ' is already in ' + other[0].name + ', which is running.', 'in_running_outreach', { param: 'email' });
}

/** people.stop: no more emails to this person (unsent emails cancelled). */
function stop(ctx, p) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const person = ref(app, u.req(p, 'person'));
  if (S.isClosed(person.getString('stage'))) throw u.fail(409, L('lib_activity').who(person) + ' is closed already (' + person.getString('stage') + ').', 'closed');
  const reason = u.text(p, 'reason', 300, '') || (ctx.isAgent ? 'Stopped by your AI agent' : 'Stopped by you');
  L('lib_emails').cancelUnsent(app, person, reason, true);
  S.move(ctx, person, 'stopped', { verb: 'stopped', reason: reason });
  L('lib_agent').afterPerson(ctx, person);
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Stopped ' + L('lib_activity').who(person) });
  return { person: row(app, person, {}) };
}

/** people.mark: an outcome (interested, meeting, not interested, later, no reply); unsent follow-ups stop. */
function mark(ctx, p) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const person = ref(app, u.req(p, 'person'));
  const outcome = u.oneOf(p, 'outcome', OUTCOMES, '');
  if (outcome === '') throw u.fail(400, 'outcome is one of: ' + OUTCOMES.join(', '), 'missing_param', { param: 'outcome' });
  // A closed outcome also drops a draft answer nobody will send now.
  L('lib_emails').cancelUnsent(app, person, 'Marked ' + outcome.replace('_', ' '), S.isClosed(outcome));
  S.move(ctx, person, outcome, { verb: 'marked', reason: S.isClosed(outcome) ? (ctx.isAgent ? 'Marked by your AI agent' : 'Marked by you') : '' });
  L('lib_replies').alignLatest(ctx, person);
  L('lib_emails').refreshNext(app, person);
  L('lib_agent').afterPerson(ctx, person);
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Marked ' + L('lib_activity').who(person) + ' ' + outcome });
  return { person: row(app, app.findRecordById('people', person.id), {}) };
}

/** people.remove (people): only before anything was sent. */
function remove(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const person = ref(app, u.req(p, 'person'));
  if (anythingSent(app, person.id)) throw u.fail(409, 'An email was sent to ' + L('lib_activity').who(person) + ' already: stop them instead of removing them.', 'sent_already');
  const o = app.findRecordById('outreaches', person.getString('outreach'));
  const label = L('lib_activity').who(person);
  L('lib_activity').write(ctx, { verb: 'removed', outreach: o, person: null, personName: label });
  app.delete(app.findRecordById('people', person.id));
  L('lib_agent').checkPrepareLanded(app, app.findRecordById('outreaches', o.id));
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Removed ' + label });
  return { removed: person.id };
}

/* ------------------------------------------------------ your AI agent */

/** people.find (people): your AI agent finds people for the outreach, or for one of its groups (find_people). */
function find(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const gref = u.str(p, 'group', '');
  const g = gref !== '' ? L('lib_groups').ref(app, gref) : null;
  const o = g !== null ? app.findRecordById('outreaches', g.getString('outreach')) : L('lib_outreach').ref(app, u.req(p, 'outreach'));
  if (g !== null && u.str(p, 'outreach', '') !== '' && L('lib_outreach').ref(app, u.str(p, 'outreach', '')).id !== o.id) throw u.fail(400, 'That group belongs to another outreach.', 'invalid_param', { param: 'group' });
  if (['archived', 'done'].indexOf(o.getString('status')) >= 0) throw u.fail(409, o.getString('name') + ' is ' + o.getString('status') + '.', o.getString('status'));
  if (g !== null) return findForGroup(ctx, p, o, g);
  const audience = u.squash(u.text(p, 'audience', 2000, '')) || o.getString('audience');
  if (audience === '') throw u.fail(400, 'audience is required: who your AI agent should find.', 'missing_param', { param: 'audience' });
  // Never more than the lead target asks for.
  const count = Math.min(u.int(p, 'count', 10, 1, 25), L('lib_autopilot').of(o).lead_target);
  if (audience !== o.getString('audience')) {
    o.set('audience', audience);
    app.save(o);
  }
  // Finding people for a draft starts it: the find is asked first (held), then the start ticks once:
  // the plan goes out first when there is none, and the find waits for it.
  const draft = app.findRecordById('outreaches', o.id).getString('status') === 'draft';
  L('lib_agent').want(ctx, 'find_people', app.findRecordById('outreaches', o.id), { count: count, audience: audience }, 'you', draft);
  if (draft) L('lib_outreach').begin(ctx, app.findRecordById('outreaches', o.id));
  const agent = L('lib_agent').view(app.findRecordById('outreaches', o.id)).find_people || null;
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Asked your AI agent to find ' + count + ' people for ' + o.getString('name') });
  return { outreach: o.id, count: count, agent: agent, started: draft };
}

/** Find people for one group: its criteria and angle are what your AI agent searches for; the ask lives on the group. */
function findForGroup(ctx, p, o, g) {
  const u = L('lib_util');
  const app = ctx.app;
  if (g.getString('status') === 'suggested') throw u.fail(409, 'Accept the suggested group ' + g.getString('name') + ' first.', 'suggested');
  if (g.getString('status') === 'paused') throw u.fail(409, g.getString('name') + ' is paused: resume it first.', 'paused');
  const criteria = L('lib_groups').criteriaText(u.jsonOf(g, 'criteria', {}) || {});
  if (criteria.length === 0 && o.getString('audience') === '') throw u.fail(400, 'Give ' + g.getString('name') + ' some criteria first (roles, industries, locations), so your AI agent knows who to find.', 'missing_param', { param: 'criteria' });
  const count = Math.min(u.int(p, 'count', 10, 1, 25), L('lib_autopilot').of(o).lead_target);
  const draft = app.findRecordById('outreaches', o.id).getString('status') === 'draft';
  L('lib_agent').want(ctx, 'find_people', app.findRecordById('groups', g.id), { count: count }, 'you', draft);
  if (draft) L('lib_outreach').begin(ctx, app.findRecordById('outreaches', o.id));
  const started = draft;
  const agent = L('lib_agent').view(app.findRecordById('groups', g.id)).find_people || null;
  L('lib_audit').note(ctx, { collection: 'groups', record: g.id, summary: 'Asked your AI agent to find ' + count + ' people for the group ' + g.getString('name') });
  return { outreach: o.id, group: g.id, count: count, agent: agent, started: started };
}

/** people.find-done (your AI agent): the finding is done, with how many you added (--group when it was for a group). */
function findDone(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const gref = u.str(p, 'group', '');
  const oref = u.str(p, 'outreach', '');
  const g = gref !== '' ? L('lib_groups').ref(app, gref, oref !== '' ? L('lib_outreach').ref(app, oref).id : '') : null;
  const o = g !== null ? app.findRecordById('outreaches', g.getString('outreach')) : L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const found = u.int(p, 'found', 0, 0, 1000);
  const rec = g !== null ? g : o;
  L('lib_agent').checkRequest(ctx, p, rec, ['find_people']);
  const ask = L('lib_agent').entry(rec, 'find_people');
  // The autopilot counts empty finds (three in a row and finding stops).
  if (ask && ask.request && !ask.done_at) L('lib_autopilot').findLanded(ctx, rec, ask);
  L('lib_agent').landed(app, 'find_people', rec);
  L('lib_activity').write(ctx, { verb: 'found', outreach: o, count: found });
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: g !== null ? 'groups' : 'outreaches', record: g !== null ? g.id : o.id, summary: 'Your AI agent found ' + found + ' people for ' + (g !== null ? 'the group ' + g.getString('name') + ' in ' : '') + o.getString('name') });
  return g !== null ? { outreach: o.id, group: g.id, found: found } : { outreach: o.id, found: found };
}

function factsOf(u, raw, today) {
  if (!Array.isArray(raw)) throw u.fail(400, 'facts must be a JSON list of {"text","url"}.', 'invalid_param', { param: 'facts' });
  if (raw.length < 3 || raw.length > 6) throw u.fail(400, 'Give 3 to 6 facts, each with its source url (got ' + raw.length + ').', 'invalid_param', { param: 'facts' });
  return raw.map((f, i) => {
    u.keysOnly(f, ['text', 'url', 'read_at'], 'facts[' + i + ']');
    const text = u.squash(f.text || '');
    if (text === '' || text.length > 400) throw u.fail(400, 'facts[' + i + '].text is one sourced fact, 1 to 400 characters.', 'invalid_param', { param: 'facts' });
    const url = String(f.url || '').trim();
    if (!/^https?:\/\/\S+$/i.test(url) || url.length > 500) throw u.fail(400, 'facts[' + i + '].url is the page it came from (http or https).', 'invalid_param', { param: 'facts' });
    const read = String(f.read_at || '').trim() || today;
    if (!L('lib_eng_days').isDay(read)) throw u.fail(400, 'facts[' + i + '].read_at is the day you read it, YYYY-MM-DD.', 'invalid_param', { param: 'facts' });
    return { text: text, url: url, read_at: read };
  });
}

/**
 * people.research-save (your AI agent): the research of a person who
 * passed the screen, the address when found, or why not to contact. It
 * never rates the person: their fit is their screen record. A failed check
 * found while researching is a drop (people.qualify --verdict drop).
 */
function researchSave(ctx, p) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const person = ref(app, u.req(p, 'person'));
  L('lib_agent').checkRequest(ctx, p, person, ['prepare_people']);
  const st = person.getString('stage');
  if (['qualified', 'researching', 'drafting', 'review'].indexOf(st) < 0) throw u.fail(409, L('lib_activity').who(person) + ' is ' + st.replace(/_/g, ' ') + (st === 'queued' || st === 'qualifying' ? ': screen them first (people.qualify).' : ': research is saved before the emails go out.'), 'wrong_stage', { stage: st });
  if (!L('lib_qualify').isKept(person)) throw u.fail(409, L('lib_activity').who(person) + ' has not passed the screen: nothing is researched for them. Screen them first (people.qualify).', 'not_qualified');
  const skip = u.squash(u.text(p, 'skip_reason', 300, ''));
  if (skip !== '') {
    L('lib_emails').cancelUnsent(app, person, skip, true);
    S.move(ctx, person, 'skipped', { verb: 'skipped', reason: skip });
    L('lib_agent').patch(app, person, 'prepare_people', { done_at: u.nowIso() });
    L('lib_agent').afterPerson(ctx, person);
    L('lib_agent').tick(ctx);
    L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Skipped ' + L('lib_activity').who(person) + ': ' + skip });
    return { person: person.id, stage: 'skipped', skipped: true };
  }
  const summary = u.squash(u.text(p, 'summary', 1000, ''));
  if (summary === '') throw u.fail(400, 'summary is required: two or three lines about the person and the company.', 'missing_param', { param: 'summary' });
  const facts = factsOf(u, u.list(p, 'facts') || [], u.today(app));
  const hook = u.squash(u.text(p, 'hook', 400, ''));
  // Who you found: a name, company or role the person did not have yet (or a better one).
  for (const k of ['name', 'company', 'role']) {
    const v = u.squash(u.text(p, k, 200, ''));
    if (v !== '') person.set(k, v);
  }
  const email = L('lib_norm').email(u.str(p, 'email', ''));
  if (email !== '') {
    if (person.getString('email_norm') === '') {
      checkNewEmail(ctx, person, email);
      person.set('email', email);
      person.set('email_norm', email);
      person.set('domain', L('lib_norm').workDomain(email));
    } else if (email !== person.getString('email_norm')) {
      throw u.fail(409, L('lib_activity').who(person) + ' already has the email ' + person.getString('email') + '; change it in their details.', 'has_email', { param: 'email' });
    }
  }
  person.set('research', { summary: summary, facts: facts, hook: hook, saved_at: u.nowIso() });
  app.save(person);
  if (person.getString('email_norm') === '') {
    S.move(ctx, person, 'skipped', { verb: 'skipped', reason: 'No email found' });
    L('lib_agent').patch(app, person, 'prepare_people', { done_at: u.nowIso() });
    L('lib_agent').afterPerson(ctx, person);
    L('lib_agent').tick(ctx);
    return { person: person.id, name: person.getString('name'), stage: 'skipped', skipped: true, message: 'Saved; no email was found, so the person is skipped.' };
  }
  if (st === 'qualified' || st === 'researching') S.move(ctx, person, 'drafting', { verb: 'researched' });
  L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Research saved for ' + L('lib_activity').who(person) });
  const n = L('lib_settings').forOutreach(app, person.getString('outreach')).followups;
  const fresh = app.findRecordById('people', person.id);
  return { person: person.id, name: fresh.getString('name'), email: fresh.getString('email'), stage: fresh.getString('stage'), saved: 'research', next: 'emails.draft-save --person ' + person.id + ' with every step from 0 to ' + n + ' (' + (n + 1) + ' emails)' };
}

/* ------------------------------------------------------- bulk (People tab) */

/** People of one outreach by id (all must exist and belong to it). */
function peopleOf(app, outreachId, ids) {
  const u = L('lib_util');
  const out = [];
  for (const id of ids) {
    const person = u.byId(app, 'people', id);
    if (person === null) throw u.fail(404, 'One of the people no longer exists (' + id + ').', 'not_found', { param: 'people' });
    if (person.getString('outreach') !== outreachId) throw u.fail(400, L('lib_activity').who(person) + ' is in another outreach.', 'invalid_param', { param: 'people' });
    out.push(person);
  }
  return out;
}

/** people.set-group: move people of one outreach to a group (or '' / ungrouped: out of every group). */
function setGroup(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const ids = u.ids(p, 'people', 500) || [];
  if (ids.length === 0) throw u.fail(400, 'people is required: the ids to move (a JSON list or comma-separated).', 'missing_param', { param: 'people' });
  const first = u.byId(app, 'people', ids[0]);
  if (first === null) throw u.fail(404, 'One of the people no longer exists (' + ids[0] + ').', 'not_found', { param: 'people' });
  const oid = first.getString('outreach');
  if (!u.has(p, 'group')) throw u.fail(400, 'group is required: the group id, or ungrouped.', 'missing_param', { param: 'group' });
  const g = L('lib_groups').forPeople(app, oid, u.str(p, 'group', ''));
  const people = peopleOf(app, oid, ids);
  let moved = 0;
  for (const person of people) {
    if (person.getString('group') === (g === null ? '' : g.id)) continue;
    u.exec(app, 'UPDATE people SET "group" = {:g} WHERE id = {:id}', { g: g === null ? '' : g.id, id: person.id });
    moved++;
  }
  L('lib_bus').touch('people');
  app.store().set('oo_dv', String(Date.now()) + '.people');
  if (moved > 0) L('lib_activity').write(ctx, { verb: 'grouped', outreach: oid, group: g, count: moved, value: g === null ? 'Ungrouped' : g.getString('name') });
  L('lib_audit').note(ctx, { collection: 'people', record: oid, summary: 'Moved ' + moved + ' people to ' + (g === null ? 'Ungrouped' : 'the group ' + g.getString('name')) });
  L('lib_agent').tick(ctx);
  return { moved: moved, unchanged: people.length - moved, group: g === null ? '' : g.id };
}

/**
 * people.bulk: one action for several people of one outreach: stop (no
 * more emails), research (ask your AI agent now: queued people are
 * screened, qualified ones prepared; skipped people nothing was sent to go
 * back in line), remove (only people nothing was sent to), drop (not a fit,
 * by you) or check (Check fit: screen people with no record). Each person
 * is done or skipped with the reason; nothing stops the others.
 */
function bulk(ctx, p) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const action = u.oneOf(p, 'action', BULK, '');
  if (action === '') throw u.fail(400, 'action is one of: ' + BULK.join(', ') + '.', 'missing_param', { param: 'action' });
  const ids = u.ids(p, 'people', 500) || [];
  if (ids.length === 0) throw u.fail(400, 'people is required: the ids (a JSON list or comma-separated).', 'missing_param', { param: 'people' });
  const first = u.byId(app, 'people', ids[0]);
  if (first === null) throw u.fail(404, 'One of the people no longer exists (' + ids[0] + ').', 'not_found', { param: 'people' });
  const o = app.findRecordById('outreaches', first.getString('outreach'));
  const people = peopleOf(app, o.id, ids);
  const done = [];
  const skipped = [];
  const quiet = Object.assign({}, ctx, { audited: true });
  if (action === 'check') {
    const r = L('lib_qualify').checkFit(ctx, { people: ids });
    return { action: action, done: r.people, skipped: ids.filter((id) => r.people.indexOf(id) < 0 && r.ruled_out.indexOf(id) < 0).map((id) => ({ id: id, reason: 'Checked already, or contacted.' })), asked: r.asked, dropped: r.dropped, agent: r.agent };
  }
  if (action === 'research') {
    if (o.getString('status') !== 'running' && o.getString('status') !== 'draft') throw u.fail(409, o.getString('name') + ' is ' + o.getString('status') + ': resume it first.', 'not_running');
    let screen = false;
    let prep = false;
    for (const person of people) {
      const st = person.getString('stage');
      if (st === 'queued' || st === 'qualifying') {
        done.push(person.id);
        screen = true;
      } else if (st === 'qualified' || st === 'researching' || st === 'drafting') {
        done.push(person.id);
        prep = true;
      } else if (st === 'skipped' && !anythingSent(app, person.id)) {
        S.move(ctx, person, 'queued', { verb: 'retried' });
        done.push(person.id);
        screen = true;
      } else skipped.push({ id: person.id, reason: L('lib_activity').who(person) + (st === 'not_a_fit' ? ' is not a fit: Keep anyway first.' : ' is past research (' + st.replace(/_/g, ' ') + ').') });
    }
    let agent = null;
    if (done.length > 0) {
      const now = app.findRecordById('outreaches', o.id);
      if (now.getString('status') === 'draft') agent = L('lib_outreach').begin(ctx, now);
      else {
        if (screen) agent = L('lib_agent').wantQualify(ctx, now, 'ask', null, prep);
        if (prep) agent = L('lib_agent').wantPrepare(ctx, app.findRecordById('outreaches', o.id), 'ask') || agent;
      }
    }
    L('lib_audit').note(ctx, { collection: 'people', record: o.id, summary: 'Asked your AI agent to research ' + done.length + ' people in ' + o.getString('name') });
    return { action: action, done: done, skipped: skipped, agent: agent };
  }
  for (const person of people) {
    try {
      if (action === 'stop') {
        if (S.isClosed(person.getString('stage'))) throw u.fail(409, L('lib_activity').who(person) + ' is closed already.', 'closed');
        stop(quiet, { person: person.id });
      } else if (action === 'drop') L('lib_qualify').dropOne(quiet, app.findRecordById('people', person.id));
      else remove(quiet, { person: person.id });
      done.push(person.id);
    } catch (err) {
      if (u.statusOf(err) >= 500) throw err;
      skipped.push({ id: person.id, reason: String((err && err.message) || err) });
    }
  }
  if (action === 'drop') L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'people', record: o.id, summary: (action === 'stop' ? 'Stopped ' : action === 'drop' ? 'Dropped ' : 'Removed ') + done.length + ' people in ' + o.getString('name') });
  return { action: action, done: done, skipped: skipped };
}

module.exports = { checkNewEmail: checkNewEmail, qualifyOut: qualifyOut, SCORE_SQL: SCORE_SQL, FIT_FILTERS: FIT_FILTERS, SORTS: SORTS, BULK: BULK, setGroup: setGroup, bulk: bulk, SOURCES: SOURCES, OUTCOMES: OUTCOMES, ref: ref, row: row, list: list, get: get, preview: preview, add: add, importCsv: importCsv, update: update, stop: stop, mark: mark, remove: remove, find: find, findDone: findDone, researchSave: researchSave, emailOut: emailOut, researchOf: researchOf, anythingSent: anythingSent };
