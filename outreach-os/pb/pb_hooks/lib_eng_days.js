/**
 * Days in the user's zone: local days, local wall times and business days
 * (Venture OS lib_eng_days, trimmed to what sending needs).
 *
 * - A local day is the 'YYYY-MM-DD' of an instant in an IANA zone. Goja has
 *   no Intl, so zones come from the table below (Venture OS's table, each
 *   checked against the IANA database there).
 * - Business days are the user's send days (0 Sunday .. 6 Saturday).
 *   addBusinessDays(day, n, days) is the n-th send day after `day`.
 *
 * Pure: no PocketBase globals. `now` is always passed in.
 */

const DAY_MS = 86400000;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

// Standard offset in minutes east of UTC, and the daylight saving rule:
// none | us (2nd Sun Mar to 1st Sun Nov, 02:00 local) | eu (last Sun Mar to
// last Sun Oct, 01:00 UTC) | au (1st Sun Oct to 1st Sun Apr, 02:00 local
// standard) | nz (last Sun Sep to 1st Sun Apr, 02:00 NZST, the same UTC
// instant for Chatham) | il (Fri before last Sun Mar 02:00 local to last
// Sun Oct 02:00 local daylight) | eg (last Fri Apr 00:00 local to the end of
// the last Thu Oct, Egypt since 2023).
const ZONES = {
  UTC: [0, 'none'],
  'Asia/Singapore': [480, 'none'],
  'Asia/Tokyo': [540, 'none'],
  'Asia/Kolkata': [330, 'none'],
  'Asia/Kuala_Lumpur': [480, 'none'],
  'Asia/Kuching': [480, 'none'],
  'Asia/Manila': [480, 'none'],
  'Asia/Jakarta': [420, 'none'],
  'Asia/Makassar': [480, 'none'],
  'Asia/Jayapura': [540, 'none'],
  'Asia/Bangkok': [420, 'none'],
  'Asia/Ho_Chi_Minh': [420, 'none'],
  'Asia/Hong_Kong': [480, 'none'],
  'Asia/Shanghai': [480, 'none'],
  'Asia/Seoul': [540, 'none'],
  'Asia/Taipei': [480, 'none'],
  'Asia/Dubai': [240, 'none'],
  'Asia/Riyadh': [180, 'none'],
  'Asia/Qatar': [180, 'none'],
  'Asia/Bahrain': [180, 'none'],
  'Asia/Kuwait': [180, 'none'],
  'Asia/Tbilisi': [240, 'none'],
  'Asia/Karachi': [300, 'none'],
  'Asia/Dhaka': [360, 'none'],
  'Asia/Kathmandu': [345, 'none'],
  'Asia/Colombo': [330, 'none'],
  'Asia/Jerusalem': [120, 'il'],
  'Africa/Johannesburg': [120, 'none'],
  'Africa/Lagos': [60, 'none'],
  'Africa/Nairobi': [180, 'none'],
  'Africa/Cairo': [120, 'eg'],
  'Africa/Accra': [0, 'none'],
  'Africa/Kigali': [120, 'none'],
  'America/Sao_Paulo': [-180, 'none'],
  'America/Manaus': [-240, 'none'],
  'America/Fortaleza': [-180, 'none'],
  'America/Noronha': [-120, 'none'],
  'America/Rio_Branco': [-300, 'none'],
  'America/Argentina/Buenos_Aires': [-180, 'none'],
  'America/Mexico_City': [-360, 'none'],
  'America/Monterrey': [-360, 'none'],
  'America/Chihuahua': [-360, 'none'],
  'America/Cancun': [-300, 'none'],
  'America/Hermosillo': [-420, 'none'],
  'America/Tijuana': [-480, 'us'],
  'America/Whitehorse': [-420, 'none'],
  'Atlantic/Canary': [0, 'eu'],
  'Pacific/Chatham': [765, 'nz'],
  'America/Bogota': [-300, 'none'],
  'America/Lima': [-300, 'none'],
  'America/Phoenix': [-420, 'none'],
  'America/Regina': [-360, 'none'],
  'Pacific/Honolulu': [-600, 'none'],
  'Australia/Brisbane': [600, 'none'],
  'Australia/Darwin': [570, 'none'],
  'Australia/Perth': [480, 'none'],
  'America/New_York': [-300, 'us'],
  'America/Detroit': [-300, 'us'],
  'America/Indiana/Indianapolis': [-300, 'us'],
  'America/Chicago': [-360, 'us'],
  'America/Denver': [-420, 'us'],
  'America/Boise': [-420, 'us'],
  'America/Los_Angeles': [-480, 'us'],
  'America/Anchorage': [-540, 'us'],
  'America/Toronto': [-300, 'us'],
  'America/Vancouver': [-420, 'none'], // British Columbia: permanent UTC-7 since 2026-11-01
  'America/Edmonton': [-420, 'us'],
  'America/Winnipeg': [-360, 'us'],
  'America/Halifax': [-240, 'us'],
  'America/St_Johns': [-210, 'us'],
  'Europe/London': [0, 'eu'],
  'Europe/Dublin': [0, 'eu'],
  'Europe/Lisbon': [0, 'eu'],
  'Europe/Berlin': [60, 'eu'],
  'Europe/Paris': [60, 'eu'],
  'Europe/Amsterdam': [60, 'eu'],
  'Europe/Brussels': [60, 'eu'],
  'Europe/Luxembourg': [60, 'eu'],
  'Europe/Madrid': [60, 'eu'],
  'Europe/Rome': [60, 'eu'],
  'Europe/Vienna': [60, 'eu'],
  'Europe/Zurich': [60, 'eu'],
  'Europe/Stockholm': [60, 'eu'],
  'Europe/Oslo': [60, 'eu'],
  'Europe/Copenhagen': [60, 'eu'],
  'Europe/Warsaw': [60, 'eu'],
  'Europe/Prague': [60, 'eu'],
  'Europe/Budapest': [60, 'eu'],
  'Europe/Athens': [120, 'eu'],
  'Europe/Helsinki': [120, 'eu'],
  'Europe/Bucharest': [120, 'eu'],
  'Europe/Tallinn': [120, 'eu'],
  'Europe/Riga': [120, 'eu'],
  'Europe/Vilnius': [120, 'eu'],
  'Europe/Istanbul': [180, 'none'],
  'Australia/Sydney': [600, 'au'],
  'Australia/Melbourne': [600, 'au'],
  'Australia/Hobart': [600, 'au'],
  'Australia/Canberra': [600, 'au'],
  'Australia/Adelaide': [570, 'au'],
  'Pacific/Auckland': [720, 'nz'],
};

/** Send day keys in weekday order (0 Sunday). */
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function fail(status, message, code) {
  const err = new Error(message);
  err.status = status;
  err.code = code || 'invalid_param';
  return err;
}

function isDay(s) {
  if (typeof s !== 'string') return false;
  const m = DAY_RE.exec(s);
  if (m === null) return false;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(t).toISOString().slice(0, 10) === s;
}

function dayNum(s) {
  if (!isDay(s)) throw fail(400, 'A day is written YYYY-MM-DD (got ' + s + ').', 'invalid_day');
  const m = DAY_RE.exec(s);
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS);
}

function dayText(n) {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

function addDays(day, n) {
  return dayText(dayNum(day) + n);
}

/** 0 Sunday .. 6 Saturday. */
function weekday(day) {
  return new Date(dayNum(day) * DAY_MS).getUTCDay();
}

/** Day of month of the n-th (1-based) weekday `wd` in month `m` (0-based) of year y; n = -1 for the last. */
function nthWeekday(y, m, wd, n) {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
    return 1 + ((wd - first + 7) % 7) + (n - 1) * 7;
  }
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const lastWd = new Date(Date.UTC(y, m, lastDay)).getUTCDay();
  return lastDay - ((lastWd - wd + 7) % 7);
}

function isZone(zone) {
  return typeof zone === 'string' && Object.prototype.hasOwnProperty.call(ZONES, zone);
}

function zoneNames() {
  return Object.keys(ZONES);
}

/** Minutes east of UTC for `zone` at instant `ms`. */
function offsetMinutes(zone, ms) {
  if (!isZone(zone)) throw fail(400, 'Unknown time zone ' + zone + '. Use one of: ' + zoneNames().join(', '), 'invalid_timezone');
  const z = ZONES[zone];
  const std = z[0];
  const rule = z[1];
  if (rule === 'none') return std;
  const y = new Date(ms + std * 60000).getUTCFullYear();
  const local = (m, d, h, offMin) => Date.UTC(y, m, d, h, 0) - offMin * 60000;
  let dst = false;
  if (rule === 'us') dst = ms >= local(2, nthWeekday(y, 2, 0, 2), 2, std) && ms < local(10, nthWeekday(y, 10, 0, 1), 2, std + 60);
  else if (rule === 'eu') dst = ms >= Date.UTC(y, 2, nthWeekday(y, 2, 0, -1), 1, 0) && ms < Date.UTC(y, 9, nthWeekday(y, 9, 0, -1), 1, 0);
  else if (rule === 'au') dst = ms >= local(9, nthWeekday(y, 9, 0, 1), 2, std) || ms < local(3, nthWeekday(y, 3, 0, 1), 3, std + 60);
  else if (rule === 'nz') dst = ms >= local(8, nthWeekday(y, 8, 0, -1), 2, 720) || ms < local(3, nthWeekday(y, 3, 0, 1), 3, 780);
  else if (rule === 'il') dst = ms >= local(2, nthWeekday(y, 2, 0, -1) - 2, 2, std) && ms < local(9, nthWeekday(y, 9, 0, -1), 2, std + 60);
  else if (rule === 'eg') dst = ms >= local(3, nthWeekday(y, 3, 5, -1), 0, std) && ms < local(9, nthWeekday(y, 9, 4, -1) + 1, 0, std + 60);
  return dst ? std + 60 : std;
}

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

/** Local wall time of instant `ms` in `zone`: { day, time, minutes (since local midnight), weekday, offset }. */
function localAt(zone, ms) {
  const off = offsetMinutes(zone, ms);
  const x = new Date(ms + off * 60000);
  return {
    day: x.getUTCFullYear() + '-' + pad(x.getUTCMonth() + 1) + '-' + pad(x.getUTCDate()),
    time: pad(x.getUTCHours()) + ':' + pad(x.getUTCMinutes()),
    minutes: x.getUTCHours() * 60 + x.getUTCMinutes(),
    weekday: x.getUTCDay(),
    offset: off,
  };
}

/** The UTC instant (ms) of local wall time `day` `hhmm` in `zone`. */
function utcOf(zone, day, hhmm) {
  const h = hhmm ? Number(hhmm.slice(0, 2)) : 0;
  const mi = hhmm ? Number(hhmm.slice(3, 5)) : 0;
  const wall = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), h, mi);
  let guess = wall - offsetMinutes(zone, wall) * 60000;
  guess = wall - offsetMinutes(zone, guess) * 60000;
  return guess;
}

/** 'HH:MM' -> minutes since midnight. */
function minutesOf(hhmm) {
  return Number(String(hhmm).slice(0, 2)) * 60 + Number(String(hhmm).slice(3, 5));
}

function hhmmOf(minutes) {
  return pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
}

/** Send day keys ['mon', ...] -> { 0..6: true }. */
function dayset(sendDays) {
  const on = {};
  for (const k of sendDays || []) {
    const i = WEEKDAYS.indexOf(k);
    if (i >= 0) on[i] = true;
  }
  return on;
}

/** The n-th send day after `day` (n = 0: `day` itself). */
function addBusinessDays(day, n, sendDays) {
  const on = dayset(sendDays);
  if (Object.keys(on).length === 0) throw fail(400, 'Choose at least one send day.', 'invalid_param');
  let d = dayNum(day);
  let left = n;
  let guard = 0;
  while (left > 0) {
    d += 1;
    if (on[new Date(d * DAY_MS).getUTCDay()] === true) left--;
    if (++guard > 4000) throw fail(400, 'No send day found.', 'invalid_param');
  }
  return dayText(d);
}

/**
 * Where instant `ms` stands against the send window { zone, start, end, days }:
 * { open, day, minutes, reason: '' | 'day' | 'before' | 'after', opens_at (ms of the next opening when closed) }.
 */
function windowAt(w, ms) {
  const here = localAt(w.zone, ms);
  const start = minutesOf(w.start);
  const end = minutesOf(w.end);
  const on = dayset(w.days);
  const dayOk = on[here.weekday] === true;
  let reason = '';
  if (!dayOk) reason = 'day';
  else if (here.minutes < start) reason = 'before';
  else if (here.minutes >= end) reason = 'after';
  const out = { open: reason === '', day: here.day, minutes: here.minutes, reason: reason, opens_at: 0 };
  if (reason !== '') out.opens_at = nextOpening(w, ms);
  return out;
}

/** The next instant the window opens (or `ms` itself when it is open). */
function nextOpening(w, ms) {
  const here = localAt(w.zone, ms);
  const start = minutesOf(w.start);
  const end = minutesOf(w.end);
  const on = dayset(w.days);
  if (Object.keys(on).length === 0) return 0;
  if (on[here.weekday] === true && here.minutes >= start && here.minutes < end) return ms;
  if (on[here.weekday] === true && here.minutes < start) return utcOf(w.zone, here.day, w.start);
  let d = dayNum(here.day);
  for (let i = 0; i < 8; i++) {
    d += 1;
    if (on[new Date(d * DAY_MS).getUTCDay()] === true) return utcOf(w.zone, dayText(d), w.start);
  }
  return 0;
}

/**
 * When a follow-up is due: `waitDays` send days after the local day the
 * previous email went out, at the same local time clamped into the send
 * hours. Answers the UTC instant in ms.
 */
function followupDue(w, sentMs, waitDays) {
  const here = localAt(w.zone, sentMs);
  const day = addBusinessDays(here.day, waitDays, w.days);
  const start = minutesOf(w.start);
  const end = minutesOf(w.end);
  let m = here.minutes;
  if (m < start) m = start;
  if (m >= end) m = Math.max(start, end - 1);
  return utcOf(w.zone, day, hhmmOf(m));
}

module.exports = {
  DAY_MS: DAY_MS,
  ZONES: ZONES,
  WEEKDAYS: WEEKDAYS,
  isZone: isZone,
  zoneNames: zoneNames,
  isDay: isDay,
  dayNum: dayNum,
  dayText: dayText,
  addDays: addDays,
  weekday: weekday,
  offsetMinutes: offsetMinutes,
  localAt: localAt,
  utcOf: utcOf,
  minutesOf: minutesOf,
  hhmmOf: hhmmOf,
  addBusinessDays: addBusinessDays,
  windowAt: windowAt,
  nextOpening: nextOpening,
  followupDue: followupDue,
};
