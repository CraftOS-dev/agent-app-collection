/// <reference path="../pb_data/types.d.ts" />
/**
 * Labour settings per outlet (the country pack and its jurisdiction, the
 * owner's overrides, the week start, the labour target and its band, the
 * time clock's geofence and grace, the rules that block publishing) and
 * the labour figures Home and the reports read: today against the target,
 * and scheduled against worked hours and cost by day.
 */

const TARGET_KINDS = ['pct', 'splh'];
const REOPEN = "id NOT IN (SELECT sale FROM refunds WHERE kind = 'reopen')";

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function T() {
  return L('lib_team');
}
function R() {
  return L('lib_team_rules');
}

/** labour.settings: the outlet's labour settings with the pack's rules, the owner's overrides and the rules in force. */
function settingsOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const s = T().settingsOf(app, outlet.id);
  const today = L('lib_outlets').today(app, outlet.id);
  const pack = R().resolve(T().packs(), s.country, s.region, {}, today);
  const live = R().resolve(T().packs(), s.country, s.region, s.overrides, today);
  const countries = Object.keys(T().packs().packs || {}).map((k) => ({ code: k, name: T().packs().packs[k].name, verified: T().packs().packs[k].verified === true }));
  return {
    outlet: outlet.id,
    currency: outlet.getString('currency'),
    country: s.country,
    region: s.region,
    regions: pack.regions,
    countries: countries,
    pack: { name: pack.name, verified: pack.verified, basis: pack.basis, sources: pack.sources, rules: pack.rules, week_start: pack.week_start, known: pack.country !== '' },
    overrides: s.overrides,
    rules: live.rules,
    origin: live.origin,
    week_start: s.week_start,
    targets: s.targets,
    clock: s.clock,
    blocking: s.blocking,
    codes: R().CODES,
    saved: s.id !== '',
    can: { edit: !ctx.isAgent && L('lib_auth').can(ctx, 'team', 'edit') },
    today: today,
    updated: s.id !== '' ? util.byId(app, 'labour_settings', s.id).getString('updated') : '',
  };
}

function minutesOrNull(v, name) {
  if (v === null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 10080) throw u().fail(400, 'rules.' + name + ' is minutes (0 to 10080) or null.', 'invalid_param', { param: 'rules' });
  return Math.round(n);
}

/** Check an overrides object: only the engine's keys, with sane values. */
function readOverrides(raw) {
  const util = u();
  const out = {};
  for (const k of Object.keys(raw)) {
    if (R().RULE_KEYS.indexOf(k) < 0) throw util.fail(400, 'rules.' + k + ' is not a labour rule. Rules: ' + R().RULE_KEYS.join(', '), 'invalid_param', { param: 'rules' });
    const v = raw[k];
    if (['normal_day_min', 'max_day_min', 'max_span_min', 'max_week_min', 'min_rest_min'].indexOf(k) >= 0) out[k] = minutesOrNull(v, k);
    else if (k === 'notice_days') out[k] = v === null ? null : Math.max(0, Math.min(60, Math.round(Number(v) || 0)));
    else if (k === 'notice_pay') out[k] = v === true;
    else if (k === 'ot') {
      if (!Array.isArray(v)) throw util.fail(400, 'rules.ot is a list of { when, threshold_min, multiplier }.', 'invalid_param', { param: 'rules' });
      out[k] = v.slice(0, 6).map((t) => {
        if (!t || ['daily_over', 'weekly_over'].indexOf(t.when) < 0) throw util.fail(400, 'rules.ot: when is daily_over or weekly_over.', 'invalid_param', { param: 'rules' });
        const m = Number(t.multiplier);
        if (!Number.isFinite(m) || m < 1 || m > 5) throw util.fail(400, 'rules.ot: multiplier is 1 to 5.', 'invalid_param', { param: 'rules' });
        return { when: t.when, threshold_min: minutesOrNull(t.threshold_min, 'ot.threshold_min'), multiplier: m };
      });
    } else if (k === 'breaks') {
      if (!Array.isArray(v)) throw util.fail(400, 'rules.breaks is a list of { after_min, break_min, paid, premium_hours }.', 'invalid_param', { param: 'rules' });
      out[k] = v.slice(0, 6).map((b) => ({ after_min: minutesOrNull(b && b.after_min, 'breaks.after_min'), break_min: minutesOrNull(b && b.break_min, 'breaks.break_min'), paid: b && b.paid === true, premium_hours: b && typeof b.premium_hours === 'number' ? b.premium_hours : null }));
    } else if (k === 'holiday') {
      out[k] = v === null ? null : { multiplier: Number(v.multiplier) || 1, ot_multiplier: v.ot_multiplier === null || v.ot_multiplier === undefined ? null : Number(v.ot_multiplier) };
    } else if (k === 'minor') {
      out[k] = v === null ? null : { under_age: Math.max(10, Math.min(21, Math.round(Number(v.under_age) || 18))), max_day_min: minutesOrNull(v.max_day_min === undefined ? null : v.max_day_min, 'minor.max_day_min'), max_week_min: minutesOrNull(v.max_week_min === undefined ? null : v.max_week_min, 'minor.max_week_min'), latest_end: util.isTime(v.latest_end) ? v.latest_end : null };
    }
  }
  return out;
}

/** labour.save: jurisdiction, overrides (or reset), week start, target, the time clock, blocking rules. */
function saveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const cur = T().settingsOf(app, outlet.id);
  let r = T().settingsRec(app, outlet.id);
  if (r === null) {
    r = util.newRecord(app, 'labour_settings');
    r.set('outlet', outlet.id);
    r.set('country', cur.country);
    r.set('rules', {});
    r.set('week_start', cur.week_start);
    r.set('targets', cur.targets);
    r.set('clock', cur.clock);
    r.set('blocking', []);
  }
  const before = T().settingsOf(app, outlet.id);
  if (util.has(p, 'country')) {
    const c = util.str(p, 'country', '').toUpperCase();
    if (c !== '' && !/^[A-Z]{2}$/.test(c)) throw util.fail(400, 'country is a two-letter code.', 'invalid_param', { param: 'country' });
    r.set('country', c || outlet.getString('country'));
  }
  if (util.has(p, 'region')) {
    const reg = util.str(p, 'region', '');
    const pack = (T().packs().packs || {})[r.getString('country') || cur.country] || {};
    if (reg !== '' && !(pack.regions || {})[reg]) throw util.fail(400, 'No jurisdiction ' + reg + ' for ' + (r.getString('country') || cur.country) + '. Run labour.settings for the list.', 'invalid_param', { param: 'region' });
    r.set('region', reg);
  }
  const ov = util.obj(p, 'rules');
  const reset = util.list(p, 'reset');
  if (ov !== undefined || reset !== undefined) {
    const next = Object.assign({}, util.jsonOf(r, 'rules', {}) || {}, ov !== undefined ? readOverrides(ov) : {});
    for (const k of reset || []) delete next[k];
    r.set('rules', next);
  }
  const ws = util.int(p, 'week_start', null, 0, 6);
  if (ws !== null) r.set('week_start', ws);
  const tg = util.obj(p, 'targets');
  if (tg !== undefined) {
    if (TARGET_KINDS.indexOf(tg.kind) < 0) throw util.fail(400, 'targets.kind is pct or splh.', 'invalid_param', { param: 'targets' });
    const value = Math.round(Number(tg.value));
    if (!(value > 0)) throw util.fail(400, 'targets.value is above 0 (basis points for pct, minor units an hour for splh).', 'invalid_param', { param: 'targets' });
    const band = tg.band === undefined || tg.band === null ? (tg.kind === 'pct' ? 200 : 1000) : Math.round(Number(tg.band));
    r.set('targets', { kind: tg.kind, value: value, band: band >= 0 ? band : 0 });
  }
  const ck = util.obj(p, 'clock');
  if (ck !== undefined) {
    const next = Object.assign({}, cur.clock);
    if (ck.lat === null || ck.lng === null) {
      next.lat = null;
      next.lng = null;
    } else if (ck.lat !== undefined || ck.lng !== undefined) {
      const lat = Number(ck.lat);
      const lng = Number(ck.lng);
      if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) throw util.fail(400, 'clock.lat and clock.lng are a point on the map.', 'invalid_param', { param: 'clock' });
      next.lat = lat;
      next.lng = lng;
    }
    if (ck.radius_m !== undefined) next.radius_m = Math.max(10, Math.min(5000, Math.round(Number(ck.radius_m) || 46)));
    if (ck.missed_after_min !== undefined) next.missed_after_min = Math.max(5, Math.min(720, Math.round(Number(ck.missed_after_min) || 60)));
    if (ck.open_hours !== undefined) next.open_hours = Math.max(4, Math.min(24, Math.round(Number(ck.open_hours) || 14)));
    r.set('clock', next);
  }
  const bl = util.list(p, 'blocking');
  if (bl !== undefined) {
    for (const c of bl) if (R().CODES.indexOf(c) < 0) throw util.fail(400, 'blocking: ' + c + ' is not a warning. Warnings: ' + R().CODES.join(', '), 'invalid_param', { param: 'blocking' });
    r.set('blocking', bl);
  }
  app.save(r);
  ctx.auditInfo = { collection: 'labour_settings', record: r.id, outlet: outlet.id, summary: 'Labour settings of ' + outlet.getString('name') + ' saved', before: before, after: T().settingsOf(app, outlet.id) };
  return settingsOp(ctx, { outlet: outlet.id });
}

/** Net sales per trading day of an outlet (reversed sales left out). */
function salesByDay(app, outletId, from, to) {
  const out = {};
  for (const r of u().rows(app, 'SELECT day, COALESCE(SUM(CAST(net_minor AS INTEGER)), 0) AS net FROM sales WHERE outlet = {:o} AND day >= {:a} AND day <= {:b} AND +training = 0 AND ' + REOPEN + ' GROUP BY day', { day: '', net: 0 }, { o: outletId, a: from, b: to })) out[r.day] = r.net;
  return out;
}

/** labour.today: today's scheduled and worked hours, who is on, and labour cost against sales and the target. */
function todayOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const day = L('lib_outlets').today(app, outlet.id);
  const lc = T().labourCost(app, outlet.id, day, day);
  const sales = salesByDay(app, outlet.id, day, day)[day] || 0;
  const s = T().settingsOf(app, outlet.id);
  const wr = T().weekRec(app, outlet.id, T().weekOf(day, s.week_start));
  const target = Object.assign({}, s.targets, wr ? util.jsonOf(wr, 'labour_target', {}) || {} : {});
  const fc = T().forecast(app, outlet.id, day).by_day[0];
  const pct = sales > 0 ? Math.round((lc.actual_minor * 10000) / sales) : null;
  const splh = lc.minutes_actual > 0 ? Math.round((sales * 60) / lc.minutes_actual) : null;
  const cost = T().canCost(ctx) || L('lib_auth').can(ctx, 'reports', 'view');
  const board = L('lib_team_clock').boardOp(ctx, { outlet: outlet.id });
  const out = {
    outlet: outlet.id,
    currency: outlet.getString('currency'),
    day: day,
    scheduled_min: lc.minutes_scheduled,
    actual_min: lc.minutes_actual,
    on_now: board.on.length,
    late: board.late.length,
    sales_minor: sales,
    forecast_minor: fc.sales_minor,
    target: target,
    splh_minor: splh,
    has_shifts: lc.minutes_scheduled > 0 || lc.minutes_actual > 0,
  };
  if (cost) {
    out.scheduled_cost_minor = lc.scheduled_minor;
    out.actual_cost_minor = lc.actual_minor;
    out.pct_bp = pct;
    out.status = T().bandStatus(target, pct, splh);
  } else out.status = target.kind === 'splh' ? T().bandStatus(target, null, splh) : 'none';
  return out;
}

/** labour.cost: the labourCost contract for a range (Home and the reports). */
function costOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const today = L('lib_outlets').today(ctx.app, outlet.id);
  const to = util.day(p, 'to', today);
  const from = util.day(p, 'from', to);
  if (util.daysBetween(from, to) > 92 || to < from) throw util.fail(400, 'A range of up to 92 days, from before to.', 'invalid_param', { param: 'from' });
  const lc = T().labourCost(ctx.app, outlet.id, from, to);
  delete lc.by_day;
  if (!(T().canCost(ctx) || L('lib_auth').can(ctx, 'reports', 'view'))) {
    delete lc.scheduled_minor;
    delete lc.actual_minor;
  }
  return Object.assign({ from: from, to: to }, lc);
}

const PRESETS = ['today', 'yesterday', 'this_week', 'last_week', 'this_month'];

/** The period of a report call: --from/--to, or a preset (as the Reports place), and the period it is compared with. */
function periodOf(app, outletId, p) {
  const util = u();
  const today = L('lib_outlets').today(app, outletId);
  const ws = util.int(p, 'week_start', T().weekStartOf(app, outletId), 0, 6);
  let from = util.day(p, 'from', '');
  let to = util.day(p, 'to', '');
  let preset = '';
  if (from === '') {
    preset = util.oneOf(p, 'period', PRESETS, '');
    const start = util.dayAdd(today, -((util.weekday(today) - ws + 7) % 7));
    if (preset === 'today') from = to = today;
    else if (preset === 'yesterday') from = to = util.dayAdd(today, -1);
    else if (preset === 'this_week') {
      from = start;
      to = today;
    } else if (preset === 'last_week') {
      from = util.dayAdd(start, -7);
      to = util.dayAdd(start, -1);
    } else if (preset === 'this_month') {
      from = today.slice(0, 8) + '01';
      to = today;
    } else {
      to = today;
      from = util.dayAdd(today, -13);
    }
  }
  if (to === '') to = from;
  if (to < from || util.daysBetween(from, to) > 92) throw util.fail(400, 'A range of up to 92 days, from before to.', 'invalid_param', { param: 'from' });
  const days = util.daysBetween(from, to) + 1;
  const back = days <= 7 ? 7 : days;
  const compare = util.bool(p, 'compare', false) ? { from: util.dayAdd(from, -back), to: util.dayAdd(to, -back) } : null;
  return { preset: preset, from: from, to: to, days: days, today: today, week_start: ws, compare: compare };
}

/** labour.report: by day, sales against scheduled and worked hours, labour cost and percent, SPLH and overtime. */
function reportOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const today = L('lib_outlets').today(app, outlet.id);
  const period = periodOf(app, outlet.id, p);
  const from = period.from;
  const to = period.to;
  const s = T().settingsOf(app, outlet.id);
  const res = R().resolve(T().packs(), s.country, s.region, s.overrides, from);
  const lc = T().labourCost(app, outlet.id, from, to);
  const sales = salesByDay(app, outlet.id, from, to);
  const shifts = util.findMany(app, 'shifts', "outlet = {:o} && day >= {:a} && day <= {:b} && status != 'cancelled'", '', 0, { o: outlet.id, a: from, b: to });
  const schedMin = {};
  for (const x of shifts) schedMin[x.getString('day')] = (schedMin[x.getString('day')] || 0) + T().paidOf(x.getString('start'), x.getString('end'), x.getInt('break_min'));
  const worked = L('lib_team_clock').worked(app, outlet.id, from, to);
  const actMin = {};
  const otMin = {};
  const roleMin = {};
  const roles = T().rolesById(app);
  const hol = T().holidaysOf(app, outlet.id, from, to);
  for (const sid of Object.keys(worked)) {
    const days = Object.keys(worked[sid].days).map((d) => ({ day: d, paid_min: worked[sid].days[d].paid_min }));
    const terms = util.findOne(app, 'work_terms', 'staff = {:s}', { s: sid });
    const ot = R().overtime(res.rules, days, { week_start: s.week_start, holidays: hol, ot_exempt: terms !== null && terms.getBool('ot_exempt') });
    const st = util.byId(app, 'staff', sid);
    const rn = st && roles[st.getString('role')] ? roles[st.getString('role')].getString('name') : '';
    for (const d of days) {
      actMin[d.day] = (actMin[d.day] || 0) + d.paid_min;
      const row = ot.days[d.day];
      otMin[d.day] = (otMin[d.day] || 0) + Object.keys(row.ot).reduce((a, k) => a + row.ot[k], 0) + row.holiday_ot;
      roleMin[rn] = (roleMin[rn] || 0) + d.paid_min;
    }
  }
  const cost = T().canCost(ctx) || L('lib_auth').can(ctx, 'reports', 'view');
  const target = s.targets;
  const days = [];
  for (let d = from; d <= to; d = util.dayAdd(d, 1)) {
    const sale = sales[d] || 0;
    const ac = lc.by_day.actual[d] || 0;
    const am = actMin[d] || 0;
    const pct = sale > 0 ? Math.round((ac * 10000) / sale) : null;
    const splh = am > 0 ? Math.round((sale * 60) / am) : null;
    const row = { day: d, sales_minor: sale, scheduled_min: schedMin[d] || 0, actual_min: am, ot_min: otMin[d] || 0, splh_minor: splh, holiday: hol[d] === true, future: d > today };
    if (cost) {
      row.scheduled_cost_minor = lc.by_day.scheduled[d] || 0;
      row.actual_cost_minor = ac;
      row.pct_bp = pct;
      row.status = T().bandStatus(target, pct, splh);
    }
    days.push(row);
  }
  const tSales = days.reduce((a, d) => a + d.sales_minor, 0);
  const tAct = days.reduce((a, d) => a + d.actual_min, 0);
  const totals = { sales_minor: tSales, scheduled_min: days.reduce((a, d) => a + d.scheduled_min, 0), actual_min: tAct, ot_min: days.reduce((a, d) => a + d.ot_min, 0), splh_minor: tAct > 0 ? Math.round((tSales * 60) / tAct) : null };
  if (cost) {
    totals.scheduled_cost_minor = lc.scheduled_minor;
    totals.actual_cost_minor = lc.actual_minor;
    totals.pct_bp = tSales > 0 ? Math.round((lc.actual_minor * 10000) / tSales) : null;
    totals.status = T().bandStatus(target, totals.pct_bp, totals.splh_minor);
  }
  let compare = null;
  if (period.compare !== null && p.__inner !== true) {
    const c = reportOp(ctx, { outlet: outlet.id, from: period.compare.from, to: period.compare.to, __inner: true });
    compare = { from: c.from, to: c.to, totals: c.totals, days: c.days.map((x) => ({ day: x.day, pct_bp: x.pct_bp, actual_min: x.actual_min, sales_minor: x.sales_minor })) };
  }
  return {
    outlet: outlet.id,
    currency: outlet.getString('currency'),
    from: from,
    to: to,
    period: period,
    compare: compare,
    target: target,
    days: days,
    totals: totals,
    by_role: Object.keys(roleMin)
      .map((k) => ({ role: k, actual_min: roleMin[k] }))
      .sort((a, b) => b.actual_min - a.actual_min),
    cost: cost,
  };
}

/** labour.export: the report as CSV rows (people only: a data export). */
function exportOp(ctx, p) {
  const util = u();
  const r = reportOp(ctx, p);
  const cur = r.currency;
  const M = L('lib_money');
  const head = ['day', 'sales', 'scheduled_hours', 'worked_hours', 'overtime_hours', 'splh'].concat(r.cost ? ['scheduled_cost', 'worked_cost', 'labour_pct'] : []).concat(['currency']);
  const rows = [head];
  const h = (m) => (Math.round((m / 60) * 100) / 100).toFixed(2);
  for (const d of r.days) {
    rows.push([d.day, M.fromMinor(d.sales_minor, cur), h(d.scheduled_min), h(d.actual_min), h(d.ot_min), d.splh_minor === null ? '' : M.fromMinor(d.splh_minor, cur)].concat(r.cost ? [M.fromMinor(d.scheduled_cost_minor, cur), M.fromMinor(d.actual_cost_minor, cur), d.pct_bp === null ? '' : (d.pct_bp / 100).toFixed(2)] : []).concat([cur]));
  }
  return { file_name: 'labour-' + r.from + '-to-' + r.to + '.csv', csv: util.csvText(rows), rows: r.days.length };
}

module.exports = {
  settingsOp: settingsOp,
  readOverrides: readOverrides,
  saveOp: saveOp,
  salesByDay: salesByDay,
  todayOp: todayOp,
  costOp: costOp,
  periodOf: periodOf,
  reportOp: reportOp,
  exportOp: exportOp,
};
