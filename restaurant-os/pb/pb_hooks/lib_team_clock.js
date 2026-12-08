/// <reference path="../pb_data/types.d.ts" />
/**
 * The time clock: punches from a time clock device (a person switched in
 * with their PIN) and from a phone (a member linked to a staff record), a
 * manager's edits with a reason, who is on the clock, and the worked
 * minutes every other part reads (timesheets, labour cost, tips).
 *
 * A phone punch outside the outlet's geofence, or without a location when
 * the outlet has one, is flagged with the distance, never refused. A punch
 * the same person repeats within a minute answers the first one.
 *
 * Plain code (cron_team.js, never a trigger):
 *   missedScan(app)   an open clock-in past its shift's end plus the outlet's grace (or open
 *                     for open_hours without a shift) writes one `missed_clock_out` exception
 *   riskScan(app)     a person whose worked plus scheduled minutes this week pass the overtime
 *                     threshold writes one `overtime_risk` exception a week
 * Each exception tells the managers and, when the owner switched on
 * "exception_review_auto", asks your AI agent once (exception_review).
 */

const KINDS = ['in', 'out', 'break_start', 'break_end'];
const REPEAT_MS = 60000;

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

function msOf(iso) {
  return Date.parse(String(iso || '').replace(' ', 'T'));
}

function isoOf(ms) {
  return new Date(ms).toISOString().replace('T', ' ');
}

/** Distance in metres between two points (haversine). */
function metres(a, b) {
  const R0 = 6371000;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * R0 * Math.asin(Math.min(1, Math.sqrt(h))));
}

function geofenceOf(clock) {
  if (!clock || typeof clock.lat !== 'number' || typeof clock.lng !== 'number') return null;
  return { lat: clock.lat, lng: clock.lng, radius_m: clock.radius_m > 0 ? clock.radius_m : 46 };
}

function punchView(r) {
  const geo = u().jsonOf(r, 'geo', null);
  return {
    id: r.id,
    staff: r.getString('staff'),
    kind: r.getString('kind'),
    at: r.getString('at'),
    day: r.getString('day'),
    shift: r.getString('shift'),
    source: r.getString('source'),
    device: r.getString('device'),
    flagged: r.getBool('flagged'),
    flag_reason: r.getString('flag_reason'),
    edited_by: r.getString('edited_by'),
    edit_reason: r.getString('edit_reason'),
    original_at: r.getString('original_at'),
    tips_declared_minor: r.getInt('tips_declared_minor'),
    distance_m: geo && typeof geo.distance_m === 'number' ? geo.distance_m : null,
  };
}

/* --------------------------------------------------------- worked time */

/**
 * Worked minutes from punches at an outlet between two trading days:
 * { <staff>: { days: { <day>: { paid_min, break_min, first_in, last_out, open, missed, flagged, edited, punches } } } }.
 * An interval still open counts up to now while it is younger than the outlet's open_hours;
 * older, it counts nothing past its last punch and the day is `missed`.
 */
function worked(app, outletId, from, to, staffId, nowMs) {
  const util = u();
  const now = nowMs || Date.now();
  const openMs = (T().settingsOf(app, outletId).clock.open_hours || 14) * 3600000;
  const filter = 'outlet = {:o} && day >= {:a} && day <= {:b} && deleted = false' + (staffId ? ' && staff = {:s}' : '');
  const recs = util.findMany(app, 'punches', filter, 'staff,at', 0, { o: outletId, a: from, b: to, s: staffId || '' });
  const out = {};
  const by = {};
  for (const r of recs) (by[r.getString('staff') + '|' + r.getString('day')] = by[r.getString('staff') + '|' + r.getString('day')] || []).push(r);
  for (const key of Object.keys(by)) {
    const list = by[key].sort((a, b) => msOf(a.getString('at')) - msOf(b.getString('at')));
    const sid = key.split('|')[0];
    const d = key.split('|')[1];
    let work = 0;
    let brk = 0;
    let state = 'out';
    let mark = 0;
    let firstIn = '';
    let lastOut = '';
    let shift = '';
    for (const r of list) {
      const t = msOf(r.getString('at'));
      const k = r.getString('kind');
      if (k === 'in') {
        if (state === 'out') {
          state = 'in';
          mark = t;
          if (firstIn === '') firstIn = r.getString('at');
          if (shift === '') shift = r.getString('shift');
        }
      } else if (k === 'break_start') {
        if (state === 'in') {
          work += t - mark;
          state = 'break';
          mark = t;
        }
      } else if (k === 'break_end') {
        if (state === 'break') {
          brk += t - mark;
          state = 'in';
          mark = t;
        }
      } else if (k === 'out') {
        if (state === 'in') work += t - mark;
        else if (state === 'break') brk += t - mark;
        if (state !== 'out') lastOut = r.getString('at');
        state = 'out';
      }
    }
    let open = false;
    let missed = false;
    if (state !== 'out') {
      const startMs = msOf(firstIn);
      if (now - startMs < openMs) {
        open = true;
        if (state === 'in') work += Math.max(0, now - mark);
        else brk += Math.max(0, now - mark);
      } else missed = true;
    }
    const s = (out[sid] = out[sid] || { days: {} });
    s.days[d] = {
      paid_min: Math.round(work / 60000),
      break_min: Math.round(brk / 60000),
      first_in: firstIn,
      last_out: lastOut,
      open: open,
      missed: missed,
      state: state,
      shift: shift,
      flagged: list.filter((r) => r.getBool('flagged')).length,
      edited: list.filter((r) => r.getString('edited_by') !== '').length,
      punches: list.map(punchView),
    };
  }
  return out;
}

/* ------------------------------------------------------------ the person */

/** The staff record behind a call (the person switched in on a device, or the member's linked record). */
function me(ctx) {
  const util = u();
  if (ctx.device !== null && ctx.staff === null) throw util.fail(401, 'Switch in with your PIN first.', 'device_locked');
  const s = L('lib_staff').staffOf(ctx);
  if (s === null) throw util.fail(409, ctx.isAgent ? 'Your AI agent has no time clock.' : 'Your account is not linked to a staff record. An owner links it in Settings, Sign-in and members.', 'no_staff');
  return s;
}

/** The latest punch of a person (any outlet), or null. */
function latest(app, staffId) {
  const r = u().findMany(app, 'punches', 'staff = {:s} && deleted = false', '-at', 1, { s: staffId });
  return r.length > 0 ? r[0] : null;
}

function stateOf(last) {
  if (last === null) return 'out';
  const k = last.getString('kind');
  return k === 'out' ? 'out' : k === 'break_start' ? 'break' : 'in';
}

/** The open clock-in of a person (the latest `in` after their latest `out`), or null. */
function openIn(app, staffId) {
  const last = latest(app, staffId);
  if (stateOf(last) === 'out') return null;
  const r = u().findMany(app, 'punches', "staff = {:s} && deleted = false && kind = 'in'", '-at', 1, { s: staffId });
  return r.length > 0 ? r[0] : null;
}

/** A person's shift at an outlet on a day nearest to an instant (published first), or null. */
function shiftNear(app, outletId, staffId, d, ms) {
  const util = u();
  const zone = util.zoneOf(app, outletId);
  let best = null;
  let bestGap = Infinity;
  for (const s of util.findMany(app, 'shifts', "outlet = {:o} && staff = {:s} && status != 'cancelled' && day >= {:a} && day <= {:b}", 'day,start', 0, { o: outletId, s: staffId, a: util.dayAdd(d, -1), b: d })) {
    const a = util.utcOf(zone, s.getString('day'), s.getString('start'));
    const b = a + L('lib_team_rules').span(s.getString('start'), s.getString('end')) * 60000;
    const gap = ms < a ? a - ms : ms > b ? ms - b : 0;
    const pub = s.getString('status') === 'published' ? 0 : 1;
    if (gap + pub < bestGap && gap < 4 * 3600000) {
      best = s;
      bestGap = gap + pub;
    }
  }
  return best;
}

function shiftTimes(app, s) {
  const util = u();
  const zone = util.zoneOf(app, s.getString('outlet'));
  const a = util.utcOf(zone, s.getString('day'), s.getString('start'));
  return { a: a, b: a + L('lib_team_rules').span(s.getString('start'), s.getString('end')) * 60000 };
}

/** The clock answer for a person: state, the one action that fits, today's shift, the next shifts, this week's hours, notices. */
function stateFor(ctx, s, outletId) {
  const util = u();
  const app = ctx.app;
  const now = Date.now();
  const last = latest(app, s.id);
  const state = stateOf(last);
  const today = L('lib_outlets').today(app, outletId);
  const zone = util.zoneOf(app, outletId);
  const res = T().rulesFor(app, outletId, today);
  const inRec = state !== 'out' ? openIn(app, s.id) : null;
  const shift = inRec !== null && inRec.getString('shift') !== '' ? util.byId(app, 'shifts', inRec.getString('shift')) : shiftNear(app, outletId, s.id, today, now);
  const times = shift !== null ? shiftTimes(app, shift) : null;
  let primary = 'in';
  const actions = [];
  if (state === 'out') actions.push('in');
  else if (state === 'break') {
    primary = 'break_end';
    actions.push('break_end', 'out');
  } else {
    const tookBreak = inRec !== null && util.count(app, "SELECT COUNT(*) AS n FROM punches WHERE staff = {:s} AND deleted = FALSE AND kind = 'break_start' AND at >= {:t}", { s: s.id, t: inRec.getString('at') }) > 0;
    const spanMin = times !== null ? Math.round((times.b - times.a) / 60000) : 0;
    const need = L('lib_team_rules').requiredBreak(res.rules, spanMin);
    const nearEnd = times === null || now > times.b - 60 * 60000;
    primary = !tookBreak && need.min > 0 && !nearEnd ? 'break_start' : 'out';
    actions.push(primary === 'out' ? 'out' : 'break_start', primary === 'out' ? 'break_start' : 'out');
  }
  const ws = T().weekStartOf(app, outletId);
  const week = T().weekOf(today, ws);
  const w = worked(app, outletId, week, util.dayAdd(week, 6), s.id, now);
  const workedMin = w[s.id] ? Object.keys(w[s.id].days).reduce((a, d) => a + w[s.id].days[d].paid_min, 0) : 0;
  const mine = util.findMany(app, 'shifts', "staff = {:s} && status = 'published' && day >= {:a} && day <= {:b}", 'day,start', 0, { s: s.id, a: week, b: util.dayAdd(week, 6) });
  const schedMin = mine.reduce((a, x) => a + T().paidOf(x.getString('start'), x.getString('end'), x.getInt('break_min')), 0);
  const next = util
    .findMany(app, 'shifts', "staff = {:s} && status = 'published' && day >= {:a}", 'day,start', 12, { s: s.id, a: today })
    .filter((x) => shiftTimes(app, x).b > now)
    .slice(0, 4)
    .map((x) => ({ id: x.id, day: x.getString('day'), start: x.getString('start'), end: x.getString('end'), outlet: x.getString('outlet'), role: x.getString('role') }));
  const notices = util.findMany(app, 'team_notices', "staff = {:s} && seen_at = ''", '-created', 10, { s: s.id }).map((n) => ({ id: n.id, kind: n.getString('kind'), title: n.getString('title'), body: n.getString('body'), at: n.getString('created') }));
  const clock = T().settingsOf(app, outletId).clock;
  const role = util.byId(app, 'roles', s.getString('role'));
  return {
    staff: { id: s.id, name: s.getString('name'), display_name: s.getString('display_name') || s.getString('name'), colour: s.getInt('colour') || 1, role: role ? { id: role.id, code: role.getString('code'), name: role.getString('name') } : null },
    outlet: outletId,
    state: state,
    since: inRec !== null ? inRec.getString('at') : last !== null ? last.getString('at') : '',
    last: last !== null ? punchView(last) : null,
    primary: primary,
    actions: actions,
    shift: shift !== null ? { id: shift.id, day: shift.getString('day'), start: shift.getString('start'), end: shift.getString('end'), local_start: util.localAt(zone, times.a).time } : null,
    next_shifts: next,
    week: { week: week, scheduled_min: schedMin, worked_min: workedMin },
    notices: notices,
    geofence: geofenceOf(clock) !== null,
    now: util.nowIso(),
  };
}

/** clock.state: where the person behind the call stands on the clock. */
function stateOp(ctx, p) {
  const s = me(ctx);
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return stateFor(ctx, s, outlet.id);
}

const WORDS = { in: 'clocked in', out: 'clocked out', break_start: 'started a break', break_end: 'ended a break' };
const NEEDS = {
  in: { from: ['out'], msg: 'You are already clocked in.' },
  out: { from: ['in', 'break'], msg: 'You are not clocked in.' },
  break_start: { from: ['in'], msg: 'Start a break once you are clocked in and not on a break.' },
  break_end: { from: ['break'], msg: 'You are not on a break.' },
};

/** clock.punch: clock in, start or end a break, clock out (the person behind the call). */
function punchOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = me(ctx);
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const kind = util.oneOf(p, 'kind', KINDS, '');
  if (kind === '') throw util.fail(400, 'kind is in, out, break_start or break_end.', 'missing_param', { param: 'kind' });
  const now = Date.now();
  const last = latest(app, s.id);
  if (last !== null && last.getString('kind') === kind && now - msOf(last.getString('at')) < REPEAT_MS) return Object.assign(stateFor(ctx, s, outlet.id), { punch: punchView(last), repeated: true });
  const state = stateOf(last);
  if (NEEDS[kind].from.indexOf(state) < 0) throw util.fail(409, NEEDS[kind].msg, 'clock_state', { state: state });
  const source = ctx.device !== null ? 'kiosk' : 'phone';
  const r = util.newRecord(app, 'punches');
  r.set('staff', s.id);
  r.set('outlet', outlet.id);
  r.set('device', ctx.deviceId || '');
  r.set('kind', kind);
  r.set('at', isoOf(now));
  r.set('source', source);
  r.set('deleted', false);
  r.set('missed', '');
  // The trading day of the punch's own instant (a tap at 03:59:59 belongs to the night before the cutoff).
  const today = L('lib_outlets').localTime(app, outlet.id, isoOf(now)).trading_day;
  if (kind === 'in') {
    r.set('day', today);
    const sh = shiftNear(app, outlet.id, s.id, today, now);
    r.set('shift', sh !== null ? sh.id : '');
  } else {
    const open = openIn(app, s.id);
    r.set('day', open !== null ? open.getString('day') : today);
    r.set('shift', open !== null ? open.getString('shift') : '');
    if (open !== null && open.getString('outlet') !== outlet.id) r.set('outlet', open.getString('outlet'));
  }
  if (kind === 'out') {
    const tips = util.money(p, 'tips', outlet.getString('currency'), {});
    if (tips !== null) r.set('tips_declared_minor', tips);
  }
  if (source === 'phone') {
    const fence = geofenceOf(T().settingsOf(app, outlet.id).clock);
    const lat = util.num(p, 'lat', { min: -90, max: 90 });
    const lng = util.num(p, 'lng', { min: -180, max: 180 });
    const acc = util.num(p, 'accuracy', { min: 0 });
    if (lat !== null && lng !== null) {
      const geo = { lat: lat, lng: lng, accuracy_m: acc };
      if (fence !== null) {
        geo.distance_m = metres(fence, { lat: lat, lng: lng });
        geo.radius_m = fence.radius_m;
        if (geo.distance_m > fence.radius_m + Math.min(acc || 0, 100)) {
          r.set('flagged', true);
          r.set('flag_reason', geo.distance_m + ' m from the outlet (geofence ' + fence.radius_m + ' m)');
        }
      }
      r.set('geo', geo);
    } else if (fence !== null) {
      r.set('flagged', true);
      r.set('flag_reason', 'No location shared');
    }
  }
  app.save(r);
  L('lib_events').emit(ctx, 'staff.clocked', { punch: punchView(r), staff: s.id, outlet: r.getString('outlet'), kind: kind });
  ctx.auditInfo = { collection: 'punches', record: r.id, outlet: r.getString('outlet'), summary: (s.getString('display_name') || s.getString('name')) + ' ' + WORDS[kind] + (r.getBool('flagged') ? ' (' + r.getString('flag_reason') + ')' : '') };
  return Object.assign(stateFor(ctx, s, outlet.id), { punch: punchView(r) });
}

/**
 * clock.board: who is on the clock now (since when, also as the outlet's clock: since_local), the managers on
 * duty, who is late for a shift, who starts within two hours (soon) and who starts later today (later).
 */
function boardOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const on = T().onDuty(app, outlet.id);
  const today = L('lib_outlets').today(app, outlet.id);
  const now = Date.now();
  const onIds = {};
  for (const x of on) onIds[x.id] = true;
  const late = [];
  const soon = [];
  const later = [];
  for (const s of util.findMany(app, 'shifts', "outlet = {:o} && day = {:d} && status = 'published' && staff != ''", 'start', 0, { o: outlet.id, d: today })) {
    const sid = s.getString('staff');
    if (onIds[sid]) continue;
    const tm = shiftTimes(app, s);
    if (now > tm.b) continue;
    const st = util.byId(app, 'staff', sid);
    if (st === null) continue;
    const worked0 = util.count(app, "SELECT COUNT(*) AS n FROM punches WHERE staff = {:s} AND day = {:d} AND kind = 'in' AND deleted = FALSE", { s: sid, d: today });
    if (worked0 > 0) continue;
    const row = { staff: sid, display_name: st.getString('display_name') || st.getString('name'), colour: st.getInt('colour') || 1, photo: st.getString('photo'), start: s.getString('start'), end: s.getString('end'), shift: s.id };
    if (now > tm.a + 5 * 60000) late.push(Object.assign(row, { late_min: Math.round((now - tm.a) / 60000) }));
    else if (tm.a - now < 2 * 3600000) soon.push(row);
    else later.push(row);
  }
  const local = (iso) => (iso ? L('lib_outlets').localTime(app, outlet.id, iso).time : '');
  for (const x of on) x.since_local = local(x.since);
  const managers = on.filter((x) => x.role && (x.role.code === 'manager' || x.role.code === 'owner')).map((x) => ({ id: x.id, name: x.name, since_local: x.since_local, on_break: x.state === 'break' }));
  return { outlet: outlet.id, day: today, on: on, managers_on_duty: managers, late: late, soon: soon, later: later };
}

/** clock.punches: a person's punches between two days, by day (managers, or the person). */
function punchesOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const sid = selfOr(ctx, util.str(p, 'staff', ''));
  const to = util.day(p, 'to', L('lib_outlets').today(app, outlet.id));
  const from = util.day(p, 'from', util.dayAdd(to, -6));
  const w = worked(app, outlet.id, from, to, sid);
  return { staff: sid, from: from, to: to, days: w[sid] ? w[sid].days : {} };
}

/** A staff id the caller may read: their own, or anyone with Team view. */
function selfOr(ctx, sid) {
  const util = u();
  const auth = L('lib_auth');
  if (sid !== '' && (ctx.isAgent || auth.can(ctx, 'team', 'view'))) {
    if (util.byId(ctx.app, 'staff', sid) === null) throw util.fail(404, 'No staff ' + sid + '.', 'not_found');
    return sid;
  }
  const s = L('lib_staff').staffOf(ctx);
  if (s === null) throw util.fail(sid === '' ? 400 : 403, sid === '' ? 'staff is required.' : 'You can only see your own time.', sid === '' ? 'missing_param' : 'not_permitted', { param: 'staff' });
  if (sid !== '' && sid !== s.id) throw util.fail(403, 'You can only see your own time.', 'not_permitted');
  return s.id;
}

/** A local 'YYYY-MM-DD HH:MM' at the outlet, or an ISO instant, as ms. */
function atParam(app, outletId, p, name) {
  const util = u();
  const v = util.str(p, name, '');
  if (v === '') return null;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/.exec(v);
  if (m && util.isDay(m[1]) && util.isTime(m[2])) return util.utcOf(util.zoneOf(app, outletId), m[1], m[2]);
  const ms = msOf(v);
  if (Number.isNaN(ms)) throw util.fail(400, name + " is a local time 'YYYY-MM-DD HH:MM' or an ISO instant.", 'invalid_param', { param: name });
  return ms;
}

/** clock.edit: a manager adds, moves or deletes a punch, with a reason (the original time is kept). */
function editOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const reason = util.squash(util.text(p, 'reason', 200, ''));
  if (reason === '') throw util.fail(400, 'reason is required (why the punch changes).', 'missing_param', { param: 'reason' });
  const pid = util.str(p, 'punch', '');
  let r;
  if (pid !== '') {
    r = util.byId(app, 'punches', pid);
    if (r === null) throw util.fail(404, 'No punch ' + pid + '.', 'not_found');
    L('lib_outlets').mustSee(ctx, r.getString('outlet'));
    if (util.bool(p, 'delete', false)) {
      r.set('deleted', true);
    } else {
      const ms = atParam(app, r.getString('outlet'), p, 'at');
      if (ms === null) throw util.fail(400, 'at is the new time, or --delete true.', 'missing_param', { param: 'at' });
      if (r.getString('original_at') === '') r.set('original_at', r.getString('at'));
      r.set('at', isoOf(ms));
      if (r.getString('kind') === 'in') r.set('day', L('lib_outlets').localTime(app, r.getString('outlet'), isoOf(ms)).trading_day);
    }
  } else {
    const outlet = L('lib_outlets').outletOf(ctx, p);
    const s = L('lib_staff').ref(app, util.req(p, 'staff'));
    const kind = util.oneOf(p, 'kind', KINDS, '');
    if (kind === '') throw util.fail(400, 'kind is in, out, break_start or break_end.', 'missing_param', { param: 'kind' });
    const ms = atParam(app, outlet.id, p, 'at');
    if (ms === null) throw util.fail(400, "at is required ('YYYY-MM-DD HH:MM' at the outlet).", 'missing_param', { param: 'at' });
    r = util.newRecord(app, 'punches');
    r.set('staff', s.id);
    r.set('outlet', outlet.id);
    r.set('kind', kind);
    r.set('at', isoOf(ms));
    r.set('source', 'manager');
    r.set('deleted', false);
    r.set('missed', '');
    let d = L('lib_outlets').localTime(app, outlet.id, isoOf(ms)).trading_day;
    if (kind !== 'in') {
      const before = util.findMany(app, 'punches', "staff = {:s} && deleted = false && kind = 'in' && at <= {:t}", '-at', 1, { s: s.id, t: isoOf(ms) });
      if (before.length > 0) {
        d = before[0].getString('day');
        r.set('shift', before[0].getString('shift'));
      }
    } else {
      const sh = shiftNear(app, outlet.id, s.id, d, ms);
      r.set('shift', sh !== null ? sh.id : '');
    }
    r.set('day', d);
  }
  r.set('edited_by', util.clip(ctx.name || '', 120));
  r.set('edit_reason', reason);
  app.save(r);
  const st = util.byId(app, 'staff', r.getString('staff'));
  ctx.auditInfo = { collection: 'punches', record: r.id, outlet: r.getString('outlet'), summary: 'Punch of ' + (st ? st.getString('display_name') || st.getString('name') : '') + ' ' + (r.getBool('deleted') ? 'deleted' : pid !== '' ? 'moved' : 'added') + ': ' + reason };
  return punchView(r);
}

/* -------------------------------------------------------- plain code */

function managers(app) {
  const util = u();
  const auth = L('lib_auth');
  const roles = util.findMany(app, 'roles', '1=1', 'sort').filter((r) => ['edit', 'full'].indexOf(auth.levelsOfRole(r).team) >= 0);
  const out = [];
  for (const r of roles) for (const m of util.findMany(app, 'members', "role = {:r} && status = 'active'", '', 0, { r: r.id })) out.push(m.id);
  return out;
}

/** Write an exception row of the team's kinds, tell the managers, and ask your AI agent once when switched on. */
function writeException(app, e) {
  const util = u();
  const r = util.newRecord(app, 'exceptions');
  r.set('outlet', e.outlet);
  r.set('day', e.day);
  r.set('kind', e.kind);
  r.set('label', util.clip(e.label, 200));
  r.set('amount_minor', 0);
  r.set('staff', e.staff);
  r.set('staff_name', util.clip(e.staff_name || '', 120));
  r.set('over', true);
  r.set('agent_asks', {});
  app.save(r);
  try {
    L('lib_notify').notify(app, managers(app), { kind: e.kind, title: e.label, link: e.link || '#/team?tab=timesheets', ref: 'exceptions:' + r.id });
  } catch (err) {
    console.error('[ro] team notify failed:', err);
  }
  try {
    if (L('lib_agent').automatic(app, 'exception_review_auto')) L('lib_agent').ask(app, r, 'exception_review', { source: 'exception_review_auto', defer: true });
  } catch (err) {
    console.error('[ro] exception review ask failed:', err);
  }
  return r;
}

/** Plain code: open clock-ins past their shift's end plus the grace write one missed_clock_out each. */
function missedScan(app, nowMs) {
  const util = u();
  const now = nowMs || Date.now();
  const since = isoOf(now - 4 * 86400000);
  let n = 0;
  const ins = util.findMany(app, 'punches', "kind = 'in' && deleted = false && missed = '' && at >= {:t}", 'at', 0, { t: since });
  for (const r of ins) {
    const sid = r.getString('staff');
    const after = util.count(app, "SELECT COUNT(*) AS n FROM punches WHERE staff = {:s} AND deleted = FALSE AND kind = 'out' AND at >= {:t}", { s: sid, t: r.getString('at') });
    if (after > 0) continue;
    const later = util.count(app, "SELECT COUNT(*) AS n FROM punches WHERE staff = {:s} AND deleted = FALSE AND kind = 'in' AND at > {:t}", { s: sid, t: r.getString('at') });
    if (later > 0) continue;
    const outletId = r.getString('outlet');
    const clock = T().settingsOf(app, outletId).clock;
    const sh = r.getString('shift') !== '' ? util.byId(app, 'shifts', r.getString('shift')) : null;
    const due = sh !== null ? shiftTimes(app, sh).b + (clock.missed_after_min || 60) * 60000 : msOf(r.getString('at')) + (clock.open_hours || 14) * 3600000;
    if (now < due) continue;
    const st = util.byId(app, 'staff', sid);
    const name = st ? st.getString('display_name') || st.getString('name') : '';
    const zone = util.zoneOf(app, outletId);
    const label = sh !== null ? name + ' did not clock out (shift ended ' + sh.getString('end') + ' on ' + sh.getString('day') + ')' : name + ' did not clock out (in since ' + util.localAt(zone, msOf(r.getString('at'))).time + ' on ' + r.getString('day') + ')';
    const fresh = app.findRecordById('punches', r.id);
    if (fresh.getString('missed') !== '') continue;
    fresh.set('missed', 'writing');
    app.save(fresh);
    const ex = writeException(app, { outlet: outletId, day: r.getString('day'), kind: 'missed_clock_out', label: label, staff: sid, staff_name: name, link: '#/team?tab=timesheets&staff=' + sid });
    fresh.set('missed', ex.id);
    app.save(fresh);
    n++;
  }
  return n;
}

/** Plain code: people heading past the overtime threshold this week write one overtime_risk each a week. */
function riskScan(app, nowMs) {
  const util = u();
  const now = nowMs || Date.now();
  let n = 0;
  for (const o of util.findMany(app, 'outlets', 'active = true', '', 0)) {
    const today = L('lib_outlets').localTime(app, o.id, isoOf(now)).trading_day;
    const s = T().settingsOf(app, o.id);
    const week = T().weekOf(today, s.week_start);
    const wr = T().weekRec(app, o.id, week);
    if (wr === null || wr.getInt('published_version') === 0) continue;
    const res = T().rulesFor(app, o.id, week);
    let threshold = null;
    for (const t of res.rules.ot || []) if (t && t.when === 'weekly_over' && (threshold === null || t.threshold_min < threshold)) threshold = t.threshold_min;
    if (threshold === null && typeof res.rules.max_week_min === 'number') threshold = res.rules.max_week_min;
    if (threshold === null) continue;
    const end = util.dayAdd(week, 6);
    const w = worked(app, o.id, week, end, '', now);
    const shifts = util.findMany(app, 'shifts', "week = {:w} && status = 'published' && staff != ''", 'day,start', 0, { w: wr.id });
    const proj = {};
    for (const sid of Object.keys(w)) for (const d of Object.keys(w[sid].days)) proj[sid] = (proj[sid] || 0) + w[sid].days[d].paid_min;
    for (const sh of shifts) {
      const tm = shiftTimes(app, sh);
      if (tm.a <= now) continue;
      const sid = sh.getString('staff');
      proj[sid] = (proj[sid] || 0) + T().paidOf(sh.getString('start'), sh.getString('end'), sh.getInt('break_min'));
    }
    for (const sid of Object.keys(proj)) {
      if (proj[sid] <= threshold) continue;
      const terms = util.findOne(app, 'work_terms', 'staff = {:s}', { s: sid });
      if (terms !== null && terms.getBool('ot_exempt')) continue;
      if (util.count(app, "SELECT COUNT(*) AS n FROM exceptions WHERE kind = 'overtime_risk' AND staff = {:s} AND outlet = {:o} AND day >= {:a} AND day <= {:b}", { s: sid, o: o.id, a: week, b: end }) > 0) continue;
      const st = util.byId(app, 'staff', sid);
      const name = st ? st.getString('display_name') || st.getString('name') : '';
      const R0 = L('lib_team_rules');
      writeException(app, { outlet: o.id, day: today < week ? week : today, kind: 'overtime_risk', label: name + ' heads for ' + R0.dur(proj[sid]) + ' this week (overtime after ' + R0.dur(threshold) + ')', staff: sid, staff_name: name, link: '#/team?week=' + week });
      n++;
    }
  }
  return n;
}

module.exports = {
  KINDS: KINDS,
  metres: metres,
  geofenceOf: geofenceOf,
  punchView: punchView,
  worked: worked,
  me: me,
  latest: latest,
  stateOf: stateOf,
  openIn: openIn,
  shiftNear: shiftNear,
  shiftTimes: shiftTimes,
  stateFor: stateFor,
  stateOp: stateOp,
  punchOp: punchOp,
  boardOp: boardOp,
  punchesOp: punchesOp,
  selfOr: selfOr,
  atParam: atParam,
  editOp: editOp,
  managers: managers,
  writeException: writeException,
  missedScan: missedScan,
  riskScan: riskScan,
};
