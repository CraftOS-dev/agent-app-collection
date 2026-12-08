/// <reference path="../pb_data/types.d.ts" />
/**
 * The team module's core (BUILD_SPEC 2.3 "team", phase4-contract): labour
 * settings and rules per outlet, staff with their rates, the forecast from
 * sales, labour cost, who is on duty, and the schedule week read (the grid,
 * rule warnings and the labour strip).
 *
 * Contracts other modules call:
 *   forecast(app, outletId, weekDay)          { by_day: [{ day, sales_minor, covers, by_hour, samples }] }
 *                                             median of the same weekday over the last 4 weeks that sold
 *   labourCost(app, outletId, from, to)       { scheduled_minor, actual_minor, hours_scheduled, hours_actual, currency }
 *   onDuty(app, outletId, at)                 [staff on the clock at that instant]
 *
 * Pay: an hourly rate is per hour; a salary is per year, costed per hour
 * over 52 weeks of the person's contract hours (else the rules' ordinary
 * week, else 40 hours). People see a person's rate and cost only with full
 * Team access; totals show to Team editors and your AI agent.
 */

const DEFAULT_TARGET = { kind: 'pct', value: 2800, band: 200 };
const DEFAULT_CLOCK = { lat: null, lng: null, radius_m: 46, missed_after_min: 60, open_hours: 14 };
const REOPEN = "id NOT IN (SELECT sale FROM refunds WHERE kind = 'reopen')";

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function R() {
  return L('lib_team_rules');
}
let _packs = null;
function packs() {
  if (_packs === null) _packs = require(`${__hooks}/data/labour_rules.js`);
  return _packs;
}

/* ------------------------------------------------------------ settings */

function settingsRec(app, outletId) {
  return u().findOne(app, 'labour_settings', 'outlet = {:o}', { o: outletId || '' });
}

/** The labour settings of an outlet (defaults from its country until someone saves them). */
function settingsOf(app, outletId) {
  const util = u();
  const o = util.byId(app, 'outlets', outletId);
  const country = o ? o.getString('country') : '';
  const r = settingsRec(app, outletId);
  const pack = (packs().packs || {})[String(country).toUpperCase()] || null;
  const dflWs = pack && typeof pack.week_start === 'number' ? pack.week_start : 1;
  if (r === null) return { id: '', outlet: outletId, country: country, region: '', overrides: {}, week_start: dflWs, targets: Object.assign({}, DEFAULT_TARGET), clock: Object.assign({}, DEFAULT_CLOCK), blocking: [] };
  const ws = r.getInt('week_start');
  return {
    id: r.id,
    outlet: outletId,
    country: r.getString('country') || country,
    region: r.getString('region'),
    overrides: util.jsonOf(r, 'rules', {}) || {},
    week_start: ws >= 0 && ws <= 6 && r.getString('week_start') !== '' ? ws : dflWs,
    targets: Object.assign({}, DEFAULT_TARGET, util.jsonOf(r, 'targets', {}) || {}),
    clock: Object.assign({}, DEFAULT_CLOCK, util.jsonOf(r, 'clock', {}) || {}),
    blocking: util.jsonOf(r, 'blocking', []) || [],
  };
}

/** The rules in force at an outlet on a day (country pack, region, dated changes, owner overrides). */
function rulesFor(app, outletId, d) {
  const s = settingsOf(app, outletId);
  const res = R().resolve(packs(), s.country, s.region, s.overrides, d || u().today(app, outletId));
  res.blocking = s.blocking;
  return res;
}

/** The first day of the outlet's schedule week holding `d`. */
function weekOf(d, ws) {
  const w = u().weekday(d);
  return u().dayAdd(d, -((w - ws + 7) % 7));
}

function weekStartOf(app, outletId) {
  return settingsOf(app, outletId).week_start;
}

/* ---------------------------------------------------------------- staff */

function outletsOf(s) {
  return u().jsonOf(s, 'outlets', []) || [];
}

function worksAt(s, outletId) {
  const outs = outletsOf(s);
  return outs.length === 0 || outs.indexOf(outletId) >= 0;
}

function rolesById(app) {
  const out = {};
  for (const r of u().findMany(app, 'roles', '1=1', 'sort')) out[r.id] = r;
  return out;
}

function termsOf(app, staffIds) {
  const out = {};
  if (staffIds.length === 0) return out;
  for (const r of u().findMany(app, 'work_terms', '1=1', '', 0)) {
    const sid = r.getString('staff');
    if (staffIds.indexOf(sid) < 0) continue;
    out[sid] = { birth_day: r.getString('birth_day'), employment: r.getString('employment'), contract_week_min: r.getInt('contract_week_min'), ot_exempt: r.getBool('ot_exempt'), note: r.getString('note') };
  }
  return out;
}

/** Hourly cost in minor units (null when the person has no pay set). */
function rateOf(s, terms, rules) {
  const pay = u().jsonOf(s, 'pay', null);
  if (!pay || typeof pay.rate_minor !== 'number') return null;
  if (pay.type === 'hourly') return pay.rate_minor;
  const weekMin = terms && terms.contract_week_min > 0 ? terms.contract_week_min : rules && typeof rules.max_week_min === 'number' && rules.max_week_min <= 2880 ? rules.max_week_min : 2400;
  return Math.round(pay.rate_minor / 52 / (weekMin / 60));
}

/** Active staff of an outlet with role, terms and rate: { list, byId }. */
function people(app, outletId, rules) {
  const util = u();
  const roles = rolesById(app);
  const list = util.findMany(app, 'staff', 'active = true', 'name', 0).filter((s) => worksAt(s, outletId));
  const terms = termsOf(
    app,
    list.map((s) => s.id),
  );
  const byId = {};
  const out = list.map((s) => {
    const role = roles[s.getString('role')] || null;
    const p = {
      id: s.id,
      rec: s,
      name: s.getString('name'),
      display_name: s.getString('display_name') || s.getString('name'),
      colour: s.getInt('colour') || 1,
      photo: s.getString('photo'),
      role: role ? { id: role.id, code: role.getString('code'), name: role.getString('name') } : null,
      role_rank: role ? role.getInt('rank') : 0,
      phone: s.getString('phone'),
      member: s.getString('member'),
      terms: terms[s.id] || null,
      rate: rateOf(s, terms[s.id], rules),
    };
    byId[s.id] = p;
    return p;
  });
  return { list: out, byId: byId, roles: roles };
}

function canCost(ctx) {
  return ctx.isAgent || L('lib_auth').can(ctx, 'team', 'edit');
}

/** Pay rates show with full Team access, and to your AI agent only when the owner allows it (as lib_staff). */
function canPay(ctx) {
  if (ctx.isAgent) return L('lib_settings').row(ctx.app).getBool('agent_sees_pay');
  return L('lib_auth').can(ctx, 'team', 'full');
}

/* ------------------------------------------------------------- forecast */

function median(xs) {
  if (xs.length === 0) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** Forecast sales of a week: per day, the median of the same weekday over the last 4 weeks that sold. */
function forecast(app, outletId, weekDay) {
  const util = u();
  const zone = util.zoneOf(app, outletId);
  const days = [];
  for (let i = 0; i < 7; i++) days.push(util.dayAdd(weekDay, i));
  const samples = {};
  const bind = { o: outletId };
  const names = [];
  let k = 0;
  for (const d of days) {
    samples[d] = [1, 2, 3, 4].map((w) => util.dayAdd(d, -7 * w));
    for (const s of samples[d]) {
      bind['d' + k] = s;
      names.push('{:d' + k + '}');
      k++;
    }
  }
  const totals = {};
  for (const r of util.rows(app, 'SELECT day, COALESCE(SUM(net_minor), 0) AS net, COALESCE(SUM(covers), 0) AS covers, COUNT(*) AS n FROM sales WHERE outlet = {:o} AND day IN (' + names.join(',') + ') AND +training = 0 AND ' + REOPEN + ' GROUP BY day', { day: '', net: 0, covers: 0, n: 0 }, bind)) totals[r.day] = r;
  const hours = {};
  for (const r of util.rows(
    app,
    "SELECT day, CAST(strftime('%H', COALESCE(NULLIF(closed_at, ''), created)) AS INTEGER) AS h, COALESCE(SUM(net_minor), 0) AS net FROM sales WHERE outlet = {:o} AND day IN (" + names.join(',') + ') AND +training = 0 AND ' + REOPEN + ' GROUP BY day, h',
    { day: '', h: 0, net: 0 },
    bind,
  )) {
    const off = util.tzOffset(zone, util.utcOf(zone, r.day, '12:00'));
    const local = (((r.h * 60 + off) % 1440) + 1440) % 1440;
    const lh = Math.floor(local / 60);
    const row = (hours[r.day] = hours[r.day] || new Array(24).fill(0));
    row[lh] += r.net;
  }
  return {
    by_day: days.map((d) => {
      const sold = samples[d].filter((s) => totals[s] && totals[s].n > 0);
      const byHour = [];
      for (let h = 0; h < 24; h++) byHour.push(median(sold.map((s) => (hours[s] ? hours[s][h] : 0))));
      return { day: d, sales_minor: median(sold.map((s) => totals[s].net)), covers: median(sold.map((s) => totals[s].covers)), by_hour: byHour, samples: sold.length };
    }),
  };
}

/* ----------------------------------------------------------- labour cost */

/** Paid minutes of a shift (span less its unpaid break). */
function paidOf(start, end, breakMin) {
  return Math.max(0, R().span(start, end) - Math.max(0, breakMin || 0));
}

/**
 * Cost of minutes by person and day, with overtime premiums by the rules:
 * rows [{ staff, day, paid_min }] -> { total, by_day: { day: minor }, by_staff: { id: minor } }.
 */
function costOf(app, outletId, rules, ws, rows, ppl, holidays) {
  const per = {};
  for (const r of rows) {
    const k = r.staff || '';
    (per[k] = per[k] || {})[r.day] = (per[k][r.day] || 0) + r.paid_min;
  }
  const rated = ppl.list.filter((p) => p.rate !== null);
  const avg = rated.length > 0 ? Math.round(rated.reduce((a, p) => a + p.rate, 0) / rated.length) : 0;
  const out = { total: 0, by_day: {}, by_staff: {} };
  for (const sid of Object.keys(per)) {
    const p = sid !== '' ? ppl.byId[sid] : null;
    const rate = p ? p.rate || 0 : avg;
    const days = Object.keys(per[sid]).map((d) => ({ day: d, paid_min: per[sid][d] }));
    const ot = sid !== '' ? R().overtime(rules, days, { week_start: ws, holidays: holidays, ot_exempt: p && p.terms ? p.terms.ot_exempt : false }) : null;
    let sum = 0;
    for (const d of days) {
      const row = ot ? ot.days[d.day] : null;
      const extra = row ? R().premiumMinutes(row, rules) : 0;
      const c = Math.round(((d.paid_min + extra) * rate) / 60);
      out.by_day[d.day] = (out.by_day[d.day] || 0) + c;
      sum += c;
    }
    out.by_staff[sid] = sum;
    out.total += sum;
  }
  return out;
}

function holidaysOf(app, outletId, from, to) {
  const out = {};
  try {
    for (const h of L('lib_calendar').holidaysBetween(app, outletId, from, to)) if (['public', 'observed', 'company'].indexOf(h.kind) >= 0 && !h.half) out[h.day] = true;
  } catch {
    /* no calendar: no holiday pay */
  }
  return out;
}

/** Scheduled and worked labour of an outlet between two days (Home and the reports). */
function labourCost(app, outletId, from, to) {
  const util = u();
  const s = settingsOf(app, outletId);
  const res = R().resolve(packs(), s.country, s.region, s.overrides, from);
  const ppl = people(app, outletId, res.rules);
  const o = util.byId(app, 'outlets', outletId);
  const hol = holidaysOf(app, outletId, from, to);
  const shifts = util.findMany(app, 'shifts', "outlet = {:o} && day >= {:a} && day <= {:b} && status != 'cancelled'", 'day', 0, { o: outletId, a: from, b: to });
  const sched = shifts.map((x) => ({ staff: x.getString('staff'), day: x.getString('day'), paid_min: paidOf(x.getString('start'), x.getString('end'), x.getInt('break_min')) }));
  const worked = L('lib_team_clock').worked(app, outletId, from, to);
  const act = [];
  for (const sid of Object.keys(worked)) for (const d of Object.keys(worked[sid].days)) act.push({ staff: sid, day: d, paid_min: worked[sid].days[d].paid_min });
  const sc = costOf(app, outletId, res.rules, s.week_start, sched, ppl, hol);
  const ac = costOf(app, outletId, res.rules, s.week_start, act, ppl, hol);
  const sm = sched.reduce((a, x) => a + x.paid_min, 0);
  const am = act.reduce((a, x) => a + x.paid_min, 0);
  return {
    scheduled_minor: sc.total,
    actual_minor: ac.total,
    hours_scheduled: Math.round((sm / 60) * 100) / 100,
    hours_actual: Math.round((am / 60) * 100) / 100,
    minutes_scheduled: sm,
    minutes_actual: am,
    currency: o ? o.getString('currency') : '',
    by_day: { scheduled: sc.by_day, actual: ac.by_day },
  };
}

/** Staff on the clock at an outlet at an instant (ISO; default now). */
function onDuty(app, outletId, at) {
  const util = u();
  const iso = at || util.nowIso();
  const since = new Date(Date.parse(String(iso).replace(' ', 'T')) - 36 * 3600000).toISOString();
  const rows = util.rows(
    app,
    "SELECT p.staff AS staff, p.kind AS kind, p.at AS at FROM punches p WHERE p.outlet = {:o} AND p.deleted = FALSE AND p.at <= {:t} AND p.at >= {:s} AND p.at = (SELECT MAX(q.at) FROM punches q WHERE q.staff = p.staff AND q.deleted = FALSE AND q.at <= {:t})",
    { staff: '', kind: '', at: '' },
    { o: outletId, t: iso.replace('T', ' '), s: since.replace('T', ' ') },
  );
  const roles = rolesById(app);
  const out = [];
  for (const r of rows) {
    if (r.kind === 'out') continue;
    const s = util.byId(app, 'staff', r.staff);
    if (s === null) continue;
    const role = roles[s.getString('role')];
    const first = util.one(app, "SELECT MAX(at) AS at FROM punches WHERE staff = {:s} AND kind = 'in' AND deleted = FALSE AND at <= {:t}", { at: '' }, { s: r.staff, t: iso.replace('T', ' ') });
    out.push({ id: s.id, name: s.getString('name'), display_name: s.getString('display_name') || s.getString('name'), colour: s.getInt('colour') || 1, photo: s.getString('photo'), role: role ? { id: role.id, code: role.getString('code'), name: role.getString('name') } : null, state: r.kind === 'break_start' ? 'break' : 'in', since: first ? first.at : r.at });
  }
  return out.sort((a, b) => (a.display_name < b.display_name ? -1 : 1));
}

/* ------------------------------------------------------------ the week */

/** The week record of an outlet (null when nobody wrote to that week yet). */
function weekRec(app, outletId, week) {
  return u().findOne(app, 'schedule_weeks', 'outlet = {:o} && week = {:w}', { o: outletId, w: week });
}

/** The week record, made when missing. */
function ensureWeek(app, outletId, week) {
  const util = u();
  let r = weekRec(app, outletId, week);
  if (r !== null) return r;
  r = util.newRecord(app, 'schedule_weeks');
  r.set('outlet', outletId);
  r.set('week', week);
  r.set('status', 'draft');
  r.set('published_version', 0);
  r.set('labour_target', {});
  r.set('forecast', {});
  r.set('agent_asks', {});
  app.save(r);
  return r;
}

/** The week a param names: --week (any day in it) or --day, default the current week. */
function weekParam(app, outletId, p) {
  const util = u();
  const ws = weekStartOf(app, outletId);
  const d = util.day(p, 'week', '') || util.day(p, 'day', '') || L('lib_outlets').today(app, outletId);
  return weekOf(d, ws);
}

/** The outlet and week a call names: --week as a week record id (your AI agent's ask), or any day with --outlet. */
function outletWeek(ctx, p) {
  const util = u();
  const v = util.str(p, 'week', '');
  if (v !== '' && !util.isDay(v)) {
    const r = util.byId(ctx.app, 'schedule_weeks', v);
    if (r === null) throw util.fail(404, 'No week ' + v + '. Give a day YYYY-MM-DD or a week id.', 'not_found', { param: 'week' });
    L('lib_outlets').mustSee(ctx, r.getString('outlet'));
    return { outlet: ctx.app.findRecordById('outlets', r.getString('outlet')), week: r.getString('week') };
  }
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return { outlet: outlet, week: weekParam(ctx.app, outlet.id, p) };
}

function shiftView(r, warnings) {
  return {
    id: r.id,
    week: r.getString('week'),
    staff: r.getString('staff'),
    role: r.getString('role'),
    station: r.getString('station'),
    day: r.getString('day'),
    start: r.getString('start'),
    end: r.getString('end'),
    break_min: r.getInt('break_min'),
    note: r.getString('note'),
    status: r.getString('status'),
    changed: r.getBool('changed_after_publish'),
    made_by: r.getString('made_by'),
    paid_min: paidOf(r.getString('start'), r.getString('end'), r.getInt('break_min')),
    warnings: warnings || [],
  };
}

function plain(r) {
  return { id: r.id, staff: r.getString('staff'), day: r.getString('day'), start: r.getString('start'), end: r.getString('end'), break_min: r.getInt('break_min'), status: r.getString('status'), changed_after_publish: r.getBool('changed_after_publish'), published: u().jsonOf(r, 'published', null) };
}

/** Availability (weekly json), approved and requested time off and terms of the given people, for the rules. */
function peopleFacts(app, ppl, from, to) {
  const util = u();
  const facts = {};
  for (const p of ppl.list) facts[p.id] = { birth_day: p.terms ? p.terms.birth_day : '', ot_exempt: p.terms ? p.terms.ot_exempt : false, weekly: null, time_off: [] };
  for (const a of util.findMany(app, 'availability', '1=1', '', 0)) {
    const f = facts[a.getString('staff')];
    if (f) f.weekly = util.jsonOf(a, 'weekly', null);
  }
  for (const t of util.findMany(app, 'time_off', "to >= {:a} && from <= {:b} && (status = 'approved' || status = 'requested')", '', 0, { a: from, b: to })) {
    const f = facts[t.getString('staff')];
    if (f) f.time_off.push({ id: t.id, from: t.getString('from'), to: t.getString('to'), part: t.getString('part'), status: t.getString('status'), kind: t.getString('kind') });
  }
  return facts;
}

/** Rule warnings of every shift of a week (and the week's people), as schedule() answers. */
function weekWarnings(app, outletId, week, shiftRecs, ppl, res, published) {
  const util = u();
  const end = util.dayAdd(week, 6);
  const ids = {};
  for (const s of shiftRecs) ids[s.id] = true;
  const context = util
    .findMany(app, 'shifts', "day >= {:a} && day <= {:b} && status != 'cancelled' && staff != ''", '', 0, { a: util.dayAdd(week, -1), b: util.dayAdd(end, 1) })
    .filter((s) => !ids[s.id])
    .map(plain);
  return R().schedule(res.rules, {
    week: week,
    today: L('lib_outlets').today(app, outletId),
    published: published,
    shifts: shiftRecs.map(plain),
    context: context,
    people: peopleFacts(app, ppl, week, end),
    blocking: res.blocking || [],
  });
}

function bandStatus(target, pctBp, splh) {
  if (target.kind === 'splh') {
    if (splh === null || !(target.value > 0)) return 'none';
    const band = Math.round((target.value * (target.band || 1000)) / 10000);
    return splh >= target.value ? 'good' : splh >= target.value - band ? 'warn' : 'bad';
  }
  if (pctBp === null || !(target.value > 0)) return 'none';
  return pctBp <= target.value ? 'good' : pctBp <= target.value + (target.band || 200) ? 'warn' : 'bad';
}

/** The labour strip of a week: per day and for the week, forecast sales against scheduled hours and cost. */
function strip(app, outletId, week, shiftRecs, ppl, res, weekR, ws) {
  const util = u();
  const fc = forecast(app, outletId, week);
  const override = weekR ? (util.jsonOf(weekR, 'forecast', {}) || {}).override || {} : {};
  const target = Object.assign({}, settingsOf(app, outletId).targets, weekR ? util.jsonOf(weekR, 'labour_target', {}) || {} : {});
  const live = shiftRecs.filter((s) => s.getString('status') !== 'cancelled');
  const rows = live.map((s) => ({ staff: s.getString('staff'), day: s.getString('day'), paid_min: paidOf(s.getString('start'), s.getString('end'), s.getInt('break_min')) }));
  const hol = holidaysOf(app, outletId, week, util.dayAdd(week, 6));
  const cost = costOf(app, outletId, res.rules, ws, rows, ppl, hol);
  const days = fc.by_day.map((f) => {
    const sales = typeof override[f.day] === 'number' ? override[f.day] : f.sales_minor;
    const mins = rows.filter((r) => r.day === f.day).reduce((a, r) => a + r.paid_min, 0);
    const c = cost.by_day[f.day] || 0;
    const pct = sales > 0 ? Math.round((c * 10000) / sales) : null;
    const splh = mins > 0 ? Math.round((sales * 60) / mins) : null;
    return { day: f.day, sales_minor: sales, forecast_minor: f.sales_minor, source: typeof override[f.day] === 'number' ? 'override' : 'forecast', samples: f.samples, covers: f.covers, by_hour: f.by_hour, hours_min: mins, cost_minor: c, pct_bp: pct, splh_minor: splh, holiday: hol[f.day] === true, status: bandStatus(target, pct, splh) };
  });
  const tSales = days.reduce((a, d) => a + d.sales_minor, 0);
  const tMin = days.reduce((a, d) => a + d.hours_min, 0);
  const pct = tSales > 0 ? Math.round((cost.total * 10000) / tSales) : null;
  const splh = tMin > 0 ? Math.round((tSales * 60) / tMin) : null;
  // A thin forecast (a day with shifts but no sales history and no figure of a person) is
  // flagged, not graded: its zero sales would make the week's labour look far too high.
  const withData = days.filter((d) => d.source === 'override' || d.samples > 0).length;
  const thin = days.some((d) => d.hours_min > 0 && d.source !== 'override' && !(d.samples > 0));
  return { days: days, week: { sales_minor: tSales, hours_min: tMin, cost_minor: cost.total, pct_bp: pct, splh_minor: splh, status: thin ? 'none' : bandStatus(target, pct, splh) }, target: target, by_staff: cost.by_staff, forecast_days_with_data: withData, forecast_thin: thin };
}

/** schedule.week: the week grid in one read. */
function weekOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ow = outletWeek(ctx, p);
  const outlet = ow.outlet;
  const s = settingsOf(app, outlet.id);
  const week = ow.week;
  const end = util.dayAdd(week, 6);
  const res = R().resolve(packs(), s.country, s.region, s.overrides, week);
  res.blocking = s.blocking;
  const ppl = people(app, outlet.id, res.rules);
  const wr = weekRec(app, outlet.id, week);
  const shiftRecs = wr ? util.findMany(app, 'shifts', 'week = {:w}', 'day,start', 0, { w: wr.id }) : [];
  const published = wr !== null && wr.getInt('published_version') > 0;
  const warn = weekWarnings(app, outlet.id, week, shiftRecs, ppl, res, published);
  const st = strip(app, outlet.id, week, shiftRecs, ppl, res, wr, s.week_start);
  const cost = canCost(ctx);
  const pay = canPay(ctx);
  const facts = peopleFacts(app, ppl, week, end);
  // Staff with shifts at this outlet who no longer work it still show (their shifts need a person).
  const shown = {};
  for (const x of ppl.list) shown[x.id] = true;
  const extra = [];
  for (const r of shiftRecs) {
    const sid = r.getString('staff');
    if (sid === '' || shown[sid]) continue;
    const rec = util.byId(app, 'staff', sid);
    if (rec === null) continue;
    shown[sid] = true;
    const role = ppl.roles[rec.getString('role')];
    extra.push({ id: rec.id, rec: rec, name: rec.getString('name'), display_name: rec.getString('display_name') || rec.getString('name'), colour: rec.getInt('colour') || 1, photo: rec.getString('photo'), role: role ? { id: role.id, code: role.getString('code'), name: role.getString('name') } : null, role_rank: role ? role.getInt('rank') : 0, terms: null, rate: null, away: true });
  }
  const live = shiftRecs.filter((r) => r.getString('status') !== 'cancelled');
  const unpublished = shiftRecs.filter((r) => r.getString('status') === 'draft' || r.getBool('changed_after_publish') || (r.getString('status') === 'cancelled' && util.jsonOf(r, 'published', null) !== null)).length;
  const today = L('lib_outlets').today(app, outlet.id);
  const roleList = [];
  const seenRole = {};
  for (const x of ppl.list.concat(extra)) {
    if (x.role && !seenRole[x.role.id]) {
      seenRole[x.role.id] = true;
      roleList.push({ id: x.role.id, code: x.role.code, name: x.role.name, rank: x.role_rank });
    }
  }
  for (const r of live) {
    const rid = r.getString('role');
    if (rid !== '' && !seenRole[rid] && ppl.roles[rid]) {
      seenRole[rid] = true;
      roleList.push({ id: rid, code: ppl.roles[rid].getString('code'), name: ppl.roles[rid].getString('name'), rank: ppl.roles[rid].getInt('rank') });
    }
  }
  roleList.sort((a, b) => b.rank - a.rank || (a.name < b.name ? -1 : 1));
  const waiting = {
    swaps: util.count(app, "SELECT COUNT(*) AS n FROM shift_swaps WHERE outlet = {:o} AND (status = 'accepted' OR (status = 'asked' AND kind = 'pick_up'))", { o: outlet.id }),
    time_off: util.count(app, "SELECT COUNT(*) AS n FROM time_off t JOIN staff s ON s.id = t.staff WHERE t.status = 'requested' AND s.active = TRUE", {}),
  };
  return {
    outlet: { id: outlet.id, name: outlet.getString('name'), currency: outlet.getString('currency'), locale: outlet.getString('locale'), timezone: outlet.getString('timezone'), country: outlet.getString('country') },
    week: week,
    days: [0, 1, 2, 3, 4, 5, 6].map((i) => util.dayAdd(week, i)),
    today: today,
    week_start: s.week_start,
    record: wr
      ? { id: wr.id, status: wr.getString('status'), published_version: wr.getInt('published_version'), published_at: wr.getString('published_at'), published_by: wr.getString('published_by'), notes: wr.getString('notes'), ask: L('lib_agent').view(wr, 'schedule_draft') }
      : null,
    status: wr === null ? 'new' : wr.getInt('published_version') > 0 ? (unpublished > 0 ? 'changed' : 'published') : 'draft',
    unpublished: unpublished,
    roles: roleList,
    people: ppl.list.concat(extra).map((x) => {
      const f = facts[x.id] || { weekly: null, time_off: [] };
      const w = warn.people[x.id] || { paid_min: 0, warnings: [] };
      const age = x.terms && x.terms.birth_day ? R().ageOn(x.terms.birth_day, week) : null;
      const out = {
        id: x.id,
        name: x.name,
        display_name: x.display_name,
        colour: x.colour,
        photo: x.photo || '',
        role: x.role,
        paid_min: w.paid_min,
        warnings: w.warnings,
        availability: f.weekly,
        time_off: f.time_off,
        minor: age !== null && res.rules.minor && typeof res.rules.minor.under_age === 'number' && age < res.rules.minor.under_age,
        away: x.away === true,
        has_rate: x.rate !== null,
      };
      if (cost) out.cost_minor = st.by_staff[x.id] || 0;
      if (pay) out.rate_minor = x.rate;
      return out;
    }),
    // Names with the ids, so a reader needs no second lookup.
    shifts: live.map((r) => {
      const v = shiftView(r, warn.shifts[r.id]);
      const who = r.getString('staff') !== '' ? ppl.list.concat(extra).filter((x) => x.id === r.getString('staff'))[0] : null;
      const rl = ppl.roles[r.getString('role')];
      return Object.assign(v, { staff_name: who ? who.name : '', role_code: rl ? rl.getString('code') : '', role_name: rl ? rl.getString('name') : '' });
    }),
    strip: cost
      ? { days: st.days, week: st.week, target: st.target, forecast_days_with_data: st.forecast_days_with_data, forecast_thin: st.forecast_thin }
      : { days: st.days.map((d) => ({ day: d.day, sales_minor: d.sales_minor, forecast_minor: d.forecast_minor, source: d.source, samples: d.samples, covers: d.covers, hours_min: d.hours_min, splh_minor: d.splh_minor, status: st.target.kind === 'splh' ? d.status : 'none', holiday: d.holiday })), week: { sales_minor: st.week.sales_minor, hours_min: st.week.hours_min, splh_minor: st.week.splh_minor }, target: st.target, forecast_days_with_data: st.forecast_days_with_data, forecast_thin: st.forecast_thin },
    rules: { name: res.name, country: res.country, region: res.region, verified: res.verified, notice_days: res.rules.notice_days, min_rest_min: res.rules.min_rest_min, max_week_min: res.rules.max_week_min, blocking: s.blocking },
    waiting: waiting,
    can: { edit: ctx.isAgent || L('lib_auth').can(ctx, 'team', 'edit'), publish: !ctx.isAgent && L('lib_auth').can(ctx, 'team', 'edit'), cost: cost, pay: pay },
  };
}

module.exports = {
  DEFAULT_TARGET: DEFAULT_TARGET,
  DEFAULT_CLOCK: DEFAULT_CLOCK,
  packs: packs,
  settingsRec: settingsRec,
  settingsOf: settingsOf,
  rulesFor: rulesFor,
  weekOf: weekOf,
  weekStartOf: weekStartOf,
  worksAt: worksAt,
  rolesById: rolesById,
  rateOf: rateOf,
  people: people,
  canCost: canCost,
  canPay: canPay,
  forecast: forecast,
  paidOf: paidOf,
  costOf: costOf,
  holidaysOf: holidaysOf,
  labourCost: labourCost,
  onDuty: onDuty,
  weekRec: weekRec,
  ensureWeek: ensureWeek,
  weekParam: weekParam,
  outletWeek: outletWeek,
  shiftView: shiftView,
  plain: plain,
  peopleFacts: peopleFacts,
  weekWarnings: weekWarnings,
  bandStatus: bandStatus,
  strip: strip,
  weekOp: weekOp,
};
