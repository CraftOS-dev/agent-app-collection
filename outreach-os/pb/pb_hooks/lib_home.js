/// <reference path="../pb_data/types.d.ts" />
/**
 * The Home payload (SPEC 9 app.home; outreach.get has the same blocks scoped
 * to one outreach): totals, the flow (columns, bands, outcomes, moves of
 * the last 24 hours), the status of every step, the outreaches, 14 days of
 * sends and replies, the feed, your AI agent's open asks, mail and settings.
 *
 * Every SUM/MIN/MAX is wrapped in COALESCE (an empty database answers zeros).
 */

const DAY_MS = 86400000;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** WHERE fragment and bind for a scope (people p, or a table with an outreach column). */
function scopeOf(oid, alias) {
  const col = alias ? alias + '.outreach' : 'outreach';
  if (oid) return { sql: col + ' = {:o}', bind: { o: oid } };
  return { sql: col + " IN (SELECT id FROM outreaches WHERE status != 'archived')", bind: {} };
}

function n(app, sql, bind) {
  return L('lib_util').count(app, sql, bind);
}

/** Counts of people per stage in scope: { stage: n }. */
function stageCounts(app, sc) {
  const out = {};
  for (const r of L('lib_util').rows(app, 'SELECT stage, COUNT(*) AS n FROM people WHERE ' + sc.sql + ' GROUP BY stage', { stage: '', n: 0 }, sc.bind)) out[r.stage] = r.n;
  return out;
}

function columnsAndFlows(app, sc, counts, oid) {
  const S = L('lib_stage');
  const total = Object.keys(counts).reduce((a, k) => a + counts[k], 0);
  const showReview = S.reviewShown(app, oid || '');
  const cols = S.COLUMNS.filter((c) => c.key !== 'review' || showReview);
  const reached = (m) => (m === '' ? total : n(app, 'SELECT COUNT(*) AS n FROM people WHERE ' + sc.sql + ' AND ' + m + " != ''", sc.bind));
  // Sent counts only people whose first email went out (contacted); approved people waiting for their slot are `waiting`.
  const columns = cols.map((c) => {
    if (c.key === 'sent') return { key: 'sent', label: c.label, now: counts.contacted || 0, waiting: counts.scheduled || 0, reached: reached(c.milestone) };
    return { key: c.key, label: c.label, now: c.stages.reduce((a, s) => a + (counts[s] || 0), 0), reached: reached(c.milestone) };
  });
  const flows = [];
  for (let i = 0; i + 1 < cols.length; i++) {
    const a = cols[i].milestone;
    const b = cols[i + 1].milestone;
    const cond = [a, b].filter((m) => m !== '').map((m) => m + " != ''");
    flows.push({ from: cols[i].key, to: cols[i + 1].key, count: cond.length === 0 ? total : n(app, 'SELECT COUNT(*) AS n FROM people WHERE ' + sc.sql + ' AND ' + cond.join(' AND '), sc.bind) });
  }
  // People who replied without a follow-up jumped over the Follow-up column.
  const skips = [{ from: 'sent', to: 'replied', count: n(app, 'SELECT COUNT(*) AS n FROM people WHERE ' + sc.sql + " AND first_sent_at != '' AND replied_at != '' AND followup_sent_at = ''", sc.bind) }].filter((x) => x.count > 0);
  const outcomes = S.OUTCOMES.map((o) => {
    const from = L('lib_util').rows(app, 'SELECT closed_from AS c, COUNT(*) AS n FROM people WHERE ' + sc.sql + ' AND stage = {:st} GROUP BY closed_from', { c: '', n: 0 }, Object.assign({ st: o.key }, sc.bind));
    return { key: o.key, label: o.label, count: counts[o.key] || 0, from: from.filter((x) => x.c !== '').map((x) => ({ column: x.c, count: x.n })) };
  });
  return { columns: columns, flows: flows, skips: skips, outcomes: outcomes, total: total };
}

function moved24h(app, oid) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const since = u.dbTime(u.nowMs() - DAY_MS);
  const sc = oid ? ' AND outreach = {:o}' : '';
  // A batch row counts the people it moved (moved); others count one.
  const rows = u.rows(app, "SELECT from_stage AS f, to_stage AS t, COALESCE(SUM(CASE WHEN moved > 0 THEN moved ELSE 1 END), 0) AS n FROM activity WHERE at >= {:s} AND from_stage != '' AND to_stage != '' AND from_stage != to_stage" + sc + ' GROUP BY from_stage, to_stage', { f: '', t: '', n: 0 }, { s: since, o: oid || '' });
  const shown = S.reviewShown(app, oid || '');
  const agg = {};
  for (const r of rows) {
    const f = S.flowColumnOf(r.f, shown);
    const t = S.flowColumnOf(r.t, shown);
    if (f === '' || t === '' || f === t) continue;
    const k = f + '>' + t;
    agg[k] = (agg[k] || 0) + r.n;
  }
  return Object.keys(agg).map((k) => ({ from: k.split('>')[0], to: k.split('>')[1], count: agg[k] }));
}

/** Follow-ups by their real slot: { waiting (people contacted with a follow-up still to go), next_due_at, due_today, due_tomorrow }. */
function followups(app, oid, slot, today) {
  const u = L('lib_util');
  const D = L('lib_eng_days');
  const eSc = scopeOf(oid, 'e');
  const waiting = n(app, "SELECT COUNT(DISTINCT e.person) AS n FROM emails e JOIN people p ON p.id = e.person WHERE e.kind = 'step' AND e.step > 0 AND e.status IN ('waiting','scheduled') AND p.stage IN ('contacted','following_up') AND " + eSc.sql, eSc.bind);
  const tomorrow = D.addDays(today, 1);
  let next = null;
  let dueToday = 0;
  let dueTomorrow = 0;
  const rows = u.rows(app, "SELECT e.due_at AS d, e.outreach AS o FROM emails e JOIN outreaches o ON o.id = e.outreach WHERE e.kind = 'step' AND e.step > 0 AND e.status = 'scheduled' AND o.status = 'running' AND " + eSc.sql + ' ORDER BY e.due_at LIMIT 2000', { d: '', o: '' }, eSc.bind);
  for (const r of rows) {
    const t = slot(u.msOf(r.d), r.o);
    if (t === null) continue;
    if (next === null || t < next) next = t;
    const day = u.dayOf(app, t);
    if (day === today) dueToday++;
    else if (day === tomorrow) dueTomorrow++;
  }
  return { waiting: waiting, next_due_at: next === null ? null : new Date(next).toISOString(), due_today: dueToday, due_tomorrow: dueTomorrow };
}

/**
 * The status of every step. Every time is the real slot the sender will
 * use (send days and hours in the user's zone, the daily limit, the gap),
 * never a raw due time; null when nothing is queued or nothing can be sent
 * (no time zone, Gmail not connected: `hold` says which).
 */
function steps(app, sc, counts, oid) {
  const u = L('lib_util');
  const D = L('lib_eng_days');
  const set = L('lib_settings').forOutreach(app, oid || null);
  const now = u.nowMs();
  const zone = u.zoneOf(app);
  const today = D.localAt(zone, now).day;
  const t0 = u.dayStartMs(app, today);
  const eSc = scopeOf(oid, 'e');
  const runningIn = (st) => n(app, "SELECT COUNT(*) AS n FROM people p JOIN outreaches o ON o.id = p.outreach WHERE p.stage = '" + st + "' AND o.status = 'running'" + (oid ? ' AND p.outreach = {:o}' : ''), { o: oid || '' });
  const verdict = "COALESCE(json_extract(CASE WHEN json_valid(qualify) THEN qualify END, '$.verdict'), '')";
  const answers = n(app, "SELECT COUNT(*) AS n FROM emails e WHERE e.kind = 'answer' AND e.status = 'draft' AND " + eSc.sql, eSc.bind);
  const g = L('lib_send').gate(app, now, oid || null);
  const slot = L('lib_send').slotter(app);
  const sentToday = n(app, "SELECT COUNT(*) AS n FROM emails e WHERE e.status = 'sent' AND e.sent_at >= {:t} AND " + eSc.sql, Object.assign({ t: u.dbTime(t0) }, eSc.bind));
  const queued = n(app, "SELECT COUNT(*) AS n FROM emails e WHERE e.status = 'scheduled' AND " + eSc.sql, eSc.bind);
  // The next send: the earliest real slot of the scheduled emails (each outreach has its own hours and share).
  let nextSlot = null;
  for (const r of u.rows(app, "SELECT COALESCE(MIN(e.due_at), '') AS d, e.outreach AS o FROM emails e JOIN outreaches o ON o.id = e.outreach JOIN people p ON p.id = e.person WHERE e.status = 'scheduled' AND e.due_at != '' AND ((e.kind = 'answer' AND o.status IN ('running','done')) OR (e.kind = 'step' AND o.status = 'running')) AND " + eSc.sql + ' GROUP BY e.outreach', { d: '', o: '' }, eSc.bind)) {
    const t = slot(u.msOf(r.d), r.o);
    if (t !== null && (nextSlot === null || t < nextSlot)) nextSlot = t;
  }
  const rSc = scopeOf(oid, 'r');
  return {
    added: { queued: counts.queued || 0 },
    // The screen: being checked, waiting for it in running outreaches, kept and ruled out so far, and people never checked (Check fit).
    qualify: {
      working: counts.qualifying || 0,
      queued: runningIn('queued'),
      kept: n(app, 'SELECT COUNT(*) AS n FROM people WHERE ' + verdict + " = 'keep' AND " + sc.sql, sc.bind),
      dropped: counts.not_a_fit || 0,
      not_checked: n(app, 'SELECT COUNT(*) AS n FROM people WHERE ' + verdict + " = '' AND first_sent_at = '' AND stage IN ('qualified','researching','drafting','review','scheduled') AND " + sc.sql, sc.bind),
    },
    research: { working: counts.researching || 0, queued: runningIn('qualified') },
    draft: { working: counts.drafting || 0 },
    review: { people: counts.review || 0, answers: answers },
    sent: { today: sentToday, limit: oid && set.daily_share !== null ? set.daily_share : set.daily_limit, queued: queued, next_at: nextSlot === null ? null : new Date(nextSlot).toISOString(), window_open: g.window_open, hold: g.hold },
    followup: followups(app, oid, slot, today),
    replied: {
      needs_you: n(app, "SELECT COUNT(*) AS n FROM replies r WHERE r.kind = 'human' AND r.needs_you = TRUE AND r.handled = FALSE AND " + rSc.sql, rSc.bind),
      new_today: n(app, "SELECT COUNT(*) AS n FROM replies r WHERE r.kind = 'human' AND r.received_at >= {:t} AND " + rSc.sql, Object.assign({ t: u.dbTime(t0) }, rSc.bind)),
      reading: L('lib_agent').pendingIds(app, 'handle_replies').length,
    },
    interested: {
      now: counts.interested || 0,
      week: n(app, "SELECT COUNT(*) AS n FROM people WHERE won_at >= {:w} AND " + sc.sql, Object.assign({ w: u.dbTime(now - 7 * DAY_MS) }, sc.bind)),
      meetings: counts.meeting || 0,
    },
  };
}

/** One row per outreach (Home's list, outreach.list). status '' = every outreach but archived ones. */
function outreachRows(app, status, onlyId) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const where = onlyId ? 'id = {:id}' : status !== '' ? 'status = {:s}' : "status != 'archived'";
  const list = u.findMany(app, 'outreaches', where, '-created', 0, { s: status, id: onlyId || '' });
  return list.map((o) => {
    const counts = {};
    for (const r of u.rows(app, 'SELECT stage, COUNT(*) AS n FROM people WHERE outreach = {:o} GROUP BY stage', { stage: '', n: 0 }, { o: o.id })) counts[r.stage] = r.n;
    const by = {};
    let closed = 0;
    let people = 0;
    // As the flow: only a sent email puts a person in Sent; approved people waiting for their slot stand before it (and are counted in `scheduled`).
    const shown = S.reviewShown(app, onlyId || '');
    for (const c of S.COLUMNS) by[c.key] = 0;
    for (const k of Object.keys(counts)) {
      const col = S.flowColumnOf(k, shown);
      if (by[col] !== undefined) by[col] += counts[k];
    }
    for (const k of Object.keys(counts)) {
      people += counts[k];
      if (S.isClosed(k)) closed += counts[k];
    }
    const view = L('lib_outreach').out(app, o);
    const f = figuresOf(app, o.id, people);
    const next = L('lib_autopilot').nextSend(app, o.id);
    return {
      id: o.id,
      name: o.getString('name'),
      status: o.getString('status'),
      people: people,
      by_column: by,
      closed: closed,
      scheduled: counts.scheduled || 0,
      sent: n(app, "SELECT COUNT(*) AS n FROM emails WHERE outreach = {:o} AND status = 'sent'", { o: o.id }),
      replied: n(app, "SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND replied_at != ''", { o: o.id }),
      interested: n(app, "SELECT COUNT(*) AS n FROM people WHERE outreach = {:o} AND won_at != ''", { o: o.id }),
      created: u.iso(o.getString('created')),
      started_at: u.iso(o.getString('started_at')),
      not_picked_up: view.not_picked_up,
      agent: view.agent,
      autopilot: view.autopilot,
      figures: f,
      next_send_at: next === null ? '' : new Date(next).toISOString(),
      spark: daily(app, o.id),
    };
  });
}

/** An outreach's figures (the overview row): leads, kept, contacted, replied, interested, meetings, reply rate (%, one decimal). */
function figuresOf(app, oid, leads) {
  const R = L('lib_results');
  const r =
    L('lib_util').one(
      app,
      'SELECT' +
        ' COALESCE(SUM(CASE WHEN ' + R.PAST_QUALIFY + " AND stage NOT IN ('not_a_fit','skipped') THEN 1 ELSE 0 END), 0) AS kept," +
        " COALESCE(SUM(CASE WHEN first_sent_at != '' THEN 1 ELSE 0 END), 0) AS contacted," +
        " COALESCE(SUM(CASE WHEN first_sent_at != '' AND replied_at != '' THEN 1 ELSE 0 END), 0) AS replied," +
        " COALESCE(SUM(CASE WHEN won_at != '' THEN 1 ELSE 0 END), 0) AS interested," +
        " COALESCE(SUM(CASE WHEN stage = 'meeting' THEN 1 ELSE 0 END), 0) AS meetings" +
        ' FROM people WHERE outreach = {:o}',
      { kept: 0, contacted: 0, replied: 0, interested: 0, meetings: 0 },
      { o: oid },
    ) || { kept: 0, contacted: 0, replied: 0, interested: 0, meetings: 0 };
  return { leads: leads, kept: r.kept, contacted: r.contacted, replied: r.replied, interested: r.interested, meetings: r.meetings, reply_rate: r.contacted > 0 ? Math.round((r.replied * 1000) / r.contacted) / 10 : 0 };
}

/** The overview strip (outreach.list): outreaches running of all (not archived), and the figures of all of them. */
function overview(app) {
  const u = L('lib_util');
  const R = L('lib_results');
  const live = " AND outreach IN (SELECT id FROM outreaches WHERE status != 'archived')";
  const oc = outreachCounts(app);
  const r =
    u.one(
      app,
      'SELECT COUNT(*) AS leads,' +
        ' COALESCE(SUM(CASE WHEN ' + R.PAST_QUALIFY + " AND stage NOT IN ('not_a_fit','skipped') THEN 1 ELSE 0 END), 0) AS kept," +
        " COALESCE(SUM(CASE WHEN first_sent_at != '' THEN 1 ELSE 0 END), 0) AS contacted," +
        " COALESCE(SUM(CASE WHEN first_sent_at != '' AND replied_at != '' THEN 1 ELSE 0 END), 0) AS replied," +
        " COALESCE(SUM(CASE WHEN won_at != '' THEN 1 ELSE 0 END), 0) AS interested," +
        " COALESCE(SUM(CASE WHEN stage = 'meeting' THEN 1 ELSE 0 END), 0) AS meetings" +
        ' FROM people WHERE 1 = 1' + live,
      { leads: 0, kept: 0, contacted: 0, replied: 0, interested: 0, meetings: 0 },
      {},
    ) || { leads: 0, kept: 0, contacted: 0, replied: 0, interested: 0, meetings: 0 };
  return { running: oc.running, total: oc.total, leads: r.leads, kept: r.kept, contacted: r.contacted, replied: r.replied, reply_rate: r.contacted > 0 ? Math.round((r.replied * 1000) / r.contacted) / 10 : 0, interested: r.interested, meetings: r.meetings };
}

/** 14 days of sends and replies in the user's zone, oldest first. */
function daily(app, oid) {
  const u = L('lib_util');
  const D = L('lib_eng_days');
  const zone = u.zoneOf(app);
  const now = u.nowMs();
  const today = D.localAt(zone, now).day;
  const first = D.addDays(today, -13);
  const from = u.dayStartMs(app, first);
  const days = [];
  const idx = {};
  for (let i = 0; i < 14; i++) {
    const d = D.addDays(first, i);
    idx[d] = days.length;
    days.push({ day: d, sent: 0, replies: 0 });
  }
  const eSc = oid ? ' AND outreach = {:o}' : " AND outreach IN (SELECT id FROM outreaches WHERE status != 'archived')";
  for (const r of u.rows(app, "SELECT sent_at AS t FROM emails WHERE status = 'sent' AND sent_at >= {:f}" + eSc, { t: '' }, { f: u.dbTime(from), o: oid || '' })) {
    const ms = u.msOf(r.t);
    if (!Number.isFinite(ms)) continue;
    const i = idx[D.localAt(zone, ms).day];
    if (i !== undefined) days[i].sent++;
  }
  for (const r of u.rows(app, "SELECT received_at AS t FROM replies WHERE kind = 'human' AND received_at >= {:f}" + eSc, { t: '' }, { f: u.dbTime(from), o: oid || '' })) {
    const ms = u.msOf(r.t);
    if (!Number.isFinite(ms)) continue;
    const i = idx[D.localAt(zone, ms).day];
    if (i !== undefined) days[i].replies++;
  }
  return days;
}

const TRACK_STAGES = ['queued', 'qualifying', 'qualified', 'researching', 'drafting', 'review', 'contacted', 'following_up', 'replied', 'interested', 'meeting'];
const TRACK_MAX = 80;

/**
 * The people on the track (REDESIGN R5): up to 80 in the active columns,
 * most recent move first, each { id, name, company, column, stage, stage_at,
 * working } (working: your AI agent's ask for them is pending); the
 * scheduled ones as { count, next_at } (their first email's real slot).
 */
function track(app, oid) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const A = L('lib_agent');
  const sc = scopeOf(oid, '');
  const st = u.inList(TRACK_STAGES, 't');
  const ids = u.rows(app, 'SELECT id FROM people WHERE ' + sc.sql + ' AND stage IN (' + st.sql + ') ORDER BY stage_at DESC, id LIMIT ' + TRACK_MAX, { id: '' }, Object.assign({}, sc.bind, st.bind));
  const people = ids.map((r) => {
    const p = app.findRecordById('people', r.id);
    return {
      id: p.id,
      name: p.getString('name') || p.getString('email'),
      company: p.getString('company'),
      column: S.columnOf(p.getString('stage')),
      stage: p.getString('stage'),
      stage_at: u.iso(p.getString('stage_at')),
      working: A.inFlight(app, p),
    };
  });
  const count = n(app, "SELECT COUNT(*) AS n FROM people WHERE stage = 'scheduled' AND " + sc.sql, sc.bind);
  const slotOf = L('lib_send').slotter(app);
  let slot = null;
  for (const r of u.rows(app, "SELECT COALESCE(MIN(e.due_at), '') AS d, e.outreach AS o FROM emails e JOIN people p ON p.id = e.person JOIN outreaches o ON o.id = e.outreach WHERE e.kind = 'step' AND e.step = 0 AND e.status = 'scheduled' AND e.due_at != '' AND p.stage = 'scheduled' AND o.status = 'running' AND " + scopeOf(oid, 'p').sql + ' GROUP BY e.outreach', { d: '', o: '' }, sc.bind)) {
    const t = slotOf(u.msOf(r.d), r.o);
    if (t !== null && (slot === null || t < slot)) slot = t;
  }
  return { people: people, scheduled_people: { count: count, next_at: slot === null ? null : new Date(slot).toISOString() } };
}

/**
 * Today on one axis (REDESIGN R5): the day, the send window (null when
 * today is not a send day or no time zone is set), the emails sent today,
 * the sends still planned today at their real slots, and today's replies.
 */
function todayBlock(app) {
  const u = L('lib_util');
  const D = L('lib_eng_days');
  const now = u.nowMs();
  const zone = u.zoneOf(app);
  const day = D.localAt(zone, now).day;
  const w = L('lib_settings').sendWindow(app);
  let win = null;
  if (w !== null && D.windowAt(w, D.utcOf(w.zone, day, w.start)).open) win = { start_at: new Date(D.utcOf(w.zone, day, w.start)).toISOString(), end_at: new Date(D.utcOf(w.zone, day, w.end)).toISOString() };
  const t0 = u.dayStartMs(app, day);
  const names = {};
  const nameOf = (pid) => {
    if (names[pid] === undefined) {
      const p = u.byId(app, 'people', pid);
      names[pid] = p === null ? '' : p.getString('name') || p.getString('email');
    }
    return names[pid];
  };
  const live = " AND outreach IN (SELECT id FROM outreaches WHERE status != 'archived')";
  const sent = u.rows(app, "SELECT sent_at AS at, person FROM emails WHERE status = 'sent' AND sent_at >= {:t}" + live + ' ORDER BY sent_at', { at: '', person: '' }, { t: u.dbTime(t0) }).map((r) => ({ at: u.iso(r.at), person: r.person, name: nameOf(r.person) }));
  const scheduled = L('lib_send')
    .todayPlan(app)
    .map((x) => ({ at: new Date(x.at).toISOString(), person: x.person, name: nameOf(x.person) }));
  const replies = u.rows(app, "SELECT received_at AS at, person, label FROM replies WHERE kind = 'human' AND received_at >= {:t}" + live + ' ORDER BY received_at', { at: '', person: '', label: '' }, { t: u.dbTime(t0) }).map((r) => ({ at: u.iso(r.at), person: r.person, name: nameOf(r.person), label: r.label }));
  return { day: day, window: win, sent: sent, scheduled: scheduled, replies: replies };
}

/** The whole payload, for every outreach or one (oid). */
function build(app, oid) {
  const u = L('lib_util');
  const set = L('lib_settings').forOutreach(app, oid || null);
  const sc = scopeOf(oid, '');
  const counts = stageCounts(app, sc);
  const flow = columnsAndFlows(app, sc, counts, oid);
  const eSc = scopeOf(oid, '');
  const contacted = n(app, "SELECT COUNT(*) AS n FROM people WHERE first_sent_at != '' AND " + sc.sql, sc.bind);
  const repliedPeople = n(app, "SELECT COUNT(*) AS n FROM people WHERE first_sent_at != '' AND replied_at != '' AND " + sc.sql, sc.bind);
  const t0 = u.dayStartMs(app, u.today(app));
  const closed = L('lib_stage').CLOSED.reduce((a, s) => a + (counts[s] || 0), 0);
  const talking = L('lib_stage').TALKING.reduce((a, s) => a + (counts[s] || 0), 0);
  const tr = track(app, oid);
  return {
    people: tr.people,
    scheduled_people: tr.scheduled_people,
    totals: {
      people: flow.total,
      active: flow.total - closed - talking,
      sent: n(app, "SELECT COUNT(*) AS n FROM emails WHERE status = 'sent' AND " + eSc.sql, eSc.bind),
      sent_today: n(app, "SELECT COUNT(*) AS n FROM emails WHERE status = 'sent' AND sent_at >= {:t} AND " + eSc.sql, Object.assign({ t: u.dbTime(t0) }, eSc.bind)),
      replies: n(app, "SELECT COUNT(*) AS n FROM replies WHERE kind = 'human' AND " + eSc.sql, eSc.bind),
      reply_rate: contacted > 0 ? Math.round((repliedPeople * 1000) / contacted) / 10 : 0,
      contacted: contacted,
      interested: n(app, "SELECT COUNT(*) AS n FROM people WHERE won_at != '' AND " + sc.sql, sc.bind),
      meetings: counts.meeting || 0,
    },
    columns: flow.columns,
    flows: flow.flows,
    skips: flow.skips,
    outcomes: flow.outcomes,
    moved_24h: moved24h(app, oid),
    steps: steps(app, sc, counts, oid),
    outreaches: outreachRows(app, '', oid || ''),
    daily: daily(app, oid),
    feed: L('lib_activity').latest(app, 20, oid || ''),
    agent: { pending: L('lib_agent').outstanding(app, oid || '') },
    mail: L('lib_mail').state(app),
    settings: { review_before_send: set.review_before_send, daily_limit: set.daily_limit, daily_share: set.daily_share, demo: set.demo, timezone: set.timezone, followups: set.followups, wait_days: set.wait_days, overridden: set.overridden },
  };
}

/** Outreaches not archived: { total, running, stopped (paused or done), draft }. */
function outreachCounts(app) {
  const out = { total: 0, running: 0, stopped: 0, draft: 0 };
  for (const r of L('lib_util').rows(app, "SELECT status, COUNT(*) AS n FROM outreaches WHERE status != 'archived' GROUP BY status", { status: '', n: 0 })) {
    out.total += r.n;
    if (r.status === 'running') out.running += r.n;
    else if (r.status === 'paused' || r.status === 'done') out.stopped += r.n;
    else if (r.status === 'draft') out.draft += r.n;
  }
  return out;
}

/** app.home. */
function home(ctx) {
  const app = ctx.app;
  const out = build(app, '');
  out.today = todayBlock(app);
  // The Home funnel (every outreach not archived): who reached each step, and where the people who left went.
  const f = L('lib_results').homeFunnel(app);
  out.funnel = f.funnel;
  out.dropped = f.dropped;
  // The Sankey flow: by lead source, and by outreach.
  const fl = L('lib_results').homeFlows(app);
  out.flow = fl.flow;
  out.flow_outreach = fl.flow_outreach;
  out.outreach_counts = outreachCounts(app);
  // Waiting for you: outreaches out of people to find (Keep looking).
  out.attention = L('lib_autopilot').attention(app);
  // First run: no outreach at all (archived ones count as existing).
  out.first_run = L('lib_util').count(app, 'SELECT COUNT(*) AS n FROM outreaches') === 0;
  return out;
}

module.exports = { overview: overview, figuresOf: figuresOf, track: track, todayBlock: todayBlock, build: build, home: home, outreachRows: outreachRows, daily: daily };
