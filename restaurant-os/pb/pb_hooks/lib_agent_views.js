/// <reference path="../pb_data/types.d.ts" />
/**
 * Compact reads for your AI agent (agent surface, 2026-11-19).
 *
 * The screens read whole answers: the register grid, the menu screen, the
 * week grid. Your AI agent pays for every character it reads, so these
 * wrappers answer the same op in a shape it can use at once, and every
 * caller may filter:
 *
 *   menu.grid        --q (a name, kitchen name or PLU) and --fields; for your AI agent each
 *                    item is { id, name, category, price_minor, allergens?, groups? } and the
 *                    options sit inside their groups (inside each item when --q narrows it)
 *   menu.state       --fields (the parts to answer) and --q; for your AI agent items are short,
 *                    options sit in their groups, categories carry their usual tax class
 *   bookings.availability  --time (that time and the hour around it); tables named by label
 *   schedule.week    for your AI agent: shifts with names (people[] gives the staff ids), people without screen details,
 *                    the strip without hourly rows; forecast_days_with_data and forecast_thin
 *   labour.settings  for your AI agent: the outlet's own rules and pack, not every country
 *   stock.items      for your AI agent: { id, name, count_unit, cost_minor, on_hand (here), par, below }
 *
 * Summary modes (agent polish, 2026-11-20): the reads that grow with a busy
 * restaurant answer your AI agent a summary first and the detail on request:
 *
 *   timesheets.period  counts, totals, exceptions by code and one row per person; --staff or --detail for the days
 *   variance.report    the top --limit items by absolute variance with the totals; --all for every item
 *   schedule.week      totals by day and by role, the warnings as lines; --shifts for the shift list (--day, --staff)
 *   checks.get         one short row per line (qty, name, mods, state, price); --full for everything
 *   proposals.list     one row per proposal; proposals.get for one in full
 *   agent.triggers     each job once, each automatic switch once
 *   exceptions.list    rows without their empty fields
 *   floor.live         the room in words: counts, areas, one row per busy table, free ones by label (2026-12-03)
 *
 * Each wrapper calls the module's own op and reshapes its answer; the
 * module's logic stays where it is.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/** fields: "a,b" or a JSON list -> [names] ([] when absent). */
function fieldsOf(p) {
  const util = u();
  if (!util.has(p, 'fields')) return [];
  const raw = util.scalar(p.fields);
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else {
    const s = String(raw).trim();
    if (s.charAt(0) === '[') list = util.list(p, 'fields') || [];
    else list = s.split(',');
  }
  return list.map((x) => String(x).trim()).filter((x) => x !== '');
}

function without(p, names) {
  const out = Object.assign({}, p || {});
  for (const n of names) delete out[n];
  return out;
}

/** Keep only the named parts (and the always-useful keys); unknown names are refused with the list. */
function pick(out, fields, always) {
  if (fields.length === 0) return out;
  const util = u();
  const known = Object.keys(out);
  const bad = fields.filter((f) => known.indexOf(f) < 0);
  if (bad.length > 0) throw util.fail(400, 'fields: no part ' + bad.join(', ') + '. Parts: ' + known.join(', ') + '.', 'invalid_param', { param: 'fields' });
  const res = {};
  for (const k of always) if (out[k] !== undefined) res[k] = out[k];
  for (const k of fields) res[k] = out[k];
  return res;
}

function matches(q, it) {
  if (q === '') return true;
  const hay = [it.name, it.kitchen_name, it.plu, it.barcode].map((x) => String(x || '').toLowerCase()).join(' | ');
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w !== '')
    .every((w) => hay.indexOf(w) >= 0);
}

function groupsWithOptions(groups, options) {
  const by = {};
  for (const o of options || []) {
    const row = { id: o.id, name: o.name, delta_minor: o.delta_minor };
    if (o.default) row.default = true;
    if (o.eighty_six) row.eighty_six = true;
    if (Array.isArray(o.allergens) && o.allergens.length > 0) row.allergens = o.allergens;
    if (o.item) row.item = o.item;
    (by[o.group] = by[o.group] || []).push(row);
  }
  return (groups || []).map((g) => ({ id: g.id, name: g.name, min: g.min, max: g.max, free: g.free, options: by[g.id] || [] }));
}

/** menu.grid: the register grid; --q and --fields for anyone, a short shape for your AI agent. */
function menuGrid(ctx, p) {
  const util = u();
  const q = util.str(p, 'q', '');
  const fields = fieldsOf(p);
  const g = L('lib_menu').gridOp(ctx, without(p, ['q', 'fields']));
  if (!ctx.isAgent && q === '' && fields.length === 0) return g;
  const items = (g.items || []).filter((it) => matches(q, it));
  if (!ctx.isAgent) return pick(Object.assign({}, g, { items: items }), fields, ['outlet', 'currency']);
  const cats = {};
  for (const c of g.categories || []) cats[c.id] = c.name;
  const groups = groupsWithOptions(g.groups, g.options);
  const gById = {};
  for (const x of groups) gById[x.id] = x;
  const nest = q !== '';
  const short = items.map((it) => {
    const row = { id: it.id, name: it.name, category: cats[it.category] || it.category, price_minor: it.price_minor };
    if (Array.isArray(it.allergens) && it.allergens.length > 0) row.allergens = it.allergens;
    if (Array.isArray(it.diets) && it.diets.length > 0) row.diets = it.diets;
    if (it.eighty_six) row.eighty_six = it.eighty_six;
    if (Array.isArray(it.groups) && it.groups.length > 0) row.groups = nest ? it.groups.map((id) => gById[id]).filter((x) => x) : it.groups;
    if (it.required) row.required = true;
    if (it.window) row.window = it.window;
    return row;
  });
  const used = {};
  for (const it of items) for (const id of it.groups || []) used[id] = true;
  const out = {
    outlet: g.outlet,
    currency: g.currency,
    level: g.level,
    local: g.local,
    categories: (g.categories || []).filter((c) => q === '' || items.some((it) => it.category === c.id)).map((c) => ({ id: c.id, name: c.name, open: c.open })),
    items: short,
  };
  if (!nest) out.groups = groups.filter((x) => used[x.id]);
  out.eighty_six = g.eighty_six;
  if (q !== '' && short.length === 0) util.note(ctx, 'Nothing on sale matches "' + q + '" for this order type now. Try fewer words, or menu.state --q for drafts and other channels.');
  return pick(out, fields, ['outlet', 'currency']);
}

/** menu.state: the whole menu; --fields and --q for anyone, short items for your AI agent. */
function menuState(ctx, p) {
  const util = u();
  const q = util.str(p, 'q', '');
  const fields = fieldsOf(p);
  const s = L('lib_menu').stateOp(ctx, without(p, ['q', 'fields']));
  if (!ctx.isAgent && q === '' && fields.length === 0) return s;
  const items = (s.items || []).filter((it) => matches(q, it));
  if (!ctx.isAgent) return pick(Object.assign({}, s, { items: items }), fields, ['outlet', 'currency']);
  const tc = {};
  for (const t of s.tax_classes || []) tc[t.id] = t.code;
  const st = {};
  for (const x of s.stations || []) st[x.id] = x.name;
  const cats = {};
  for (const c of s.categories || []) cats[c.id] = c.name;
  // The tax class most items of a category carry (what a new item there takes).
  const usual = {};
  for (const it of s.items || []) {
    if (!it.tax_class || it.status === 'archived') continue;
    const m = (usual[it.category] = usual[it.category] || {});
    m[it.tax_class] = (m[it.tax_class] || 0) + 1;
  }
  const out = Object.assign({}, s, {
    categories: (s.categories || []).map((c) => {
      const m = usual[c.id] || {};
      const top = Object.keys(m).sort((a, b) => m[b] - m[a])[0];
      return { id: c.id, name: c.name, active: c.active, station: st[c.station_here || c.station] || st[s.default_station] || '', course: c.course, tax_class: top ? tc[top] || '' : '', counts: c.counts };
    }),
    items: items.map((it) => {
      const row = { id: it.id, name: it.name, category: cats[it.category] || it.category, status: it.status };
      const price = it.prices && typeof it.prices.default === 'number' ? it.prices.default : it.price_minor;
      if (price !== undefined) row.price_minor = price;
      if (it.tax_class) row.tax_class = tc[it.tax_class] || it.tax_class;
      if (Array.isArray(it.allergens) && it.allergens.length > 0) row.allergens = it.allergens;
      if (Array.isArray(it.groups) && it.groups.length > 0) row.groups = it.groups;
      if (it.eighty_six) row.eighty_six = it.eighty_six;
      if (it.agent_made) row.agent_made = true;
      if (it.import) row.import = it.import;
      return row;
    }),
    modifier_groups: groupsWithOptions(s.groups, s.options),
    tax_classes: (s.tax_classes || []).map((t) => ({ code: t.code, name: t.name })),
    stations: (s.stations || []).filter((x) => x.active).map((x) => ({ id: x.id, name: x.name, kind: x.kind })),
  });
  delete out.groups;
  delete out.options;
  delete out.icons;
  return pick(out, fields, ['outlet', 'currency']);
}

/** bookings.availability: --time narrows to that time and the hour around it; tables by label. */
function bookingsAvailability(ctx, p) {
  const util = u();
  const time = util.str(p, 'time', '');
  const q = without(p, ['time']);
  if (time !== '') {
    if (!util.isTime(time)) throw util.fail(400, 'time is HH:MM, e.g. 20:00.', 'invalid_param', { param: 'time' });
    const mins = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    const hhmm = (m) => util.pad(Math.floor(((m + 1440) % 1440) / 60)) + ':' + util.pad((m + 1440) % 60);
    if (!util.has(p, 'from') || util.str(p, 'from', '') === '') q.from = hhmm(Math.max(0, mins - 60));
    if (!util.has(p, 'to') || util.str(p, 'to', '') === '') q.to = hhmm(Math.min(1439, mins + 60));
  }
  const slots = L('lib_bookings_ops').availabilityOp(ctx, q);
  if (!Array.isArray(slots) || (!ctx.isAgent && time === '')) return slots;
  const ids = {};
  for (const s of slots) for (const t of s.tables || []) ids[t] = true;
  const labels = {};
  const list = Object.keys(ids);
  if (list.length > 0) {
    const bind = {};
    const names = list.map((id, i) => {
      bind['t' + i] = id;
      return '{:t' + i + '}';
    });
    for (const r of util.rows(ctx.app, 'SELECT id, label, seats FROM floor_items WHERE id IN (' + names.join(',') + ')', { id: '', label: '', seats: 0 }, bind)) labels[r.id] = { id: r.id, label: r.label, seats: r.seats };
  }
  const rows = slots.map((s) => {
    const row = { time: s.time, ok: s.ok };
    if (!s.ok && s.reason) row.reason = s.reason;
    row.shift = s.shift_name;
    row.covers_left = s.covers_left;
    row.tables_free = s.tables_free;
    row.tables = (s.tables || []).map((id) => labels[id] || { id: id });
    if (s.next_day) row.next_day = true;
    return row;
  });
  return ctx.isAgent ? { day: util.str(p, 'day', ''), party: util.num(p, 'party'), slots: rows } : rows;
}

/** A staff filter: an id, or a name or display name (exact, any case). */
function staffMatcher(ref) {
  const want = String(ref || '').trim().toLowerCase();
  return (id, names) => want === '' || String(id) === String(ref).trim() || (names || []).some((n) => String(n || '').trim().toLowerCase() === want);
}

/** One line for a shift: "<id> 2026-11-23 10:00-18:30 Mei Ling Tan". */
function shiftLine(s) {
  return s.id + ' ' + s.day + ' ' + s.start + '-' + s.end + ' ' + s.staff_name;
}

const WARN_LINES = 20;

/**
 * schedule.week. For your AI agent: names on shifts, no screen details, no hourly rows,
 * and by default a summary (totals by day and by role, the warned shifts as lines, the
 * people); --shifts true answers the shift list, narrowed by --day and --staff
 * (which narrow anyone's list).
 */
function scheduleWeek(ctx, p) {
  const util = u();
  const wantShifts = util.bool(p, 'shifts', false);
  const onlyDay = util.str(p, 'day', '');
  const onlyStaff = util.str(p, 'staff', '');
  const w = L('lib_team').weekOp(ctx, without(p, ['shifts', 'day', 'staff']));
  if (onlyDay !== '' && (w.days || []).indexOf(onlyDay) < 0) throw util.fail(400, 'day is a day of this week: ' + (w.days || []).join(', ') + '.', 'invalid_param', { param: 'day' });
  const names = {};
  for (const x of w.people || []) names[x.id] = [x.name, x.display_name];
  const isStaff = staffMatcher(onlyStaff);
  if (onlyStaff !== '' && !(w.people || []).some((x) => isStaff(x.id, names[x.id]))) throw util.fail(404, 'Nobody called ' + onlyStaff + ' is on this week; the summary (without --staff) lists people with their ids.', 'not_found', { param: 'staff' });
  const keep = (s) => (onlyDay === '' || s.day === onlyDay) && (onlyStaff === '' || (s.staff !== '' && isStaff(s.staff, names[s.staff] || [s.staff_name])));
  if (!ctx.isAgent) return onlyDay === '' && onlyStaff === '' ? w : Object.assign({}, w, { shifts: (w.shifts || []).filter(keep) });
  const out = Object.assign({}, w);
  out.people = (w.people || []).map((x) => {
    const row = { id: x.id, name: x.name, role: x.role ? x.role.code : '', paid_min: x.paid_min };
    if (x.availability !== null && x.availability !== undefined) row.availability = x.availability;
    if (Array.isArray(x.time_off) && x.time_off.length > 0) row.time_off = x.time_off;
    if (Array.isArray(x.warnings) && x.warnings.length > 0) row.warnings = x.warnings;
    if (x.minor) row.minor = true;
    if (x.away) row.away = true;
    if (x.cost_minor !== undefined) row.cost_minor = x.cost_minor;
    return row;
  });
  const narrow = wantShifts || onlyDay !== '' || onlyStaff !== '';
  out.shifts = (w.shifts || [])
    .filter((s) => !narrow || keep(s))
    .map((s) => {
      // The person by name (people[] maps names to staff ids); an open shift has no name.
      const row = { id: s.id, day: s.day, start: s.start, end: s.end, break_min: s.break_min, staff_name: s.staff === '' ? '(open)' : s.staff_name || s.staff, role: s.role_code || s.role_name || '' };
      if (s.status !== w.status && s.status !== 'published') row.status = s.status;
      if (s.station) row.station = s.station;
      if (s.note) row.note = s.note;
      if (Array.isArray(s.warnings) && s.warnings.length > 0) row.warnings = s.warnings.map((x) => (x && x.text ? x.text : String(x)));
      if (s.changed) row.changed = true;
      // A draft a person made is theirs: you change only your own drafts.
      if (s.status === 'draft' && s.made_by && s.made_by !== 'agent') row.made_by = s.made_by;
      row.paid_min = s.paid_min;
      return row;
    });
  if (w.strip && Array.isArray(w.strip.days)) {
    out.strip = Object.assign({}, w.strip, {
      days: w.strip.days.map((d) => {
        const row = { day: d.day, forecast_minor: d.forecast_minor, samples: d.samples, hours_min: d.hours_min, cost_minor: d.cost_minor, pct_bp: d.pct_bp, status: d.status, by_hour: d.by_hour };
        if (d.sales_minor !== d.forecast_minor) row.sales_minor = d.sales_minor;
        if (d.splh_minor) row.splh_minor = d.splh_minor;
        if (d.source === 'override') row.source = 'override';
        if (d.holiday) row.holiday = true;
        if (Array.isArray(d.by_hour)) {
          // The three busiest hours of the forecast instead of 24 numbers.
          const busy = d.by_hour
            .map((v, h) => ({ h: h, v: v }))
            .filter((x) => x.v > 0)
            .sort((a, b) => b.v - a.v)
            .slice(0, 3)
            .map((x) => util2(x.h));
          if (busy.length > 0) row.busy_hours = busy;
          delete row.by_hour;
        }
        return row;
      }),
    });
  }
  if (out.record && out.record.ask) out.record = Object.assign({}, out.record, { ask: { open: out.record.ask.open, note: out.record.ask.note } });
  delete out.roles;
  delete out.can;
  delete out.waiting;
  if (narrow) {
    for (const s of out.shifts) delete s.paid_min;
    return out;
  }
  return weekSummary(out);
}

/** The week in totals: by day (with the labour strip), by role, and the warned shifts as lines. */
function weekSummary(out) {
  const shifts = out.shifts || [];
  const isOpen = (s) => s.staff_name === '(open)';
  const strip = out.strip || {};
  const stripDays = {};
  for (const d of strip.days || []) stripDays[d.day] = d;
  const byDay = (out.days || []).map((day) => {
    const list = shifts.filter((s) => s.day === day);
    const row = { day: day, shifts: list.length, open: list.filter(isOpen).length, hours_min: list.reduce((a, s) => a + (s.paid_min || 0), 0) };
    const d = stripDays[day];
    if (d) {
      for (const k of ['forecast_minor', 'cost_minor', 'pct_bp', 'splh_minor', 'status', 'busy_hours']) if (d[k] !== undefined && d[k] !== null) row[k] = d[k];
      if (d.holiday) row.holiday = true;
    }
    return row;
  });
  const roles = {};
  for (const s of shifts) {
    const k = s.role || '(none)';
    const r = (roles[k] = roles[k] || { role: k, shifts: 0, open: 0, hours_min: 0 });
    r.shifts++;
    if (isOpen(s)) r.open++;
    r.hours_min += s.paid_min || 0;
  }
  const warned = shifts.filter((s) => Array.isArray(s.warnings) && s.warnings.length > 0);
  const res = Object.assign({}, out);
  delete res.shifts;
  res.strip = { week: strip.week, target: strip.target, forecast_days_with_data: strip.forecast_days_with_data, forecast_thin: strip.forecast_thin };
  res.totals = { shifts: shifts.length, open: shifts.filter(isOpen).length, hours_min: shifts.reduce((a, s) => a + (s.paid_min || 0), 0), warned_shifts: warned.length };
  res.by_day = byDay;
  res.by_role = Object.keys(roles)
    .sort()
    .map((k) => roles[k]);
  res.warnings = warned.slice(0, WARN_LINES).map((s) => shiftLine(s) + ': ' + s.warnings.join('; '));
  if (warned.length > WARN_LINES) res.warnings_more = warned.length - WARN_LINES + ' more warned shifts: --shifts true --day YYYY-MM-DD lists them with their warnings.';
  res.more = 'A summary. --shifts true answers the shifts with their ids; narrow them with --day YYYY-MM-DD or --staff <id or name>.';
  return res;
}

/** stock.items for your AI agent: one short row per item (on_hand at the outlet). */
function stockItems(ctx, p) {
  const s = L('lib_stock_items').listOp(ctx, p);
  if (!ctx.isAgent) return s;
  return Object.assign({}, s, {
    items: (s.items || []).map((it) => {
      const row = { id: it.id, name: it.name, count_unit: it.count_unit, cost_minor: it.cost_minor, on_hand: it.here, par: it.par };
      if (it.below) row.below = true;
      if (it.agent_made) row.agent_made = true;
      return row;
    }),
    more: 'Short rows: stock.item --item <id> answers one item in full (units, suppliers, allergens, storage).',
  });
}

function util2(h) {
  return (h < 10 ? '0' : '') + h + ':00';
}

/** labour.settings for your AI agent: the rules at this outlet, its pack and sources; not every country. */
function labourSettings(ctx, p) {
  const s = L('lib_team_labour').settingsOp(ctx, p);
  if (!ctx.isAgent) return s;
  const out = Object.assign({}, s);
  delete out.countries;
  delete out.codes;
  if (out.pack && typeof out.pack === 'object') {
    out.pack = Object.assign({}, out.pack);
    delete out.pack.rules;
  }
  return out;
}

/* --------------------------------------------------- summary modes (agent polish) */

/**
 * timesheets.period. For your AI agent by default: the counts, the totals, the
 * exceptions by code, what holds approval back and one row per person; --staff
 * (an id or a name) answers that person's sheet day by day, --detail true every
 * sheet day by day (the screen's answer). --staff narrows anyone's answer.
 */
function timesheetsPeriod(ctx, p) {
  const util = u();
  const detail = util.bool(p, 'detail', false);
  const onlyStaff = util.str(p, 'staff', '');
  const r = L('lib_team_sheets').periodOp(ctx, without(p, ['detail', 'staff']));
  let sheets = r.sheets || [];
  if (onlyStaff !== '') {
    const isStaff = staffMatcher(onlyStaff);
    sheets = sheets.filter((s) => isStaff(s.staff.id, [s.staff.name, s.staff.display_name]));
    if (sheets.length === 0) throw util.fail(404, 'No timesheet for ' + onlyStaff + ' in ' + r.from + ' to ' + r.to + '; without --staff the summary lists everyone with their staff ids.', 'not_found', { param: 'staff' });
  }
  if (!ctx.isAgent) return onlyStaff === '' ? r : Object.assign({}, r, { sheets: sheets });
  if (detail || onlyStaff !== '') {
    const out = Object.assign({}, r, { sheets: sheets });
    delete out.can;
    return out;
  }
  const byCode = {};
  const blockers = [];
  const totals = { paid_min: 0, scheduled_min: 0, regular_min: 0, ot_min: 0, holiday_min: 0, break_min: 0, tips_minor: 0 };
  let cost = null;
  const people = sheets.map((s) => {
    const t = s.totals || {};
    const ot = (t.ot || []).reduce((a, o) => a + (o.minutes || 0), 0);
    const codes = {};
    for (const x of s.exceptions || []) {
      codes[x.code] = (codes[x.code] || 0) + 1;
      if (s.status === 'open') byCode[x.code] = (byCode[x.code] || 0) + 1;
      if (s.status === 'open' && x.code === 'missed_out') blockers.push(s.staff.display_name + ' ' + x.day + ': ' + x.text);
    }
    for (const d of s.days || []) if (d.open) blockers.push(s.staff.display_name + ' ' + d.day + ': still on the clock');
    totals.paid_min += t.paid_min || 0;
    totals.scheduled_min += t.scheduled_min || 0;
    totals.regular_min += t.regular_min || 0;
    totals.ot_min += ot;
    totals.holiday_min += (t.holiday_min || 0) + (t.holiday_ot_min || 0);
    totals.break_min += t.break_min || 0;
    totals.tips_minor += t.tips_minor || 0;
    if (typeof t.cost_minor === 'number') cost = (cost || 0) + t.cost_minor;
    const row = { staff: s.staff.id, name: s.staff.display_name || s.staff.name, role: s.staff.role ? s.staff.role.code : '', status: s.status, paid_min: t.paid_min || 0, scheduled_min: t.scheduled_min || 0 };
    if (ot > 0) row.ot_min = ot;
    if ((t.holiday_min || 0) + (t.holiday_ot_min || 0) > 0) row.holiday_min = (t.holiday_min || 0) + (t.holiday_ot_min || 0);
    if (t.tips_minor) row.tips_minor = t.tips_minor;
    if (typeof t.cost_minor === 'number') row.cost_minor = t.cost_minor;
    if (Object.keys(codes).length > 0) row.exceptions = codes;
    return row;
  });
  if (cost !== null) totals.cost_minor = cost;
  return {
    outlet: r.outlet,
    currency: r.currency,
    from: r.from,
    to: r.to,
    today: r.today,
    rules: r.rules,
    counts: r.counts,
    totals: totals,
    exceptions_by_code: byCode,
    approval_blockers: blockers.slice(0, 30),
    people: people,
    more: 'A summary (exceptions of open sheets by code). --staff <id or name> answers one sheet day by day with each exception; --detail true every sheet day by day.',
  };
}

/** exceptions.list for your AI agent: each row without its empty fields (no approver, note or ask is said by leaving it out). */
function exceptionsList(ctx, p) {
  const r = L('lib_days').exceptionsListOp(ctx, p);
  if (!ctx.isAgent || r === null || typeof r !== 'object' || !Array.isArray(r.exceptions)) return r;
  return Object.assign({}, r, {
    exceptions: r.exceptions.map((x) => {
      const row = {};
      for (const k of Object.keys(x)) {
        const v = x[k];
        if (k === 'outlet' || v === '' || v === null || v === false) continue;
        row[k] = v;
      }
      return row;
    }),
  });
}

/** One short row of the variance report. */
function varianceRow(it) {
  const row = { item: it.item, name: it.name, category: it.category, unit: it.unit, var_qty: it.var_qty, var_minor: it.var_minor, var_after_cap_minor: it.var_after_cap_minor, theo_minor: it.theo_minor };
  if (it.var_pct_bp !== null && it.var_pct_bp !== undefined) row.var_pct_bp = it.var_pct_bp;
  if (it.waste_minor) row.waste_minor = it.waste_minor;
  return row;
}

/**
 * variance.report. For your AI agent by default: the totals, the categories and the
 * top --limit (default 10) items by absolute variance, with what the rest add up to;
 * --all true answers every item (the screen's answer).
 */
function varianceReport(ctx, p) {
  const util = u();
  const all = util.bool(p, 'all', false);
  const limit = util.int(p, 'limit', 10, 1, 500);
  const r = L('lib_stock_reports').varianceOp(ctx, without(p, ['all', 'limit']));
  if (!ctx.isAgent || all || r.ready !== true) return r;
  const items = (r.items || []).slice().sort((a, b) => Math.abs(b.var_minor) - Math.abs(a.var_minor) || (a.name < b.name ? -1 : 1));
  const top = items.slice(0, limit);
  const rest = items.slice(limit);
  return {
    outlet: r.outlet,
    currency: r.currency,
    from_count: r.from_count,
    to_count: r.to_count,
    counts: (r.counts || []).slice(0, 4),
    show: r.show,
    ready: true,
    totals: r.totals,
    categories: (r.categories || []).map((c) => ({ category: c.category, items: c.items, var_minor: c.var_minor, var_after_cap_minor: c.var_after_cap_minor, theo_bp: c.theo_bp, actual_bp: c.actual_bp })),
    items_total: items.length,
    top: top.map(varianceRow),
    rest: { items: rest.length, var_minor: rest.reduce((a, x) => a + x.var_minor, 0), var_after_cap_minor: rest.reduce((a, x) => a + x.var_after_cap_minor, 0) },
    more: 'The top ' + top.length + ' of ' + items.length + ' items by absolute variance (var_minor: a loss above zero). --limit N for more, --all true for every item with opening, closing, received and waste.',
  };
}

/** A check line in one short row: qty, name, the choices, the state and the price. */
function checkLine(l) {
  const mods = (l.mods || [])
    .map((m) => (m.qty && m.qty > 1 ? m.qty + ' x ' : '') + m.name)
    .filter((x) => x)
    .join(', ');
  const t = l.totals || {};
  const row = { id: l.id, qty: l.qty, name: l.name };
  if (mods !== '') row.mods = mods;
  row.state = l.state;
  row.price_minor = typeof t.gross === 'number' ? t.gross : (l.unit_minor || 0) * (l.qty || 1);
  if (typeof t.net === 'number' && t.net !== row.price_minor) row.net_minor = t.net;
  if (l.seat) row.seat = l.seat;
  if (l.course) row.course = l.course;
  if (l.note) row.note = l.note;
  if (l.hold) row.hold = true;
  if (l.comp) row.comp = l.comp_reason || true;
  if (l.void_reason) row.void = l.void_reason;
  if (l.allergy) row.allergy = l.allergy;
  return row;
}

/** checks.get. For your AI agent: the check with one short row per line; --full true answers it whole. */
function checksGet(ctx, p) {
  const util = u();
  const full = util.bool(p, 'full', false);
  const c = L('lib_checks_ops').getOp(ctx, without(p, ['full']));
  if (!ctx.isAgent || full || c === null || typeof c !== 'object' || !Array.isArray(c.lines)) return c;
  const out = Object.assign({}, c, { lines: c.lines.map(checkLine) });
  if (out.totals && typeof out.totals === 'object') {
    out.totals = Object.assign({}, out.totals);
    delete out.totals.lines;
  }
  for (const k of Object.keys(out)) {
    const v = out[k];
    if (v === '' || v === null || (Array.isArray(v) && v.length === 0) || (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0)) delete out[k];
  }
  out.more = 'Short rows: --full true answers every line in full (taxes, times, stations).';
  return out;
}

/**
 * floor.live. For your AI agent: the room in words, not its drawing: counts,
 * areas, and one row per table or seat that is not plain free (state, guests,
 * server, minutes seated, total, courses sent, dishes ready, the check id),
 * the free ones as labels per area. --full true answers the drawing too
 * (positions, sizes, walls and labels), as the screens read it.
 */
function floorLive(ctx, p) {
  const util = u();
  const full = util.bool(p, 'full', false);
  const f = L('lib_floor').liveOp(ctx, without(p, ['full']));
  if (!ctx.isAgent || full || f === null || typeof f !== 'object' || !Array.isArray(f.items)) return f;
  const now = Date.now();
  const staffName = (id) => (id && f.staff && f.staff[id] ? f.staff[id].display_name || f.staff[id].name : '');
  const areaName = {};
  for (const a of f.areas || []) areaName[a.id] = a.name;
  const tables = [];
  const free = {};
  for (const l of f.items) {
    if (l.kind !== 'table' && l.kind !== 'bar_seat') continue;
    const state = l.state || 'free';
    const area = areaName[l.area] || '';
    if (state === 'free' && !l.check) {
      (free[area] = free[area] || []).push(l.label + ' (' + l.seats + ')');
      continue;
    }
    const row = { table: l.label, id: l.id, area: area, state: state, seats: l.seats };
    const c = l.check || null;
    if (c !== null) {
      row.check = c.id;
      row.number = c.number;
      row.guests = l.covers || c.covers;
      const opened = Date.parse(String(c.opened_at || '').replace(' ', 'T'));
      if (!Number.isNaN(opened)) row.seated_min = Math.max(0, Math.round((now - opened) / 60000));
      row.server = staffName(c.staff);
      row.total_minor = c.total_minor;
      if (c.courses_total > 0) row.courses_sent = c.courses_fired + ' of ' + c.courses_total;
      if (c.ready > 0) row.ready_to_serve = c.ready;
      if (c.agent_draft) row.your_draft = true;
    } else {
      if (l.owner) row.section_server = staffName(l.owner);
      if (l.status_note) row.note = l.status_note;
    }
    tables.push(row);
  }
  return {
    outlet: f.outlet,
    now: f.now,
    counts: f.counts,
    areas: (f.areas || []).map((a) => ({ id: a.id, name: a.name, tables: a.tables, seats: a.seats })),
    tables: tables,
    free: free,
    more: 'Tables in words: --area narrows to one area; tables.get --table <label> for one; --full true answers the drawing (positions, sizes, walls).',
  };
}

/** One line for a change of a proposal: "Change Beef Rendang: price MYR 29.90 to MYR 31.40". */
function changeLine(c) {
  const f = (c.fields || []).map((x) => x.name + (x.before !== '' ? ' ' + x.before + ' to ' : ' ') + x.after).join(', ');
  return c.label + (f !== '' ? ': ' + f : '') + (c.state && c.state !== 'pending' ? ' (' + c.state + ')' : '');
}

/** proposals.list. For your AI agent: one row per proposal; proposals.get --proposal <id> answers one in full. */
function proposalsList(ctx, p) {
  const util = u();
  const r = L('lib_proposals').list(ctx, p);
  if (!ctx.isAgent) return r;
  return Object.assign({}, r, {
    proposals: (r.proposals || []).map((x) => {
      const row = { id: x.id, kind: x.kind, status: x.status, created: x.created, title: x.title, changes: util.clip((x.changes || []).map(changeLine).join('; '), 300) };
      if (x.stale) row.stale = true;
      if (x.outlet) row.outlet = x.outlet;
      if (x.decided_at) row.decided_at = x.decided_at;
      return row;
    }),
    more: 'One row per proposal: proposals.get --proposal <id> answers one with its params, notes and why.',
  });
}

/** agent.triggers. For your AI agent: each job once (with its first op) and each automatic switch once, naming its job. */
function agentTriggers(ctx, p) {
  const r = L('lib_agent').triggersOp(ctx, p);
  if (!ctx.isAgent) return r;
  return {
    jobs: (r.jobs || []).map((j) => {
      const row = { job: j.job, title: j.title, param: j.param, record: j.record, cooldown_seconds: j.cooldown_seconds };
      if (j.first) row.first = j.first.op + ' --' + j.first.param;
      return row;
    }),
    automatic: (r.automatic || []).map((a) => ({ key: a.key, job: a.job, label: a.label, on: a.on })),
    open_hours: r.open_hours,
  };
}

module.exports = { floorLive: floorLive, stockItems: stockItems, menuGrid: menuGrid, menuState: menuState, bookingsAvailability: bookingsAvailability, scheduleWeek: scheduleWeek, labourSettings: labourSettings, timesheetsPeriod: timesheetsPeriod, varianceReport: varianceReport, checksGet: checksGet, exceptionsList: exceptionsList, proposalsList: proposalsList, agentTriggers: agentTriggers, fieldsOf: fieldsOf };
