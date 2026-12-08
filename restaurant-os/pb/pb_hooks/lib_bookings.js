/// <reference path="../pb_data/types.d.ts" />
/**
 * Bookings (BUILD_SPEC 2.3, phase2-contract 2): the plain-code engine.
 *
 * A booking shift (Lunch, Dinner) has its days of the week, its first and
 * last seating (from, to), a slot length (15 minutes), pacing (covers that
 * may start in one slot; online and agent bookings never go over it, people
 * may), turn times by party size (1-2, 3-4, 5-6, 7+) and the largest party
 * taken online. A table holds a booking from its time to its end (time plus
 * the turn). Tables carry an availability type from the floor: online (or
 * none set), in_house (phone and agent bookings, never online) and walk_in
 * (never booked). Combinable tables near each other in one area join for a
 * party no single table seats. Blocks close the whole outlet or some tables
 * for a while.
 *
 * Contract other modules call:
 *   availability(app, outletId, { day, party, from?, to?, mode?, exclude?, nowMs? })
 *     -> [{ time, shift, shift_name, ok, reason, tables_free, covers_left, tables }]
 *   upcomingByTable(app, outletId, atMs) -> { <tableId>: { booking, time, name, party, status } }
 *     (the floor shows reserved within 60 minutes; the other tables of a seated party joined from several)
 *   onCheckClosed(ctx, payload)   the party paid: the booking is finished (turn time Seated to Finished)
 *
 * Statuses: booked, confirmed (the guest said yes), late (plain code, past the
 * outlet's grace), seated (a check is open for it), finished (its check
 * closed), cancelled, no_show. Days and times are the outlet's local clock;
 * starts_at and ends_at hold the same instants in UTC.
 *
 * Shifts past midnight (bars, late venues): a shift whose last seating is
 * before its first (20:00 to 02:00) runs into the next calendar day within
 * the same trading day, so its last seating is at or before the outlet's
 * trading cutoff (default 04:00). Its bookings keep the shift's day; a time
 * in its night part reads as minutes past midnight of that day (01:30 is
 * 1530, svcIn), starts_at is the real instant (the next calendar day). Until
 * the cutoff, while yesterday's late shift runs, nowAt() answers yesterday
 * as the service day (the host stand and the timeline stay on the night's
 * service); otherwise the service day is the calendar day, as before.
 */

const ACTIVE = ['booked', 'confirmed', 'late', 'seated'];
const WAITING = ['booked', 'confirmed', 'late'];
const COUNTED = ['booked', 'confirmed', 'late', 'seated', 'finished'];
const STATUSES = ['booked', 'confirmed', 'late', 'seated', 'finished', 'cancelled', 'no_show'];
const SOURCES = ['phone', 'walk_in', 'online', 'agent', 'google', 'other'];
const BANDS = ['1-2', '3-4', '5-6', '7+'];
const DEFAULT_TURN = { '1-2': 75, '3-4': 90, '5-6': 120, '7+': 150 };
const DEFAULT_PACING = 10;
const TURN_STAT_MAX = 240;
const OCCASIONS = ['birthday', 'anniversary', 'date', 'business', 'celebration'];
const CHANNELS = ['whatsapp', 'sms', 'email'];
const COMBO_GAP_CM = 150;
const POLICIES = {
  late_after_min: 15,
  no_show_after_min: 30,
  reminder_hours: [24, 2],
  confirmation: true,
  channels: ['whatsapp', 'sms', 'email'],
  cancel_hours: 2,
  deposit: { on: false, min_party: 6, amount_minor: 0, per: 'person' },
  slow_fill_pct: 40,
};
const PUBLIC = { on: true, lead_min: 60, days_ahead: 60, note: '', waitlist: false };

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/* --------------------------------------------------------------- time */

function mins(t) {
  const s = String(t || '');
  if (!/^\d{2}:\d{2}$/.test(s)) return 0;
  return Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
}

function hhmm(m) {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  const h = Math.floor(x / 60);
  const mm = x % 60;
  return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
}

/** ISO weekday of a day: 1 Monday ... 7 Sunday. */
function isoDay(day) {
  const w = u().weekday(day);
  return w === 0 ? 7 : w;
}

/** A PocketBase date text as epoch milliseconds (NaN when empty). */
function msOf(s) {
  const t = String(s || '').trim();
  return t === '' ? NaN : Date.parse(t.replace(' ', 'T'));
}

/** Epoch milliseconds as PocketBase stores dates ('2026-11-19 12:00:00.000Z'), for SQL comparisons. */
function pbDate(ms) {
  return new Date(ms).toISOString().replace('T', ' ');
}

function zone(app, outletId) {
  return u().zoneOf(app, outletId);
}

/** The outlet's trading day cutoff in minutes (default 04:00). */
function cutOf(app, outletId) {
  const rec = outletId ? u().byId(app, 'outlets', outletId) : null;
  const c = rec !== null ? rec.getString('trading_cutoff') : '';
  return u().isTime(c) ? mins(c) : 240;
}

/** Does a shift run past midnight (its last seating before its first on the clock)? */
function crossing(s) {
  return mins(s.to) < mins(s.from);
}

/** The night part of a day's shifts: the last seating after midnight (minutes on the clock), or -1. */
function nightOf(dayShifts) {
  let n = -1;
  for (const s of dayShifts || []) if (crossing(s)) n = Math.max(n, mins(s.to));
  return n;
}

/** Minutes of a time in its service day: in the night part of a late shift it runs on past midnight (01:30 is 1530). */
function svcIn(night, t) {
  const m = mins(t);
  return night >= 0 && m <= night ? m + 1440 : m;
}

/**
 * Local now of an outlet as a service day: { day, time (the wall clock), min (minutes of that
 * day: 01:30 of the night before is 1530), ms, cal_day }. Before the trading cutoff, while
 * yesterday has a shift past midnight, the service day is yesterday's.
 */
function nowAt(app, outletId, nowMs) {
  const ms = nowMs || Date.now();
  const at = u().localAt(zone(app, outletId), ms);
  const m = at.hour * 60 + at.minute;
  if (m < cutOf(app, outletId)) {
    const y = u().dayAdd(at.day, -1);
    if (shiftsOn(shiftsOf(app, outletId, false), y).some(crossing)) return { day: y, time: at.time, min: m + 1440, ms: ms, cal_day: at.day };
  }
  return { day: at.day, time: at.time, min: m, ms: ms, cal_day: at.day };
}

/** The UTC instant of a local day and minute of that day (minutes may pass midnight). */
function instant(app, outletId, day, minute) {
  const z = zone(app, outletId);
  const d = Math.floor(minute / 1440);
  return u().utcOf(z, d === 0 ? day : u().dayAdd(day, d), hhmm(minute));
}

/** Minutes of `ms` from the start of local `day` (may be negative or past 1440). */
function minuteOf(app, outletId, day, ms) {
  const base = u().utcOf(zone(app, outletId), day, '00:00');
  return Math.round((ms - base) / 60000);
}

/* -------------------------------------------------------------- turns */

function band(party) {
  return party <= 2 ? '1-2' : party <= 4 ? '3-4' : party <= 6 ? '5-6' : '7+';
}

function turnFor(turn, party) {
  const t = turn && typeof turn === 'object' ? turn : {};
  const v = Number(t[band(party)]);
  return Number.isFinite(v) && v >= 15 ? Math.round(v) : DEFAULT_TURN[band(party)];
}

/* ----------------------------------------------------------- settings */

function merged(dflt, got) {
  const out = Object.assign({}, dflt);
  if (got && typeof got === 'object' && !Array.isArray(got)) for (const k of Object.keys(got)) if (got[k] !== undefined && got[k] !== null) out[k] = got[k];
  return out;
}

/** The booking settings of an outlet with every default filled in (nothing written). */
function settingsOf(app, outletId) {
  const rec = u().findOne(app, 'booking_settings', 'outlet = {:o}', { o: outletId });
  const pol = merged(POLICIES, rec ? u().jsonOf(rec, 'policies', {}) : {});
  pol.deposit = merged(POLICIES.deposit, pol.deposit);
  const pub = merged(PUBLIC, rec ? u().jsonOf(rec, 'public', {}) : {});
  return { policies: pol, public: pub };
}

/** The settings record of an outlet, made when missing (writes). */
function settingsRec(app, outletId) {
  let rec = u().findOne(app, 'booking_settings', 'outlet = {:o}', { o: outletId });
  if (rec === null) {
    rec = u().newRecord(app, 'booking_settings');
    rec.set('outlet', outletId);
    rec.set('policies', {});
    rec.set('public', {});
    rec.set('checked', {});
    app.save(rec);
  }
  return rec;
}

/* ------------------------------------------------------------- shifts */

function shiftView(r) {
  const util = u();
  const pacing = util.jsonOf(r, 'pacing', {}) || {};
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    name: r.getString('name'),
    days: (util.jsonOf(r, 'days', []) || []).filter((d) => d >= 1 && d <= 7),
    from: r.getString('from'),
    to: r.getString('to'),
    slot_min: r.getInt('slot_min') > 0 ? r.getInt('slot_min') : 15,
    pacing: { default_covers: pacing.default_covers === undefined ? DEFAULT_PACING : pacing.default_covers, per_slot: pacing.per_slot && typeof pacing.per_slot === 'object' ? pacing.per_slot : {} },
    turn: Object.assign({}, DEFAULT_TURN, util.jsonOf(r, 'turn', {}) || {}),
    max_party: r.getInt('max_party'),
    online: r.getBool('online'),
    active: r.getBool('active'),
    sort: r.getInt('sort'),
  };
}

function shiftsOf(app, outletId, all) {
  return u()
    .findMany(app, 'booking_shifts', 'outlet = {:o}' + (all ? '' : ' && active = true'), 'sort,from,created', 0, { o: outletId })
    .map(shiftView);
}

/** First and last seating of a shift in minutes of its day (a shift past midnight ends after 1440). */
function startOf(s) {
  return mins(s.from);
}

function stopOf(s) {
  return crossing(s) ? mins(s.to) + 1440 : mins(s.to);
}

/** The active shifts of a day (its weekday), in order. */
function shiftsOn(shifts, day) {
  const wd = isoDay(day);
  return shifts.filter((s) => s.active && s.days.indexOf(wd) >= 0).sort((a, b) => startOf(a) - startOf(b));
}

/** The shift a time of a day falls in (first seating to last seating, past midnight for a late shift). */
function shiftAt(dayShifts, time) {
  const t = svcIn(nightOf(dayShifts), time);
  for (const s of dayShifts) if (t >= startOf(s) && t <= stopOf(s)) return s;
  return null;
}

/** The start of the slot of a shift a minute falls in. */
function slotOf(shift, minute) {
  const f = startOf(shift);
  return f + Math.floor((minute - f) / shift.slot_min) * shift.slot_min;
}

/** Covers that may start in a slot (null: no cap). */
function pacingAt(shift, time) {
  const per = shift.pacing.per_slot || {};
  const v = per[time] !== undefined && per[time] !== null ? per[time] : shift.pacing.default_covers;
  return v === null || v === undefined || v === '' ? null : Math.max(0, Number(v) || 0);
}

function slotsOf(shift) {
  const out = [];
  for (let t = startOf(shift); t <= stopOf(shift); t += shift.slot_min) out.push(hhmm(t));
  return out;
}

/* ------------------------------------------------------------- tables */

function natural(a, b) {
  const re = /(\d+)|(\D+)/g;
  const x = String(a).toLowerCase().match(re) || [];
  const y = String(b).toLowerCase().match(re) || [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    const np = /^\d+$/.test(x[i]);
    const nq = /^\d+$/.test(y[i]);
    if (np && nq) return Number(x[i]) - Number(y[i]);
    return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}

/** The tables and bar seats of an outlet on its active areas, area by area in natural order. */
function tablesOf(app, outletId) {
  const util = u();
  const areas = {};
  for (const a of util.rows(app, 'SELECT id, name, sort FROM areas WHERE outlet = {:o} AND active = TRUE', { id: '', name: '', sort: 0 }, { o: outletId })) areas[a.id] = a;
  return util
    .rows(
      app,
      "SELECT id, area, kind, label, seats, seats_min, availability, combinable, x, y, w, h FROM floor_items WHERE outlet = {:o} AND kind IN ('table', 'bar_seat') AND hidden = FALSE",
      { id: '', area: '', kind: '', label: '', seats: 0, seats_min: 0, availability: '', combinable: false, x: 0, y: 0, w: 0, h: 0 },
      { o: outletId },
    )
    .filter((t) => areas[t.area] !== undefined)
    .map((t) => ({ id: t.id, area: t.area, area_name: areas[t.area].name, area_sort: areas[t.area].sort, kind: t.kind, label: t.label, seats: t.seats, seats_min: t.seats_min, availability: t.availability === '' ? 'online' : t.availability, combinable: t.combinable === true, x: t.x, y: t.y, w: t.w, h: t.h }))
    .sort((a, b) => a.area_sort - b.area_sort || (a.kind === b.kind ? 0 : a.kind === 'table' ? -1 : 1) || natural(a.label, b.label));
}

const ALLOWED = { online: ['online'], agent: ['online', 'in_house'], in_house: ['online', 'in_house'], walk_in: ['online', 'in_house', 'walk_in'] };

function near(a, b) {
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
  return Math.max(dx, dy) <= COMBO_GAP_CM;
}

/** Groups of two or three combinable tables next to each other in one area. */
function combosOf(tables) {
  const c = tables.filter((t) => t.combinable && t.kind === 'table');
  const out = [];
  for (let i = 0; i < c.length; i++) {
    for (let j = i + 1; j < c.length; j++) {
      if (c[i].area !== c[j].area || !near(c[i], c[j])) continue;
      out.push([c[i], c[j]]);
      for (let k = j + 1; k < c.length; k++) if (c[k].area === c[i].area && (near(c[k], c[i]) || near(c[k], c[j]))) out.push([c[i], c[j], c[k]]);
    }
  }
  return out;
}

/* ---------------------------------------------------------- occupancy */

function bookingRecs(app, outletId, day, statuses) {
  const bind = { o: outletId, d: day };
  const st = statuses.map((s, i) => ((bind['s' + i] = s), '{:s' + i + '}'));
  return u().findMany(app, 'bookings', 'outlet = {:o} && day = {:d} && (' + st.map((x) => 'status = ' + x).join(' || ') + ')', 'time,created', 0, bind);
}

function tablesList(rec) {
  return (u().jsonOf(rec, 'tables', []) || []).filter((x) => typeof x === 'string' && x !== '');
}

/** Minutes of its day a booking holds its tables, from its time (in a late shift's night part, and its end, past midnight). */
function spanOf(rec, night) {
  const n = night === undefined ? -1 : night;
  const s = svcIn(n, rec.getString('time'));
  let e = svcIn(n, rec.getString('end'));
  if (rec.getString('end') === '') e = s + DEFAULT_TURN[band(rec.getInt('party'))];
  while (e <= s) e += 1440;
  return [s, e];
}

/** Minutes of its day a block holds: 00:00 to 23:59 is the whole day (and night); an end before the start runs past midnight. */
function blockSpan(from, to, night) {
  if (from === '00:00' && to === '23:59') return [0, 2880];
  const a = svcIn(night, from);
  let e = svcIn(night, to);
  while (e <= a) e += 1440;
  return [a, e];
}

/**
 * What holds each table on a day: { by: { tableId: [[from, to, ref]] }, closed: [[from, to, reason]], starts: { time: covers } }.
 * Active bookings hold their tables (a seated party past its end holds on for ten minutes more);
 * today an open check without a booking holds its table for the turn of its covers; blocks hold
 * their tables, or close the outlet when they name none. `starts` counts the covers of
 * each booking time (walk-ins aside) for pacing.
 */
function occupancy(app, outletId, day, now, shifts) {
  const util = u();
  const by = {};
  const add = (t, a, b, ref) => {
    if (by[t] === undefined) by[t] = [];
    by[t].push([a, b, ref]);
  };
  const today = now.day === day;
  const night = nightOf(shifts);
  const starts = {};
  for (const r of bookingRecs(app, outletId, day, COUNTED)) {
    const st = r.getString('status');
    if (r.getString('source') !== 'walk_in') starts[r.getString('time')] = (starts[r.getString('time')] || 0) + r.getInt('party');
    if (ACTIVE.indexOf(st) < 0) continue;
    const sp = spanOf(r, night);
    if (st === 'seated' && today) sp[1] = Math.max(sp[1], now.min + 10);
    for (const t of tablesList(r)) add(t, sp[0], sp[1], r.id);
  }
  if (today) {
    const turn = shifts.length > 0 ? shifts[0].turn : DEFAULT_TURN;
    for (const c of util.rows(app, "SELECT id, [[table]] AS tbl, covers, opened_at, booking FROM checks WHERE outlet = {:o} AND status = 'open' AND [[table]] != ''", { id: '', tbl: '', covers: 0, opened_at: '', booking: '' }, { o: outletId })) {
      if (c.booking !== '') continue;
      const open = msOf(c.opened_at);
      const from = Number.isNaN(open) ? now.min : minuteOf(app, outletId, day, open);
      add(c.tbl, Math.min(from, now.min), Math.max(from + turnFor(turn, Math.max(1, c.covers)), now.min + 10), 'check:' + c.id);
    }
  }
  const closed = [];
  for (const b of util.findMany(app, 'booking_blocks', 'outlet = {:o} && day = {:d}', 'from', 0, { o: outletId, d: day })) {
    const bs = blockSpan(b.getString('from'), b.getString('to'), night);
    const a = bs[0];
    const e = bs[1];
    const ts = (util.jsonOf(b, 'tables', []) || []).filter((x) => typeof x === 'string');
    if (ts.length === 0) closed.push([a, e, b.getString('reason')]);
    else for (const t of ts) add(t, a, e, 'block:' + b.id);
  }
  return { by: by, closed: closed, starts: starts };
}

function freeOn(occ, tableId, a, b, exclude) {
  for (const iv of occ.by[tableId] || []) {
    if (exclude && iv[2] === exclude) continue;
    if (iv[0] < b && a < iv[1]) return false;
  }
  return true;
}

function holderOf(occ, tableId, a, b, exclude) {
  for (const iv of occ.by[tableId] || []) {
    if (exclude && iv[2] === exclude) continue;
    if (iv[0] < b && a < iv[1]) return iv[2];
  }
  return '';
}

/**
 * The tables that could take a party from a to b: single tables that seat it
 * (fewest empty seats first; in-house tables before online ones for people and
 * your AI agent, so the online book keeps its tables), else groups of
 * combinable tables. Answers [[table, ...], ...], best first.
 */
function options(tables, combos, occ, a, b, party, mode, exclude) {
  const allowed = ALLOWED[mode] || ALLOWED.in_house;
  const pref = (t) => (mode === 'online' ? 0 : t.availability === 'in_house' ? 0 : 1);
  const singles = tables
    .filter((t) => allowed.indexOf(t.availability) >= 0 && t.seats >= party && (t.seats_min === 0 || t.seats_min <= party) && freeOn(occ, t.id, a, b, exclude))
    .sort((x, y) => x.seats - party - (y.seats - party) || pref(x) - pref(y) || natural(x.label, y.label));
  if (singles.length > 0) return singles.map((t) => [t]);
  const out = [];
  for (const g of combos) {
    let seats = 0;
    let ok = true;
    for (const t of g) {
      if (allowed.indexOf(t.availability) < 0 || !freeOn(occ, t.id, a, b, exclude)) {
        ok = false;
        break;
      }
      seats += t.seats;
    }
    if (ok && seats >= party) out.push({ g: g, waste: seats - party });
  }
  out.sort((x, y) => x.g.length - y.g.length || x.waste - y.waste);
  return out.map((x) => x.g);
}

/* ------------------------------------------------------- availability */

/**
 * Everything availability needs for one outlet day, read once.
 * mode: online (the public page), agent (your AI agent: pacing, online and in-house tables),
 * in_house (people: pacing shown, not enforced), walk_in.
 */
function dayContext(app, outletId, day, nowMs) {
  const now = nowAt(app, outletId, nowMs);
  const shifts = shiftsOf(app, outletId, false);
  const on = shiftsOn(shifts, day);
  const tables = tablesOf(app, outletId);
  return { app: app, outlet: outletId, day: day, now: now, night: nightOf(on), shifts: on, tables: tables, combos: combosOf(tables), occ: occupancy(app, outletId, day, now, on), settings: settingsOf(app, outletId) };
}

/** Covers already starting in the slot of `minute` (the slot of its shift). */
function coversIn(cx, shift, minute) {
  const slot = slotOf(shift, minute);
  let n = 0;
  for (const k of Object.keys(cx.occ.starts)) {
    const m = svcIn(cx.night, k);
    if (m >= slot && m < slot + shift.slot_min) n += cx.occ.starts[k];
  }
  return n;
}

/** One time of a day for a party: { time, shift, ok, reason, tables_free, covers_left, tables }. */
function evaluate(cx, shift, minute, party, mode, exclude, excludeCovers) {
  const time = hhmm(minute);
  const turn = turnFor(shift.turn, party);
  const pace = pacingAt(shift, hhmm(slotOf(shift, minute)));
  const left = pace === null ? null : pace - coversIn(cx, shift, minute) + (excludeCovers || 0);
  const out = { time: time, shift: shift.id, shift_name: shift.name, end: hhmm(minute + turn), turn: turn, next_day: minute >= 1440, ok: false, reason: '', tables_free: 0, covers_left: left, tables: [] };
  const now = cx.now;
  const today = now.day === cx.day;
  if (cx.day < now.day) out.reason = 'past';
  else if (today && mode === 'online' && minute < now.min + cx.settings.public.lead_min) out.reason = minute < now.min ? 'past' : 'lead';
  else if (today && mode === 'agent' && minute < now.min) out.reason = 'past';
  else if (today && mode === 'in_house' && minute < now.min - shift.slot_min) out.reason = 'past';
  if (out.reason !== '') return out;
  for (const c of cx.occ.closed) {
    if (c[0] < minute + turn && minute < c[1] && minute >= c[0]) {
      out.reason = 'blocked';
      return out;
    }
  }
  if ((mode === 'online' || mode === 'agent') && !shift.online) {
    out.reason = 'closed';
    return out;
  }
  if ((mode === 'online' || mode === 'agent') && shift.max_party > 0 && party > shift.max_party) {
    out.reason = 'party';
    return out;
  }
  const opts = options(cx.tables, cx.combos, cx.occ, minute, minute + turn, party, mode, exclude);
  out.tables_free = opts.length;
  out.tables = opts.length > 0 ? opts[0].map((t) => t.id) : [];
  if (opts.length === 0) out.reason = 'tables';
  else if ((mode === 'online' || mode === 'agent') && left !== null && left < party) out.reason = 'pacing';
  out.ok = out.reason === '';
  return out;
}

/**
 * Contract: the times of a day for a party, slot by slot over the day's shifts.
 * o: { day, party, from?, to?, mode? (online | agent | in_house, default in_house), exclude? (a booking being moved), nowMs? }
 */
function availability(app, outletId, o) {
  const cx = dayContext(app, outletId, o.day, o.nowMs);
  return slotsFor(cx, o);
}

function slotsFor(cx, o) {
  const mode = o.mode || 'in_house';
  const party = Math.max(1, Math.round(Number(o.party) || 2));
  const from = o.from ? svcIn(cx.night, o.from) : 0;
  const to = o.to ? svcIn(cx.night, o.to) : 2880;
  let exCovers = 0;
  let exTime = '';
  if (o.exclude) {
    const ex = u().byId(cx.app, 'bookings', o.exclude);
    if (ex !== null && ex.getString('source') !== 'walk_in' && ex.getString('day') === cx.day) {
      exCovers = ex.getInt('party');
      exTime = ex.getString('time');
    }
  }
  if (o.mode === 'online' && cx.day > u().dayAdd(cx.now.day, cx.settings.public.days_ahead)) return [];
  const out = [];
  for (const s of cx.shifts) {
    for (let m = startOf(s); m <= stopOf(s); m += s.slot_min) {
      if (m < from || m > to) continue;
      const back = exTime !== '' && slotOf(s, svcIn(cx.night, exTime)) === m ? exCovers : 0;
      out.push(evaluate(cx, s, m, party, mode, o.exclude || '', back));
    }
  }
  return out;
}

/**
 * Where a party goes at a time (create and move): { shift, turn, end, tables } or a 409 that
 * says why, with the nearest times that work. Tables given are checked (free, the right
 * availability for the mode, seats unless forced); else the best free option is taken. People
 * may force an unassigned booking when nothing fits, and may go over pacing.
 */
function place(cx, o) {
  const util = u();
  const mode = o.mode || 'in_house';
  const minute = svcIn(cx.night, o.time);
  const shift = shiftAt(cx.shifts, o.time);
  if (shift === null) throw util.fail(409, 'No booking shift covers ' + o.time + ' on ' + cx.day + '. Run booking-shifts.list to see the shifts.', 'no_shift', { alternatives: nearest(cx, o, minute) });
  const ev = evaluate(cx, shift, minute, o.party, mode, o.exclude || '', o.excludeCovers || 0);
  if (ev.reason === 'past' || ev.reason === 'lead' || ev.reason === 'blocked' || ev.reason === 'closed' || ev.reason === 'party') throw util.fail(409, reasonText(ev.reason, o), 'not_available', { reason: ev.reason, alternatives: nearest(cx, o, minute) });
  if ((mode === 'online' || mode === 'agent') && ev.reason === 'pacing') throw util.fail(409, 'That time is full (pacing). Pick another time.', 'not_available', { reason: 'pacing', alternatives: nearest(cx, o, minute) });
  const turn = ev.turn;
  let tables = [];
  if (Array.isArray(o.tables) && o.tables.length > 0) {
    const byId = {};
    for (const t of cx.tables) byId[t.id] = t;
    let seats = 0;
    for (const id of o.tables) {
      const t = byId[id];
      if (t === undefined) throw util.fail(404, 'No table ' + id + ' at this outlet. Run bookings.day to see the tables.', 'not_found', { param: 'tables' });
      if ((mode === 'online' || mode === 'agent') && (ALLOWED[mode] || []).indexOf(t.availability) < 0) throw util.fail(409, t.label + ' is kept for ' + (t.availability === 'walk_in' ? 'walk-ins' : 'bookings made in house') + '.', 'table_kept', { table: id });
      const holder = holderOf(cx.occ, id, minute, minute + turn, o.exclude || '');
      if (holder !== '') throw util.fail(409, t.label + ' is taken then' + (holder.indexOf('block:') === 0 ? ' (blocked)' : '') + '.', 'table_taken', { table: id, label: t.label, by: holder.indexOf(':') < 0 ? holder : '' });
      seats += t.seats;
      tables.push(id);
    }
    if (seats < o.party && o.force !== true) throw util.fail(409, 'Those tables seat ' + seats + ', the party is ' + o.party + '.', 'too_small', { seats: seats });
  } else if (ev.tables.length > 0) tables = ev.tables;
  else if (!(mode === 'in_house' && o.force === true)) throw util.fail(409, 'No table is free for ' + o.party + ' at ' + o.time + '.', 'not_available', { reason: 'tables', alternatives: nearest(cx, o, minute) });
  return { shift: shift, turn: turn, end: hhmm(minute + turn), tables: tables, covers_left: ev.covers_left };
}

function reasonText(reason, o) {
  if (reason === 'past') return o.time + ' has passed.';
  if (reason === 'lead') return 'Online bookings close a little before the time. Pick a later time.';
  if (reason === 'blocked') return 'The restaurant is closed for bookings then.';
  if (reason === 'closed') return 'That shift takes bookings by phone only.';
  if (reason === 'party') return 'Parties of ' + o.party + ' book by phone.';
  return 'Not available.';
}

/** The nearest times (up to four, within 90 minutes) that work for the same party. */
function nearest(cx, o, minute) {
  const at = (s) => svcIn(cx.night, s.time);
  const all = slotsFor(cx, { party: o.party, mode: o.mode, exclude: o.exclude }).filter((s) => s.ok && Math.abs(at(s) - minute) <= 90);
  all.sort((a, b) => Math.abs(at(a) - minute) - Math.abs(at(b) - minute));
  return all
    .slice(0, 4)
    .sort((a, b) => at(a) - at(b))
    .map((s) => s.time);
}

/* --------------------------------------------------------- contracts */

/**
 * Contract: tables with a booking arriving within 60 minutes (booked, confirmed, or late
 * and not yet a no-show), and the other tables of a seated party that sat at several.
 */
function upcomingByTable(app, outletId, atMs) {
  const util = u();
  const at = atMs || Date.now();
  const rows = util.rows(
    app,
    "SELECT id, name, party, time, status, tables, starts_at FROM bookings WHERE outlet = {:o} AND ((status IN ('booked', 'confirmed', 'late') AND starts_at >= {:a} AND starts_at <= {:b}) OR (status = 'seated' AND starts_at >= {:c} AND tables LIKE '%,%')) ORDER BY starts_at",
    { id: '', name: '', party: 0, time: '', status: '', tables: '', starts_at: '' },
    { o: outletId, a: pbDate(at - 3 * 3600000), b: pbDate(at + 3600000), c: pbDate(at - 8 * 3600000) },
  );
  const out = {};
  let grace = null;
  for (const r of rows) {
    let ts = [];
    try {
      ts = JSON.parse(r.tables || '[]');
    } catch {
      ts = [];
    }
    if (!Array.isArray(ts)) continue;
    if (r.status === 'late') {
      if (grace === null) grace = settingsOf(app, outletId).policies.no_show_after_min;
      if (msOf(r.starts_at) + Math.max(grace, 30) * 60000 * 2 < at) continue;
    } else if (r.status !== 'seated' && msOf(r.starts_at) < at - 30 * 60000) continue;
    ts.forEach((t, i) => {
      if (typeof t !== 'string' || out[t] !== undefined) return;
      if (r.status === 'seated' && i === 0) return;
      out[t] = { booking: r.id, time: r.time, name: r.name, party: r.party, status: r.status };
    });
  }
  return out;
}

/** Contract (check.closed): every seated booking of the check is finished; its turn time is Seated to Finished. */
function onCheckClosed(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const check = (payload && payload.check) || {};
  if (!check.id) return null;
  const done = [];
  for (const r of util.findMany(app, 'bookings', "check = {:c} && status = 'seated'", '', 0, { c: check.id })) {
    finish(ctx, r);
    done.push(r.id);
  }
  return done.length > 0 ? { finished: done } : null;
}

function finish(ctx, r) {
  const util = u();
  const now = Date.now();
  const seated = msOf(r.getString('seated_at'));
  r.set('status', 'finished');
  r.set('status_at', util.nowIso());
  r.set('finished_at', util.nowIso());
  r.set('turn_min', Number.isNaN(seated) ? 0 : Math.max(0, Math.round((now - seated) / 60000)));
  r.set('offer', null);
  ctx.app.save(r);
  L('lib_events').emit(ctx, 'booking.finished', { booking: view(ctx.app, r, null, false) });
}

/**
 * check.opened on a table a booking is about to use (or a party is late for): the host is
 * offered to seat that booking with the check (bookings.seat --check) or to wave it off.
 */
function onCheckOpened(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const check = (payload && payload.check) || {};
  if (!check.id || !check.table || check.booking) return null;
  const at = Date.now();
  const rows = util.findMany(app, 'bookings', "outlet = {:o} && (status = 'booked' || status = 'confirmed' || status = 'late') && starts_at >= {:a} && starts_at <= {:b} && tables ~ {:t}", 'starts_at', 5, { o: check.outlet, a: pbDate(at - 60 * 60000), b: pbDate(at + 45 * 60000), t: check.table });
  for (const r of rows) {
    if (tablesList(r).indexOf(check.table) < 0) continue;
    const cur = util.jsonOf(r, 'offer', null);
    if (cur && cur.check) continue;
    r.set('offer', { check: check.id, number: check.number || 0, table: check.table, at: util.nowIso() });
    app.save(r);
    return { offered: r.id };
  }
  return null;
}

/** check.merged: bookings of the checks merged in follow the check they joined. */
function onCheckMerged(ctx, payload) {
  const util = u();
  const into = (payload && payload.check) || {};
  const from = (payload && payload.from) || [];
  if (!into.id) return null;
  let n = 0;
  for (const f of Array.isArray(from) ? from : []) {
    const id = typeof f === 'string' ? f : f && f.id;
    if (!id) continue;
    for (const r of util.findMany(ctx.app, 'bookings', "check = {:c} && status = 'seated'", '', 0, { c: id })) {
      r.set('check', into.id);
      ctx.app.save(r);
      n++;
    }
  }
  return n > 0 ? { moved: n } : null;
}

/** check.moved: a seated booking follows its check to the new table. */
function onCheckMoved(ctx, payload) {
  const util = u();
  const check = (payload && payload.check) || {};
  if (!check.id || !check.table) return null;
  for (const r of util.findMany(ctx.app, 'bookings', "check = {:c} && status = 'seated'", '', 0, { c: check.id })) {
    const ts = tablesList(r);
    const from = String((payload && payload.from_table) || '');
    const next = ts.length > 1 && from !== '' ? ts.map((t) => (t === from ? check.table : t)) : [check.table];
    r.set('tables', next.filter((t, i) => next.indexOf(t) === i));
    ctx.app.save(r);
  }
  return null;
}

/** check.voided (the whole check): the party left; its booking is finished without a turn time. */
function onCheckVoided(ctx, payload) {
  const util = u();
  if (!payload || payload.whole !== true || !payload.check || !payload.check.id) return null;
  for (const r of util.findMany(ctx.app, 'bookings', "check = {:c} && status = 'seated'", '', 0, { c: payload.check.id })) {
    r.set('status', 'finished');
    r.set('status_at', util.nowIso());
    r.set('finished_at', util.nowIso());
    r.set('turn_min', 0);
    ctx.app.save(r);
  }
  return null;
}

/* --------------------------------------------------------------- views */

/** Labels of the seating layers of an outlet: { id: 'T4' }. */
function labelsOf(app, outletId) {
  const out = {};
  for (const r of u().rows(app, "SELECT id, label FROM floor_items WHERE outlet = {:o} AND kind IN ('table', 'bar_seat')", { id: '', label: '' }, { o: outletId })) out[r.id] = r.label;
  return out;
}

/** A booking as the screens and your AI agent read it (the token only for people). */
function view(app, r, labels, withToken) {
  const util = u();
  const tables = tablesList(r);
  const names = labels || labelsOf(app, r.getString('outlet'));
  const out = {
    id: r.id,
    outlet: r.getString('outlet'),
    guest: r.getString('guest'),
    name: r.getString('name'),
    phone: r.getString('phone'),
    email: r.getString('email'),
    party: r.getInt('party'),
    day: r.getString('day'),
    time: r.getString('time'),
    end: r.getString('end'),
    shift: r.getString('shift'),
    tables: tables,
    table_labels: tables.map((t) => names[t] || ''),
    status: r.getString('status'),
    source: r.getString('source'),
    note: r.getString('note'),
    occasion: r.getString('occasion'),
    allergies: util.jsonOf(r, 'allergies', { codes: [], note: '' }) || { codes: [], note: '' },
    deposit: util.jsonOf(r, 'deposit', { status: 'none' }) || { status: 'none' },
    check: r.getString('check'),
    seated_at: r.getString('seated_at'),
    finished_at: r.getString('finished_at'),
    starts_at: r.getString('starts_at'),
    ends_at: r.getString('ends_at'),
    turn_min: r.getInt('turn_min'),
    quote_min: r.getInt('quote_min'),
    quoted_at: r.getString('quoted_at'),
    ready_at: r.getString('ready_at'),
    reminders: util.jsonOf(r, 'reminders', {}) || {},
    offer: util.jsonOf(r, 'offer', null),
    by_name: r.getString('by_name'),
    status_at: r.getString('status_at'),
    created: r.getString('created'),
  };
  if (withToken) out.token = r.getString('token');
  return out;
}

/* ------------------------------------------------------------- stats */

/** Measured turn times by party size (Seated to Finished; stays over 4 hours left out), over the last `days` days. */
function measuredTurns(app, outletId, days) {
  const util = u();
  const since = util.dayAdd(util.today(app, outletId), -(days || 60));
  const rows = util.rows(app, "SELECT party, turn_min FROM bookings WHERE outlet = {:o} AND status = 'finished' AND day >= {:d} AND turn_min > 0 AND turn_min <= " + TURN_STAT_MAX, { party: 0, turn_min: 0 }, { o: outletId, d: since });
  const by = {};
  for (const b of BANDS) by[b] = [];
  for (const r of rows) by[band(r.party)].push(r.turn_min);
  const out = {};
  for (const b of BANDS) {
    const list = by[b].sort((x, y) => x - y);
    out[b] = { n: list.length, median: list.length > 0 ? list[Math.floor((list.length - 1) / 2)] : null, avg: list.length > 0 ? Math.round(list.reduce((s, x) => s + x, 0) / list.length) : null };
  }
  return out;
}

/**
 * Booking capacity of a shift on a day, in covers: the smaller of its pacing over every slot
 * and the bookable seats turned over the shift (the turn of a party of four).
 */
function capacityOf(shift, tables) {
  let pace = 0;
  let capped = true;
  for (const t of slotsOf(shift)) {
    const p = pacingAt(shift, t);
    if (p === null) capped = false;
    else pace += p;
  }
  const seats = tables.filter((t) => t.availability !== 'walk_in').reduce((s, t) => s + t.seats, 0);
  const turn = turnFor(shift.turn, 4);
  const turns = Math.max(1, Math.floor((stopOf(shift) - startOf(shift) + turn) / turn));
  const bySeats = seats * turns;
  return capped ? Math.min(pace, bySeats) : bySeats;
}

module.exports = {
  ACTIVE: ACTIVE,
  WAITING: WAITING,
  COUNTED: COUNTED,
  STATUSES: STATUSES,
  SOURCES: SOURCES,
  BANDS: BANDS,
  DEFAULT_TURN: DEFAULT_TURN,
  DEFAULT_PACING: DEFAULT_PACING,
  TURN_STAT_MAX: TURN_STAT_MAX,
  OCCASIONS: OCCASIONS,
  CHANNELS: CHANNELS,
  POLICIES: POLICIES,
  PUBLIC: PUBLIC,
  mins: mins,
  cutOf: cutOf,
  crossing: crossing,
  nightOf: nightOf,
  svcIn: svcIn,
  startOf: startOf,
  stopOf: stopOf,
  blockSpan: blockSpan,
  hhmm: hhmm,
  isoDay: isoDay,
  msOf: msOf,
  pbDate: pbDate,
  nowAt: nowAt,
  instant: instant,
  minuteOf: minuteOf,
  band: band,
  turnFor: turnFor,
  settingsOf: settingsOf,
  settingsRec: settingsRec,
  shiftView: shiftView,
  shiftsOf: shiftsOf,
  shiftsOn: shiftsOn,
  shiftAt: shiftAt,
  slotOf: slotOf,
  slotsOf: slotsOf,
  pacingAt: pacingAt,
  natural: natural,
  tablesOf: tablesOf,
  combosOf: combosOf,
  occupancy: occupancy,
  freeOn: freeOn,
  options: options,
  dayContext: dayContext,
  coversIn: coversIn,
  evaluate: evaluate,
  availability: availability,
  slotsFor: slotsFor,
  place: place,
  nearest: nearest,
  upcomingByTable: upcomingByTable,
  onCheckClosed: onCheckClosed,
  onCheckOpened: onCheckOpened,
  onCheckMerged: onCheckMerged,
  onCheckMoved: onCheckMoved,
  onCheckVoided: onCheckVoided,
  finish: finish,
  tablesList: tablesList,
  spanOf: spanOf,
  bookingRecs: bookingRecs,
  labelsOf: labelsOf,
  view: view,
  measuredTurns: measuredTurns,
  capacityOf: capacityOf,
};
