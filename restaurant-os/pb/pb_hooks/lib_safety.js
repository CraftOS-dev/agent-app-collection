/// <reference path="../pb_data/types.d.ts" />
/**
 * Food safety (BUILD_SPEC 2.3 safety, phase3-contract section 2): the shared
 * helpers of the safety module and its one combined read, safety.today.
 *
 *   rules(app, outletId)          the outlet country's safety rules (data/safety_rules.js)
 *   settingsOf(app, outletId)     unit, grace, recheck and reminder minutes (defaults when unset)
 *   ensureRow(app, outletId)      the outlet's safety row (id = outlet id), made on first write
 *   clock(app, outletId, ms)      the outlet's zone, cutoff, trading day and local time
 *   dueAt(clk, day, hhmm)         the instant a checklist of a trading day is due
 *   window(app, outlet, clk, day) when temperatures are due on a trading day (opening hours)
 *   pointsState(app, outlet, clk) every temperature point with its last reading and state
 *   allergenMatrix(app, outletId) the contract: menu items x allergen codes (lib_safety_allergens)
 *
 * Temperatures are kept in each point's unit (c or f); days are trading
 * days of the outlet (they honour its cutoff, default 04:00).
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

const DEFAULTS = { grace_min: 30, recheck_min: 30, before_open_min: 60, remind_days: 30, label_size: '50x30' };
const KINDS = ['fridge', 'freezer', 'hot_hold', 'cooling', 'delivery', 'other'];

/* ------------------------------------------------------------ outlets */

function outletOf(ctx, p) {
  return L('lib_outlets').outletOf(ctx, p);
}

/** The outlet a record belongs to, checked against the caller's outlets. */
function seeOutlet(ctx, outletId) {
  L('lib_outlets').mustSee(ctx, outletId);
}

/** Who is acting, in the words the records keep. */
function who(ctx) {
  const kind = ctx.isAgent ? 'agent' : ctx.actor || 'system';
  return { name: ctx.isAgent ? 'Your AI agent' : ctx.name || '', id: ctx.staffId || ctx.memberId || ctx.deviceId || '', kind: kind };
}

/* -------------------------------------------------------------- rules */

const RULES_KEY = 'ro_safety_rules_v1';

function allRules() {
  return u().shared(RULES_KEY, () => require(`${__hooks}/data/safety_rules.js`));
}

/** The safety rules of a country code (lower case), with the universal certificate kinds merged in. */
function rulesOfCountry(cc) {
  const data = allRules();
  const c = data.COUNTRIES[String(cc || '').toLowerCase()] || null;
  const base = c || { verified: false, temps: { fridge: null, freezer: null, hot_hold: null, delivery: null }, labels: null, certificates: [], notes: [] };
  const kinds = [];
  const seen = {};
  for (const k of base.certificates || []) {
    seen[k.kind] = true;
    kinds.push(Object.assign({ verified: false, src: '' }, k));
  }
  for (const k of data.UNIVERSAL) if (!seen[k.kind]) kinds.push(Object.assign({ verified: false, src: '' }, k));
  const used = {};
  const mark = (x) => {
    if (x && x.src) used[x.src] = true;
  };
  for (const t of Object.keys(base.temps || {})) {
    const v = base.temps[t];
    if (v) mark(v.max || v.min);
  }
  mark(base.labels);
  for (const k of kinds) mark(k);
  const sources = Object.keys(used).map((k) => Object.assign({ key: k }, data.SOURCES[k] || {}));
  return { country: String(cc || '').toUpperCase(), known: c !== null, verified: base.verified === true, unit: base.unit || 'c', temps: base.temps || {}, labels: base.labels || null, certificates: kinds, notes: base.notes || [], sources: sources };
}

function rules(app, outletId) {
  const o = u().byId(app, 'outlets', outletId);
  return rulesOfCountry(o ? o.getString('country') : '');
}

/** The default limits of a point kind in a unit from the rules: { min, max, bounds, verified, src } (null values when unknown). */
function defaultLimits(rl, kind, unit) {
  const t = rl.temps || {};
  const pick = (lim) => (lim ? (unit === 'f' ? lim.f : lim.c) : null);
  if (kind === 'fridge' || kind === 'cooling') return { min: null, max: t.fridge ? pick(t.fridge.max) : null, bounds: 'max', verified: !!(t.fridge && t.fridge.max && t.fridge.max.verified), src: t.fridge && t.fridge.max ? t.fridge.max.src : '' };
  if (kind === 'delivery') return { min: null, max: t.delivery ? pick(t.delivery.max) : null, bounds: 'max', verified: !!(t.delivery && t.delivery.max && t.delivery.max.verified), src: t.delivery && t.delivery.max ? t.delivery.max.src : '' };
  if (kind === 'freezer') return { min: null, max: t.freezer ? pick(t.freezer.max) : null, bounds: 'max', verified: !!(t.freezer && t.freezer.max && t.freezer.max.verified), src: t.freezer && t.freezer.max ? t.freezer.max.src : '' };
  if (kind === 'hot_hold') return { min: t.hot_hold ? pick(t.hot_hold.min) : null, max: null, bounds: 'min', verified: !!(t.hot_hold && t.hot_hold.min && t.hot_hold.min.verified), src: t.hot_hold && t.hot_hold.min ? t.hot_hold.min.src : '' };
  return { min: null, max: null, bounds: 'both', verified: false, src: '' };
}

/* ----------------------------------------------------------- settings */

function settingsOf(app, outletId) {
  const util = u();
  const row = util.byId(app, 'safety_outlets', outletId);
  const s = row !== null ? util.jsonOf(row, 'settings', {}) || {} : {};
  const out = Object.assign({}, DEFAULTS);
  for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined && s[k] !== null) out[k] = s[k];
  out.unit = row !== null && row.getString('unit') !== '' ? row.getString('unit') : rules(app, outletId).unit;
  return out;
}

/** The outlet's safety row (its id is the outlet's id), made on the first write. */
function ensureRow(app, outletId) {
  const util = u();
  let row = util.byId(app, 'safety_outlets', outletId);
  if (row !== null) return row;
  row = util.newRecord(app, 'safety_outlets');
  row.set('id', outletId);
  row.set('outlet', outletId);
  row.set('unit', rules(app, outletId).unit);
  row.set('settings', {});
  row.set('agent_asks', {});
  app.save(row);
  return row;
}

function settingsOp(ctx, p) {
  const o = outletOf(ctx, p);
  return Object.assign({ outlet: o.id }, settingsOf(ctx.app, o.id));
}

function settingsSaveOp(ctx, p) {
  const util = u();
  const o = outletOf(ctx, p);
  const before = settingsOf(ctx.app, o.id);
  const row = ensureRow(ctx.app, o.id);
  const s = util.jsonOf(row, 'settings', {}) || {};
  const unit = util.oneOf(p, 'unit', ['c', 'f'], '');
  if (unit !== '') row.set('unit', unit);
  const n = (name, min, max) => {
    const v = util.int(p, name, null, min, max);
    if (v !== null) s[name] = v;
  };
  n('grace_min', 0, 240);
  n('recheck_min', 5, 240);
  n('before_open_min', 0, 240);
  n('remind_days', 1, 120);
  const size = util.oneOf(p, 'label_size', ['50x30', '58'], '');
  if (size !== '') s.label_size = size;
  row.set('settings', s);
  ctx.app.save(row);
  const after = settingsOf(ctx.app, o.id);
  ctx.auditInfo = { collection: 'safety_outlets', record: o.id, summary: 'Changed the food safety settings of ' + o.getString('name'), before: before, after: after, outlet: o.id };
  return Object.assign({ outlet: o.id }, after);
}

function rulesOp(ctx, p) {
  const util = u();
  const cc = util.str(p, 'country', '');
  if (cc !== '') return rulesOfCountry(cc);
  const o = outletOf(ctx, p);
  return Object.assign({ outlet: o.id }, rules(ctx.app, o.id));
}

/* --------------------------------------------------------------- time */

/** The outlet's clock at `ms` (now by default): { zone, cutoff, ms, day (trading), local: {day, time, weekday} }. */
function clock(app, outletId, ms) {
  const util = u();
  const o = util.byId(app, 'outlets', outletId);
  const zone = o && util.isZone(o.getString('timezone')) ? o.getString('timezone') : 'UTC';
  const c = o ? o.getString('trading_cutoff') : '';
  const cutoff = util.isTime(c) ? c : '04:00';
  const at = ms === undefined || ms === null ? Date.now() : ms;
  const local = util.localAt(zone, at);
  return { zone: zone, cutoff: cutoff, ms: at, day: local.time < cutoff ? util.dayAdd(local.day, -1) : local.day, local: local };
}

/** The instant (ms) a time of day of a trading day falls on: before the cutoff it is the next calendar day. */
function dueAt(clk, day, hhmm) {
  const util = u();
  const t = util.isTime(hhmm) ? hhmm : '23:59';
  return util.utcOf(clk.zone, t < clk.cutoff ? util.dayAdd(day, 1) : day, t);
}

function dayBounds(clk, day) {
  const util = u();
  return { start: util.utcOf(clk.zone, day, clk.cutoff), end: util.utcOf(clk.zone, util.dayAdd(day, 1), clk.cutoff) };
}

/**
 * When temperatures are due on a trading day: from the outlet's opening
 * (less before_open_min) to its closing; the whole trading day when the
 * outlet has no hours; null when the outlet is closed that weekday.
 */
function window(app, outlet, clk, day, settings) {
  const util = u();
  const hours = util.jsonOf(outlet, 'hours', []) || [];
  const b = dayBounds(clk, day);
  if (!Array.isArray(hours) || hours.length === 0) return b;
  const wd = util.weekday(day);
  const rows = hours.filter((h) => h && h.dow === wd);
  if (rows.length === 0) return null;
  let start = null;
  let end = null;
  for (const h of rows) {
    const s = util.utcOf(clk.zone, day, h.open);
    let e = util.utcOf(clk.zone, day, h.close);
    if (h.close <= h.open) e = util.utcOf(clk.zone, util.dayAdd(day, 1), h.close);
    if (start === null || s < start) start = s;
    if (end === null || e > end) end = e;
  }
  return { start: Math.max(b.start, start - settings.before_open_min * 60000), end: end };
}

function iso(ms) {
  return new Date(ms).toISOString().replace('T', ' ');
}

function msOf(text) {
  const ms = Date.parse(String(text || '').replace(' ', 'T'));
  return Number.isNaN(ms) ? null : ms;
}

/* -------------------------------------------------------------- views */

const POINT_SHAPE = { id: '', name: '', kind: '', min: -0, max: -0, bounds: '', unit: '', every_min: 0, active: false, sort: 0, note: '' };
const LOG_SHAPE = { id: '', point: '', value: -0, unit: '', ok: false, action: '', action_code: '', staff: '', at: '', day: '', run: '', annotations: '' };

function pointView(r) {
  return { id: r.id, name: r.name, kind: r.kind, min: r.bounds === 'max' ? null : r.min, max: r.bounds === 'min' ? null : r.max, bounds: r.bounds, unit: r.unit, every_min: r.every_min, active: r.active, sort: r.sort, note: r.note };
}

function logView(r) {
  let notes = [];
  try {
    notes = r.annotations ? JSON.parse(r.annotations) || [] : [];
  } catch {
    notes = [];
  }
  return { id: r.id, point: r.point, value: r.value, unit: r.unit, ok: r.ok, action: r.action, action_code: r.action_code, staff: r.staff, at: r.at, day: r.day, run: r.run, annotations: notes };
}

/** Is a value inside a point's limits? */
function inRange(pt, v) {
  if ((pt.bounds === 'min' || pt.bounds === 'both') && pt.min !== null && v < pt.min) return false;
  if ((pt.bounds === 'max' || pt.bounds === 'both') && pt.max !== null && v > pt.max) return false;
  return true;
}

/**
 * Every active temperature point of an outlet with its last reading of the
 * trading day and its state:
 *   ok       read within its interval and in range (or nothing more due today)
 *   idle     not due yet today (or only checked through a checklist)
 *   due      a reading is due now
 *   late     overdue by more than the grace minutes (red)
 *   recheck  the last reading was out of range: read it again by next_due
 */
function pointsState(app, outlet, clk, settings, opts) {
  const util = u();
  const all = opts && opts.all === true;
  const rows = util.rows(app, 'SELECT ' + Object.keys(POINT_SHAPE).join(', ') + ' FROM temp_points WHERE outlet = {:o}' + (all ? '' : ' AND active = TRUE') + ' ORDER BY sort, name', POINT_SHAPE, { o: outlet.id });
  if (rows.length === 0) return [];
  const logs = util.rows(app, 'SELECT ' + Object.keys(LOG_SHAPE).join(', ') + ' FROM temp_logs WHERE outlet = {:o} AND day = {:d} ORDER BY at', LOG_SHAPE, { o: outlet.id, d: clk.day });
  const byPoint = {};
  for (const l of logs) (byPoint[l.point] = byPoint[l.point] || []).push(l);
  const win = window(app, outlet, clk, clk.day, settings);
  const now = clk.ms;
  const grace = settings.grace_min * 60000;
  return rows.map((r) => {
    const pt = pointView(r);
    const mine = byPoint[r.id] || [];
    const last = mine.length > 0 ? mine[mine.length - 1] : null;
    let state = 'idle';
    let next = null;
    if (last !== null && !last.ok && last.action_code !== 'discarded' && last.action_code !== 'rejected') {
      next = msOf(last.at) + settings.recheck_min * 60000;
      state = now >= next + grace ? 'late' : 'recheck';
    } else if (r.every_min > 0 && win !== null) {
      next = last !== null ? Math.max(msOf(last.at) + r.every_min * 60000, win.start) : win.start;
      if (next >= win.end) state = last !== null ? 'ok' : 'idle';
      else if (now < next) state = last !== null ? 'ok' : 'idle';
      else if (now < next + grace) state = 'due';
      else state = 'late';
      if (next >= win.end) next = null;
    } else if (last !== null) state = 'ok';
    return Object.assign(pt, {
      last: last !== null ? logView(last) : null,
      logs_today: mine.length,
      out_today: mine.filter((l) => !l.ok).length,
      next_due: next !== null ? iso(next) : '',
      state: state,
    });
  });
}

/* ------------------------------------------------------- today's read */

/** safety.today: the outlet's food safety of the trading day in one read (Today, the phone, Home). */
function todayOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = outletOf(ctx, p);
  const settings = settingsOf(app, o.id);
  const clk = clock(app, o.id);
  const runs = L('lib_safety_checklists').dueToday(app, o, clk);
  const points = pointsState(app, o, clk, settings);
  const soon = util.dayAdd(clk.local.day, settings.remind_days);
  const certs = util.rows(
    app,
    "SELECT c.id AS id, c.kind AS kind, c.name AS name, c.expires AS expires, COALESCE(s.display_name, '') AS staff_name FROM certificates c LEFT JOIN staff s ON s.id = c.staff WHERE c.active = TRUE AND (c.outlet = {:o} OR c.outlet = '') AND c.expires != '' AND c.expires <= {:soon} ORDER BY c.expires LIMIT 20",
    { id: '', kind: '', name: '', expires: '', staff_name: '' },
    { o: o.id, soon: soon },
  ).map((c) => ({ id: c.id, kind: c.kind, name: c.name, expires: c.expires, staff_name: c.staff_name, days_left: util.daysBetween(clk.local.day, c.expires) }));
  const labels = util.count(app, 'SELECT COUNT(*) AS n FROM labels WHERE outlet = {:o} AND made_at >= {:s}', { o: o.id, s: iso(dayBounds(clk, clk.day).start) });
  const plan = util.one(app, "SELECT status, version FROM haccp_plans WHERE outlet = {:o} AND status != 'retired' ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END LIMIT 1", { status: '', version: 0 }, { o: o.id });
  const draft = util.count(app, "SELECT COUNT(*) AS n FROM haccp_plans WHERE outlet = {:o} AND status = 'draft'", { o: o.id });
  const missedOpen = util.count(app, "SELECT COUNT(*) AS n FROM checklist_runs WHERE outlet = {:o} AND status = 'missed' AND annotations IN ('', '[]', 'null') AND day >= {:since}", { o: o.id, since: util.dayAdd(clk.day, -14) });
  const counts = {
    checks: runs.length,
    done: runs.filter((r) => r.state === 'done').length,
    due: runs.filter((r) => r.state === 'todo' || r.state === 'open').length,
    late: runs.filter((r) => r.state === 'late').length,
    missed_open: missedOpen,
    temps: points.length,
    temps_due: points.filter((x) => x.state === 'due' || x.state === 'recheck').length,
    temps_late: points.filter((x) => x.state === 'late').length,
    out_today: points.reduce((a, x) => a + x.out_today, 0),
    certs_soon: certs.filter((c) => c.days_left >= 0).length,
    certs_expired: certs.filter((c) => c.days_left < 0).length,
    labels: labels,
  };
  return {
    outlet: o.id,
    outlet_name: o.getString('name'),
    day: clk.day,
    now: iso(clk.ms),
    time: clk.local.time,
    unit: settings.unit,
    checklists: runs,
    points: points,
    certificates: certs,
    haccp: { status: plan !== null ? plan.status : 'none', version: plan !== null ? plan.version : 0, draft: draft > 0 },
    counts: counts,
    configured: runs.length > 0 || points.length > 0 || util.count(app, "SELECT COUNT(*) AS n FROM checklists WHERE outlet = {:o} AND status != 'archived'", { o: o.id }) > 0 || util.count(app, 'SELECT COUNT(*) AS n FROM certificates WHERE active = TRUE', {}) > 0,
  };
}

/** The contract (phase3-contract 2): rows of menu items x allergen codes. */
function allergenMatrix(app, outletId) {
  return L('lib_safety_allergens').matrix(app, outletId);
}

module.exports = {
  DEFAULTS: DEFAULTS,
  KINDS: KINDS,
  outletOf: outletOf,
  seeOutlet: seeOutlet,
  who: who,
  rules: rules,
  rulesOfCountry: rulesOfCountry,
  defaultLimits: defaultLimits,
  settingsOf: settingsOf,
  ensureRow: ensureRow,
  settingsOp: settingsOp,
  settingsSaveOp: settingsSaveOp,
  rulesOp: rulesOp,
  clock: clock,
  dueAt: dueAt,
  dayBounds: dayBounds,
  window: window,
  iso: iso,
  msOf: msOf,
  POINT_SHAPE: POINT_SHAPE,
  LOG_SHAPE: LOG_SHAPE,
  pointView: pointView,
  logView: logView,
  inRange: inRange,
  pointsState: pointsState,
  todayOp: todayOp,
  allergenMatrix: allergenMatrix,
};
