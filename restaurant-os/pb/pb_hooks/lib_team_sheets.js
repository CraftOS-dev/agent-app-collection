/// <reference path="../pb_data/types.d.ts" />
/**
 * Timesheets: worked time from the time clock per person and period, set
 * against the published schedule, split into regular time, overtime tiers
 * and holiday time by the outlet's rules, with the exceptions found first
 * (missed clock-out, no-show, late, early out, missed break, unscheduled,
 * a flagged phone punch, an edited punch). A manager approves (one or
 * many); an approved sheet is frozen until reopened. The payroll export is
 * a CSV of the approved sheets with hours by type and tips; exporting
 * marks them exported. Your AI agent reads; it never approves or exports.
 */

const LATE_MIN = 5;
const EARLY_MIN = 10;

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

/** The period a call names: --from and --to, default the last full schedule week. */
function periodOf(app, outletId, p) {
  const util = u();
  const ws = T().weekStartOf(app, outletId);
  const today = L('lib_outlets').today(app, outletId);
  const dflFrom = util.dayAdd(T().weekOf(today, ws), -7);
  const from = util.day(p, 'from', dflFrom);
  const to = util.day(p, 'to', util.dayAdd(from, 6));
  if (to < from) throw util.fail(400, 'to is on or after from.', 'invalid_param', { param: 'to' });
  if (util.daysBetween(from, to) > 62) throw util.fail(400, 'A period is at most 62 days.', 'invalid_param', { param: 'to' });
  return { from: from, to: to };
}

function msOf(iso) {
  return Date.parse(String(iso || '').replace(' ', 'T'));
}

/** Tips of approved runs inside a period, per person. */
function tipsOf(app, outletId, from, to) {
  const util = u();
  const out = {};
  for (const r of util.findMany(app, 'tip_runs', "outlet = {:o} && (status = 'approved' || status = 'exported') && from >= {:a} && to <= {:b}", '', 0, { o: outletId, a: from, b: to })) {
    for (const s of util.jsonOf(r, 'shares', []) || []) out[s.staff] = (out[s.staff] || 0) + (s.share_minor || 0);
  }
  return out;
}

/** Work out the sheets of a period (frozen ones as approved). */
function compute(ctx, outletId, from, to, onlyStaff) {
  const util = u();
  const app = ctx.app;
  const res = T().rulesFor(app, outletId, from);
  const rules = res.rules;
  const ppl = T().people(app, outletId, rules);
  const ws = T().weekStartOf(app, outletId);
  const zone = util.zoneOf(app, outletId);
  const hol = T().holidaysOf(app, outletId, from, to);
  const worked = L('lib_team_clock').worked(app, outletId, from, to, onlyStaff || '');
  const shifts = {};
  for (const s of util.findMany(app, 'shifts', "outlet = {:o} && status = 'published' && staff != '' && day >= {:a} && day <= {:b}" + (onlyStaff ? ' && staff = {:s}' : ''), 'day,start', 0, { o: outletId, a: from, b: to, s: onlyStaff || '' })) {
    const k = s.getString('staff');
    ((shifts[k] = shifts[k] || {})[s.getString('day')] = shifts[k][s.getString('day')] || []).push(s);
  }
  const stored = {};
  for (const r of util.findMany(app, 'timesheets', 'outlet = {:o} && from = {:a} && to = {:b}', '', 0, { o: outletId, a: from, b: to })) stored[r.getString('staff')] = r;
  const tips = tipsOf(app, outletId, from, to);
  const ids = {};
  for (const k of Object.keys(worked)) ids[k] = true;
  for (const k of Object.keys(shifts)) ids[k] = true;
  for (const k of Object.keys(stored)) ids[k] = true;
  const today = L('lib_outlets').today(app, outletId);
  const now = Date.now();
  const pay = T().canPay(ctx);
  const out = [];
  for (const sid of Object.keys(ids)) {
    if (onlyStaff && sid !== onlyStaff) continue;
    const st = util.byId(app, 'staff', sid);
    if (st === null) continue;
    const person = ppl.byId[sid] || { rate: null, terms: null, role: null };
    const role = util.byId(app, 'roles', st.getString('role'));
    const head = { id: sid, display_name: st.getString('display_name') || st.getString('name'), name: st.getString('name'), colour: st.getInt('colour') || 1, role: role ? { id: role.id, code: role.getString('code'), name: role.getString('name') } : null };
    const rec = stored[sid] || null;
    if (rec !== null && rec.getString('status') !== 'open') {
      out.push({ id: rec.id, staff: head, from: from, to: to, status: rec.getString('status'), approved_by: rec.getString('approved_by'), approved_at: rec.getString('approved_at'), exported_at: rec.getString('exported_at'), days: util.jsonOf(rec, 'days', []) || [], totals: util.jsonOf(rec, 'totals', {}) || {}, exceptions: util.jsonOf(rec, 'exceptions', []) || [] });
      continue;
    }
    const wd = worked[sid] ? worked[sid].days : {};
    const dayRows = [];
    const daysAll = {};
    for (const d of Object.keys(wd)) daysAll[d] = true;
    for (const d of Object.keys(shifts[sid] || {})) daysAll[d] = true;
    const ot = R().overtime(
      rules,
      Object.keys(wd).map((d) => ({ day: d, paid_min: wd[d].paid_min })),
      { week_start: ws, holidays: hol, ot_exempt: person.terms ? person.terms.ot_exempt : false },
    );
    const exceptions = [];
    let scheduled = 0;
    for (const d of Object.keys(daysAll).sort()) {
      const w = wd[d] || null;
      const sh = (shifts[sid] || {})[d] || [];
      const sched = sh.map((x) => ({ id: x.id, start: x.getString('start'), end: x.getString('end'), break_min: x.getInt('break_min') }));
      for (const x of sched) scheduled += T().paidOf(x.start, x.end, x.break_min);
      const codes = [];
      const add = (code, text) => {
        codes.push(code);
        exceptions.push({ day: d, code: code, text: text });
      };
      if (w === null) {
        const lastEnd = sh.length > 0 ? Math.max.apply(null, sh.map((x) => L('lib_team_clock').shiftTimes(app, x).b)) : 0;
        if (sh.length > 0 && now > lastEnd) add('no_show', 'Scheduled ' + sched.map((x) => x.start + ' to ' + x.end).join(', ') + '; no punch');
      } else {
        if (w.missed) add('missed_out', 'Clocked in ' + util.localAt(zone, msOf(w.first_in)).time + ', no clock-out');
        if (sh.length === 0) add('unscheduled', 'Worked without a shift');
        else {
          const first = L('lib_team_clock').shiftTimes(app, sh[0]);
          const inMs = msOf(w.first_in);
          if (inMs > first.a + LATE_MIN * 60000) add('late', Math.round((inMs - first.a) / 60000) + ' m late');
          const last = L('lib_team_clock').shiftTimes(app, sh[sh.length - 1]);
          if (w.last_out !== '' && !w.open && msOf(w.last_out) < last.b - EARLY_MIN * 60000) add('early_out', Math.round((last.b - msOf(w.last_out)) / 60000) + ' m early');
        }
        const need = R().requiredBreak(rules, w.paid_min + w.break_min);
        if (need.min > 0 && w.break_min < need.min) add('no_break', w.break_min + ' m break; needs ' + need.min + ' m' + (need.premium_hours ? ' (' + need.premium_hours + ' h premium pay)' : ''));
        if (w.flagged > 0) add('flagged', w.punches.filter((x) => x.flagged).map((x) => x.flag_reason).join('; '));
        if (w.edited > 0) add('edited', w.punches.filter((x) => x.edited_by !== '').map((x) => x.edited_by + ': ' + x.edit_reason).join('; '));
        const row0 = ot.days[d];
        if (row0 && Object.keys(row0.ot).length > 0) add('overtime', Object.keys(row0.ot).map((k) => R().dur(row0.ot[k]) + ' at ' + k + 'x').join(', '));
      }
      const row = ot.days[d] || { regular: 0, ot: {}, holiday: 0, holiday_ot: 0, paid: 0 };
      dayRows.push({
        day: d,
        scheduled: sched,
        first_in: w ? w.first_in : '',
        last_out: w ? w.last_out : '',
        open: w ? w.open : false,
        paid_min: w ? w.paid_min : 0,
        break_min: w ? w.break_min : 0,
        regular_min: row.regular,
        ot: row.ot,
        holiday_min: row.holiday,
        holiday_ot_min: row.holiday_ot,
        holiday: hol[d] === true,
        exceptions: codes,
        punches: w ? w.punches : [],
        tips_declared_minor: w ? w.punches.reduce((a, x) => a + (x.tips_declared_minor || 0), 0) : 0,
      });
    }
    const t = ot.totals;
    const totals = {
      paid_min: t.paid,
      regular_min: t.regular,
      ot: Object.keys(t.ot)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => ({ multiplier: Number(k), minutes: t.ot[k] })),
      holiday_min: t.holiday,
      holiday_ot_min: t.holiday_ot,
      break_min: dayRows.reduce((a, x) => a + x.break_min, 0),
      scheduled_min: scheduled,
      tips_minor: tips[sid] || 0,
      tips_declared_minor: dayRows.reduce((a, x) => a + x.tips_declared_minor, 0),
    };
    if (pay && person.rate !== null) totals.cost_minor = Math.round(((t.paid + R().premiumMinutes(t, rules)) * person.rate) / 60);
    out.push({ id: rec ? rec.id : '', staff: head, from: from, to: to, status: 'open', approved_by: '', approved_at: '', exported_at: '', days: dayRows, totals: totals, exceptions: exceptions });
  }
  const weight = (s) => (s.status !== 'open' ? 2 : s.exceptions.length > 0 ? 0 : 1);
  out.sort((a, b) => weight(a) - weight(b) || (a.staff.display_name < b.staff.display_name ? -1 : 1));
  return { rules: res, sheets: out, today: today };
}

/** timesheets.period: every person's sheet for a period, exceptions first. */
function periodOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const per = periodOf(ctx.app, outlet.id, p);
  const c = compute(ctx, outlet.id, per.from, per.to, '');
  const sheets = c.sheets.map((s) => Object.assign({}, s, { days: s.days.map((d) => Object.assign({}, d, { punches: undefined })) }));
  const multipliers = {};
  for (const s of sheets) for (const o of s.totals.ot || []) multipliers[o.multiplier] = true;
  return {
    outlet: outlet.id,
    currency: outlet.getString('currency'),
    from: per.from,
    to: per.to,
    rules: { name: c.rules.name, ot: c.rules.rules.ot, holiday: c.rules.rules.holiday },
    multipliers: Object.keys(multipliers)
      .map(Number)
      .sort((a, b) => a - b),
    counts: { people: sheets.length, open: sheets.filter((s) => s.status === 'open').length, approved: sheets.filter((s) => s.status === 'approved').length, exported: sheets.filter((s) => s.status === 'exported').length, exceptions: sheets.reduce((a, s) => a + (s.status === 'open' ? s.exceptions.length : 0), 0) },
    sheets: sheets,
    can: { approve: !ctx.isAgent && L('lib_auth').can(ctx, 'team', 'edit') },
    today: util.today(ctx.app, outlet.id),
  };
}

/** timesheets.get: one person's sheet with every punch (yourself, or anyone with Team view). */
function getOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const sid = L('lib_team_clock').selfOr(ctx, u().str(p, 'staff', ''));
  const per = periodOf(ctx.app, outlet.id, p);
  const c = compute(ctx, outlet.id, per.from, per.to, sid);
  if (c.sheets.length === 0) {
    const st = u().byId(ctx.app, 'staff', sid);
    return { id: '', staff: { id: sid, display_name: st ? st.getString('display_name') || st.getString('name') : '', colour: st ? st.getInt('colour') || 1 : 1 }, from: per.from, to: per.to, status: 'open', days: [], totals: { paid_min: 0, regular_min: 0, ot: [], holiday_min: 0, holiday_ot_min: 0, break_min: 0, scheduled_min: 0, tips_minor: 0 }, exceptions: [], currency: outlet.getString('currency') };
  }
  return Object.assign(c.sheets[0], { currency: outlet.getString('currency') });
}

/** timesheets.approve: approve sheets of a period (one person, a list, or every open sheet without a missed clock-out). */
function approveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const per = periodOf(app, outlet.id, p);
  let list = util.list(p, 'staff_list');
  const one = util.str(p, 'staff', '');
  if (one !== '') list = [one];
  const all = util.bool(p, 'all', false);
  if (list === undefined && !all) throw util.fail(400, 'Name the staff, a staff_list, or all true.', 'missing_param', { param: 'staff' });
  const c = compute(ctx, outlet.id, per.from, per.to, '');
  const done = [];
  const held = [];
  for (const s of c.sheets) {
    if (s.status !== 'open') continue;
    if (list !== undefined && list.indexOf(s.staff.id) < 0) continue;
    if (s.exceptions.some((x) => x.code === 'missed_out') || s.days.some((d) => d.open)) {
      held.push({ staff: s.staff.id, display_name: s.staff.display_name, reason: s.days.some((d) => d.open) ? 'still_on_clock' : 'missed_out' });
      continue;
    }
    let r = s.id !== '' ? util.byId(app, 'timesheets', s.id) : null;
    if (r === null) {
      r = util.newRecord(app, 'timesheets');
      r.set('staff', s.staff.id);
      r.set('outlet', outlet.id);
      r.set('from', per.from);
      r.set('to', per.to);
    }
    r.set('days', s.days);
    r.set('totals', s.totals);
    r.set('exceptions', s.exceptions);
    r.set('status', 'approved');
    r.set('approved_by', util.clip(ctx.name || '', 120));
    r.set('approved_at', util.nowIso());
    app.save(r);
    done.push({ staff: s.staff.id, display_name: s.staff.display_name, id: r.id });
  }
  if (list !== undefined && list.length === 1 && done.length === 0 && held.length > 0) throw util.fail(409, held[0].reason === 'still_on_clock' ? held[0].display_name + ' is still on the clock.' : 'Fix the missed clock-out of ' + held[0].display_name + ' first (add the clock-out).', 'fix_first', { held: held });
  ctx.auditInfo = { collection: 'timesheets', record: done.length === 1 ? done[0].id : '', outlet: outlet.id, summary: 'Approved ' + done.length + ' timesheets ' + per.from + ' to ' + per.to };
  return { from: per.from, to: per.to, approved: done, held: held };
}

/** timesheets.reopen: an approved sheet back to open (not once exported). */
function reopenOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const per = periodOf(app, outlet.id, p);
  const sid = util.req(p, 'staff');
  const r = util.findOne(app, 'timesheets', 'outlet = {:o} && staff = {:s} && from = {:a} && to = {:b}', { o: outlet.id, s: sid, a: per.from, b: per.to });
  if (r === null || r.getString('status') === 'open') throw util.fail(409, 'This sheet is not approved.', 'conflict');
  if (r.getString('status') === 'exported') throw util.fail(409, 'This sheet was exported to payroll; it stays as exported.', 'exported');
  r.set('status', 'open');
  r.set('approved_by', '');
  r.set('approved_at', '');
  app.save(r);
  ctx.auditInfo = { collection: 'timesheets', record: r.id, outlet: outlet.id, summary: 'Reopened a timesheet ' + per.from + ' to ' + per.to };
  return { id: r.id, status: 'open' };
}

function hours(m) {
  return (Math.round(((m || 0) / 60) * 100) / 100).toFixed(2);
}

function mult(k) {
  return String(k).replace('.', '_');
}

/** timesheets.export: the payroll CSV of the approved sheets of a period (they become exported). */
function exportOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const per = periodOf(app, outlet.id, p);
  const cur = outlet.getString('currency');
  const recs = util.findMany(app, 'timesheets', "outlet = {:o} && from = {:a} && to = {:b} && (status = 'approved' || status = 'exported')", '', 0, { o: outlet.id, a: per.from, b: per.to });
  if (recs.length === 0) throw util.fail(409, 'No approved timesheets for ' + per.from + ' to ' + per.to + '. Approve them first.', 'nothing_to_export');
  const open = util.count(app, "SELECT COUNT(*) AS n FROM timesheets WHERE outlet = {:o} AND `from` = {:a} AND `to` = {:b} AND status = 'open'", { o: outlet.id, a: per.from, b: per.to });
  const multipliers = {};
  for (const r of recs) for (const o of (util.jsonOf(r, 'totals', {}) || {}).ot || []) multipliers[o.multiplier] = true;
  const ms = Object.keys(multipliers)
    .map(Number)
    .sort((a, b) => a - b);
  const head = ['staff_id', 'staff_name', 'role', 'period_from', 'period_to', 'regular_hours'].concat(ms.map((k) => 'overtime_' + mult(k) + 'x_hours')).concat(['holiday_hours', 'holiday_overtime_hours', 'paid_hours', 'unpaid_break_hours', 'scheduled_hours', 'tips', 'tips_declared_cash', 'currency', 'exceptions', 'approved_by', 'approved_at']);
  const rows = [head];
  const now = util.nowIso();
  for (const r of recs.sort((a, b) => (a.getString('staff') < b.getString('staff') ? -1 : 1))) {
    const st = util.byId(app, 'staff', r.getString('staff'));
    const role = st ? util.byId(app, 'roles', st.getString('role')) : null;
    const t = util.jsonOf(r, 'totals', {}) || {};
    const otBy = {};
    for (const o of t.ot || []) otBy[o.multiplier] = o.minutes;
    const ex = util.jsonOf(r, 'exceptions', []) || [];
    rows.push(
      [r.getString('staff'), st ? st.getString('name') : '', role ? role.getString('name') : '', per.from, per.to, hours(t.regular_min)]
        .concat(ms.map((k) => hours(otBy[k] || 0)))
        .concat([hours(t.holiday_min), hours(t.holiday_ot_min), hours(t.paid_min), hours(t.break_min), hours(t.scheduled_min), L('lib_money').fromMinor(t.tips_minor || 0, cur), L('lib_money').fromMinor(t.tips_declared_minor || 0, cur), cur, String(ex.length), r.getString('approved_by'), r.getString('approved_at')]),
    );
    if (r.getString('status') === 'approved') {
      r.set('status', 'exported');
      r.set('exported_at', now);
      app.save(r);
    }
  }
  ctx.auditInfo = { collection: 'timesheets', outlet: outlet.id, summary: 'Payroll export ' + per.from + ' to ' + per.to + ' (' + recs.length + ' people)' };
  return { file_name: 'payroll-' + (outlet.getString('code') || 'outlet') + '-' + per.from + '-to-' + per.to + '.csv', csv: util.csvText(rows), rows: recs.length, columns: head, left_open: open };
}

module.exports = {
  periodOf: periodOf,
  tipsOf: tipsOf,
  compute: compute,
  periodOp: periodOp,
  getOp: getOp,
  approveOp: approveOp,
  reopenOp: reopenOp,
  exportOp: exportOp,
};
