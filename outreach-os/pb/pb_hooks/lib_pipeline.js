/// <reference path="../pb_data/types.d.ts" />
/**
 * The pipeline as a CRM file (pipeline.export): every lead of one outreach
 * (or of every outreach not archived), optionally one pipeline column, as
 * an .xlsx workbook (sheets Leads, Emails, Replies, Outreaches) or the
 * Leads sheet as CSV. Column names follow what CRMs import (First name,
 * Last name, Email, Company, Job title ...). Dates are YYYY-MM-DD HH:MM in
 * the user's time zone; numbers stay numbers.
 *
 * Files go to the exports folder in the app's data folder (pb_data/exports,
 * the newest 20 kept) and download through GET /api/exports/<filename>
 * (exports.pb.js), the caller checked as for every request.
 */

const FORMATS = ['xlsx', 'csv'];
const KEEP = 20;
const LEADS = ['First name', 'Last name', 'Email', 'Company', 'Job title', 'Website', 'LinkedIn URL', 'Outreach', 'Group', 'Pipeline step', 'Status', 'Fit score', 'Fit band', 'Lead source', 'Source URL', 'Added', 'First contacted', 'Last contacted', 'Emails sent', 'Next step', 'Next step date', 'Replied', 'Reply type', 'Reply summary', 'Outcome', 'Outcome reason', 'Meeting', 'Research summary', 'Hook', 'Notes', 'Lead ID'];
const STATUS = { queued: 'Added', qualifying: 'Being checked', qualified: 'Qualified', researching: 'Researching', drafting: 'Writing emails', review: 'Waiting for review', scheduled: 'Scheduled', contacted: 'Contacted', following_up: 'Following up', replied: 'Replied', interested: 'Interested', meeting: 'Meeting' };
const SOURCES = { found: 'Found by your AI agent', added: 'Added by you', imported: 'Imported', referral: 'Referral' };
const BANDS = { high: 'High', medium: 'Medium', low: 'Low' };
const EMAIL_STATUS = { draft: 'Draft', waiting: 'Waiting', scheduled: 'Scheduled', sending: 'Sending', sent: 'Sent', failed: 'Failed' };
const REPLY_KIND = { human: 'Reply', auto_reply: 'Auto-reply', bounce: 'Bounce' };
const OUTREACH_STATUS = { draft: 'Draft', running: 'Running', paused: 'Paused', done: 'Done', archived: 'Archived' };
const TYPES = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8' };
const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,120}\.(xlsx|csv)$/;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/* -------------------------------------------------------------- the folder */

/** The exports folder: inside the app's data folder. */
function dir(app) {
  return $filepath.join(app.dataDir(), 'exports');
}

/** Keep the newest KEEP export files; older ones go. */
function prune(app) {
  try {
    const d = dir(app);
    const files = [];
    for (const f of $os.readDir(d)) {
      const n = f.name();
      if (!/\.(xlsx|csv)$/.test(n)) continue;
      let t = 0;
      try {
        t = f.info().modTime().unixMilli();
      } catch {
        t = 0;
      }
      files.push({ n: n, t: t });
    }
    files.sort((a, b) => b.t - a.t || (a.n < b.n ? 1 : -1));
    for (const f of files.slice(KEEP)) $os.remove($filepath.join(d, f.n));
  } catch (err) {
    console.log('[oo] exports prune: ' + err);
  }
}

/** Write an export file (bytes or text) and keep the folder small; answers { path, filename, url }. */
function save(app, filename, data) {
  const d = dir(app);
  $os.mkdirAll(d, 0o755);
  const path = $filepath.join(d, filename);
  $os.writeFile(path, data, 0o644);
  prune(app);
  return { path: path, filename: filename, url: '/api/exports/' + encodeURIComponent(filename) };
}

/** GET /api/exports/<filename>: the file as a download (only names this app writes, only from its folder). */
function serve(e) {
  let name = '';
  try {
    name = String(e.request.pathValue('name') || '');
  } catch {
    name = '';
  }
  if (!NAME_RE.test(name) || name.indexOf('..') >= 0) return e.json(400, { status: 400, message: 'That is not an export file.', code: 'invalid' });
  const path = $filepath.join(dir(e.app), name);
  let bytes = null;
  try {
    bytes = $os.readFile(path);
  } catch {
    return e.json(404, { status: 404, message: 'That export is gone: export again.', code: 'not_found' });
  }
  const ext = name.slice(name.lastIndexOf('.') + 1);
  e.response.header().set('Content-Disposition', 'attachment; filename="' + name + '"');
  e.response.header().set('Cache-Control', 'no-store');
  return e.blob(200, TYPES[ext], bytes);
}

/* ------------------------------------------------------------------ rows */

function slug(name) {
  const s = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return s !== '' ? s : 'outreach';
}

/** A time as YYYY-MM-DD HH:MM in the user's zone ('' when none). */
function when(zone, v) {
  const ms = L('lib_util').msOf(v);
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const at = L('lib_eng_days').localAt(zone, ms);
  return at.day + ' ' + at.time;
}

/** First name and last name: the first word, then the rest (a single word is the first name). */
function splitName(name) {
  const parts = L('lib_util').squash(name || '').split(' ').filter((x) => x !== '');
  return { first: parts[0] || '', last: parts.slice(1).join(' ') };
}

function stepName(kind, step) {
  return kind === 'answer' ? 'Answer' : step === 0 ? 'First email' : 'Follow-up ' + step;
}

/** The next thing that happens for a person, in plain words, and its date. */
function nextOf(app, zone, p, next) {
  if (next) {
    const at = next.status === 'scheduled' ? L('lib_send').slotIso(app, next.due_at, p.outreach) : '';
    const what = next.kind === 'answer' ? 'the answer' : next.step === 0 ? 'the first email' : 'follow-up ' + next.step;
    if (next.status === 'scheduled' || next.status === 'sending') return { step: 'Send ' + what, at: when(zone, at) };
    if (next.status === 'failed') return { step: 'Retry ' + what, at: '' };
    if (next.status === 'draft') return { step: next.kind === 'answer' ? 'Review the answer' : 'Review the emails', at: '' };
    if (next.status === 'waiting') return { step: 'Send ' + what + ' after the wait', at: '' };
  }
  const by = { queued: 'Check fit', qualifying: 'Check fit', qualified: 'Research', researching: 'Research', drafting: 'Write the emails', review: 'Review the emails', contacted: 'Wait for a reply', following_up: 'Wait for a reply', replied: 'Read the reply', interested: 'Book a meeting', meeting: 'Hold the meeting' };
  return { step: by[p.stage] || '', at: '' };
}

/** The people in scope: the WHERE on people p and its bind. */
function scopeOf(app, p) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const where = [];
  const bind = {};
  const oref = u.str(p, 'outreach', '');
  let o = null;
  if (oref !== '') {
    o = L('lib_outreach').ref(app, oref);
    where.push('p.outreach = {:o}');
    bind.o = o.id;
  } else where.push("p.outreach IN (SELECT id FROM outreaches WHERE status != 'archived')");
  const colKeys = S.COLUMNS.map((c) => c.key).concat(['scheduled', 'closed']).concat(S.OUTCOMES.map((x) => x.key));
  const stage = u.oneOf(p, 'stage', colKeys, '');
  if (stage !== '') {
    const stages = stage === 'closed' ? S.CLOSED : S.CLOSED.indexOf(stage) >= 0 ? [stage] : stage === 'scheduled' ? ['scheduled'] : stage === 'sent' ? ['contacted'] : S.COLUMNS.filter((c) => c.key === stage)[0].stages;
    const inl = u.inList(stages, 'st');
    where.push('p.stage IN (' + inl.sql + ')');
    Object.assign(bind, inl.bind);
  }
  return { o: o, where: where.join(' AND '), bind: bind, stage: stage };
}

/** The Leads sheet (header first). */
function leadRows(app, sc, zone) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const Q = L('lib_qualify');
  const outcome = {};
  for (const x of S.OUTCOMES) outcome[x.key] = x.label;
  const column = {};
  for (const c of S.COLUMNS) column[c.key] = c.label;
  const replyLabel = L('lib_activity').LABELS;
  const people = u.rows(
    app,
    'SELECT p.id AS id, p.outreach AS outreach, p.name AS name, p.email AS email, p.company AS company, p.role AS role, p.website AS website, p.linkedin AS linkedin, COALESCE(p."group", \'\') AS grp, p.stage AS stage, p.closed_from AS closed_from, p.closed_reason AS closed_reason, p.source AS source, p.source_url AS source_url, p.created AS created, p.first_sent_at AS first_sent_at, p.replied_at AS replied_at, p.notes AS notes, COALESCE(p.research, \'\') AS research, COALESCE(p.qualify, \'\') AS qualify' +
      ' FROM people p WHERE ' + sc.where + ' ORDER BY p.created, p.id',
    { id: '', outreach: '', name: '', email: '', company: '', role: '', website: '', linkedin: '', grp: '', stage: '', closed_from: '', closed_reason: '', source: '', source_url: '', created: '', first_sent_at: '', replied_at: '', notes: '', research: '', qualify: '' },
    sc.bind,
  );
  const names = {};
  for (const r of u.rows(app, 'SELECT id, name FROM outreaches', { id: '', name: '' })) names[r.id] = r.name;
  const groups = {};
  for (const r of u.rows(app, 'SELECT id, name FROM groups', { id: '', name: '' })) groups[r.id] = r.name;
  const sent = {};
  for (const r of u.rows(app, "SELECT e.person AS person, COUNT(*) AS n, COALESCE(MAX(e.sent_at), '') AS last FROM emails e JOIN people p ON p.id = e.person WHERE e.status = 'sent' AND " + sc.where + ' GROUP BY e.person', { person: '', n: 0, last: '' }, sc.bind)) sent[r.person] = r;
  const reply = {};
  for (const r of u.rows(app, "SELECT r.person AS person, r.label AS label, r.summary AS summary FROM replies r JOIN people p ON p.id = r.person WHERE r.kind = 'human' AND " + sc.where + ' ORDER BY r.received_at', { person: '', label: '', summary: '' }, sc.bind)) reply[r.person] = r;
  const rank = { sending: 0, scheduled: 1, failed: 2, draft: 3, waiting: 4 };
  const next = {};
  for (const r of u.rows(app, "SELECT e.person AS person, e.kind AS kind, e.step AS step, e.status AS status, e.due_at AS due_at FROM emails e JOIN people p ON p.id = e.person WHERE e.status IN ('scheduled','waiting','draft','sending','failed') AND " + sc.where, { person: '', kind: '', step: 0, status: '', due_at: '' }, sc.bind)) {
    const cur = next[r.person];
    const key = (x) => [rank[x.status], x.kind === 'answer' ? 0 : 1, x.step, x.due_at];
    if (cur === undefined) next[r.person] = r;
    else {
      const a = key(r);
      const b = key(cur);
      for (let i = 0; i < a.length; i++) {
        if (a[i] < b[i]) {
          next[r.person] = r;
          break;
        }
        if (a[i] > b[i]) break;
      }
    }
  }
  const json = (s) => {
    try {
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  };
  const rows = [LEADS];
  for (const p of people) {
    const n = splitName(p.name);
    const q = json(p.qualify);
    const kept = q && q.verdict ? q : null;
    const res = json(p.research) || {};
    const closed = S.isClosed(p.stage);
    const step = closed ? column[p.closed_from] || '' : column[S.columnOf(p.stage)] || '';
    const nx = closed ? { step: '', at: '' } : nextOf(app, zone, p, next[p.id]);
    const s = sent[p.id] || { n: 0, last: '' };
    const rp = reply[p.id] || null;
    rows.push([
      n.first,
      n.last,
      p.email,
      p.company,
      p.role,
      p.website,
      p.linkedin,
      names[p.outreach] || '',
      p.grp !== '' ? groups[p.grp] || '' : '',
      step,
      closed ? outcome[p.stage] || p.stage : STATUS[p.stage] || p.stage,
      kept && Number.isFinite(kept.score) ? kept.score : '',
      kept ? BANDS[kept.band] || '' : '',
      SOURCES[p.source] || '',
      p.source_url,
      when(zone, p.created),
      when(zone, p.first_sent_at),
      when(zone, s.last),
      s.n,
      nx.step,
      nx.at,
      p.replied_at !== '' ? 'Yes' : 'No',
      rp ? replyLabel[rp.label] || '' : '',
      rp ? rp.summary : '',
      closed ? outcome[p.stage] || p.stage : '',
      closed ? p.closed_reason : '',
      p.stage === 'meeting' ? 'Yes' : 'No',
      String(res.summary || ''),
      String(res.hook || ''),
      p.notes,
      p.id,
    ]);
  }
  return rows;
}

function emailRows(app, sc, zone) {
  const u = L('lib_util');
  const rows = [['Lead email', 'Lead name', 'Outreach', 'Step', 'Subject', 'Status', 'Sent at', 'Thread link']];
  const list = u.rows(
    app,
    'SELECT p.email AS email, p.name AS name, o.name AS outreach, e.kind AS kind, e.step AS step,' +
      " CASE WHEN e.kind = 'step' AND e.step = 0 THEN e.subject ELSE COALESCE((SELECT 'Re: ' || f.subject FROM emails f WHERE f.person = e.person AND f.kind = 'step' AND f.step = 0 AND f.status != 'cancelled' LIMIT 1), '') END AS subject," +
      ' e.status AS status, e.sent_at AS sent_at, e.thread_id AS thread_id' +
      ' FROM emails e JOIN people p ON p.id = e.person JOIN outreaches o ON o.id = e.outreach' +
      " WHERE e.status != 'cancelled' AND " + sc.where + " ORDER BY p.created, p.id, CASE e.kind WHEN 'step' THEN 0 ELSE 1 END, e.step, e.created",
    { email: '', name: '', outreach: '', kind: '', step: 0, subject: '', status: '', sent_at: '', thread_id: '' },
    sc.bind,
  );
  for (const r of list) rows.push([r.email, r.name, r.outreach, stepName(r.kind, r.step), r.subject, EMAIL_STATUS[r.status] || r.status, when(zone, r.sent_at), r.thread_id !== '' && r.status === 'sent' ? 'https://mail.google.com/mail/u/0/#all/' + r.thread_id : '']);
  return rows;
}

function replyRows(app, sc, zone) {
  const u = L('lib_util');
  const labels = L('lib_activity').LABELS;
  const rows = [['Lead email', 'Received', 'Type', 'Label', 'Summary']];
  const list = u.rows(app, 'SELECT p.email AS email, r.received_at AS at, r.kind AS kind, r.label AS label, r.summary AS summary FROM replies r JOIN people p ON p.id = r.person WHERE ' + sc.where + ' ORDER BY r.received_at, r.id', { email: '', at: '', kind: '', label: '', summary: '' }, sc.bind);
  for (const r of list) rows.push([r.email, when(zone, r.at), REPLY_KIND[r.kind] || r.kind, labels[r.label] || '', r.summary]);
  return rows;
}

function outreachRows(app, sc, zone) {
  const u = L('lib_util');
  const rows = [['Name', 'Status', 'Goal', 'Leads', 'Contacted', 'Replied', 'Interested', 'Meetings', 'Reply rate', 'Started']];
  const list = sc.o !== null ? [sc.o] : u.findMany(app, 'outreaches', "status != 'archived'", 'created', 0);
  for (const o of list) {
    const f = u.one(
      app,
      'SELECT COUNT(*) AS leads,' +
        " COALESCE(SUM(CASE WHEN first_sent_at != '' THEN 1 ELSE 0 END), 0) AS contacted," +
        " COALESCE(SUM(CASE WHEN first_sent_at != '' AND replied_at != '' THEN 1 ELSE 0 END), 0) AS replied," +
        " COALESCE(SUM(CASE WHEN won_at != '' THEN 1 ELSE 0 END), 0) AS interested," +
        " COALESCE(SUM(CASE WHEN stage = 'meeting' THEN 1 ELSE 0 END), 0) AS meetings" +
        ' FROM people WHERE outreach = {:o}',
      { leads: 0, contacted: 0, replied: 0, interested: 0, meetings: 0 },
      { o: o.id },
    ) || { leads: 0, contacted: 0, replied: 0, interested: 0, meetings: 0 };
    rows.push([o.getString('name'), OUTREACH_STATUS[o.getString('status')] || o.getString('status'), o.getString('goal'), f.leads, f.contacted, f.replied, f.interested, f.meetings, f.contacted > 0 ? Math.round((f.replied * 1000) / f.contacted) / 10 : 0, when(zone, o.getString('started_at'))]);
  }
  return rows;
}

/**
 * pipeline.export: the pipeline as a CRM file. xlsx: sheets Leads, Emails,
 * Replies, Outreaches; csv: the Leads sheet. Answers { path, filename,
 * rows (leads), format, url (the download) }.
 */
function exportPipeline(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const format = u.oneOf(p, 'format', FORMATS, 'xlsx');
  const sc = scopeOf(app, p);
  const zone = u.zoneOf(app);
  const leads = leadRows(app, sc, zone);
  const day = L('lib_eng_days').localAt(zone, u.nowMs()).day;
  const filename = 'outreach-pipeline_' + (sc.o !== null ? slug(sc.o.getString('name')) : 'all') + (sc.stage !== '' ? '-' + sc.stage.replace(/_/g, '-') : '') + '_' + day + '.' + format;
  const X = L('lib_xlsx');
  const data = format === 'csv' ? X.csv(leads) : X.workbook([{ name: 'Leads', rows: leads }, { name: 'Emails', rows: emailRows(app, sc, zone) }, { name: 'Replies', rows: replyRows(app, sc, zone) }, { name: 'Outreaches', rows: outreachRows(app, sc, zone) }]);
  const out = save(app, filename, data);
  return { path: out.path, filename: out.filename, url: out.url, rows: leads.length - 1, format: format };
}

module.exports = { LEADS: LEADS, FORMATS: FORMATS, KEEP: KEEP, dir: dir, prune: prune, save: save, serve: serve, slug: slug, splitName: splitName, exportPipeline: exportPipeline };
