/**
 * The labour rules engine of the team module, pure JavaScript (no
 * PocketBase globals, so Node tests load it as is).
 *
 *   resolve(packs, country, region, overrides, day)  the rules in force at an outlet on a day:
 *                                                    the country pack, its region (and the region it
 *                                                    inherits), dated changes up to that day, then the
 *                                                    owner's overrides; plus where each came from
 *   schedule(rules, input)                           rule warnings of a week's shifts, per shift and person
 *   overtime(rules, days, o)                         worked minutes of one person split into regular,
 *                                                    overtime tiers and holiday time, day by day
 *   requiredBreak(rules, span)                       the unpaid break a shift of `span` minutes needs
 *
 * A warning is { code, sev: 'warn'|'bad', block, data, text }. Codes:
 * overtime, max_week, long_day, clopening, break, notice, minor,
 * unavailable, time_off, time_off_pending, overlap. Warnings never stop a
 * person unless the owner listed the code in `blocking` (labour settings).
 */

const RULE_KEYS = ['normal_day_min', 'max_day_min', 'max_span_min', 'max_week_min', 'ot', 'holiday', 'min_rest_min', 'breaks', 'notice_days', 'notice_pay', 'minor'];
const CODES = ['overtime', 'max_week', 'long_day', 'clopening', 'break', 'notice', 'minor', 'unavailable', 'time_off', 'time_off_pending', 'overlap'];
const SEVERITY = { overtime: 'warn', max_week: 'bad', long_day: 'warn', clopening: 'warn', break: 'warn', notice: 'warn', minor: 'bad', unavailable: 'warn', time_off: 'bad', time_off_pending: 'warn', overlap: 'bad' };

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function mins(hhmm) {
  if (typeof hhmm !== 'string' || !/^\d{2}:\d{2}$/.test(hhmm)) return 0;
  return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
}

function hhmmOf(m) {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return pad(Math.floor(x / 60)) + ':' + pad(x % 60);
}

/** Minutes from start to end; an end at or before the start is the next day. */
function span(start, end) {
  const a = mins(start);
  const b = mins(end);
  return b > a ? b - a : b + 1440 - a;
}

function dur(m) {
  const v = Math.max(0, Math.round(m));
  const h = Math.floor(v / 60);
  const r = v % 60;
  if (h === 0) return r + ' m';
  return r === 0 ? h + ' h' : h + ' h ' + r + ' m';
}

function utcDay(d) {
  return Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
}

function dayIndex(from, d) {
  return Math.round((utcDay(d) - utcDay(from)) / 86400000);
}

function dayAdd(d, n) {
  const x = new Date(utcDay(d) + n * 86400000);
  return x.getUTCFullYear() + '-' + pad(x.getUTCMonth() + 1) + '-' + pad(x.getUTCDate());
}

/** ISO weekday 1 (Monday) to 7 (Sunday). */
function isoDow(d) {
  const w = new Date(utcDay(d)).getUTCDay();
  return w === 0 ? 7 : w;
}

function ageOn(birth, d) {
  if (typeof birth !== 'string' || birth.length !== 10) return null;
  let a = Number(d.slice(0, 4)) - Number(birth.slice(0, 4));
  if (d.slice(5) < birth.slice(5)) a -= 1;
  return a;
}

/* ------------------------------------------------------------- resolve */

function merge(into, rules, origin, from) {
  if (!rules) return;
  for (const k of RULE_KEYS) {
    if (rules[k] === undefined) continue;
    into[k] = clone(rules[k]);
    origin[k] = from;
  }
}

/**
 * The rules in force. packs: data/labour_rules.js. Returns { rules, origin,
 * country, region, name, verified, sources, basis, week_start, regions }.
 */
function resolve(packs, country, region, overrides, d) {
  const all = packs.packs || {};
  const pack = all[String(country || '').toUpperCase()] || null;
  const rules = clone(packs.EMPTY);
  const origin = {};
  for (const k of RULE_KEYS) origin[k] = rules[k] === null || (Array.isArray(rules[k]) && rules[k].length === 0) ? 'none' : 'pack';
  const chain = [];
  let reg = null;
  if (pack !== null) {
    merge(rules, pack.rules, origin, 'country');
    const regions = pack.regions || {};
    reg = region && regions[region] ? regions[region] : null;
    if (reg !== null) {
      const parent = reg.inherits && regions[reg.inherits] ? regions[reg.inherits] : null;
      if (parent !== null) {
        merge(rules, parent.rules, origin, 'region');
        chain.push(parent);
      }
      merge(rules, reg.rules, origin, 'region');
      chain.push(reg);
    }
    const changes = [].concat(pack.rules && pack.rules.changes ? pack.rules.changes : []);
    for (const c of chain) if (c.rules && c.rules.changes) changes.push.apply(changes, c.rules.changes);
    changes.sort((a, b) => (a.from < b.from ? -1 : 1));
    for (const c of changes) if (d && c.from <= d) merge(rules, c.set, origin, 'dated');
  }
  delete rules.changes;
  merge(rules, overrides || {}, origin, 'owner');
  const sources = [];
  if (pack !== null) for (const s of pack.sources || []) sources.push(s);
  for (const c of chain) for (const s of c.sources || []) sources.push(s);
  return {
    rules: rules,
    origin: origin,
    country: pack !== null ? String(country).toUpperCase() : '',
    region: reg !== null ? region : '',
    name: reg !== null ? reg.name : pack !== null ? pack.name : '',
    verified: pack !== null && pack.verified === true && chain.every((c) => c.verified === true),
    basis: [pack ? pack.basis : ''].concat(chain.map((c) => c.basis || '')).filter((x) => x).join(' '),
    sources: sources,
    week_start: pack !== null && typeof pack.week_start === 'number' ? pack.week_start : 1,
    regions: pack !== null ? Object.keys(pack.regions || {}).map((k) => ({ code: k, name: pack.regions[k].name })) : [],
  };
}

/* ---------------------------------------------------------------- rules */

/** The unpaid break a shift of `spanMin` minutes needs, and the premium owed when it is missed. */
function requiredBreak(rules, spanMin) {
  let need = 0;
  let premium = null;
  for (const b of rules.breaks || []) {
    if (!b || b.paid === true || typeof b.after_min !== 'number' || typeof b.break_min !== 'number') continue;
    if (spanMin > b.after_min && b.break_min > need) {
      need = b.break_min;
      premium = typeof b.premium_hours === 'number' ? b.premium_hours : null;
    }
  }
  return { min: need, premium_hours: premium };
}

function lowestOt(rules, when) {
  let best = null;
  for (const t of rules.ot || []) if (t && t.when === when && typeof t.threshold_min === 'number' && (best === null || t.threshold_min < best.threshold_min)) best = t;
  return best;
}

function warn(code, data, text, blocking) {
  return { code: code, sev: SEVERITY[code] || 'warn', block: (blocking || []).indexOf(code) >= 0, data: data || {}, text: text };
}

const DOW = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Is [a, b) (minutes from the day's midnight, b may pass 1440) inside the person's availability that weekday? */
function available(weekly, d, a, b) {
  if (!weekly || typeof weekly !== 'object') return true;
  const list = weekly[String(isoDow(d))];
  if (!Array.isArray(list)) return true;
  for (const w of list) {
    if (!w) continue;
    const from = mins(w.from);
    const to = w.to === '24:00' ? 1440 : w.to <= w.from ? mins(w.to) + 1440 : mins(w.to);
    if (a >= from && b <= to) return true;
  }
  return false;
}

function offOverlap(off, d, a, b) {
  if (d < off.from || d > off.to) return false;
  if (off.part === 'am') return a < 720;
  if (off.part === 'pm') return b > 720;
  return true;
}

/**
 * Rule warnings of a week's shifts.
 * input: {
 *   week: 'YYYY-MM-DD' (first day), today: 'YYYY-MM-DD', published: bool (the week was published before),
 *   shifts: [{ id, staff, day, start, end, break_min, status, changed_after_publish, published }],
 *   context: [same shape] shifts of the days next to the week (rest between weeks),
 *   people: { <staff id>: { birth_day, weekly, time_off: [{ from, to, part, status }], ot_exempt } },
 *   blocking: [codes]
 * }
 * Returns { shifts: { <shift id>: [warning] }, people: { <staff id>: { paid_min, warnings: [codes] } } }.
 */
function schedule(rules, input) {
  const out = { shifts: {}, people: {} };
  const blocking = input.blocking || [];
  const week = input.week;
  const live = (s) => s.status !== 'cancelled';
  const byStaff = {};
  for (const s of input.shifts) {
    out.shifts[s.id] = [];
    if (!s.staff || !live(s)) continue;
    (byStaff[s.staff] = byStaff[s.staff] || []).push({ s: s, own: true });
  }
  for (const s of input.context || []) if (s.staff && live(s) && byStaff[s.staff]) byStaff[s.staff].push({ s: s, own: false });
  const otDay = lowestOt(rules, 'daily_over');
  const otWeek = lowestOt(rules, 'weekly_over');
  for (const staff of Object.keys(byStaff)) {
    const person = (input.people || {})[staff] || {};
    const list = byStaff[staff]
      .map((x) => {
        const a = dayIndex(week, x.s.day) * 1440 + mins(x.s.start);
        const sp = span(x.s.start, x.s.end);
        return { s: x.s, own: x.own, a: a, b: a + sp, span: sp, paid: Math.max(0, sp - Math.max(0, x.s.break_min || 0)) };
      })
      .sort((p, q) => p.a - q.a);
    const add = (x, w) => {
      if (x.own) out.shifts[x.s.id].push(w);
    };
    let prev = null;
    const dayPaid = {};
    const daySpan = {};
    for (const x of list) {
      if (prev !== null) {
        if (x.a < prev.b) add(x, warn('overlap', {}, 'Overlaps another shift', blocking));
        else if (typeof rules.min_rest_min === 'number' && x.a - prev.b < rules.min_rest_min) {
          const rest = x.a - prev.b;
          add(x, warn('clopening', { rest_min: rest, rule_min: rules.min_rest_min }, dur(rest) + ' rest before this shift; the rule is ' + dur(rules.min_rest_min), blocking));
        }
      }
      if (prev === null || x.b > prev.b) prev = x;
      if (!x.own) continue;
      dayPaid[x.s.day] = (dayPaid[x.s.day] || 0) + x.paid;
      const sp = daySpan[x.s.day] || { a: x.a, b: x.b };
      daySpan[x.s.day] = { a: Math.min(sp.a, x.a), b: Math.max(sp.b, x.b) };
    }
    const own = list.filter((x) => x.own);
    let total = 0;
    let crossedOt = false;
    let crossedMax = false;
    const minorRule = rules.minor;
    for (const x of own) {
      const s = x.s;
      const d = s.day;
      // A day over its limits.
      const paidDay = dayPaid[d];
      if (typeof rules.max_day_min === 'number' && paidDay > rules.max_day_min) add(x, warn('long_day', { minutes: paidDay, rule_min: rules.max_day_min }, dur(paidDay) + ' in a day; the limit is ' + dur(rules.max_day_min), blocking));
      else if (typeof rules.max_span_min === 'number' && daySpan[d].b - daySpan[d].a > rules.max_span_min) {
        const spd = daySpan[d].b - daySpan[d].a;
        add(x, warn('long_day', { span_min: spd, rule_min: rules.max_span_min }, 'Spread of ' + dur(spd) + ' in a day; the limit is ' + dur(rules.max_span_min), blocking));
      }
      if (!person.ot_exempt && otDay !== null && paidDay > otDay.threshold_min) add(x, warn('overtime', { scope: 'day', minutes: paidDay, rule_min: otDay.threshold_min, multiplier: otDay.multiplier }, 'Day reaches ' + dur(paidDay) + '; overtime after ' + dur(otDay.threshold_min), blocking));
      // The week crossing its overtime threshold and its cap.
      total += x.paid;
      if (!person.ot_exempt && otWeek !== null && total > otWeek.threshold_min) {
        add(x, warn('overtime', { scope: 'week', minutes: total, rule_min: otWeek.threshold_min, multiplier: otWeek.multiplier, first: !crossedOt }, 'Week reaches ' + dur(total) + '; overtime after ' + dur(otWeek.threshold_min), blocking));
        crossedOt = true;
      }
      if (typeof rules.max_week_min === 'number' && total > rules.max_week_min) {
        add(x, warn('max_week', { minutes: total, rule_min: rules.max_week_min, first: !crossedMax }, 'Week reaches ' + dur(total) + '; the limit is ' + dur(rules.max_week_min), blocking));
        crossedMax = true;
      }
      // Breaks.
      const need = requiredBreak(rules, x.span);
      if (need.min > 0 && (s.break_min || 0) < need.min) {
        add(x, warn('break', { need_min: need.min, planned_min: s.break_min || 0, premium_hours: need.premium_hours }, 'Needs a ' + dur(need.min) + ' break; ' + dur(s.break_min || 0) + ' planned' + (need.premium_hours ? ' (' + need.premium_hours + ' h premium pay if missed)' : ''), blocking));
      }
      // A change after publishing inside the notice window.
      if (typeof rules.notice_days === 'number' && input.today) {
        const changed = (s.status === 'published' && s.changed_after_publish === true) || (s.status === 'draft' && input.published === true);
        const left = dayIndex(input.today, d);
        if (changed && left >= 0 && left < rules.notice_days) add(x, warn('notice', { days: left, rule_days: rules.notice_days, pay: rules.notice_pay === true }, 'Changed ' + left + (left === 1 ? ' day' : ' days') + ' ahead; the rule is ' + rules.notice_days + ' days' + (rules.notice_pay ? ', predictability pay is owed' : ''), blocking));
      }
      // Minors.
      const age = ageOn(person.birth_day, d);
      if (minorRule && typeof minorRule.under_age === 'number' && age !== null && age < minorRule.under_age) {
        const reasons = [];
        if (typeof minorRule.max_day_min === 'number' && paidDay > minorRule.max_day_min) reasons.push(dur(paidDay) + ' in a day (limit ' + dur(minorRule.max_day_min) + ')');
        if (typeof minorRule.max_week_min === 'number' && total > minorRule.max_week_min) reasons.push(dur(total) + ' this week (limit ' + dur(minorRule.max_week_min) + ')');
        if (typeof minorRule.latest_end === 'string' && x.b - dayIndex(week, d) * 1440 > mins(minorRule.latest_end)) reasons.push('ends after ' + minorRule.latest_end);
        if (reasons.length > 0) add(x, warn('minor', { age: age, under_age: minorRule.under_age, reasons: reasons }, 'Under ' + minorRule.under_age + ': ' + reasons.join(', '), blocking));
      }
      // Availability and time off.
      const a0 = mins(s.start);
      if (!available(person.weekly, d, a0, a0 + x.span)) add(x, warn('unavailable', { dow: DOW[isoDow(d)] }, 'Not available then on ' + DOW[isoDow(d)], blocking));
      for (const off of person.time_off || []) {
        if (!offOverlap(off, d, a0, a0 + x.span)) continue;
        if (off.status === 'approved') add(x, warn('time_off', { from: off.from, to: off.to, part: off.part }, 'Approved time off', blocking));
        else if (off.status === 'requested') add(x, warn('time_off_pending', { from: off.from, to: off.to, part: off.part }, 'Time off requested', blocking));
      }
    }
    const codes = {};
    for (const x of own) for (const w of out.shifts[x.s.id]) codes[w.code] = true;
    out.people[staff] = { paid_min: total, warnings: Object.keys(codes) };
  }
  return out;
}

/**
 * Worked minutes of one person split by the rules.
 * days: [{ day, paid_min }] (one row per day, any order); o: { week_start (0..6), holidays: { day: true }, ot_exempt }.
 * Returns { days: { <day>: { regular, ot: { '1.5': m }, holiday, holiday_ot } }, totals: { regular, ot: {..}, holiday, holiday_ot, paid } }.
 * Daily tiers first (minutes above each threshold go to that tier), then the weekly threshold on the regular minutes left.
 */
function overtime(rules, days, o) {
  const opts = o || {};
  const out = { days: {}, totals: { regular: 0, ot: {}, holiday: 0, holiday_ot: 0, paid: 0 } };
  const sorted = days.slice().sort((a, b) => (a.day < b.day ? -1 : 1));
  const dailyTiers = (rules.ot || []).filter((t) => t && t.when === 'daily_over' && typeof t.threshold_min === 'number').sort((a, b) => a.threshold_min - b.threshold_min);
  const weekly = lowestOt(rules, 'weekly_over');
  const weeklyTiers = (rules.ot || []).filter((t) => t && t.when === 'weekly_over' && typeof t.threshold_min === 'number').sort((a, b) => a.threshold_min - b.threshold_min);
  const ws = typeof opts.week_start === 'number' ? opts.week_start : 1;
  const weekKey = (d) => {
    const w = new Date(utcDay(d)).getUTCDay();
    return dayAdd(d, -((w - ws + 7) % 7));
  };
  const weekRegular = {};
  const addOt = (row, mult, m) => {
    if (m <= 0) return;
    const k = String(mult);
    row.ot[k] = (row.ot[k] || 0) + m;
  };
  for (const r of sorted) {
    const paid = Math.max(0, Math.round(r.paid_min || 0));
    const row = { regular: 0, ot: {}, holiday: 0, holiday_ot: 0, paid: paid };
    out.days[r.day] = row;
    if (paid === 0) continue;
    if (opts.holidays && opts.holidays[r.day] && rules.holiday && typeof rules.holiday.multiplier === 'number') {
      const normal = typeof rules.normal_day_min === 'number' ? rules.normal_day_min : paid;
      row.holiday = Math.min(paid, normal);
      row.holiday_ot = typeof rules.holiday.ot_multiplier === 'number' ? paid - row.holiday : 0;
      if (row.holiday_ot === 0) row.holiday = paid;
      continue;
    }
    if (opts.ot_exempt) {
      row.regular = paid;
      continue;
    }
    let regular = paid;
    for (let i = dailyTiers.length - 1; i >= 0; i--) {
      const t = dailyTiers[i];
      const cap = i + 1 < dailyTiers.length ? dailyTiers[i + 1].threshold_min : Infinity;
      const over = Math.max(0, Math.min(paid, cap) - t.threshold_min);
      addOt(row, t.multiplier, over);
      regular -= over;
    }
    if (weekly !== null) {
      const wk = weekKey(r.day);
      const before = weekRegular[wk] || 0;
      let left = regular;
      let cursor = before;
      for (let i = 0; i < weeklyTiers.length; i++) {
        const t = weeklyTiers[i];
        const cap = i + 1 < weeklyTiers.length ? weeklyTiers[i + 1].threshold_min : Infinity;
        const lo = Math.max(cursor, t.threshold_min);
        const hi = Math.min(cursor + left, cap);
        if (hi > lo) {
          addOt(row, t.multiplier, hi - lo);
          regular -= hi - lo;
        }
      }
      weekRegular[wk] = before + left;
      cursor = before + left;
    }
    row.regular = regular;
  }
  for (const d of Object.keys(out.days)) {
    const row = out.days[d];
    out.totals.regular += row.regular;
    out.totals.holiday += row.holiday;
    out.totals.holiday_ot += row.holiday_ot;
    out.totals.paid += row.paid;
    for (const k of Object.keys(row.ot)) out.totals.ot[k] = (out.totals.ot[k] || 0) + row.ot[k];
  }
  return out;
}

/** Minutes of overtime pay a set of buckets adds over plain time (for cost: sum of minutes times (multiplier minus 1)). */
function premiumMinutes(totals, rules) {
  let extra = 0;
  for (const k of Object.keys(totals.ot || {})) extra += totals.ot[k] * (Number(k) - 1);
  if (rules && rules.holiday && typeof rules.holiday.multiplier === 'number') {
    extra += (totals.holiday || 0) * (rules.holiday.multiplier - 1);
    if (typeof rules.holiday.ot_multiplier === 'number') extra += (totals.holiday_ot || 0) * (rules.holiday.ot_multiplier - 1);
  }
  return extra;
}

module.exports = {
  RULE_KEYS: RULE_KEYS,
  CODES: CODES,
  SEVERITY: SEVERITY,
  mins: mins,
  hhmmOf: hhmmOf,
  span: span,
  dur: dur,
  dayAdd: dayAdd,
  dayIndex: dayIndex,
  isoDow: isoDow,
  ageOn: ageOn,
  resolve: resolve,
  requiredBreak: requiredBreak,
  available: available,
  schedule: schedule,
  overtime: overtime,
  premiumMinutes: premiumMinutes,
};
