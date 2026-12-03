/// <reference path="../pb_data/types.d.ts" />
/**
 * Home (home-reports): one read for the owner's first screen, home.today.
 *
 *   now        net sales, covers, checks, open checks and the average ticket
 *              time so far today, each beside the same weekday last week up
 *              to the same local time (so a lunchtime look is fair)
 *   hours      today's sales by local hour beside the typical day (per hour,
 *              the median of the last four same weekdays that sold)
 *   channels   today's sales by order type; top_items; tenders
 *   briefing   your AI agent's latest briefing of the outlet, the day it
 *              would write next (the last closed day, else today), its ask
 *              and its open proposals as suggested actions
 *   outlets    with two or more outlets: one row per outlet (net, covers,
 *              the same moment last week, the last seven days)
 * Reads only; nothing here writes.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}


/** Net, covers and checks of one trading day, all of it or up to an instant (`cut`, a PocketBase date). */
function dayNet(app, rec, day, cut) {
  const util = u();
  const R = L('lib_reports');
  const bind = { c: cut || '' };
  const s = util.one(app, 'SELECT COUNT(*) AS n, ' + R.I('SUM(x.net)') + ' AS net, ' + R.I('SUM(x.covers)') + ' AS covers FROM ' + R.src(app, rec, day, day, 'sale', bind) + ' x' + (cut ? ' WHERE x.closed_at <= {:c}' : ''), { n: 0, net: 0, covers: 0 }, bind);
  const rf = util.one(app, 'SELECT ' + R.I('SUM(amount_minor - tax_minor)') + " AS net FROM refunds WHERE outlet = {:o} AND day = {:d} AND +training = 0 AND kind != 'reopen'" + (cut ? ' AND at <= {:c}' : ''), { net: 0 }, { o: rec.id, d: day, c: cut || '' });
  return { checks: s.n, net_minor: s.net - rf.net, covers: s.covers };
}

/** Open checks now (training left out), and how many were open at the same moment last week. */
function openChecks(app, outletId, prevDay, cut) {
  const util = u();
  const R = L('lib_reports');
  const now = util.one(app, 'SELECT COUNT(*) AS n, ' + R.I("SUM(json_extract(totals, '$.total_minor'))") + " AS total FROM checks WHERE outlet = {:o} AND status = 'open' AND training = 0", { n: 0, total: 0 }, { o: outletId });
  const then = util.count(app, "SELECT COUNT(*) AS n FROM checks WHERE outlet = {:o} AND day = {:d} AND training = 0 AND opened_at != '' AND opened_at <= {:c} AND (closed_at = '' OR closed_at > {:c}) AND status != 'merged'", { o: outletId, d: prevDay, c: cut });
  return { open: now.n, open_total_minor: now.total, open_prev: then };
}

/** Average ticket time (seconds, fire to bump) of a trading day, up to an instant when given. */
function ticketTime(app, outletId, day, cut) {
  const util = u();
  const r = util.one(app, "SELECT COUNT(*) AS n, CAST(COALESCE(AVG(secs), 0) AS INTEGER) AS avg FROM kitchen_tickets WHERE outlet = {:o} AND day = {:d} AND +status = 'done'" + (cut ? ' AND done_at <= {:c}' : ''), { n: 0, avg: 0 }, { o: outletId, d: day, c: cut || '' });
  return { tickets: r.n, secs: r.avg };
}

function median(list) {
  if (list.length === 0) return 0;
  const s = list.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** Today by local hour beside the typical day; the hours shown run in trading order over the opening hours, the hours that sold and now. */
function hoursOf(app, rec, day, nowLocal) {
  const util = u();
  const R = L('lib_reports');
  const days = [day, util.dayAdd(day, -7), util.dayAdd(day, -14), util.dayAdd(day, -21), util.dayAdd(day, -28)];
  const bind = { d0: days[0], d1: days[1], d2: days[2], d3: days[3], d4: days[4] };
  const rows = util.rows(app, 'SELECT x.day AS day, x.hour AS h, ' + R.I('SUM(x.net)') + ' AS net, COUNT(*) AS n, ' + R.I('SUM(x.covers)') + ' AS covers FROM ' + R.src(app, rec, days[4], day, 'sale', bind) + ' x WHERE x.day IN ({:d0}, {:d1}, {:d2}, {:d3}, {:d4}) GROUP BY x.day, x.hour', { day: '', h: 0, net: 0, n: 0, covers: 0 }, bind);
  const today = {};
  const past = {};
  const sold = {};
  for (const r of rows) {
    if (r.day === day) today[r.h] = r;
    else {
      sold[r.day] = true;
      if (past[r.h] === undefined) past[r.h] = {};
      past[r.h][r.day] = r.net;
    }
  }
  const typicalDays = Object.keys(sold);
  const typical = (h) => median(typicalDays.map((d) => (past[h] && past[h][d]) || 0));
  // The window: opening hours of the weekday, the hours that sold (today or typically) and now.
  const idx = [];
  const add = (h) => idx.push(R.hourIndex(rec, h));
  for (const r of rows) if (r.net !== 0 || r.n > 0) add(r.h);
  // Opening hours of the weekday (dow 0 = Sunday): the first hour open and the last hour that still sells.
  const wd = util.weekday(day);
  for (const o of util.jsonOf(rec, 'hours', []) || []) {
    if (!o || Number(o.dow) !== wd || !util.isTime(o.open || '') || !util.isTime(o.close || '')) continue;
    const ch = Number(o.close.slice(0, 2));
    add(Number(o.open.slice(0, 2)));
    add(Number(o.close.slice(3, 5)) > 0 ? ch : (ch + 23) % 24);
  }
  if (nowLocal.trading_day === day) add(nowLocal.hour);
  let lo = idx.length > 0 ? Math.min.apply(null, idx) : R.hourIndex(rec, 10);
  let hi = idx.length > 0 ? Math.max.apply(null, idx) : R.hourIndex(rec, 22);
  // At least eight hours, inside the trading day: near its end (after midnight, before the cutoff) the window reaches back.
  if (hi - lo < 7) {
    const grow = 7 - (hi - lo);
    lo = Math.max(0, Math.min(lo - Math.floor(grow / 2), 23 - 7));
    hi = lo + 7;
  }
  return {
    typical_days: typicalDays.length,
    rows: R.hourRange(rec, lo, hi).map((h) => ({ hour: h, net_minor: today[h] ? today[h].net : 0, checks: today[h] ? today[h].n : 0, covers: today[h] ? today[h].covers : 0, typical_minor: typical(h) })),
  };
}

/** The day your AI agent would brief next, the latest briefing, its ask and its open proposals. */
function briefingOf(app, rec) {
  const util = u();
  const closed = util.findMany(app, 'days', "outlet = {:o} && status = 'closed'", '-day', 1, { o: rec.id });
  let target;
  let targetRec = null;
  if (closed.length > 0) {
    targetRec = closed[0];
    target = { id: targetRec.id, day: targetRec.getString('day'), status: 'closed' };
  } else {
    const pk = L('lib_days').peek(app, rec.id);
    if (pk.id !== '') targetRec = app.findRecordById('days', pk.id);
    target = { id: pk.id, day: pk.day, status: 'open' };
  }
  const latest = util.findMany(app, 'days', "outlet = {:o} && briefing != ''", '-day', 1, { o: rec.id })[0] || null;
  const props = util.findMany(app, 'proposals', "status = 'pending' && origin = 'agent' && (outlet = {:o} || outlet = '')", '-created', 4, { o: rec.id });
  return {
    target: target,
    latest: latest === null ? null : { id: latest.id, day: latest.getString('day'), text: latest.getString('briefing'), at: latest.getString('briefing_at') },
    ask: targetRec !== null ? L('lib_agent').view(targetRec, 'briefing_requested') : null,
    actions: props.map((r) => ({ id: r.id, title: r.getString('title'), kind: r.getString('kind'), to: '#/inbox/proposals/' + r.id })),
  };
}

/** One row of the outlets strip: today so far, the same moment last week, the last seven days. */
function outletRow(app, rec, nowMs) {
  const util = u();
  const R = L('lib_reports');
  const lt = L('lib_outlets').localTime(app, rec.id, new Date(nowMs).toISOString());
  const day = lt.trading_day;
  const prev = util.dayAdd(day, -7);
  const cut = R.pbDate(util.utcOf(lt.zone, util.dayAdd(lt.day, -7), lt.time) + (nowMs % 60000));
  const a = dayNet(app, rec, day, '');
  const b = dayNet(app, rec, prev, cut);
  const sb = {};
  const spark = util.rows(app, 'SELECT x.day AS day, ' + R.I('SUM(x.net)') + ' AS net FROM ' + R.src(app, rec, util.dayAdd(day, -6), day, 'sale', sb) + ' x GROUP BY x.day', { day: '', net: 0 }, sb);
  const by = {};
  for (const r of spark) by[r.day] = r.net;
  const week = [];
  for (let i = 6; i >= 0; i--) week.push(by[util.dayAdd(day, -i)] || 0);
  return { id: rec.id, name: rec.getString('name'), code: rec.getString('code'), currency: rec.getString('currency'), day: day, net_minor: a.net_minor, net_prev_minor: b.net_minor, covers: a.covers, covers_prev: b.covers, checks: a.checks, checks_prev: b.checks, week: week };
}

/**
 * Labour today from the team's time clock: worked cost and its share of net
 * sales. null when the outlet never used the time clock (no punches), so
 * Home shows no labour readout there.
 */
function labourOf(app, outletId, day, netMinor) {
  const any = u().one(app, 'SELECT id FROM punches WHERE outlet = {:o} AND deleted = FALSE LIMIT 1', { id: '' }, { o: outletId });
  if (any === null) return null;
  const lc = L('lib_team').labourCost(app, outletId, day, day);
  return { minor: lc.actual_minor, hours: lc.hours_actual, pct_bp: netMinor > 0 ? Math.round((lc.actual_minor * 10000) / netMinor) : null };
}

/** home.today: everything Home shows for an outlet, in one read. */
function today(ctx, p) {
  const util = u();
  const R = L('lib_reports');
  const app = ctx.app;
  const rec = L('lib_outlets').outletOf(ctx, p);
  // One reading of the clock for the whole answer, so the trading day, the hours and last week's cut agree (at the cutoff too).
  const nowMs = Date.now();
  const lt = L('lib_outlets').localTime(app, rec.id, new Date(nowMs).toISOString());
  const hh = Number(lt.time.slice(0, 2));
  const mm = Number(lt.time.slice(3, 5));
  const day = lt.trading_day;
  const prev = util.dayAdd(day, -7);
  // The same local wall time on the same weekday last week (exact across daylight saving changes).
  const cut = R.pbDate(util.utcOf(lt.zone, util.dayAdd(lt.day, -7), lt.time) + (nowMs % 60000));
  const a = dayNet(app, rec, day, '');
  const b = dayNet(app, rec, prev, cut);
  const oc = openChecks(app, rec.id, prev, cut);
  const ta = ticketTime(app, rec.id, day, '');
  const tb = ticketTime(app, rec.id, prev, cut);
  const channels = R.salesBy(app, rec, day, day, 'mode', R.NONE).sort((x, y) => y.net_minor - x.net_minor);
  const chTotal = channels.reduce((s, c) => s + c.net_minor, 0);
  const items = R.salesBy(app, rec, day, day, 'item', R.NONE)
    .sort((x, y) => y.net_minor - x.net_minor || y.qty - x.qty)
    .slice(0, 6);
  const tenders = R.salesBy(app, rec, day, day, 'tender', R.NONE);
  const ever = util.one(app, 'SELECT id FROM sales WHERE outlet = {:o} AND training = 0 LIMIT 1', { id: '' }, { o: rec.id });
  const visible = L('lib_outlets').list(ctx).filter((o) => o.active);
  const settings = L('lib_settings').row(app) || null;
  return {
    outlet: R.outletFacts(app, rec),
    service_style: settings !== null ? settings.getString('service_style') || 'both' : 'both',
    day: day,
    compare_day: prev,
    now_local: lt.time,
    now_hour: hh + mm / 60,
    sold_ever: ever !== null,
    now: {
      net_minor: a.net_minor,
      net_prev_minor: b.net_minor,
      covers: a.covers,
      covers_prev: b.covers,
      checks: a.checks,
      checks_prev: b.checks,
      open_checks: oc.open,
      open_checks_prev: oc.open_prev,
      open_total_minor: oc.open_total_minor,
      ticket_secs: ta.secs,
      ticket_secs_prev: tb.secs,
      tickets: ta.tickets,
      tickets_prev: tb.tickets,
    },
    labour: labourOf(app, rec.id, day, a.net_minor),
    hours: hoursOf(app, rec, day, { trading_day: day, hour: hh }),
    channels: channels.map((c) => ({ mode: c.key, net_minor: c.net_minor, checks: c.checks, share_bp: chTotal > 0 ? Math.round((c.net_minor * 10000) / chTotal) : 0 })),
    top_items: items.map((i) => ({ item: i.key, name: i.label, qty: i.qty, net_minor: i.net_minor })),
    tenders: tenders.map((t) => ({ tender: t.key, name: t.label, kind: t.kind, count: t.count, amount_minor: t.amount_minor, tips_minor: t.tips_minor })),
    briefing: briefingOf(app, rec),
    outlets: visible.length > 1 ? visible.map((o) => outletRow(app, app.findRecordById('outlets', o.id), nowMs)) : [],
  };
}

module.exports = {
  dayNet: dayNet,
  openChecks: openChecks,
  ticketTime: ticketTime,
  hoursOf: hoursOf,
  briefingOf: briefingOf,
  outletRow: outletRow,
  today: today,
};
