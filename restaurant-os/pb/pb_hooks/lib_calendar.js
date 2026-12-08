/// <reference path="../pb_data/types.d.ts" />
/**
 * Public holidays for reports and labour (BUILD_SPEC 3.2): one builtin
 * calendar per country and region (code 'MY' or 'MY-10'), filled from the
 * country data; each outlet points at the calendar of its country and
 * region. Boot adds the years new country data brings.
 *
 *   calendarFor(app, country, region)       the builtin calendar (made and filled when missing)
 *   isHoliday(app, outletId, day)            -> { id, day, name, kind, half } | null (public, observed, company)
 *   holidaysBetween(app, outletId, from, to) -> [{ id, day, name, kind, half }]
 */

const DAYS_OFF = ['public', 'observed', 'company'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function holidayView(r) {
  return { id: r.id, day: r.getString('day'), name: r.getString('name'), kind: r.getString('kind'), half: r.getBool('half'), source: r.getString('source') };
}

/**
 * Copy the country data's holidays into a builtin calendar for every year
 * the data has that the calendar was not filled with yet. A holiday a
 * person deleted from a filled year stays deleted.
 */
function seedYears(app, cal) {
  const util = u();
  const countries = L('lib_countries');
  if (!cal.getBool('builtin') || !countries.has(cal.getString('country'))) return 0;
  const seeded = (util.jsonOf(cal, 'seeded_years', []) || []).map(String);
  const rows = countries.holidays(cal.getString('country'), [], cal.getString('region'));
  const want = {};
  for (const h of rows) {
    const y = String(h.day).slice(0, 4);
    if (seeded.indexOf(y) < 0) want[y] = true;
  }
  let n = 0;
  for (const h of rows) {
    if (!want[String(h.day).slice(0, 4)]) continue;
    if (util.findOne(app, 'holidays', 'calendar = {:c} && day = {:d} && name = {:n}', { c: cal.id, d: h.day, n: util.clip(h.name, 160) }) !== null) continue;
    const r = util.newRecord(app, 'holidays');
    r.set('calendar', cal.id);
    r.set('day', h.day);
    r.set('name', util.clip(h.name, 160));
    r.set('kind', h.kind || 'public');
    r.set('half', h.half === true);
    r.set('source', 'builtin');
    app.save(r);
    n++;
  }
  const ys = Object.keys(want);
  if (ys.length > 0) {
    cal.set('seeded_years', seeded.concat(ys).sort());
    app.save(cal);
  }
  return n;
}

/** Boot: add the years new country data brings to every builtin calendar. */
function seedAll(app) {
  let n = 0;
  for (const cal of u().findMany(app, 'holiday_calendars', 'builtin = true && archived = false', 'code')) n += seedYears(app, cal);
  return n;
}

/** The builtin calendar of a country (and region), made and filled when missing. */
function calendarFor(app, country, region) {
  const util = u();
  const c = L('lib_countries').get(country);
  const code = c.code + (region ? '-' + String(region).toUpperCase() : '');
  let cal = util.findOne(app, 'holiday_calendars', 'code = {:c}', { c: code });
  if (cal !== null) return cal;
  cal = util.newRecord(app, 'holiday_calendars');
  cal.set('code', code);
  const reg = (c.regions || []).filter((x) => String(x.code).toUpperCase() === String(region || '').toUpperCase())[0];
  cal.set('name', c.name + (reg ? ', ' + reg.name : ''));
  cal.set('country', c.code);
  cal.set('region', region ? String(region).toUpperCase() : '');
  cal.set('seeded_years', []);
  cal.set('builtin', true);
  cal.set('archived', false);
  app.save(cal);
  seedYears(app, cal);
  return cal;
}

function calendarOf(app, outletId) {
  const r = u().one(app, 'SELECT calendar FROM outlets WHERE id = {:o}', { calendar: '' }, { o: outletId || '' });
  return r === null ? '' : r.calendar;
}

function isHoliday(app, outletId, day) {
  const cal = calendarOf(app, outletId);
  if (cal === '') return null;
  const all = u()
    .findMany(app, 'holidays', 'calendar = {:c} && day = {:d}', 'name', 0, { c: cal, d: day })
    .filter((x) => DAYS_OFF.indexOf(x.getString('kind')) >= 0);
  if (all.length === 0) return null;
  const full = all.filter((x) => !x.getBool('half'))[0];
  return holidayView(full || all[0]);
}

function holidaysBetween(app, outletId, from, to) {
  const cal = calendarOf(app, outletId);
  if (cal === '') return [];
  return u()
    .findMany(app, 'holidays', 'calendar = {:c} && day >= {:f} && day <= {:t}', 'day,name', 0, { c: cal, f: from, t: to })
    .map(holidayView);
}

/** holidays.list: the outlet's public holidays between two days (default: the next 90 days). */
function listOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return [];
  const from = util.day(p, 'from', L('lib_outlets').today(ctx.app, outlet.id));
  const to = util.day(p, 'to', util.dayAdd(from, 90));
  if (to < from) throw util.fail(400, 'to is before from.', 'invalid_param', { param: 'to' });
  if (util.daysBetween(from, to) > 800) throw util.fail(400, 'Ask for at most two years at a time.', 'invalid_param', { param: 'to' });
  return holidaysBetween(ctx.app, outlet.id, from, to);
}

module.exports = { seedYears: seedYears, seedAll: seedAll, calendarFor: calendarFor, isHoliday: isHoliday, holidaysBetween: holidaysBetween, listOp: listOp };
