/// <reference path="../pb_data/types.d.ts" />
/**
 * The report operations (home-reports): sales, exceptions, tax, Z history,
 * kitchen ticket times and the CSV export of each. Every report covers
 * trading days of one outlet (lib_reports.period), answers its outlet facts,
 * the period and, with `compare`, the compare period's figures. Sales,
 * lines, payments and taxes come from the facts (lib_reports.src); refunds,
 * exceptions, cash shifts and kitchen tickets from their own tables. Nothing
 * of another module is written.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

const KINDS = ['void', 'comp', 'discount', 'refund', 'no_sale', 'cash_diff', 'reopen'];

function base(ctx, p) {
  const rec = L('lib_outlets').outletOf(ctx, p);
  const per = L('lib_reports').period(ctx.app, rec, p);
  return { rec: rec, per: per, facts: L('lib_reports').outletFacts(ctx.app, rec) };
}

function shareBp(v, total) {
  return total > 0 ? Math.round((v * 10000) / total) : 0;
}

/* --------------------------------------------------------------- sales */

/** Average sales by weekday and local hour over the period (the heat strip), closed days counted as days. */
function heatOf(app, rec, from, to, f) {
  const util = u();
  const rows = L('lib_reports').salesBy2(app, rec, from, to, 'weekday', 'hour', f);
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (let d = from; d <= to; d = util.dayAdd(d, 1)) n[util.weekday(d)]++;
  return rows.map((r) => ({ weekday: r.a, hour: r.b, avg_minor: n[r.a] > 0 ? Math.round(r.net / n[r.a]) : 0 }));
}

/** reports.sales: sales of an outlet over trading days, by one dimension, with the drill-down filters. */
function salesOp(ctx, p) {
  const util = u();
  const R = L('lib_reports');
  const app = ctx.app;
  const b = base(ctx, p);
  const rec = b.rec;
  const per = b.per;
  const by = util.oneOf(p, 'by', R.BYS, 'hour');
  const f = R.filtersOf(p);
  const rows = R.salesBy(app, rec, per.from, per.to, by, f);
  const cmpRows = per.compare !== null ? R.salesBy(app, rec, per.compare.from, per.compare.to, by, f) : null;
  const total = rows.reduce((s, r) => s + r.net_minor, 0);
  let out;
  if (by === 'hour') {
    const have = {};
    for (const r of rows) have[r.key] = r;
    const cmp = {};
    for (const r of cmpRows || []) cmp[r.key] = r;
    const idx = rows.concat(cmpRows || []).map((r) => R.hourIndex(rec, r.key));
    const lo = idx.length > 0 ? Math.min.apply(null, idx) : R.hourIndex(rec, 10);
    const hi = idx.length > 0 ? Math.max.apply(null, idx) : R.hourIndex(rec, 22);
    out = R.hourRange(rec, lo, Math.max(hi, lo)).map((h) => {
      const r = have[h] || { key: h, label: '', net_minor: 0, checks: 0, covers: 0, qty: 0 };
      return Object.assign({}, r, { key: h, share_bp: shareBp(r.net_minor, total), compare_minor: cmpRows !== null ? (cmp[h] ? cmp[h].net_minor : 0) : null });
    });
  } else if (by === 'day') {
    const have = {};
    for (const r of rows) have[r.key] = r;
    const cmp = {};
    for (const r of cmpRows || []) cmp[r.key] = r;
    out = [];
    for (let i = 0; i < per.days; i++) {
      const d = util.dayAdd(per.from, i);
      const r = have[d] || { key: d, label: '', net_minor: 0, checks: 0, covers: 0, qty: 0 };
      const cd = per.compare !== null ? util.dayAdd(per.compare.from, i) : '';
      out.push(Object.assign({}, r, { key: d, share_bp: shareBp(r.net_minor, total), compare_day: cd, compare_minor: cmpRows !== null && cd <= per.compare.to ? (cmp[cd] ? cmp[cd].net_minor : 0) : null }));
    }
  } else {
    const cmp = {};
    for (const r of cmpRows || []) cmp[r.key] = r;
    out = rows
      .sort((a, b2) => b2.net_minor - a.net_minor || b2.qty - a.qty || (a.label < b2.label ? -1 : 1))
      .map((r) => Object.assign({}, r, { share_bp: shareBp(r.net_minor, total), compare_minor: cmpRows !== null ? (cmp[r.key] ? cmp[r.key].net_minor : 0) : null }));
  }
  const res = {
    outlet: b.facts,
    period: per,
    by: by,
    filters: f,
    filter_labels: R.filterLabels(app, rec, f),
    totals: R.totals(app, rec.id, per.from, per.to),
    compare_totals: per.compare !== null ? R.totals(app, rec.id, per.compare.from, per.compare.to) : null,
    rows: out,
  };
  // The figures follow the filters when there are some (the readouts then show the filtered sales).
  if (f.hour !== null || f.weekday !== null || f.mode !== '' || f.staff !== '' || f.tender !== '' || f.category !== '' || f.item !== '') {
    const filtered = (from, to) => {
      const sum = R.salesBy(app, rec, from, to, 'mode', f);
      const net = sum.reduce((s, r) => s + r.net_minor, 0);
      const checks = sum.reduce((s, r) => s + r.checks, 0);
      return { net_minor: net, checks: checks, covers: sum.reduce((s, r) => s + r.covers, 0), avg_check_minor: checks > 0 ? Math.round(net / checks) : 0, qty: sum.reduce((s, r) => s + r.qty, 0) };
    };
    res.filtered = filtered(per.from, per.to);
    res.compare_filtered = per.compare !== null ? filtered(per.compare.from, per.compare.to) : null;
  }
  if (by === 'day') {
    const st = R.salesBy2(app, rec, per.from, per.to, 'day', 'mode', f);
    const by = {};
    for (const r of st) by[r.a + '|' + r.b] = r.net;
    const order = R.MODES.filter((m) => st.some((x) => x.b === m));
    res.stack = { keys: order, rows: out.map((d) => ({ day: d.key, values: order.map((m) => by[d.key + '|' + m] || 0) })) };
  }
  if (by === 'hour' && per.days >= 7) res.heat = heatOf(app, rec, per.from, per.to, f);
  return res;
}

/* ---------------------------------------------------------- exceptions */

/** reports.exceptions: voids, comps, discounts, refunds, no sales, cash differences and reopens with who and why. */
function exceptionsOp(ctx, p) {
  const util = u();
  const R = L('lib_reports');
  const app = ctx.app;
  const b = base(ctx, p);
  const rec = b.rec;
  const per = b.per;
  const kind = util.oneOf(p, 'kind', KINDS, '');
  const staff = util.str(p, 'staff', '');
  const reason = util.text(p, 'reason', 160, '');
  const over = util.bool(p, 'over', false);
  const where = (from, to, bind) => {
    const w = ['e.outlet = {:o}', 'e.day >= {:f}', 'e.day <= {:t}', R.EX_LIVE];
    bind.o = rec.id;
    bind.f = from;
    bind.t = to;
    if (kind !== '') {
      w.push('e.kind = {:k}');
      bind.k = kind;
    }
    if (staff !== '') {
      w.push("COALESCE(e.staff, '') = {:st}");
      bind.st = staff;
    }
    if (reason !== '') {
      w.push('e.reason = {:rs}');
      bind.rs = reason;
    }
    if (over) w.push('e.over = 1');
    return w;
  };
  const byKind = (from, to) => {
    const bind = {};
    const rows = util.rows(app, 'SELECT e.kind AS kind, COUNT(*) AS n, ' + R.I('SUM(e.amount_minor)') + ' AS amount FROM exceptions e WHERE ' + where(from, to, bind).join(' AND ') + ' GROUP BY e.kind', { kind: '', n: 0, amount: 0 }, bind);
    const out = { count: 0, amount_minor: 0, kinds: {} };
    for (const k of KINDS) out.kinds[k] = { count: 0, amount_minor: 0 };
    for (const r of rows) {
      out.kinds[r.kind] = { count: r.n, amount_minor: r.amount };
      out.count += r.n;
      if (r.kind !== 'cash_diff' && r.kind !== 'no_sale' && r.kind !== 'reopen') out.amount_minor += r.amount;
    }
    return out;
  };
  const bind = {};
  const w = where(per.from, per.to, bind).join(' AND ');
  const dayRows = util.rows(app, 'SELECT e.day AS day, e.kind AS kind, ' + R.I('SUM(e.amount_minor)') + ' AS amount, COUNT(*) AS n FROM exceptions e WHERE ' + w + ' GROUP BY e.day, e.kind', { day: '', kind: '', amount: 0, n: 0 }, bind);
  const days = [];
  for (let i = 0; i < per.days; i++) {
    const d = util.dayAdd(per.from, i);
    const v = { day: d, void: 0, comp: 0, discount: 0, refund: 0, count: 0 };
    for (const r of dayRows) {
      if (r.day !== d) continue;
      if (v[r.kind] !== undefined) v[r.kind] += r.amount;
      v.count += r.n;
    }
    days.push(v);
  }
  const people = util.rows(app, "SELECT COALESCE(e.staff, '') AS staff, MAX(e.staff_name) AS name, COUNT(*) AS n, " + R.I("SUM(CASE WHEN e.kind IN ('void', 'comp', 'discount', 'refund') THEN e.amount_minor ELSE 0 END)") + ' AS amount FROM exceptions e WHERE ' + w + " GROUP BY COALESCE(e.staff, ''), CASE WHEN COALESCE(e.staff, '') = '' THEN e.staff_name ELSE '' END ORDER BY amount DESC, n DESC LIMIT 20", { staff: '', name: '', n: 0, amount: 0 }, bind);
  const reasons = util.rows(app, "SELECT e.reason AS reason, COUNT(*) AS n, " + R.I('SUM(e.amount_minor)') + " AS amount FROM exceptions e WHERE " + w + " AND e.reason != '' GROUP BY e.reason ORDER BY n DESC, amount DESC LIMIT 12", { reason: '', n: 0, amount: 0 }, bind);
  const limit = util.int(p, 'limit', 300, 1, 1000);
  const list = util.findMany(app, 'exceptions', 'outlet = {:o} && day >= {:f} && day <= {:t}' + (kind !== '' ? ' && kind = {:k}' : '') + (staff !== '' ? ' && staff = {:st}' : '') + (reason !== '' ? ' && reason = {:rs}' : '') + (over ? ' && over = true' : ''), '-created', limit + 1, bind);
  const training = {};
  const checkIds = list.map((r) => r.getString('check')).filter((x) => x !== '');
  if (checkIds.length > 0) {
    const tb = {};
    const names = checkIds.map((id, i) => {
      tb['c' + i] = id;
      return '{:c' + i + '}';
    });
    for (const r of util.rows(app, 'SELECT id FROM checks WHERE training = 1 AND id IN (' + names.join(', ') + ')', { id: '' }, tb)) training[r.id] = true;
  }
  const rows = list
    .filter((r) => training[r.getString('check')] !== true)
    .slice(0, limit)
    .map((r) => ({
      id: r.id,
      day: r.getString('day'),
      at: r.getString('created'),
      kind: r.getString('kind'),
      label: r.getString('label'),
      amount_minor: r.getInt('amount_minor'),
      staff: r.getString('staff'),
      staff_name: r.getString('staff_name'),
      approver: r.getString('approver'),
      reason: r.getString('reason'),
      note: r.getString('note'),
      over: r.getBool('over'),
      check: r.getString('check'),
      sale: r.getString('sale'),
    }));
  const tot = byKind(per.from, per.to);
  return {
    outlet: b.facts,
    period: per,
    filters: { kind: kind, staff: staff, reason: reason, over: over },
    filter_labels: staff !== '' ? { staff: (people.filter((x) => x.staff === staff)[0] || { name: '' }).name } : {},
    totals: tot,
    compare_totals: per.compare !== null ? byKind(per.compare.from, per.compare.to) : null,
    days: days,
    by_staff: people.map((x) => ({ staff: x.staff, name: x.name, count: x.n, amount_minor: x.amount })),
    by_reason: reasons.map((x) => ({ reason: x.reason, count: x.n, amount_minor: x.amount })),
    rows: rows,
    more: list.length > limit,
  };
}

/* ------------------------------------------------------------------ tax */

/** reports.tax: tax by rate over trading days (from the sales' tax lines), refunds' tax and the net. */
function taxOp(ctx, p) {
  const util = u();
  const R = L('lib_reports');
  const app = ctx.app;
  const b = base(ctx, p);
  const rec = b.rec;
  const per = b.per;
  const rates = (from, to) => {
    const bind = {};
    return util.rows(app, 'SELECT x.[[key]] AS k, MAX(x.name) AS name, MAX(x.grp) AS label, MAX(x.rate) AS rate, MAX(x.inclusive) AS inc, COUNT(DISTINCT x.sale) AS n, ' + R.I('SUM(x.net)') + ' AS base, ' + R.I('SUM(x.tax)') + ' AS tax FROM ' + R.src(app, rec, from, to, 'tax', bind) + ' x GROUP BY x.[[key]] ORDER BY tax DESC', { k: '', name: '', label: '', rate: -0, inc: 0, n: 0, base: 0, tax: 0 }, bind);
  };
  const refundsTax = (from, to) => util.one(app, 'SELECT COUNT(*) AS n, ' + R.I('SUM(tax_minor)') + " AS tax FROM refunds WHERE outlet = {:o} AND day >= {:f} AND day <= {:t} AND +training = 0 AND kind != 'reopen'", { n: 0, tax: 0 }, { o: rec.id, f: from, t: to });
  const now = rates(per.from, per.to);
  const rf = refundsTax(per.from, per.to);
  const salesTax = now.reduce((s, r) => s + r.tax, 0);
  const db = {};
  const daily = util.rows(app, 'SELECT x.day AS day, x.[[key]] AS k, ' + R.I('SUM(x.tax)') + ' AS tax FROM ' + R.src(app, rec, per.from, per.to, 'tax', db) + ' x GROUP BY x.day, x.[[key]]', { day: '', k: '', tax: 0 }, db);
  const dk = {};
  for (const r of daily) dk[r.day + '|' + r.k] = r.tax;
  const keys = now.map((r) => r.k);
  const days = [];
  for (let i = 0; i < per.days; i++) {
    const d = util.dayAdd(per.from, i);
    days.push({ day: d, values: keys.map((k) => dk[d + '|' + k] || 0) });
  }
  let cmp = null;
  if (per.compare !== null) {
    const c = rates(per.compare.from, per.compare.to);
    const crf = refundsTax(per.compare.from, per.compare.to);
    const by = {};
    for (const r of c) by[r.k] = r.tax;
    cmp = { sales_tax_minor: c.reduce((s, r) => s + r.tax, 0), refunds_tax_minor: crf.tax, net_tax_minor: c.reduce((s, r) => s + r.tax, 0) - crf.tax, rates: by };
  }
  const sb = {};
  const svc = util.one(app, 'SELECT ' + R.I('SUM(x.service)') + ' AS svc FROM ' + R.src(app, rec, per.from, per.to, 'sale', sb) + ' x', { svc: 0 }, sb);
  return {
    outlet: b.facts,
    tax_mode: rec.getString('tax_mode'),
    period: per,
    rates: now.map((r) => ({ key: r.k, name: r.name, label: r.label, rate_bp: r.rate, inclusive: r.inc === 1, sales: r.n, base_minor: r.base, tax_minor: r.tax, share_bp: shareBp(r.tax, salesTax), compare_minor: cmp !== null ? cmp.rates[r.k] || 0 : null })),
    totals: { sales_tax_minor: salesTax, refunds_tax_minor: rf.tax, refunds: rf.n, net_tax_minor: salesTax - rf.tax, service_minor: svc.svc },
    compare_totals: cmp,
    days: days,
  };
}

/* ------------------------------------------------------------ Z history */

/** reports.z-history: the closed register shifts (Z reports) over trading days with expected, counted and the difference. */
function zOp(ctx, p) {
  const util = u();
  const R = L('lib_reports');
  const app = ctx.app;
  const b = base(ctx, p);
  const rec = b.rec;
  const per = b.per;
  const rows = util.rows(
    app,
    "SELECT cs.id AS id, cs.z_number AS z, cs.day AS day, COALESCE(d.name, '') AS device, cs.opened_by_name AS opened_by, cs.closed_by_name AS closed_by, cs.opened_at AS opened_at, cs.closed_at AS closed_at, " + R.I('cs.float_minor') + ' AS flt, ' + R.I('cs.expected_minor') + ' AS expected, ' + R.I('cs.counted_minor') + ' AS counted, ' + R.I('cs.diff_minor') + " AS diff, cs.blind AS blind FROM cash_shifts cs LEFT JOIN devices d ON d.id = cs.device WHERE cs.outlet = {:o} AND cs.status = 'closed' AND cs.day >= {:f} AND cs.day <= {:t} ORDER BY cs.z_number DESC LIMIT 1000",
    { id: '', z: 0, day: '', device: '', opened_by: '', closed_by: '', opened_at: '', closed_at: '', flt: 0, expected: 0, counted: 0, diff: 0, blind: false },
    { o: rec.id, f: per.from, t: per.to },
  );
  const sum = (list) => ({ shifts: list.length, expected_minor: list.reduce((s, r) => s + r.expected, 0), counted_minor: list.reduce((s, r) => s + r.counted, 0), over_minor: list.reduce((s, r) => s + (r.diff > 0 ? r.diff : 0), 0), short_minor: list.reduce((s, r) => s + (r.diff < 0 ? -r.diff : 0), 0), diff_minor: list.reduce((s, r) => s + r.diff, 0), off: list.filter((r) => r.diff !== 0).length });
  let cmp = null;
  if (per.compare !== null) cmp = sum(util.rows(app, 'SELECT ' + R.I('cs.expected_minor') + ' AS expected, ' + R.I('cs.counted_minor') + ' AS counted, ' + R.I('cs.diff_minor') + " AS diff FROM cash_shifts cs WHERE cs.outlet = {:o} AND cs.status = 'closed' AND cs.day >= {:f} AND cs.day <= {:t}", { expected: 0, counted: 0, diff: 0 }, { o: rec.id, f: per.compare.from, t: per.compare.to }));
  return {
    outlet: b.facts,
    period: per,
    totals: sum(rows),
    compare_totals: cmp,
    shifts: rows.map((r) => ({ id: r.id, z_number: r.z, day: r.day, device_name: r.device, opened_by_name: r.opened_by, closed_by_name: r.closed_by, opened_at: r.opened_at, closed_at: r.closed_at, float_minor: r.flt, expected_minor: r.expected, counted_minor: r.counted, diff_minor: r.diff, blind: r.blind })),
  };
}

/* -------------------------------------------------------------- kitchen */

/** reports.kitchen: ticket times (fire to bump) by station and by local hour over trading days. */
function kitchenOp(ctx, p) {
  const util = u();
  const R = L('lib_reports');
  const app = ctx.app;
  const b = base(ctx, p);
  const rec = b.rec;
  const per = b.per;
  const station = util.str(p, 'station', '');
  const amber = b.facts.kitchen.amber_min * 60;
  const red = b.facts.kitchen.red_min * 60;
  const where = (from, to, bind) => {
    const w = ['kt.outlet = {:o}', 'kt.day >= {:f}', 'kt.day <= {:t}', "+kt.status = 'done'"];
    bind.o = rec.id;
    bind.f = from;
    bind.t = to;
    bind.am = amber;
    bind.rd = red;
    if (station !== '') {
      w.push('kt.station = {:st}');
      bind.st = station;
    }
    return w.join(' AND ');
  };
  const SHAPE = { k: '', name: '', n: 0, avg: 0, mx: 0, amb: 0, red: 0, p50: 0, p90: 0 };
  const stats = (from, to, part) => {
    const bind = {};
    const inner = 'SELECT kt.station AS station, kt.secs AS secs, PERCENT_RANK() OVER (' + (part ? 'PARTITION BY kt.station ' : '') + 'ORDER BY kt.secs) AS pr FROM kitchen_tickets kt WHERE ' + where(from, to, bind);
    return util.rows(
      app,
      'SELECT ' + (part ? 'q.station' : "''") + " AS k, " + (part ? "COALESCE(MAX(st.name), '')" : "''") + ' AS name, COUNT(*) AS n, CAST(COALESCE(AVG(q.secs), 0) AS INTEGER) AS avg, ' + R.I('MAX(q.secs)') + ' AS mx, ' + R.I('SUM(CASE WHEN q.secs >= {:am} AND q.secs < {:rd} THEN 1 ELSE 0 END)') + ' AS amb, ' + R.I('SUM(CASE WHEN q.secs >= {:rd} THEN 1 ELSE 0 END)') + ' AS red, ' + R.I('MIN(CASE WHEN q.pr >= 0.5 THEN q.secs END)') + ' AS p50, ' + R.I('MIN(CASE WHEN q.pr >= 0.9 THEN q.secs END)') + ' AS p90 FROM (' + inner + ') q' + (part ? ' LEFT JOIN stations st ON st.id = q.station GROUP BY q.station ORDER BY n DESC' : ''),
      SHAPE,
      bind,
    );
  };
  const view = (r) => ({ station: r.k, name: r.name, tickets: r.n, avg_secs: r.avg, median_secs: r.p50, p90_secs: r.p90, max_secs: r.mx, amber: r.amb, red: r.red });
  const tot = stats(per.from, per.to, false)[0] || SHAPE;
  const bind = {};
  const w = where(per.from, per.to, bind);
  const hour = R.hourSql(app, rec, 'kt.fired_at', per.from, per.to);
  const hrs = util.rows(app, 'SELECT ' + hour + ' AS h, COUNT(*) AS n, CAST(COALESCE(AVG(kt.secs), 0) AS INTEGER) AS avg, ' + R.I('SUM(CASE WHEN kt.secs >= {:rd} THEN 1 ELSE 0 END)') + ' AS red FROM kitchen_tickets kt WHERE ' + w + ' GROUP BY h', { h: 0, n: 0, avg: 0, red: 0 }, bind);
  const have = {};
  for (const r of hrs) have[r.h] = r;
  const idx = hrs.map((r) => R.hourIndex(rec, r.h));
  const lo = idx.length > 0 ? Math.min.apply(null, idx) : R.hourIndex(rec, 10);
  const hi = idx.length > 0 ? Math.max.apply(null, idx) : R.hourIndex(rec, 22);
  const hours = R.hourRange(rec, lo, Math.max(lo, hi)).map((h) => ({ hour: h, tickets: have[h] ? have[h].n : 0, avg_secs: have[h] ? have[h].avg : 0, red: have[h] ? have[h].red : 0 }));
  const stationName = station !== '' ? (util.byId(app, 'stations', station) || { getString: () => '' }).getString('name') : '';
  const ctot = per.compare !== null ? stats(per.compare.from, per.compare.to, false)[0] || SHAPE : null;
  return {
    outlet: b.facts,
    period: per,
    filters: { station: station },
    filter_labels: station !== '' ? { station: stationName } : {},
    thresholds: { amber_secs: amber, red_secs: red },
    totals: view(tot),
    compare_totals: ctot !== null ? view(ctot) : null,
    stations: stats(per.from, per.to, true).map(view),
    hours: hours,
  };
}

/* --------------------------------------------------------------- export */

const REPORTS = ['sales', 'exceptions', 'tax', 'z-history', 'kitchen'];

/** reports.export: one report as CSV (the same params as the report), money in major units of the outlet's currency. */
function exportOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const report = util.oneOf(p, 'report', REPORTS, '');
  if (report === '') throw util.fail(400, 'report is one of: ' + REPORTS.join(', '), 'missing_param', { param: 'report' });
  const M = L('lib_money');
  const out = [];
  let r;
  let name;
  if (report === 'sales') {
    r = salesOp(ctx, p);
    const cur = r.outlet.currency;
    const head = { hour: 'Hour', day: 'Day', category: 'Category', item: 'Item', staff: 'Server', mode: 'Order type', tender: 'Tender' }[r.by];
    if (r.by === 'tender') {
      out.push([head, 'Code', 'Kind', 'Payments', 'Amount ' + cur, 'Tips ' + cur, 'Share %']);
      for (const x of r.rows) out.push([x.label, x.key, x.kind, x.count, M.toMajor(x.amount_minor, cur), M.toMajor(x.tips_minor, cur), x.share_bp / 100]);
    } else {
      const hdr = [head, 'Net sales ' + cur, 'Checks', 'Covers', 'Quantity', 'Share %'];
      if (r.period.compare !== null) hdr.push('Compare net sales ' + cur);
      out.push(hdr);
      for (const x of r.rows) {
        const first = r.by === 'hour' ? util.pad(x.key) + ':00' : r.by === 'day' ? x.key : r.by === 'mode' ? x.key : x.label !== '' ? x.label : x.key;
        const row = [first, M.toMajor(x.net_minor, cur), x.checks, x.covers, x.qty, x.share_bp / 100];
        if (r.period.compare !== null) row.push(x.compare_minor === null ? '' : M.toMajor(x.compare_minor, cur));
        out.push(row);
      }
    }
    name = 'sales-by-' + r.by;
  } else if (report === 'exceptions') {
    r = exceptionsOp(ctx, Object.assign({}, p, { limit: 1000 }));
    const cur = r.outlet.currency;
    const O = L('lib_outlets');
    out.push(['Day', 'Time', 'Kind', 'What', 'Amount ' + cur, 'By', 'Approver', 'Reason', 'Note', 'Over threshold']);
    for (const x of r.rows) out.push([x.day, O.localTime(app, r.outlet.id, x.at).time, x.kind, x.label, M.toMajor(x.amount_minor, cur), x.staff_name, x.approver, x.reason, x.note, x.over ? 'yes' : 'no']);
    name = 'exceptions';
  } else if (report === 'tax') {
    r = taxOp(ctx, p);
    const cur = r.outlet.currency;
    out.push(['Tax', 'Receipt label', 'Rate %', 'Included in price', 'Sales', 'Taxable base ' + cur, 'Tax ' + cur]);
    for (const x of r.rates) out.push([x.name, x.label, x.rate_bp / 100, x.inclusive ? 'yes' : 'no', x.sales, M.toMajor(x.base_minor, cur), M.toMajor(x.tax_minor, cur)]);
    out.push(['Refunds', '', '', '', r.totals.refunds, '', M.toMajor(-r.totals.refunds_tax_minor, cur)]);
    out.push(['Net tax', '', '', '', '', '', M.toMajor(r.totals.net_tax_minor, cur)]);
    name = 'tax';
  } else if (report === 'z-history') {
    r = zOp(ctx, p);
    const cur = r.outlet.currency;
    const O = L('lib_outlets');
    out.push(['Z', 'Day', 'Register', 'Opened by', 'Closed by', 'Closed at', 'Float ' + cur, 'Expected ' + cur, 'Counted ' + cur, 'Difference ' + cur, 'Blind']);
    for (const x of r.shifts) {
      const lt = x.closed_at !== '' ? O.localTime(app, r.outlet.id, x.closed_at) : null;
      out.push([x.z_number, x.day, x.device_name, x.opened_by_name, x.closed_by_name, lt !== null ? lt.day + ' ' + lt.time : '', M.toMajor(x.float_minor, cur), M.toMajor(x.expected_minor, cur), M.toMajor(x.counted_minor, cur), M.toMajor(x.diff_minor, cur), x.blind ? 'yes' : 'no']);
    }
    name = 'z-history';
  } else {
    r = kitchenOp(ctx, p);
    out.push(['Station', 'Tickets', 'Average min', 'Median min', '90th percentile min', 'Longest min', 'Amber', 'Red']);
    const mins = (s) => Math.round(s / 6) / 10;
    for (const x of r.stations) out.push([x.name, x.tickets, mins(x.avg_secs), mins(x.median_secs), mins(x.p90_secs), mins(x.max_secs), x.amber, x.red]);
    name = 'kitchen-times';
  }
  const code = (r.outlet.code || r.outlet.name || 'outlet').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const span = r.period.from === r.period.to ? r.period.from : r.period.from + '_' + r.period.to;
  return { csv: util.csvText(out), filename: name + '-' + code + '-' + span + '.csv', rows: out.length - 1 };
}

module.exports = {
  KINDS: KINDS,
  REPORTS: REPORTS,
  salesOp: salesOp,
  exceptionsOp: exceptionsOp,
  taxOp: taxOp,
  zOp: zOp,
  kitchenOp: kitchenOp,
  exportOp: exportOp,
};
