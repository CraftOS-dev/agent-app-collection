/// <reference path="../pb_data/types.d.ts" />
/**
 * Results (OUTREACH_PAGE Results tab): every figure and series of one
 * outreach, counted in SQL (COALESCE on every SUM, MIN and MAX), never by a
 * model. Instants are counted per UTC minute in SQL and folded into the
 * user's days, weekdays and hours here (time zones with half hours).
 *
 *   figures   people, contacted, emails_sent, replies, reply_rate,
 *             positive_rate ((interested + meeting) over contacted),
 *             meetings, bounce_rate, opt_out_rate, median_first_reply_hours
 *   funnel    added, researched, approved, contacted, replied, interested,
 *             meeting; each with the rate from the step before
 *   daily     sent and replies per day over the range, with the reply rate
 *             of everyone contacted up to that day (cumulative)
 *   by_step   which email got the reply: sent, replied, rate per step
 *   by_group  contacted, replied, interested, rate per group (and Ungrouped)
 *   by_label  replies per label (unread ones: unlabelled)
 *   heatmap   reply rate by weekday and hour of the send (step emails)
 *   outcomes  no reply, not interested, later, bounced, opted out, skipped, stopped, not a fit
 *   screen    screened, kept, dropped, keep rate, dropped by failed check, reply rate by score band
 *
 * A reply belongs to the last step email sent to the person before their
 * first reply. results.export writes the people or the emails as CSV.
 */

const RANGES = ['14', '30', '90', 'all'];
const OUTCOME_KEYS = ['no_reply', 'not_interested', 'later', 'bounced', 'opted_out', 'skipped', 'stopped', 'not_a_fit', 'referred'];
const OUTCOME_LABELS = { no_reply: 'No reply', not_interested: 'Not interested', later: 'Later', bounced: 'Bounced', opted_out: 'Opted out', skipped: 'Skipped', stopped: 'Stopped', not_a_fit: 'Not a fit', referred: 'Referred' };
const FUNNEL = [
  { key: 'added', label: 'Added', sql: '1 = 1' },
  { key: 'qualified', label: 'Qualified', sql: "qualified_at != ''" },
  { key: 'researched', label: 'Researched', sql: "researched_at != ''" },
  { key: 'approved', label: 'Approved', sql: "approved_at != ''" },
  { key: 'contacted', label: 'Contacted', sql: "first_sent_at != ''" },
  { key: 'replied', label: 'Replied', sql: "first_sent_at != '' AND replied_at != ''" },
  { key: 'interested', label: 'Interested', sql: "won_at != ''" },
  { key: 'meeting', label: 'Meeting', sql: "stage = 'meeting'" },
];
/** The most days 'all' draws. */
const ALL_MAX_DAYS = 365;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

function pct(a, b) {
  return b > 0 ? Math.round((a * 1000) / b) / 10 : 0;
}

/** First human reply per person, after their first email: the CTE every reply series uses. */
const FIRST_REPLY =
  "fr AS (SELECT r.person AS person, COALESCE(MIN(r.received_at), '') AS at FROM replies r JOIN people p ON p.id = r.person" +
  " WHERE r.outreach = {:o} AND r.kind = 'human' AND p.first_sent_at != '' AND r.received_at >= p.first_sent_at GROUP BY r.person)";

/** Each first reply's step: the last step email sent to the person before it. */
const ATTRIBUTED =
  'att AS (SELECT fr.person AS person, fr.at AS at, (SELECT COALESCE(MAX(e.step), -1) FROM emails e' +
  " WHERE e.person = fr.person AND e.kind = 'step' AND e.status = 'sent' AND e.sent_at <= fr.at) AS step FROM fr)";

function figures(app, oid) {
  const u = L('lib_util');
  const r = u.one(
    app,
    'SELECT COUNT(*) AS people,' +
      " COALESCE(SUM(CASE WHEN first_sent_at != '' THEN 1 ELSE 0 END), 0) AS contacted," +
      " COALESCE(SUM(CASE WHEN first_sent_at != '' AND replied_at != '' THEN 1 ELSE 0 END), 0) AS replied," +
      " COALESCE(SUM(CASE WHEN won_at != '' THEN 1 ELSE 0 END), 0) AS interested," +
      " COALESCE(SUM(CASE WHEN stage = 'meeting' THEN 1 ELSE 0 END), 0) AS meetings," +
      " COALESCE(SUM(CASE WHEN stage = 'bounced' THEN 1 ELSE 0 END), 0) AS bounced," +
      " COALESCE(SUM(CASE WHEN stage = 'opted_out' THEN 1 ELSE 0 END), 0) AS opted_out" +
      ' FROM people WHERE outreach = {:o}',
    { people: 0, contacted: 0, replied: 0, interested: 0, meetings: 0, bounced: 0, opted_out: 0 },
    { o: oid },
  ) || { people: 0, contacted: 0, replied: 0, interested: 0, meetings: 0, bounced: 0, opted_out: 0 };
  const sent = u.count(app, "SELECT COUNT(*) AS n FROM emails WHERE outreach = {:o} AND status = 'sent'", { o: oid });
  const replies = u.count(app, "SELECT COUNT(*) AS n FROM replies WHERE outreach = {:o} AND kind = 'human'", { o: oid });
  // The median hours from the first email to the first reply: the middle row (or the two middle rows) in SQL order.
  const delays = 'WITH ' + FIRST_REPLY + ", d AS (SELECT (julianday(fr.at) - julianday(p.first_sent_at)) * 24 AS h FROM fr JOIN people p ON p.id = fr.person WHERE fr.at != '')";
  const n = u.count(app, delays + ' SELECT COUNT(*) AS n FROM d', { o: oid });
  let median = null;
  if (n > 0) {
    const mid = u.rows(app, delays + ' SELECT COALESCE(h, 0) AS h FROM d ORDER BY h LIMIT ' + (n % 2 === 0 ? 2 : 1) + ' OFFSET ' + Math.floor((n - 1) / 2), { h: -0 }, { o: oid });
    median = mid.length > 0 ? Math.round((mid.reduce((a, x) => a + x.h, 0) / mid.length) * 10) / 10 : null;
  }
  return {
    people: r.people,
    contacted: r.contacted,
    emails_sent: sent,
    replies: replies,
    replied_people: r.replied,
    reply_rate: pct(r.replied, r.contacted),
    interested: r.interested,
    positive_rate: pct(r.interested, r.contacted),
    meetings: r.meetings,
    bounced: r.bounced,
    bounce_rate: pct(r.bounced, r.contacted),
    opted_out: r.opted_out,
    opt_out_rate: pct(r.opted_out, r.contacted),
    median_first_reply_hours: median,
  };
}

/** How many people reached each funnel step, from the milestones, in a scope (a WHERE on people): { key: count }. */
function funnelCounts(app, where, bind) {
  const u = L('lib_util');
  const cols = FUNNEL.map((f) => 'COALESCE(SUM(CASE WHEN ' + f.sql + ' THEN 1 ELSE 0 END), 0) AS ' + f.key).join(', ');
  const shape = {};
  for (const f of FUNNEL) shape[f.key] = 0;
  return u.one(app, 'SELECT ' + cols + ' FROM people WHERE ' + where, shape, bind) || shape;
}

/** Passed the screen: kept by it, or asked for research or written to (people from before the screen existed). */
const PAST_QUALIFY = "(qualified_at != '' OR asked_at != '' OR researched_at != '' OR drafted_at != '' OR approved_at != '' OR first_sent_at != '')";

/** The last funnel step a person reached (the steps from the last down). */
const LAST_STEP =
  "CASE WHEN stage = 'meeting' THEN 'meeting' WHEN won_at != '' THEN 'interested' WHEN first_sent_at != '' AND replied_at != '' THEN 'replied'" +
  " WHEN first_sent_at != '' THEN 'contacted' WHEN approved_at != '' THEN 'approved' WHEN researched_at != '' THEN 'researched'" +
  ' WHEN ' + PAST_QUALIFY + " THEN 'qualified' ELSE 'added' END";

/* ----------------------------------------------------------------- flow */

/** The steps of the flow, in order, and their labels. */
const FLOW_STEPS = ['leads', 'qualified', 'contacted', 'replied', 'interested'];
const FLOW_LABELS = { leads: 'Leads', qualified: 'Qualified', contacted: 'Contacted', replied: 'Replied', interested: 'Interested', meeting: 'Meeting', in_progress: 'In progress' };
/** The furthest flow step a person reached (cumulative, as the funnel). */
const FLOW_FURTHEST =
  "CASE WHEN won_at != '' OR stage IN ('interested','meeting') THEN 'interested' WHEN first_sent_at != '' AND replied_at != '' THEN 'replied'" +
  " WHEN first_sent_at != '' THEN 'contacted' WHEN " + PAST_QUALIFY + " THEN 'qualified' ELSE 'leads' END";
/** Where a person's path ends: a meeting, their closed stage, or in progress. */
const SOURCE_LABELS = { found: 'Found by your AI agent', added: 'Added by you', imported: 'Imported', referral: 'Referral' };

/**
 * The Sankey flow of a scope: every person one path, source -> leads ->
 * the steps reached (cumulative) -> where it ends (a meeting after
 * Interested, their closed stage, or In progress). sourceSql picks the
 * source key of a person (a SQL expression on people p); labelOf names it.
 * Answers { nodes: [{ id, label, kind source|stage|outcome|progress, count }],
 * links: [{ source, target, count }] } without zero counts.
 */
function flowOf(app, where, bind, sourceSql, labelOf) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const closed = u.inList(S.CLOSED, 'c');
  const end = "CASE WHEN stage = 'meeting' THEN 'meeting' WHEN stage IN (" + closed.sql + ") THEN stage ELSE 'in_progress' END";
  const rows = u.rows(
    app,
    'SELECT ' + sourceSql + ' AS src, ' + FLOW_FURTHEST + ' AS f, ' + end + ' AS e, COUNT(*) AS n FROM people p WHERE ' + where + ' GROUP BY src, f, e',
    { src: '', f: '', e: '', n: 0 },
    Object.assign({}, bind, closed.bind),
  );
  const outcomeLabel = {};
  for (const x of S.OUTCOMES) outcomeLabel[x.key] = x.label;
  const nodes = {};
  const order = [];
  const node = (id, label, kind) => {
    if (nodes[id] === undefined) {
      nodes[id] = { id: id, label: label, kind: kind, count: 0 };
      order.push(id);
    }
    return nodes[id];
  };
  const links = {};
  const link = (a, b, n) => {
    const k = a + '>' + b;
    if (links[k] === undefined) links[k] = { source: a, target: b, count: 0 };
    links[k].count += n;
  };
  // Sources first (by size), then the steps, then the ends.
  const bySource = {};
  for (const r of rows) bySource[r.src] = (bySource[r.src] || 0) + r.n;
  Object.keys(bySource)
    .sort((a, b) => bySource[b] - bySource[a] || String(labelOf(a)).localeCompare(String(labelOf(b))))
    .forEach((k) => (node('src_' + (k === '' ? 'none' : k), labelOf(k), 'source').count = bySource[k]));
  for (const s of FLOW_STEPS) node(s, FLOW_LABELS[s], 'stage');
  for (const r of rows) {
    const src = 'src_' + (r.src === '' ? 'none' : r.src);
    link(src, 'leads', r.n);
    const last = FLOW_STEPS.indexOf(r.f);
    for (let i = 1; i <= last; i++) link(FLOW_STEPS[i - 1], FLOW_STEPS[i], r.n);
    const endId = r.e;
    node(endId, endId === 'meeting' || endId === 'in_progress' ? FLOW_LABELS[endId] : outcomeLabel[endId] || endId, endId === 'in_progress' ? 'progress' : 'outcome');
    link(r.f, endId, r.n);
  }
  // A node's count: what flows out of a source, what flows into anything else.
  const list = Object.keys(links).map((k) => links[k]).filter((l) => l.count > 0);
  for (const id of order) if (nodes[id].kind !== 'source') nodes[id].count = list.filter((l) => l.target === id).reduce((a, l) => a + l.count, 0);
  const ends = order.filter((id) => nodes[id].kind === 'outcome' || nodes[id].kind === 'progress');
  ends.sort((a, b) => (nodes[a].kind === 'progress') - (nodes[b].kind === 'progress') || nodes[b].count - nodes[a].count);
  const sorted = order.filter((id) => nodes[id].kind === 'source' || nodes[id].kind === 'stage').concat(ends);
  return { nodes: sorted.map((id) => nodes[id]).filter((x) => x.count > 0), links: list };
}

/** Flow sources: the lead source of each person. */
function flowBySource(app, where, bind) {
  return flowOf(app, where, bind, "COALESCE(p.source, '')", (k) => SOURCE_LABELS[k] || 'Added by you');
}

/** Flow sources: each target group (and Ungrouped) of one outreach. */
function flowByGroup(app, oid) {
  const u = L('lib_util');
  const names = {};
  for (const g of u.rows(app, 'SELECT id, name FROM groups WHERE outreach = {:o}', { id: '', name: '' }, { o: oid })) names[g.id] = g.name;
  return flowOf(app, 'p.outreach = {:o}', { o: oid }, 'COALESCE(p."group", \'\')', (k) => (k === '' || names[k] === undefined ? 'Ungrouped' : names[k]));
}

/** Flow sources: each outreach not archived, by name (Home). */
function flowByOutreach(app) {
  const u = L('lib_util');
  const names = {};
  for (const o of u.rows(app, "SELECT id, name FROM outreaches WHERE status != 'archived'", { id: '', name: '' })) names[o.id] = o.name;
  return flowOf(app, "p.outreach IN (SELECT id FROM outreaches WHERE status != 'archived')", {}, 'p.outreach', (k) => names[k] || 'Outreach');
}

/** Home's flows: by lead source and by outreach. */
function homeFlows(app) {
  return { flow: flowBySource(app, "p.outreach IN (SELECT id FROM outreaches WHERE status != 'archived')", {}), flow_outreach: flowByOutreach(app) };
}

/**
 * Where the people who left went: closed people by the last step they
 * reached and their closed stage, in funnel order: [{ after, stage, label,
 * count }] (a person ruled out by the screen left after added; one dropped
 * during research after qualified; no reply after contacted).
 */
function droppedAfter(app, where, bind) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const st = u.inList(S.CLOSED, 'c');
  const label = {};
  for (const x of S.OUTCOMES) label[x.key] = x.label;
  const rows = u.rows(app, 'SELECT stage, ' + LAST_STEP + ' AS after, COUNT(*) AS n FROM people WHERE ' + where + ' AND stage IN (' + st.sql + ') GROUP BY stage, after', { stage: '', after: '', n: 0 }, Object.assign({}, bind, st.bind));
  const order = FUNNEL.map((f) => f.key);
  rows.sort((a, b) => order.indexOf(a.after) - order.indexOf(b.after) || b.n - a.n);
  return rows.map((r) => ({ after: r.after, stage: r.stage, label: label[r.stage] || r.stage, count: r.n }));
}

/**
 * Home's funnel across every outreach not archived, never wider going
 * down: a step counts the people whose furthest step is that step or any
 * later one (a person researched before the screen existed passed Qualify).
 * { funnel: [{ key, label, count }], dropped: [{ after, stage, label, count }] }.
 */
function homeFunnel(app) {
  const u = L('lib_util');
  const where = "outreach IN (SELECT id FROM outreaches WHERE status != 'archived')";
  const furthest = {};
  for (const r of u.rows(app, 'SELECT ' + LAST_STEP + ' AS s, COUNT(*) AS n FROM people WHERE ' + where + ' GROUP BY s', { s: '', n: 0 })) furthest[r.s] = r.n;
  let reached = 0;
  const counts = {};
  for (let i = FUNNEL.length - 1; i >= 0; i--) {
    reached += furthest[FUNNEL[i].key] || 0;
    counts[FUNNEL[i].key] = reached;
  }
  return { funnel: FUNNEL.map((f) => ({ key: f.key, label: f.label, count: counts[f.key] })), dropped: droppedAfter(app, where, {}) };
}

function funnel(app, oid) {
  const r = funnelCounts(app, 'outreach = {:o}', { o: oid });
  let prev = null;
  return FUNNEL.map((f) => {
    const out = { key: f.key, label: f.label, count: r[f.key], rate: prev === null ? null : pct(r[f.key], prev) };
    prev = r[f.key];
    return out;
  });
}

/** Counts per UTC minute of an instant column: [{ m: 'YYYY-MM-DD HH:MM', n }]. */
function perMinute(app, sql, bind) {
  return L('lib_util').rows(app, sql, { m: '', n: 0 }, bind);
}

function minuteMs(m) {
  const t = Date.parse(String(m).replace(' ', 'T') + ':00Z');
  return Number.isFinite(t) ? t : NaN;
}

function daily(app, oid, range) {
  const u = L('lib_util');
  const D = L('lib_eng_days');
  const zone = u.zoneOf(app);
  const today = D.localAt(zone, u.nowMs()).day;
  let first = '';
  if (range === 'all') {
    const o = app.findRecordById('outreaches', oid);
    const start = u.one(app, "SELECT COALESCE(MIN(sent_at), '') AS s FROM emails WHERE outreach = {:o} AND status = 'sent'", { s: '' }, { o: oid });
    const ms = Math.min(u.msOf(o.getString('created')) || Infinity, start !== null && start.s !== '' ? u.msOf(start.s) : Infinity);
    first = Number.isFinite(ms) ? D.localAt(zone, ms).day : today;
    if (D.dayNum(today) - D.dayNum(first) >= ALL_MAX_DAYS) first = D.addDays(today, -(ALL_MAX_DAYS - 1));
  } else first = D.addDays(today, -(Number(range) - 1));
  const span = D.dayNum(today) - D.dayNum(first) + 1;
  const days = [];
  const idx = {};
  for (let i = 0; i < span; i++) {
    const d = D.addDays(first, i);
    idx[d] = i;
    days.push({ day: d, sent: 0, replies: 0, contacted: 0, replied: 0, cumulative_reply_rate: 0 });
  }
  const from = u.dbTime(u.dayStartMs(app, first));
  const fold = (rows, field) => {
    for (const r of rows) {
      const ms = minuteMs(r.m);
      if (!Number.isFinite(ms)) continue;
      const i = idx[D.localAt(zone, ms).day];
      if (i !== undefined) days[i][field] += r.n;
    }
  };
  const bind = { o: oid, f: from };
  fold(perMinute(app, "SELECT substr(sent_at, 1, 16) AS m, COUNT(*) AS n FROM emails WHERE outreach = {:o} AND status = 'sent' AND sent_at >= {:f} GROUP BY m", bind), 'sent');
  fold(perMinute(app, "SELECT substr(received_at, 1, 16) AS m, COUNT(*) AS n FROM replies WHERE outreach = {:o} AND kind = 'human' AND received_at >= {:f} GROUP BY m", bind), 'replies');
  fold(perMinute(app, "SELECT substr(first_sent_at, 1, 16) AS m, COUNT(*) AS n FROM people WHERE outreach = {:o} AND first_sent_at >= {:f} GROUP BY m", bind), 'contacted');
  fold(perMinute(app, "SELECT substr(replied_at, 1, 16) AS m, COUNT(*) AS n FROM people WHERE outreach = {:o} AND first_sent_at != '' AND replied_at >= {:f} GROUP BY m", bind), 'replied');
  // Cumulative: everyone contacted (and replied) before the range, then day by day.
  let contacted = u.count(app, "SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND first_sent_at != '' AND first_sent_at < {:f}", bind);
  let replied = u.count(app, "SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND first_sent_at != '' AND replied_at != '' AND replied_at < {:f}", bind);
  for (const d of days) {
    contacted += d.contacted;
    replied += d.replied;
    d.cumulative_reply_rate = pct(replied, contacted);
    delete d.contacted;
    delete d.replied;
  }
  return days;
}

function byStep(app, oid) {
  const u = L('lib_util');
  const rows = u.rows(
    app,
    'WITH ' + FIRST_REPLY + ', ' + ATTRIBUTED +
      " SELECT e.step AS step, COUNT(*) AS sent, COALESCE(SUM(CASE WHEN att.step = e.step THEN 1 ELSE 0 END), 0) AS replied" +
      " FROM emails e LEFT JOIN att ON att.person = e.person WHERE e.outreach = {:o} AND e.kind = 'step' AND e.status = 'sent' GROUP BY e.step ORDER BY e.step",
    { step: 0, sent: 0, replied: 0 },
    { o: oid },
  );
  return rows.map((r) => ({ step: r.step, label: r.step === 0 ? 'First email' : 'Follow-up ' + r.step, sent: r.sent, replied: r.replied, rate: pct(r.replied, r.sent) }));
}

function byGroup(app, oid) {
  const u = L('lib_util');
  const figs = L('lib_groups').figures(app, oid);
  const groups = u.findMany(app, 'groups', "outreach = {:o} && status != 'suggested'", 'order,created', 0, { o: oid });
  const out = groups.map((g) => {
    const f = figs[g.id] || { people: 0, contacted: 0, replied: 0, interested: 0, meetings: 0, reply_rate: 0 };
    return { group: g.id, name: g.getString('name'), color: g.getString('color'), status: g.getString('status'), people: f.people, contacted: f.contacted, replied: f.replied, interested: f.interested, meetings: f.meetings, rate: f.reply_rate };
  });
  const ug = figs[''];
  if (ug !== undefined && ug.people > 0) out.push({ group: '', name: 'Ungrouped', color: '', status: '', people: ug.people, contacted: ug.contacted, replied: ug.replied, interested: ug.interested, meetings: ug.meetings, rate: ug.reply_rate });
  return out;
}

function byLabel(app, oid) {
  const u = L('lib_util');
  const order = L('lib_replies').LABELS.concat(['']);
  const rows = u.rows(app, "SELECT label, COUNT(*) AS n FROM replies WHERE outreach = {:o} AND kind = 'human' GROUP BY label", { label: '', n: 0 }, { o: oid });
  rows.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
  return rows.map((r) => ({ label: r.label === '' ? 'unlabelled' : r.label, count: r.n }));
}

/** Reply rate by weekday (0 Monday .. 6 Sunday) and hour of the send, in the user's zone: only cells with sends. */
function heatmap(app, oid) {
  const u = L('lib_util');
  const D = L('lib_eng_days');
  const zone = u.zoneOf(app);
  const rows = u.rows(
    app,
    'WITH ' + FIRST_REPLY + ', ' + ATTRIBUTED +
      ' SELECT substr(e.sent_at, 1, 16) AS m, COUNT(*) AS sent, COALESCE(SUM(CASE WHEN att.step = e.step THEN 1 ELSE 0 END), 0) AS replied' +
      " FROM emails e LEFT JOIN att ON att.person = e.person WHERE e.outreach = {:o} AND e.kind = 'step' AND e.status = 'sent' GROUP BY m",
    { m: '', sent: 0, replied: 0 },
    { o: oid },
  );
  const cells = {};
  for (const r of rows) {
    const ms = minuteMs(r.m);
    if (!Number.isFinite(ms)) continue;
    const at = D.localAt(zone, ms);
    const wd = (at.weekday + 6) % 7;
    const hour = Math.floor(at.minutes / 60);
    const k = wd + ':' + hour;
    if (cells[k] === undefined) cells[k] = { weekday: wd, hour: hour, sent: 0, replied: 0, rate: 0 };
    cells[k].sent += r.sent;
    cells[k].replied += r.replied;
  }
  const list = Object.keys(cells).map((k) => {
    const c = cells[k];
    c.rate = pct(c.replied, c.sent);
    return c;
  });
  list.sort((a, b) => a.weekday - b.weekday || a.hour - b.hour);
  return { cells: list, max_rate: list.reduce((a, c) => Math.max(a, c.rate), 0), weekdays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] };
}

function outcomes(app, oid) {
  const u = L('lib_util');
  const counts = {};
  for (const r of u.rows(app, 'SELECT stage, COUNT(*) AS n FROM people WHERE outreach = {:o} GROUP BY stage', { stage: '', n: 0 }, { o: oid })) counts[r.stage] = r.n;
  return OUTCOME_KEYS.map((k) => ({ key: k, label: OUTCOME_LABELS[k], count: counts[k] || 0 }));
}

/** The one action that moves an outreach on while it has sent nothing (the empty state). */
function nextAction(app, o) {
  const u = L('lib_util');
  const counts = {};
  for (const r of u.rows(app, 'SELECT stage, COUNT(*) AS n FROM people WHERE outreach = {:o} GROUP BY stage', { stage: '', n: 0 }, { o: o.id })) counts[r.stage] = r.n;
  const total = Object.keys(counts).reduce((a, k) => a + counts[k], 0);
  if (total === 0) return { kind: 'add', count: 0 };
  if (o.getString('status') === 'draft') return { kind: 'start', count: total };
  if ((counts.review || 0) > 0) return { kind: 'review', count: counts.review };
  const prep = (counts.queued || 0) + (counts.researching || 0) + (counts.drafting || 0);
  if (prep > 0) return { kind: 'research', count: prep };
  if ((counts.scheduled || 0) > 0) return { kind: 'scheduled', count: counts.scheduled };
  return null;
}

/** results.get: every figure and series of the Results tab (range: the daily chart's days). */
function get(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const range = u.oneOf(p, 'range', RANGES, '30');
  const f = figures(app, o.id);
  return {
    outreach: o.id,
    range: range,
    timezone: u.zoneOf(app),
    empty: f.emails_sent === 0,
    next_action: f.emails_sent === 0 ? nextAction(app, o) : null,
    figures: f,
    funnel: funnel(app, o.id),
    daily: daily(app, o.id, range),
    by_step: byStep(app, o.id),
    by_group: byGroup(app, o.id),
    by_label: byLabel(app, o.id),
    heatmap: heatmap(app, o.id),
    outcomes: outcomes(app, o.id),
    screen: L('lib_qualify').figures(app, o.id),
    flow: flowBySource(app, 'p.outreach = {:o}', { o: o.id }),
    flow_group: flowByGroup(app, o.id),
    results_ready: L('lib_plans').readiness(app, o),
  };
}

/* --------------------------------------------------------------- export */

/** One CSV cell: quoted when needed; a cell a spreadsheet would run as a formula starts with a quote mark. */
function cell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (s !== '' && '=+-@\t\r'.indexOf(s.charAt(0)) >= 0) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function csvOf(header, rows) {
  return '\uFEFF' + [header].concat(rows).map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

function peopleCsv(app, oid) {
  const u = L('lib_util');
  const rows = u.rows(
    app,
    'SELECT p.name AS name, p.email AS email, p.company AS company, p.role AS role, COALESCE(g.name, \'\') AS grp, p.stage AS stage,' +
      " COALESCE(json_extract(CASE WHEN json_valid(p.qualify) THEN p.qualify END, '$.score'), '') AS score," +
      " COALESCE(json_extract(CASE WHEN json_valid(p.qualify) THEN p.qualify END, '$.band'), '') AS band," +
      " COALESCE(json_extract(CASE WHEN json_valid(p.qualify) THEN p.qualify END, '$.verdict'), '') AS verdict," +
      " (SELECT COUNT(*) FROM emails e WHERE e.person = p.id AND e.status = 'sent') AS sent," +
      " p.first_sent_at AS first_sent_at, p.replied_at AS replied_at," +
      " COALESCE((SELECT r.label FROM replies r WHERE r.person = p.id AND r.kind = 'human' ORDER BY r.received_at DESC LIMIT 1), '') AS label," +
      ' p.source AS source, p.created AS created' +
      ' FROM people p LEFT JOIN groups g ON g.id = p."group" WHERE p.outreach = {:o} ORDER BY p.created, p.id',
    { name: '', email: '', company: '', role: '', grp: '', stage: '', score: '', band: '', verdict: '', sent: 0, first_sent_at: '', replied_at: '', label: '', source: '', created: '' },
    { o: oid },
  );
  return {
    header: ['Name', 'Email', 'Company', 'Role', 'Group', 'Stage', 'Score', 'Band', 'Screen', 'Emails sent', 'Replied', 'Reply label', 'First email at', 'Replied at', 'Source', 'Added at'],
    rows: rows.map((r) => [r.name, r.email, r.company, r.role, r.grp, r.stage, r.score, r.band, r.verdict === '' ? 'not checked' : r.verdict, r.sent, r.replied_at !== '' ? 'yes' : 'no', r.label, u.iso(r.first_sent_at), u.iso(r.replied_at), r.source, u.iso(r.created)]),
  };
}

function emailsCsv(app, oid) {
  const u = L('lib_util');
  const rows = u.rows(
    app,
    'WITH ' + FIRST_REPLY + ', ' + ATTRIBUTED +
      ' SELECT p.name AS name, p.email AS email, COALESCE(g.name, \'\') AS grp, e.kind AS kind, e.step AS step,' +
      " CASE WHEN e.kind = 'step' AND e.step = 0 THEN e.subject ELSE COALESCE((SELECT 'Re: ' || f.subject FROM emails f WHERE f.person = e.person AND f.kind = 'step' AND f.step = 0 AND f.status != 'cancelled' LIMIT 1), '') END AS subject," +
      " e.status AS status, e.sent_at AS sent_at, CASE WHEN e.kind = 'step' AND att.step = e.step THEN 'yes' ELSE 'no' END AS got_reply, e.error AS error, e.written_by AS written_by, e.edited AS edited" +
      ' FROM emails e JOIN people p ON p.id = e.person LEFT JOIN groups g ON g.id = p."group" LEFT JOIN att ON att.person = e.person' +
      " WHERE e.outreach = {:o} AND e.status != 'cancelled' ORDER BY p.created, p.id, CASE e.kind WHEN 'step' THEN 0 ELSE 1 END, e.step, e.created",
    { name: '', email: '', grp: '', kind: '', step: 0, subject: '', status: '', sent_at: '', got_reply: '', error: '', written_by: '', edited: false },
    { o: oid },
  );
  return {
    header: ['Name', 'Email', 'Group', 'Kind', 'Step', 'Subject', 'Status', 'Sent at', 'Got the reply', 'Error', 'Written by', 'Edited'],
    rows: rows.map((r) => [r.name, r.email, r.grp, r.kind === 'step' ? (r.step === 0 ? 'first email' : 'follow-up ' + r.step) : 'answer', r.step, r.subject, r.status, u.iso(r.sent_at), r.got_reply, r.error, r.written_by, r.edited ? 'yes' : 'no']),
  };
}

function slug(name) {
  const s = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return s !== '' ? s : 'outreach';
}

/**
 * results.export: the outreach's people (with group, stage, emails sent,
 * replied, label) or its emails as a CSV file in the app's exports folder.
 * Answers the path, the file name, the rows and the CSV text (the screens
 * download it from the text).
 */
function exportCsv(ctx, p) {
  const u = L('lib_util');
  const D = L('lib_eng_days');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const kind = u.oneOf(p, 'kind', ['people', 'emails'], '');
  if (kind === '') throw u.fail(400, 'kind is people or emails.', 'missing_param', { param: 'kind' });
  const t = kind === 'people' ? peopleCsv(app, o.id) : emailsCsv(app, o.id);
  const csv = csvOf(t.header, t.rows);
  const at = D.localAt(u.zoneOf(app), u.nowMs());
  const filename = slug(o.getString('name')) + '_' + kind + '_' + at.day.replace(/[^0-9]/g, '') + '_' + at.time.replace(':', '') + '.csv';
  // The exports folder in the app's data folder (the newest 20 kept), downloaded through GET /api/exports/<filename>.
  const saved = L('lib_pipeline').save(app, filename, csv);
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Exported ' + t.rows.length + ' ' + kind + ' of ' + o.getString('name') + ' to ' + filename });
  return { outreach: o.id, kind: kind, path: saved.path, filename: filename, url: saved.url, rows: t.rows.length, csv: csv };
}

module.exports = { PAST_QUALIFY: PAST_QUALIFY, FLOW_STEPS: FLOW_STEPS, flowOf: flowOf, homeFlows: homeFlows, flowBySource: flowBySource, flowByGroup: flowByGroup, FUNNEL: FUNNEL, homeFunnel: homeFunnel, droppedAfter: droppedAfter, funnelCounts: funnelCounts, RANGES: RANGES, get: get, exportCsv: exportCsv, figures: figures, funnel: funnel, daily: daily, byStep: byStep, byGroup: byGroup, byLabel: byLabel, heatmap: heatmap, outcomes: outcomes, cell: cell };
