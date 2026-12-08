/// <reference path="../pb_data/types.d.ts" />
/**
 * The 86 board (cat_menu_86.js): one tap marks an item (or a modifier
 * option) unavailable at an outlet, with its return: at the end of the
 * trading day (the default: the outlet's cutoff, or earlier when the day is
 * closed), in 1 hour, in 4 hours, at a time (HH:MM today, or tomorrow when
 * that time has passed) or until a person puts it back.
 *
 * Plain code, never your AI agent: the register, the kitchen and every
 * channel read the board at once (menu.grid, lineSnapshot); the minute job
 * (cron_menu.js) puts items back at their time; closing the trading day
 * puts back the end-of-day ones. Events: item.86 { item, option, outlet,
 * until, reason } and item.back { item, option, outlet, how }.
 *
 * Cooks, servers and bartenders 86 from their device; your AI agent
 * proposes an 86 or a return (automatic within the guards only when it
 * names a return time).
 */

const BACK = ['end_of_day', 'in_1h', 'in_4h', 'at', 'manual'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function M() {
  return L('lib_menu');
}

function byKind(ctx) {
  if (ctx.isAgent) return 'agent';
  if (ctx.actor === 'staff' || ctx.actor === 'device' || ctx.actor === 'member') return ctx.actor;
  return 'system';
}

/** The instant (ISO) an 86 ends, or '' for until a person puts it back. */
function untilOf(app, outletId, back, at) {
  const util = u();
  const now = Date.now();
  if (back === 'manual') return '';
  if (back === 'in_1h') return new Date(now + 3600000).toISOString();
  if (back === 'in_4h') return new Date(now + 4 * 3600000).toISOString();
  const lt = L('lib_outlets').localTime(app, outletId);
  if (back === 'end_of_day') return new Date(util.utcOf(lt.zone, util.dayAdd(lt.trading_day, 1), lt.cutoff)).toISOString();
  const a = String(at || '').trim();
  if (a === '') throw util.fail(400, 'at is required with --back at: a time today (HH:MM) or a timestamp.', 'missing_param', { param: 'at' });
  if (util.isTime(a)) {
    let ms = util.utcOf(lt.zone, lt.day, a);
    if (ms <= now) ms = util.utcOf(lt.zone, util.dayAdd(lt.day, 1), a);
    return new Date(ms).toISOString();
  }
  const ms = Date.parse(a.replace(' ', 'T'));
  if (Number.isNaN(ms)) throw util.fail(400, 'at is HH:MM or a timestamp, e.g. 17:30 or 2026-11-20T09:00:00Z.', 'invalid_param', { param: 'at' });
  if (ms <= now) throw util.fail(400, 'at is in the past.', 'invalid_param', { param: 'at' });
  if (ms > now + 30 * 86400000) throw util.fail(400, 'at is at most 30 days ahead; use --back manual for longer.', 'invalid_param', { param: 'at' });
  return new Date(ms).toISOString();
}

/** What an 86 names: { item, option, label } from item or option params. */
function target(ctx, p) {
  const util = u();
  const itemRef = util.str(p, 'item', '');
  const optRef = util.str(p, 'option', '');
  if ((itemRef === '') === (optRef === '')) throw util.fail(400, 'Give --item {id} or --option {id} (one of them).', 'missing_param', { param: 'item' });
  if (itemRef !== '') {
    const it = L('lib_menu_items').itemRef(ctx, itemRef);
    return { item: it.id, option: '', label: it.name };
  }
  const o = util.one(ctx.app, 'SELECT m.id AS id, m.name AS name, g.name AS grp FROM modifier_options m LEFT JOIN modifier_groups g ON g.id = m.[[group]] WHERE m.id = {:id}', { id: '', name: '', grp: '' }, { id: optRef });
  if (o === null) throw util.fail(404, 'No modifier option ' + optRef + '. Run modifiers.list.', 'not_found', { param: 'option' });
  return { item: '', option: o.id, label: o.name + (o.grp ? ' (' + o.grp + ')' : '') };
}

/** The 86 in force for an item or option at an outlet (raw SQL: empty relations and dates compare as ''). */
function activeRow(app, outletId, t) {
  const r = u().one(app, "SELECT id FROM eighty_six WHERE outlet = {:o} AND item = {:i} AND [[option]] = {:op} AND (ended_at = '' OR ended_at IS NULL) ORDER BY created DESC LIMIT 1", { id: '' }, { o: outletId, i: t.item, op: t.option });
  return r !== null ? app.findRecordById('eighty_six', r.id) : null;
}

function idsWhere(app, sql, bind) {
  return u()
    .rows(app, 'SELECT id FROM eighty_six WHERE ' + sql, { id: '' }, bind)
    .map((r) => app.findRecordById('eighty_six', r.id));
}

function rowView(app, r, names) {
  const n = names || {};
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    item: r.getString('item'),
    option: r.getString('option'),
    name: n[r.getString('item') || r.getString('option')] || '',
    until: r.getString('until'),
    back_kind: r.getString('back_kind'),
    reason: r.getString('reason'),
    by_kind: r.getString('by_kind'),
    by_name: r.getString('by_name'),
    since: r.getString('created'),
    ended_at: r.getString('ended_at'),
    ended_kind: r.getString('ended_kind'),
    ended_by: r.getString('ended_by'),
  };
}

function nameMap(app) {
  const out = {};
  for (const r of u().rows(app, "SELECT id, name FROM menu_items WHERE status != 'archived'", { id: '', name: '' })) out[r.id] = r.name;
  for (const r of u().rows(app, 'SELECT m.id AS id, m.name AS name, g.name AS grp FROM modifier_options m LEFT JOIN modifier_groups g ON g.id = m.[[group]]', { id: '', name: '', grp: '' })) out[r.id] = r.name + (r.grp ? ' (' + r.grp + ')' : '');
  return out;
}

/* --------------------------------------------------------------- ops */

/** eighty-six.list: what is 86 at the outlet now, what came back today, and (with_items) what can be 86'd. */
function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const names = nameMap(app);
  const now = M().pbDate(new Date().toISOString());
  const active = idsWhere(app, "outlet = {:o} AND (ended_at = '' OR ended_at IS NULL) AND (until = '' OR until IS NULL OR until > {:now}) ORDER BY created LIMIT 500", { o: o.id, now: now }).map((r) => rowView(app, r, names));
  const lt = L('lib_outlets').localTime(app, o.id);
  const since = new Date(util.utcOf(lt.zone, lt.trading_day, lt.cutoff)).toISOString();
  const back = idsWhere(app, "outlet = {:o} AND ended_at != '' AND ended_at >= {:since} ORDER BY ended_at DESC LIMIT 50", { o: o.id, since: M().pbDate(since) }).map((r) => rowView(app, r, names));
  const out = { outlet: o.id, active: active, back_today: back, now: new Date().toISOString(), trading_day: lt.trading_day };
  if (util.bool(p, 'with_items', false)) {
    const cats = {};
    for (const c of M().categoriesAll(app)) cats[c.id] = c;
    out.items = M()
      .itemsWhere(app, "status = 'live'", {})
      .filter((it) => M().soldAt(it, o.id) && cats[it.category] && cats[it.category].active)
      .map((it) => ({ id: it.id, name: it.name, category: it.category, category_name: cats[it.category].name, category_sort: cats[it.category].sort, sort: it.sort }));
    const g = M().groupsAll(app);
    const gn = {};
    for (const x of g.groups) gn[x.id] = x.name;
    out.options = g.options.map((x) => ({ id: x.id, name: x.name, group: x.group, group_name: gn[x.group] || '' }));
  }
  return out;
}

function setOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const t = target(ctx, p);
  const back = util.oneOf(p, 'back', BACK, 'end_of_day');
  const until = untilOf(app, o.id, back, util.str(p, 'at', ''));
  const reason = util.squash(util.text(p, 'reason', 200, ''));
  let row = activeRow(app, o.id, t);
  const undo = { collection: 'eighty_six', six: { id: '', created: row === null, before: null } };
  if (row !== null) undo.six.before = { until: row.getString('until'), back_kind: row.getString('back_kind'), reason: row.getString('reason') };
  else {
    row = util.newRecord(app, 'eighty_six');
    row.set('outlet', o.id);
    row.set('item', t.item);
    row.set('option', t.option);
    row.set('by_kind', byKind(ctx));
    row.set('by_id', ctx.isAgent ? '' : ctx.staffId || ctx.memberId || ctx.deviceId || '');
    row.set('by_name', util.clip(ctx.isAgent ? 'Your AI agent' : ctx.name || '', 160));
  }
  row.set('until', until);
  row.set('back_kind', back);
  row.set('reason', reason);
  app.save(row);
  undo.six.id = row.id;
  L('lib_audit').note(ctx, { collection: 'eighty_six', record: row.id, summary: 'Sold out: ' + t.label + (until !== '' ? ' until ' + until : ' until put back') + (reason !== '' ? ' (' + reason + ')' : ''), outlet: o.id });
  if (!ctx.dryRun) L('lib_events').emit(ctx, 'item.86', { item: t.item, option: t.option, outlet: o.id, until: until, reason: reason });
  return { id: row.id, item: t.item, option: t.option, name: t.label, until: until, back_kind: back, undo: undo };
}

function clearOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const t = target(ctx, p);
  const row = activeRow(app, o.id, t);
  if (row === null) throw util.fail(409, t.label + ' is not 86 at this outlet.', 'not_eighty_six');
  end(app, row, 'person', ctx.isAgent ? 'Your AI agent' : ctx.name || '');
  L('lib_audit').note(ctx, { collection: 'eighty_six', record: row.id, summary: t.label + ' is back', outlet: o.id });
  if (!ctx.dryRun) L('lib_events').emit(ctx, 'item.back', { item: t.item, option: t.option, outlet: o.id, how: 'person' });
  return { id: row.id, item: t.item, option: t.option, name: t.label, undo: { collection: 'eighty_six', back: { id: row.id } } };
}

function end(app, row, how, by) {
  const util = u();
  row.set('ended_at', util.nowIso());
  row.set('ended_kind', how);
  row.set('ended_by', util.clip(by || '', 160));
  app.save(row);
}

/* ------------------------------------------------------------ plain code */

/** Cron (every minute): put back what reached its time. Returns how many. */
function returnDue(app) {
  const util = u();
  const now = M().pbDate(new Date().toISOString());
  const due = idsWhere(app, "(ended_at = '' OR ended_at IS NULL) AND until != '' AND until <= {:now} ORDER BY until LIMIT 200", { now: now });
  if (due.length === 0) return 0;
  const sys = L('lib_auth').systemCtx(app);
  for (const r of due) {
    end(app, r, 'time', 'Restaurant OS');
    L('lib_audit').write(sys, { op: 'eighty-six.return', collection: 'eighty_six', record: r.id, summary: 'Back on sale at its time', outlet: r.getString('outlet') });
    L('lib_events').emit(sys, 'item.back', { item: r.getString('item'), option: r.getString('option'), outlet: r.getString('outlet'), how: 'time' });
  }
  return due.length;
}

/** day.closed { outlet, day }: the end-of-day 86s of that outlet come back now. */
function onDayClosed(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const outletId = payload && payload.outlet;
  if (!outletId) return null;
  const rows = idsWhere(app, "outlet = {:o} AND (ended_at = '' OR ended_at IS NULL) AND back_kind = 'end_of_day' LIMIT 500", { o: outletId });
  for (const r of rows) {
    end(app, r, 'day_close', 'Restaurant OS');
    L('lib_events').emit(ctx, 'item.back', { item: r.getString('item'), option: r.getString('option'), outlet: outletId, how: 'day_close' });
  }
  return { back: rows.length };
}

/* ------------------------------------------------- proposals and undo */

/** "until 2026-11-20 04:00 local time (the end of trading day 2026-11-19)": local, and the trading day when the calendar day differs. */
function whenWords(app, outletId, until) {
  if (until === '') return 'until put back';
  const lt = L('lib_outlets').localTime(app, outletId, until);
  const words = 'until ' + lt.day + ' ' + lt.time + ' local time';
  if (lt.time === lt.cutoff) return words + ' (the end of trading day ' + u().dayAdd(lt.day, -1) + ')';
  return lt.trading_day !== lt.day ? words + ' (trading day ' + lt.trading_day + ')' : words;
}

function previewSet(ctx, p) {
  const util = u();
  const o = L('lib_outlets').outletOf(ctx, p);
  const t = target(ctx, p);
  const back = util.oneOf(p, 'back', BACK, 'end_of_day');
  const until = untilOf(ctx.app, o.id, back, util.str(p, 'at', ''));
  const cur = activeRow(ctx.app, o.id, t);
  return {
    label: 'Mark ' + t.label + ' sold out',
    target: t.item !== '' ? 'menu_items:' + t.item : 'modifier_options:' + t.option,
    fields: [{ name: t.label, before: cur !== null ? 'sold out ' + whenWords(ctx.app, o.id, cur.getString('until')) : 'on sale', after: 'sold out ' + whenWords(ctx.app, o.id, until) }],
    notes: util.str(p, 'reason', '') !== '' ? ['Reason: ' + util.str(p, 'reason', '')] : [],
    risk: 'low',
  };
}

function previewClear(ctx, p) {
  const o = L('lib_outlets').outletOf(ctx, p);
  const t = target(ctx, p);
  const cur = activeRow(ctx.app, o.id, t);
  return { label: 'Put ' + t.label + ' back on sale', target: t.item !== '' ? 'menu_items:' + t.item : 'modifier_options:' + t.option, fields: [{ name: t.label, before: cur !== null ? 'sold out ' + whenWords(ctx.app, o.id, cur.getString('until')) : 'on sale', after: 'on sale' }], notes: [], risk: 'low' };
}

/** Automatic 86 only with a return time. */
function guardSet(ctx, p) {
  const back = u().oneOf(p, 'back', BACK, 'end_of_day');
  return back === 'manual' ? { ok: false, reasons: ['An 86 without a return time needs a person.'] } : { ok: true, reasons: [] };
}

/** Undo an 86 (end it, or put back the earlier one it replaced) or a return (86 again while its time has not passed). */
function undo(ctx, args) {
  const util = u();
  const app = ctx.app;
  const r = args.result && args.result.undo ? args.result.undo : null;
  if (r === null) throw util.fail(409, 'Nothing recorded to put back.', 'conflict');
  if (r.six) {
    const row = util.byId(app, 'eighty_six', r.six.id);
    if (row === null || row.getString('ended_at') !== '') return { undone: false };
    if (r.six.created) {
      end(app, row, 'person', ctx.name || '');
      L('lib_events').emit(ctx, 'item.back', { item: row.getString('item'), option: row.getString('option'), outlet: row.getString('outlet'), how: 'person' });
    } else {
      row.set('until', r.six.before.until);
      row.set('back_kind', r.six.before.back_kind);
      row.set('reason', r.six.before.reason);
      app.save(row);
    }
    return { undone: true };
  }
  if (r.back) {
    const row = util.byId(app, 'eighty_six', r.back.id);
    if (row === null) return { undone: false };
    const until = row.getString('until');
    if (until !== '' && Date.parse(until.replace(' ', 'T')) <= Date.now()) throw util.fail(409, 'Its return time has passed; 86 it again if needed.', 'conflict');
    const t = { item: row.getString('item'), option: row.getString('option') };
    if (activeRow(app, row.getString('outlet'), t) !== null) return { undone: false };
    row.set('ended_at', '');
    row.set('ended_kind', '');
    row.set('ended_by', '');
    app.save(row);
    L('lib_events').emit(ctx, 'item.86', { item: t.item, option: t.option, outlet: row.getString('outlet'), until: until, reason: row.getString('reason') });
    return { undone: true };
  }
  throw util.fail(409, 'Nothing recorded to put back.', 'conflict');
}

module.exports = { BACK: BACK, untilOf: untilOf, listOp: listOp, setOp: setOp, clearOp: clearOp, returnDue: returnDue, onDayClosed: onDayClosed, previewSet: previewSet, previewClear: previewClear, guardSet: guardSet, undo: undo };
