/// <reference path="../pb_data/types.d.ts" />
/**
 * Reports v1 (home-reports): figures read from the register's write-once
 * sales record, never written back.
 *
 *   daySummary(app, outletId, day)   BUILD_SPEC 3.5: one trading day in short
 *   period(app, outlet, p)           the trading days a report covers (preset,
 *                                    day, or from and to) and its compare period
 *   totals(app, outletId, from, to)  net, gross, tax, checks, covers, discounts,
 *                                    comps, refunds, voids of trading days
 *   salesBy(app, outlet, from, to, by, filters)   one breakdown (hour, day,
 *                                    category, item, staff, mode, tender)
 *   src(app, outlet, from, to, kind, bind)        the facts of trading days as
 *                                    one SQL source (see below)
 *
 * Facts. Every figure is read from narrow fact rows of four kinds, worked
 * out from the sales by one derivation (FACTS): `sale` (one per sale: net,
 * total, tax, discounts, comps, service, tips, covers), `line` (one per sold
 * line: item, name, category, quantity, net before tax), `pay` (one per
 * payment: tender, amount, tips) and `tax` (one per tax line: rate, base,
 * tax). Each fact carries its trading day, the local hour and weekday, the
 * order type, the server and the tenders of its sale. A closed trading day
 * never changes, so its facts are kept in report_facts the first time a
 * report needs them; other days are derived from the sales on the fly with
 * the same SQL. A day that fails to cache is simply derived again.
 *
 * Definitions (the same words as the register's day figures):
 *   a sale counts on its trading day (sales.day, which honours the outlet's
 *   cutoff); training sales never count; a sale reversed by a reopen (a
 *   refund of kind reopen) is left out, its re-close counts instead.
 *   net    = what the sales took before tax and tips (after discounts and
 *            comps, with the service charge), less refunds before tax;
 *   gross  = what the sales took with tax, before refunds;
 *   item net = a line's share after discounts and comps, before tax.
 * Hours are the outlet's local wall hours (exact across daylight saving
 * changes) and run in trading order: the cutoff hour first.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

const I = (x) => 'CAST(COALESCE(' + x + ', 0) AS INTEGER)';
/**
 * Sales that count: not training, not reversed by a reopen. The unary plus
 * keeps SQLite off the (outlet, training, number) index so it reads the
 * (outlet, day) index: a day is a few hundred rows, the outlet all of them.
 */
const LIVE = "+s.training = 0 AND NOT EXISTS (SELECT 1 FROM refunds rv WHERE rv.sale = s.id AND rv.kind = 'reopen')";
/** Exceptions of training checks never count. */
const EX_LIVE = 'NOT EXISTS (SELECT 1 FROM checks ec WHERE ec.id = e.[[check]] AND ec.training = 1)';
/** Bump when the derivation changes: cached days of another version are worked out again. */
const FACTS_VERSION = 1;

const PRESETS = ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'custom'];
const BYS = ['hour', 'day', 'category', 'item', 'staff', 'mode', 'tender'];
const MODES = ['dine_in', 'takeaway', 'delivery', 'counter', 'tab', 'online', 'qr'];
const KINDS = ['sale', 'line', 'pay', 'tax'];
const MAX_SPAN = 400;

/* ------------------------------------------------------------- time */

function cutoffOf(rec) {
  const c = rec.getString('trading_cutoff');
  return u().isTime(c) ? c : '04:00';
}

function zoneOfRec(app, rec) {
  const util = u();
  const z = rec.getString('timezone');
  return util.isZone(z) ? z : util.zoneOf(app, rec.id);
}

/** A PocketBase date text for an instant ('2026-11-19 10:00:00.000Z'), comparable with stored dates. */
function pbDate(ms) {
  return new Date(ms).toISOString().replace('T', ' ');
}

/**
 * SQL for the outlet's offset from UTC in seconds at the moment held in `col`,
 * exact across daylight saving changes between instants a and b (ms): a CASE
 * on the change instants (found by bisection), or a constant.
 */
function offsetSql(zone, col, a, b) {
  const util = u();
  const segs = [];
  let t = a;
  let off = util.tzOffset(zone, a);
  const step = 6 * 3600000;
  while (t < b) {
    const n = Math.min(b, t + step);
    const o2 = util.tzOffset(zone, n);
    if (o2 !== off) {
      let lo = t;
      let hi = n;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (util.tzOffset(zone, mid) === off) lo = mid;
        else hi = mid;
      }
      segs.push({ until: hi, off: off });
      off = o2;
    }
    t = n;
  }
  if (segs.length === 0) return String(off * 60);
  let sql = 'CASE';
  for (const s of segs) sql += ' WHEN ' + col + " < '" + pbDate(s.until) + "' THEN " + s.off * 60;
  return sql + ' ELSE ' + off * 60 + ' END';
}

/** The UTC window (ms) around trading days from..to of an outlet, with a margin for early closes. */
function windowOf(app, rec, from, to) {
  const util = u();
  const zone = zoneOfRec(app, rec);
  const cut = cutoffOf(rec);
  return { zone: zone, a: util.utcOf(zone, from, cut) - 18 * 3600000, b: util.utcOf(zone, util.dayAdd(to, 1), cut) + 18 * 3600000 };
}

/** SQL for the local wall hour (0 to 23) of the moment in `col`. */
function hourSql(app, rec, col, from, to) {
  const w = windowOf(app, rec, from, to);
  return "((CAST(strftime('%s', " + col + ') AS INTEGER) + (' + offsetSql(w.zone, col, w.a, w.b) + ')) / 3600) % 24';
}

/** The cutoff's hour: the first hour of a trading day. */
function firstHour(rec) {
  return Number(cutoffOf(rec).slice(0, 2));
}

/** Hours in trading order from index `lo` to `hi` (indexes from the cutoff hour). */
function hourRange(rec, lo, hi) {
  const h0 = firstHour(rec);
  const out = [];
  for (let i = lo; i <= hi; i++) out.push((h0 + i) % 24);
  return out;
}

function hourIndex(rec, h) {
  return (h - firstHour(rec) + 24) % 24;
}

/* ------------------------------------------------------------ facts */

const COLS = ['outlet', 'day', 'kind', 'sale', 'closed_at', 'hour', 'weekday', 'mode', 'staff', 'tenders', 'key', 'name', 'grp', 'qty', 'covers', 'net', 'total', 'tax', 'discounts', 'comps', 'service', 'tips', 'rate', 'inclusive'];
const J = (v, k) => "json_extract(" + v + ", '$." + k + "')";
const ITEM = "COALESCE(" + J('l.value', 'item') + ", '')";

/**
 * The derivation of one kind of facts from the sales of the outlet whose
 * day matches `dayWhere` (an SQL condition on s.day): the select list in
 * COLS order, the tables and the condition.
 */
function derive(kind, hour, dayWhere) {
  // The tenders of the sale (",cash,card,") on sale and line facts, for the tender filter; a payment fact names its own.
  const tenders = kind === 'sale' || kind === 'line' ? "',' || COALESCE((SELECT group_concat(" + J('tp2.value', 'tender') + ", ',') FROM json_each(s.payments) tp2), '') || ','" : "''";
  const head = "s.outlet, s.day, '" + kind + "', s.id, s.closed_at, " + hour + ", CAST(strftime('%w', s.day) AS INTEGER), s.mode, COALESCE(s.staff, ''), " + tenders;
  const where = ' WHERE s.outlet = {:o} AND ' + dayWhere + ' AND ' + LIVE;
  if (kind === 'sale') return 'SELECT ' + head + ", '', s.staff_name, '', 0, s.covers, s.net_minor, s.total_minor, s.tax_minor, s.discount_minor, s.comp_minor, s.service_minor, s.tips_minor, 0, 0 FROM sales s" + where;
  if (kind === 'line') return 'SELECT ' + head + ', ' + ITEM + ", COALESCE(" + J('l.value', 'name') + ", ''), COALESCE(mi.category, ''), " + I(J('l.value', 'qty')) + ', 0, ' + I(J('l.value', 'net') + ' - COALESCE(' + J('l.value', 'tax_included') + ', 0)') + ', 0, 0, 0, 0, 0, 0, 0, 0 FROM sales s, json_each(s.lines) l LEFT JOIN menu_items mi ON mi.id = ' + ITEM + where;
  if (kind === 'pay') return 'SELECT ' + head + ', COALESCE(' + J('tp.value', 'tender') + ", ''), COALESCE(" + J('tp.value', 'tender_name') + ", ''), COALESCE(" + J('tp.value', 'kind') + ", ''), 1, 0, 0, " + I(J('tp.value', 'amount_minor')) + ', 0, 0, 0, 0, ' + I(J('tp.value', 'tip_minor')) + ', 0, 0 FROM sales s, json_each(s.payments) tp' + where;
  return 'SELECT ' + head + ', COALESCE(' + J('tx.value', 'key') + ", ''), COALESCE(" + J('tx.value', 'name') + ", ''), COALESCE(" + J('tx.value', 'label') + ", ''), 0, 0, " + I(J('tx.value', 'base_minor')) + ', 0, ' + I(J('tx.value', 'tax_minor')) + ', 0, 0, 0, 0, COALESCE(' + J('tx.value', 'rate_bp') + ', 0), CASE WHEN ' + J('tx.value', 'inclusive') + ' THEN 1 ELSE 0 END FROM sales s, json_each(s.tax) tx' + where;
}

/** Work out and keep the facts of one closed trading day (all four kinds), once. */
function cacheDay(app, rec, day) {
  const util = u();
  const hour = hourSql(app, rec, 's.closed_at', day, day);
  const now = util.nowIso();
  app.runInTransaction((tx) => {
    const have = util.one(tx, 'SELECT version FROM report_days WHERE outlet = {:o} AND day = {:d}', { version: 0 }, { o: rec.id, d: day });
    if (have !== null && have.version === FACTS_VERSION) return;
    util.exec(tx, 'DELETE FROM report_facts WHERE outlet = {:o} AND day = {:d}', { o: rec.id, d: day });
    for (const k of KINDS) util.exec(tx, 'INSERT INTO report_facts (' + COLS.map((c) => '[[' + c + ']]').join(', ') + ', created, updated) SELECT q.*, {:now}, {:now} FROM (' + derive(k, hour, 's.day = {:d}') + ') q', { o: rec.id, d: day, now: now });
    const n = util.count(tx, 'SELECT COUNT(*) AS n FROM report_facts WHERE outlet = {:o} AND day = {:d}', { o: rec.id, d: day });
    if (have !== null) util.exec(tx, 'UPDATE report_days SET version = {:v}, facts = {:n}, built = {:now}, updated = {:now} WHERE outlet = {:o} AND day = {:d}', { v: FACTS_VERSION, n: n, now: now, o: rec.id, d: day });
    else util.exec(tx, 'INSERT INTO report_days (outlet, day, version, facts, built, created, updated) VALUES ({:o}, {:d}, {:v}, {:n}, {:now}, {:now}, {:now})', { o: rec.id, d: day, v: FACTS_VERSION, n: n, now: now });
  });
}

/** day.closed { outlet, day }: work out the closed day's facts now (inside the close; a failure leaves it to the first read). */
function onDayClosed(ctx, payload) {
  const rec = u().byId(ctx.app, 'outlets', String((payload && payload.outlet) || ''));
  if (rec === null || !u().isDay(String(payload.day || ''))) return null;
  cacheDay(ctx.app, rec, payload.day);
  return { cached: payload.day };
}

/** The cached days of trading days from..to, after caching the closed days that are not yet. */
function cachedDays(app, rec, from, to) {
  const util = u();
  const todo = util.rows(app, "SELECT d.day AS day FROM days d WHERE d.outlet = {:o} AND d.status = 'closed' AND d.day >= {:f} AND d.day <= {:t} AND NOT EXISTS (SELECT 1 FROM report_days r WHERE r.outlet = d.outlet AND r.day = d.day AND r.version = {:v})", { day: '' }, { o: rec.id, f: from, t: to, v: FACTS_VERSION });
  for (const r of todo) {
    try {
      cacheDay(app, rec, r.day);
    } catch (err) {
      console.error('[ro] reports: caching ' + r.day + ' failed (read from the sales instead):', err);
    }
  }
  const out = {};
  for (const r of util.rows(app, 'SELECT day FROM report_days WHERE outlet = {:o} AND day >= {:f} AND day <= {:t} AND version = {:v}', { day: '' }, { o: rec.id, f: from, t: to, v: FACTS_VERSION })) out[r.day] = true;
  return out;
}

/**
 * The facts of one kind for trading days from..to as an SQL source
 * "(...)" with the columns of COLS: the cached days from report_facts and
 * the others derived from the sales. Adds its binds (o, f, t) to `bind`.
 */
function src(app, rec, from, to, kind, bind) {
  const util = u();
  bind.o = rec.id;
  bind.f = from;
  bind.t = to;
  const cached = cachedDays(app, rec, from, to);
  const open = [];
  for (let d = from; d <= to; d = util.dayAdd(d, 1)) if (cached[d] !== true) open.push(d);
  const parts = [];
  if (open.length < util.daysBetween(from, to) + 1) parts.push('SELECT ' + COLS.map((c) => '[[' + c + ']]').join(', ') + " FROM report_facts WHERE outlet = {:o} AND kind = '" + kind + "' AND day >= {:f} AND day <= {:t}");
  if (open.length > 0) parts.push('SELECT * FROM (' + derive(kind, hourSql(app, rec, 's.closed_at', from, to), 's.day IN (' + open.map((d) => "'" + d + "'").join(', ') + ')') + ')');
  // Name the derived columns (a UNION takes the first part's names).
  const named = 'SELECT ' + COLS.map((c, i) => 'column' + (i + 1) + ' AS [[' + c + ']]').join(', ');
  if (parts.length === 1 && open.length === 0) return '(' + parts[0] + ')';
  return '(' + named + ' FROM (VALUES (' + COLS.map(() => 'NULL').join(', ') + ')) WHERE 0 UNION ALL ' + parts.join(' UNION ALL ') + ')';
}

/* ----------------------------------------------------------- periods */

function weekStartOf(day, ws) {
  const util = u();
  return util.dayAdd(day, -((util.weekday(day) - ws + 7) % 7));
}

/** The compare period of from..to: a week before for up to seven days, the month before for a month from its first day, else the same length just before. */
function compareOf(from, to) {
  const util = u();
  const span = util.daysBetween(from, to) + 1;
  if (span <= 7) return { from: util.dayAdd(from, -7), to: util.dayAdd(to, -7) };
  if (from.slice(8) === '01' && from.slice(0, 7) === to.slice(0, 7)) {
    const pf = util.addMonths(from, -1);
    return { from: pf, to: to === util.monthEnd(to) ? util.monthEnd(pf) : util.addMonths(to, -1) };
  }
  return { from: util.dayAdd(from, -span), to: util.dayAdd(to, -span) };
}

/**
 * The trading days a report covers: `day`, or `from` and `to`, or a preset
 * (`period`: today, yesterday, this_week, last_week, this_month, last_month;
 * default today) in the outlet's own trading day; weeks start on `week_start`
 * (0 Sunday to 6, default 1). With `compare`, the compare period too.
 */
function period(app, rec, p) {
  const util = u();
  const today = L('lib_outlets').today(app, rec.id);
  const ws = util.int(p, 'week_start', 1, 0, 6);
  let preset = util.oneOf(p, 'period', PRESETS, '');
  let from = util.day(p, 'from', '');
  let to = util.day(p, 'to', '');
  const day = util.day(p, 'day', '');
  if (day !== '') {
    from = day;
    to = day;
    preset = 'custom';
  } else if (from !== '' || to !== '') {
    if (from === '') from = to;
    if (to === '') to = from;
    preset = 'custom';
  } else {
    if (preset === '' || preset === 'custom') preset = 'today';
    if (preset === 'today') from = to = today;
    else if (preset === 'yesterday') from = to = util.dayAdd(today, -1);
    else if (preset === 'this_week') {
      from = weekStartOf(today, ws);
      to = today;
    } else if (preset === 'last_week') {
      to = util.dayAdd(weekStartOf(today, ws), -1);
      from = util.dayAdd(to, -6);
    } else if (preset === 'this_month') {
      from = today.slice(0, 7) + '-01';
      to = today;
    } else {
      from = util.addMonths(today.slice(0, 7) + '-01', -1);
      to = util.monthEnd(from);
    }
  }
  if (from > to) throw util.fail(400, 'from must be on or before to.', 'invalid_param', { param: 'from' });
  if (util.daysBetween(from, to) + 1 > MAX_SPAN) throw util.fail(400, 'A report covers at most ' + MAX_SPAN + ' days.', 'invalid_param', { param: 'to' });
  const cmp = util.bool(p, 'compare', false) ? compareOf(from, to) : null;
  return { preset: preset, from: from, to: to, days: util.daysBetween(from, to) + 1, today: today, week_start: ws, compare: cmp };
}

/* ------------------------------------------------------------ totals */

/** The figures of trading days from..to of an outlet (see the header for the words). */
function totals(app, outletId, from, to) {
  const util = u();
  const rec = app.findRecordById('outlets', outletId);
  const bind = {};
  const s = util.one(
    app,
    'SELECT COUNT(*) AS n, ' + I('SUM(x.net)') + ' AS net, ' + I('SUM(x.total)') + ' AS total, ' + I('SUM(x.tax)') + ' AS tax, ' + I('SUM(x.discounts)') + ' AS discounts, ' + I('SUM(x.comps)') + ' AS comps, ' + I('SUM(x.service)') + ' AS service, ' + I('SUM(x.tips)') + ' AS tips, ' + I('SUM(x.covers)') + ' AS covers FROM ' + src(app, rec, from, to, 'sale', bind) + ' x',
    { n: 0, net: 0, total: 0, tax: 0, discounts: 0, comps: 0, service: 0, tips: 0, covers: 0 },
    bind,
  );
  const rf = util.one(app, 'SELECT COUNT(*) AS n, ' + I('SUM(amount_minor)') + ' AS amount, ' + I('SUM(tax_minor)') + " AS tax FROM refunds WHERE outlet = {:o} AND day >= {:f} AND day <= {:t} AND +training = 0 AND kind != 'reopen'", { n: 0, amount: 0, tax: 0 }, { o: outletId, f: from, t: to });
  const ex = util.rows(app, 'SELECT e.kind AS kind, COUNT(*) AS n, ' + I('SUM(e.amount_minor)') + ' AS amount FROM exceptions e WHERE e.outlet = {:o} AND e.day >= {:f} AND e.day <= {:t} AND ' + EX_LIVE + ' GROUP BY e.kind', { kind: '', n: 0, amount: 0 }, { o: outletId, f: from, t: to });
  const exOf = (k) => ex.filter((x) => x.kind === k)[0] || { n: 0, amount: 0 };
  const net = s.net - (rf.amount - rf.tax);
  return {
    checks: s.n,
    covers: s.covers,
    net_minor: net,
    gross_minor: s.total,
    total_minor: s.total - rf.amount,
    tax_minor: s.tax - rf.tax,
    discounts_minor: s.discounts,
    comps_minor: s.comps,
    service_minor: s.service,
    tips_minor: s.tips,
    refunds_minor: rf.amount,
    refunds: rf.n,
    avg_check_minor: s.n > 0 ? Math.round(net / s.n) : 0,
    avg_cover_minor: s.covers > 0 ? Math.round(net / s.covers) : 0,
    voids_minor: exOf('void').amount,
    voids: exOf('void').n,
    comps: exOf('comp').n,
    discounts: exOf('discount').n,
    no_sales: exOf('no_sale').n,
  };
}

/* ------------------------------------------------------- breakdowns */

const NONE = { hour: null, weekday: null, mode: '', staff: '', tender: '', category: '', item: '' };

/** Read the drill-down filters (each optional): hour, weekday, mode, staff, tender, category, item. */
function filtersOf(p) {
  const util = u();
  return {
    hour: util.int(p, 'hour', null, 0, 23),
    weekday: util.int(p, 'weekday', null, 0, 6),
    mode: util.oneOf(p, 'mode', MODES, ''),
    staff: util.str(p, 'staff', ''),
    tender: util.str(p, 'tender', ''),
    category: util.str(p, 'category', ''),
    item: util.str(p, 'item', ''),
  };
}

function lineFiltered(f) {
  return f.item !== '' || f.category !== '';
}

/**
 * Conditions on a fact source `x` for the filters (and their binds): the
 * sale filters on any kind (a pay fact names its own tender), the line
 * filters on line facts, or (other kinds) on the sales that hold such a line.
 */
function where(app, rec, from, to, f, kind, bind) {
  const w = [];
  if (f.hour !== null) {
    w.push('x.hour = {:hh}');
    bind.hh = f.hour;
  }
  if (f.weekday !== null) {
    w.push('x.weekday = {:wd}');
    bind.wd = f.weekday;
  }
  if (f.mode !== '') {
    w.push('x.mode = {:md}');
    bind.md = f.mode;
  }
  if (f.staff !== '') {
    w.push('x.staff = {:st}');
    bind.st = f.staff;
  }
  if (f.tender !== '') {
    w.push(kind === 'pay' ? 'x.[[key]] = {:tn}' : "instr(x.tenders, ',' || {:tn} || ',') > 0");
    bind.tn = f.tender;
  }
  if (lineFiltered(f)) {
    const lw = [];
    if (f.item !== '') {
      lw.push('y.[[key]] = {:it}');
      bind.it = f.item;
    }
    if (f.category !== '') {
      lw.push('y.grp = {:ca}');
      bind.ca = f.category;
    }
    if (kind === 'line') w.push(lw.join(' AND ').replace(/y\./g, 'x.'));
    else w.push('x.sale IN (SELECT y.sale FROM ' + src(app, rec, from, to, 'line', bind) + ' y WHERE ' + lw.join(' AND ') + ')');
  }
  return w.length > 0 ? ' WHERE ' + w.join(' AND ') : '';
}

/**
 * One breakdown of the sales of trading days from..to: rows of
 * { key, label, net_minor, checks, covers, qty } (qty for categories and
 * items or with a line filter; tenders carry kind, count, amount and tips).
 * With a category or item filter the figures are those lines' own.
 */
function salesBy(app, rec, from, to, by, f) {
  const util = u();
  const bind = {};
  if (by === 'tender') {
    return util
      .rows(app, 'SELECT x.[[key]] AS k, MAX(x.name) AS label, MAX(x.grp) AS kind, COUNT(*) AS n, ' + I('SUM(x.total)') + ' AS amount, ' + I('SUM(x.tips)') + ' AS tips FROM ' + src(app, rec, from, to, 'pay', bind) + ' x' + where(app, rec, from, to, f, 'pay', bind) + ' GROUP BY x.[[key]] ORDER BY amount DESC', { k: '', label: '', kind: '', n: 0, amount: 0, tips: 0 }, bind)
      .map((r) => ({ key: r.k, label: r.label !== '' ? r.label : r.k, kind: r.kind, count: r.n, amount_minor: r.amount, tips_minor: r.tips, net_minor: r.amount }));
  }
  const lines = by === 'category' || by === 'item' || lineFiltered(f);
  const kind = lines ? 'line' : 'sale';
  const key = { hour: 'x.hour', day: 'x.day', mode: 'x.mode', staff: 'x.staff', category: 'x.grp', item: 'x.[[key]]' }[by];
  const label = by === 'staff' ? (lines ? "''" : 'MAX(x.name)') : by === 'item' ? 'MAX(x.name)' : "''";
  const measures = lines ? I('SUM(x.net)') + ' AS net, COUNT(DISTINCT x.sale) AS n, 0 AS covers, ' + I('SUM(x.qty)') + ' AS qty' : I('SUM(x.net)') + ' AS net, COUNT(*) AS n, ' + I('SUM(x.covers)') + ' AS covers, 0 AS qty';
  let sql = 'SELECT ' + key + ' AS k, ' + label + ' AS label, ' + measures + ' FROM ' + src(app, rec, from, to, kind, bind) + ' x' + where(app, rec, from, to, f, kind, bind) + ' GROUP BY ' + key;
  if (by === 'category') sql = "SELECT q.k AS k, COALESCE(mc.name, '') AS label, q.net AS net, q.n AS n, q.covers AS covers, q.qty AS qty FROM (" + sql + ') q LEFT JOIN menu_categories mc ON mc.id = q.k';
  const isNum = by === 'hour';
  const rows = util.rows(app, sql, { k: isNum ? 0 : '', label: '', net: 0, n: 0, covers: 0, qty: 0 }, bind);
  // A server's name: the latest name on their sales (line facts do not carry it).
  if (by === 'staff' && lines) {
    for (const r of rows) {
      const s = r.k !== '' ? util.byId(app, 'staff', String(r.k)) : null;
      r.label = s !== null ? s.getString('name') : '';
    }
  }
  return rows.map((r) => ({ key: isNum ? r.k : String(r.k), label: r.label, net_minor: r.net, checks: r.n, covers: r.covers, qty: r.qty }));
}

/** Sales of trading days by two keys (day and mode for the stacked chart; weekday and hour for the heat strip). */
function salesBy2(app, rec, from, to, k1, k2, f) {
  const util = u();
  const bind = {};
  const kind = lineFiltered(f) ? 'line' : 'sale';
  const isNum = (k) => k === 'hour' || k === 'weekday';
  return util.rows(app, 'SELECT x.' + k1 + ' AS a, x.' + k2 + ' AS b, ' + I('SUM(x.net)') + ' AS net FROM ' + src(app, rec, from, to, kind, bind) + ' x' + where(app, rec, from, to, f, kind, bind) + ' GROUP BY x.' + k1 + ', x.' + k2, { a: isNum(k1) ? 0 : '', b: isNum(k2) ? 0 : '', net: 0 }, bind);
}

/** Names for the filters in force (category, item, staff, tender), so a screen can show them. */
function filterLabels(app, rec, f) {
  const util = u();
  const out = {};
  if (f.category !== '') {
    const c = util.byId(app, 'menu_categories', f.category);
    out.category = c !== null ? c.getString('name') : '';
  }
  if (f.item !== '') {
    const i = util.byId(app, 'menu_items', f.item);
    out.item = i !== null ? i.getString('name') : '';
  }
  if (f.staff !== '') {
    const s = util.byId(app, 'staff', f.staff);
    out.staff = s !== null ? s.getString('display_name') || s.getString('name') : '';
  }
  if (f.tender !== '') {
    const t = (util.jsonOf(rec, 'tenders', []) || []).filter((x) => x && x.code === f.tender)[0];
    out.tender = t ? t.name || t.code : f.tender;
  }
  return out;
}

/* -------------------------------------------------------- day summary */

/**
 * BUILD_SPEC 3.5: one trading day of an outlet in short. by_hour in trading
 * order (local hours), by_channel by order type, the top ten items by net.
 * labour_minor is the worked labour cost of the day from the time clock
 * (lib_team.labourCost actual_minor; 0 without punches).
 */
function daySummary(app, outletId, day) {
  const util = u();
  const rec = app.findRecordById('outlets', outletId);
  const tot = totals(app, outletId, day, day);
  const hours = salesBy(app, rec, day, day, 'hour', NONE).sort((a, b) => hourIndex(rec, a.key) - hourIndex(rec, b.key));
  const ch = salesBy(app, rec, day, day, 'mode', NONE).sort((a, b) => b.net_minor - a.net_minor);
  const items = salesBy(app, rec, day, day, 'item', NONE)
    .sort((a, b) => b.net_minor - a.net_minor || b.qty - a.qty)
    .slice(0, 10);
  return {
    outlet: outletId,
    outlet_name: rec.getString('name'),
    currency: rec.getString('currency'),
    day: day,
    weekday: util.weekday(day),
    net_minor: tot.net_minor,
    gross_minor: tot.gross_minor,
    tax_minor: tot.tax_minor,
    covers: tot.covers,
    checks: tot.checks,
    avg_check_minor: tot.avg_check_minor,
    refunds_minor: tot.refunds_minor,
    tips_minor: tot.tips_minor,
    service_minor: tot.service_minor,
    by_hour: hours.map((h) => ({ hour: h.key, net_minor: h.net_minor, checks: h.checks, covers: h.covers })),
    by_channel: ch.map((c) => ({ mode: c.key, net_minor: c.net_minor, checks: c.checks, covers: c.covers })),
    top_items: items.map((i) => ({ item: i.key, name: i.label, qty: i.qty, net_minor: i.net_minor })),
    voids_minor: tot.voids_minor,
    voids: tot.voids,
    comps_minor: tot.comps_minor,
    comps: tot.comps,
    discounts_minor: tot.discounts_minor,
    discounts: tot.discounts,
    labour_minor: L('lib_team').labourCost(app, outletId, day, day).actual_minor,
  };
}

/** reports.day: one trading day in short (default the outlet's today). */
function dayOp(ctx, p) {
  const util = u();
  const rec = L('lib_outlets').outletOf(ctx, p);
  const day = util.day(p, 'day', '') || L('lib_outlets').today(ctx.app, rec.id);
  return daySummary(ctx.app, rec.id, day);
}

/** The outlet facts every report answers with. */
function outletFacts(app, rec) {
  const util = u();
  const k = util.jsonOf(rec, 'kitchen', {}) || {};
  return {
    id: rec.id,
    name: rec.getString('name'),
    code: rec.getString('code'),
    currency: rec.getString('currency'),
    timezone: zoneOfRec(app, rec),
    locale: rec.getString('locale'),
    trading_cutoff: cutoffOf(rec),
    first_hour: firstHour(rec),
    kitchen: { amber_min: Number(k.amber_min) > 0 ? Number(k.amber_min) : 8, red_min: Number(k.red_min) > 0 ? Number(k.red_min) : 15 },
  };
}

module.exports = {
  I: I,
  LIVE: LIVE,
  EX_LIVE: EX_LIVE,
  FACTS_VERSION: FACTS_VERSION,
  BYS: BYS,
  MODES: MODES,
  NONE: NONE,
  PRESETS: PRESETS,
  pbDate: pbDate,
  offsetSql: offsetSql,
  windowOf: windowOf,
  hourSql: hourSql,
  firstHour: firstHour,
  hourRange: hourRange,
  hourIndex: hourIndex,
  cutoffOf: cutoffOf,
  zoneOfRec: zoneOfRec,
  derive: derive,
  cacheDay: cacheDay,
  onDayClosed: onDayClosed,
  cachedDays: cachedDays,
  src: src,
  compareOf: compareOf,
  period: period,
  totals: totals,
  filtersOf: filtersOf,
  where: where,
  salesBy: salesBy,
  salesBy2: salesBy2,
  filterLabels: filterLabels,
  daySummary: daySummary,
  dayOp: dayOp,
  outletFacts: outletFacts,
};
