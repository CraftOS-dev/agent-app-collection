/// <reference path="../pb_data/types.d.ts" />
/**
 * Checklists and their daily runs (opening, closing, cleaning, custom).
 *
 * A checklist is a template: a schedule ({ days: [0..6] (empty = every
 * day), due: 'HH:MM' }) and items, each { id, text, kind, required } with
 * kind check (yes, no or not needed), temp (a reading, against a temperature
 * point or its own min and max; a point's reading is also logged on the
 * point), number (min and max optional), photo or note. Your AI agent drafts
 * checklists; a person with safety full access makes them live.
 *
 * A run is one checklist on one trading day: it copies the items as they
 * were, keeps an answer per item (who, when, the value, the corrective
 * action when a value is out of range or a check says no), and is signed by
 * the person who finishes it. Signing locks it: from then on only
 * annotations are added. A run nobody finished by the end of its trading
 * day is marked missed by plain code (lib_safety_cron), never asked of the
 * agent; a manager annotates why.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function S() {
  return L('lib_safety');
}

const ITEM_KINDS = ['check', 'temp', 'number', 'photo', 'note'];
const CL_KINDS = ['opening', 'closing', 'cleaning', 'custom'];
const CHECK_ACTIONS = { fixed: 'Put right on the spot', reported: 'Reported to the manager', other: '' };
const MAX_ITEMS = 60;

/* ------------------------------------------------------------ helpers */

function newId() {
  return u().token(6).toLowerCase().replace(/[^a-z0-9]/g, 'x').slice(0, 8);
}

function scheduleOf(rec) {
  const s = u().jsonOf(rec, 'schedule', {}) || {};
  return { days: Array.isArray(s.days) ? s.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [], due: u().isTime(s.due) ? s.due : '' };
}

function itemsOf(rec, field) {
  const v = u().jsonOf(rec, field || 'items', []) || [];
  return Array.isArray(v) ? v : [];
}

/** The first trading day a checklist going live now is due: today while its due time is ahead, else tomorrow. */
function firstDay(app, outletId, due) {
  const clk = S().clock(app, outletId);
  return clk.ms < S().dueAt(clk, clk.day, due) ? clk.day : u().dayAdd(clk.day, 1);
}

/** Is a live checklist due on a trading day? */
function scheduled(rec, day) {
  if (rec.getString('status') !== 'active') return false;
  const from = rec.getString('active_from');
  if (from !== '' && day < from) return false;
  const s = scheduleOf(rec);
  return s.days.length === 0 || s.days.indexOf(u().weekday(day)) >= 0;
}

function checklistRef(ctx, id) {
  const util = u();
  const rec = util.byId(ctx.app, 'checklists', String(id || ''));
  if (rec === null) throw util.fail(404, 'No such checklist. See checklists.list.', 'not_found', { param: 'checklist' });
  S().seeOutlet(ctx, rec.getString('outlet'));
  return rec;
}

function runRef(ctx, id) {
  const util = u();
  const rec = util.byId(ctx.app, 'checklist_runs', String(id || ''));
  if (rec === null) throw util.fail(404, 'No such checklist run. See runs.list.', 'not_found', { param: 'run' });
  S().seeOutlet(ctx, rec.getString('outlet'));
  return rec;
}

/** Items from a param: validated, ids kept or given, temperature points checked at the outlet. */
function readItems(app, outletId, raw) {
  const util = u();
  if (!Array.isArray(raw)) throw util.fail(400, 'items must be a JSON list of {"text":"...","kind":"check"}.', 'invalid_param', { param: 'items' });
  if (raw.length > MAX_ITEMS) throw util.fail(400, 'A checklist has at most ' + MAX_ITEMS + ' items.', 'invalid_param', { param: 'items' });
  const seen = {};
  return raw.map((x, i) => {
    const where = 'items[' + i + ']';
    if (x === null || typeof x !== 'object') throw util.fail(400, where + ' must be an object', 'invalid_param', { param: 'items' });
    util.keysOnly(x, ['id', 'text', 'kind', 'required', 'min', 'max', 'unit', 'point'], where);
    const text = util.squash(String(x.text || ''));
    if (text === '' || text.length > 200) throw util.fail(400, where + '.text is required (at most 200 characters).', 'invalid_param', { param: 'items' });
    const kind = String(x.kind || 'check');
    if (ITEM_KINDS.indexOf(kind) < 0) throw util.fail(400, where + '.kind is one of ' + ITEM_KINDS.join(', '), 'invalid_param', { param: 'items' });
    let id = typeof x.id === 'string' && /^[a-z0-9]{3,12}$/.test(x.id) && !seen[x.id] ? x.id : newId();
    while (seen[id]) id = newId();
    seen[id] = true;
    const item = { id: id, text: text, kind: kind, required: x.required === undefined ? kind !== 'note' && kind !== 'photo' : x.required === true };
    const numOr = (v, name) => {
      if (v === undefined || v === null || v === '') return null;
      const n = Number(v);
      if (!Number.isFinite(n)) throw util.fail(400, where + '.' + name + ' must be a number', 'invalid_param', { param: 'items' });
      return n;
    };
    if (kind === 'temp' || kind === 'number') {
      item.min = numOr(x.min, 'min');
      item.max = numOr(x.max, 'max');
      if (item.min !== null && item.max !== null && item.min > item.max) throw util.fail(400, where + ': min is above max.', 'invalid_param', { param: 'items' });
      item.unit = util.clip(util.squash(String(x.unit || '')), 12);
    }
    if (kind === 'temp') {
      const pid = String(x.point || '');
      if (pid !== '') {
        const pt = util.byId(app, 'temp_points', pid);
        if (pt === null || pt.getString('outlet') !== outletId) throw util.fail(400, where + '.point is not a temperature point of this outlet (temps.points).', 'invalid_param', { param: 'items' });
        item.point = pt.id;
        item.min = null;
        item.max = null;
        item.unit = pt.getString('unit');
      } else {
        item.point = '';
        if (item.unit !== 'c' && item.unit !== 'f') item.unit = S().settingsOf(app, outletId).unit;
        if (item.min === null && item.max === null) throw util.fail(400, where + ': a reading needs a point, or a min or a max.', 'invalid_param', { param: 'items' });
      }
    }
    return item;
  });
}

function view(app, rec, opts) {
  const util = u();
  const s = scheduleOf(rec);
  const out = {
    id: rec.id,
    outlet: rec.getString('outlet'),
    name: rec.getString('name'),
    kind: rec.getString('kind'),
    days: s.days,
    due: s.due,
    items: itemsOf(rec),
    status: rec.getString('status'),
    active_from: rec.getString('active_from'),
    agent_made: rec.getBool('agent_made'),
    made_by: rec.getString('made_by'),
    note: rec.getString('note'),
    sort: rec.getInt('sort'),
    updated: rec.getString('updated'),
  };
  if (opts && opts.history) {
    out.runs = util
      .rows(app, 'SELECT id, day, status, signed, late, staff, done_at FROM checklist_runs WHERE checklist = {:c} ORDER BY day DESC LIMIT 14', { id: '', day: '', status: '', signed: false, late: false, staff: '', done_at: '' }, { c: rec.id })
      .map((r) => r);
  }
  return out;
}

/* --------------------------------------------------------- templates */

function listOp(ctx, p) {
  const util = u();
  const o = S().outletOf(ctx, p);
  const status = util.oneOf(p, 'status', ['draft', 'active', 'archived', 'current', 'all'], 'current');
  const where = status === 'all' ? '' : status === 'current' ? " && status != 'archived'" : ' && status = {:s}';
  const rows = util.findMany(ctx.app, 'checklists', 'outlet = {:o}' + where, 'sort,name', 500, { o: o.id, s: status });
  const counts = {};
  for (const r of util.rows(ctx.app, "SELECT checklist, COUNT(*) AS n, SUM(CASE WHEN status = 'missed' THEN 1 ELSE 0 END) AS missed FROM checklist_runs WHERE outlet = {:o} AND day >= {:d} GROUP BY checklist", { checklist: '', n: 0, missed: 0 }, { o: o.id, d: util.dayAdd(S().clock(ctx.app, o.id).day, -30) })) counts[r.checklist] = r;
  return {
    outlet: o.id,
    checklists: rows.map((r) => Object.assign(view(ctx.app, r), { items_count: itemsOf(r).length, runs_30: counts[r.id] ? counts[r.id].n : 0, missed_30: counts[r.id] ? counts[r.id].missed : 0 })),
  };
}

function getOp(ctx, p) {
  const rec = checklistRef(ctx, u().req(p, 'checklist'));
  return view(ctx.app, rec, { history: true });
}

/** checklists.save: a new checklist, or a change to one. Your AI agent saves drafts only. */
function saveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const id = util.str(p, 'checklist', '');
  const rec = id !== '' ? checklistRef(ctx, id) : null;
  if (rec !== null && rec.getString('status') === 'archived') throw util.fail(409, 'This checklist is archived; make a new one.', 'archived');
  if (rec !== null && ctx.isAgent && rec.getString('status') !== 'draft') throw util.fail(409, rec.getString('name') + ' is live: a person changes it. Draft a new checklist instead (checklists.save without --checklist).', 'live_checklist', { checklist: rec.id });
  const o = rec !== null ? util.byId(app, 'outlets', rec.getString('outlet')) : S().outletOf(ctx, p);
  const before = rec !== null ? view(app, rec) : null;
  const r = rec !== null ? rec : util.newRecord(app, 'checklists');
  if (rec === null) {
    r.set('outlet', o.id);
    r.set('agent_made', ctx.isAgent);
    r.set('made_by', S().who(ctx).name);
    r.set('sort', util.count(app, 'SELECT COUNT(*) AS n FROM checklists WHERE outlet = {:o}', { o: o.id }) + 1);
  }
  const name = util.text(p, 'name', 120, undefined);
  if (name !== undefined) r.set('name', util.squash(name));
  if (rec === null && r.getString('name') === '') throw util.fail(400, 'name is required, e.g. --name "Opening checks"', 'missing_param', { param: 'name' });
  const kind = util.oneOf(p, 'kind', CL_KINDS, '');
  if (kind !== '') r.set('kind', kind);
  else if (rec === null) r.set('kind', 'custom');
  const sch = rec !== null ? scheduleOf(rec) : { days: [], due: '' };
  const due = util.str(p, 'due', undefined);
  if (due !== undefined) {
    if (due !== '' && !util.isTime(due)) throw util.fail(400, 'due is a time of day HH:MM, e.g. 11:00', 'invalid_param', { param: 'due' });
    sch.due = due;
  }
  const days = util.list(p, 'days');
  if (days !== undefined) {
    const d = days.map((x) => Number(x));
    if (d.some((x) => !Number.isInteger(x) || x < 0 || x > 6)) throw util.fail(400, 'days are weekday numbers 0 (Sunday) to 6, e.g. [1,2,3,4,5]; empty for every day.', 'invalid_param', { param: 'days' });
    sch.days = d.filter((x, i) => d.indexOf(x) === i).sort();
  }
  if (sch.due === '') sch.due = { opening: '11:00', closing: '23:00', cleaning: '15:00', custom: '12:00' }[r.getString('kind')] || '12:00';
  r.set('schedule', sch);
  const items = util.list(p, 'items');
  if (items !== undefined) r.set('items', readItems(app, o.id, items));
  else if (rec === null) r.set('items', []);
  const note = util.text(p, 'note', 1000, undefined);
  if (note !== undefined) r.set('note', note);
  const want = util.oneOf(p, 'status', ['draft', 'active'], '');
  if (rec === null) r.set('status', ctx.isAgent ? 'draft' : want !== '' ? want : 'active');
  else if (want === 'draft' && rec.getString('status') === 'active' && !ctx.isAgent) r.set('status', 'draft');
  else if (want === 'active' && !ctx.isAgent && rec.getString('status') === 'draft') r.set('status', 'active');
  if (r.getString('status') === 'active' && r.getString('active_from') === '') r.set('active_from', firstDay(app, o.id, sch.due));
  if (itemsOf(r).length === 0 && r.getString('status') === 'active') throw util.fail(400, 'A live checklist needs at least one item (items).', 'invalid_param', { param: 'items' });
  app.save(r);
  const after = view(app, r);
  ctx.auditInfo = { collection: 'checklists', record: r.id, summary: (rec === null ? 'Made the checklist ' : 'Changed the checklist ') + r.getString('name') + (r.getString('status') === 'draft' ? ' (draft)' : ''), before: before, after: after, outlet: o.id };
  return Object.assign(after, { undo: rec === null ? { collection: 'checklists', id: r.id, created: true } : { collection: 'checklists', id: r.id, before: { name: before.name, kind: before.kind, schedule: { days: before.days, due: before.due }, items: before.items, note: before.note } } });
}

/** checklists.activate: a draft (often your AI agent's) goes live from today. */
function activateOp(ctx, p) {
  const util = u();
  const rec = checklistRef(ctx, util.req(p, 'checklist'));
  const st = rec.getString('status');
  if (st === 'active') return view(ctx.app, rec);
  if (itemsOf(rec).length === 0) throw util.fail(409, 'Add at least one item before it goes live.', 'no_items');
  rec.set('status', 'active');
  rec.set('active_from', firstDay(ctx.app, rec.getString('outlet'), scheduleOf(rec).due));
  ctx.app.save(rec);
  ctx.auditInfo = { collection: 'checklists', record: rec.id, summary: (st === 'archived' ? 'Restored the checklist ' : 'Made the checklist ') + rec.getString('name') + ' live', before: { status: st }, after: { status: 'active' }, outlet: rec.getString('outlet') };
  return view(ctx.app, rec);
}

function archiveOp(ctx, p) {
  const util = u();
  const rec = checklistRef(ctx, util.req(p, 'checklist'));
  const st = rec.getString('status');
  rec.set('status', 'archived');
  ctx.app.save(rec);
  ctx.auditInfo = { collection: 'checklists', record: rec.id, summary: 'Archived the checklist ' + rec.getString('name'), before: { status: st }, after: { status: 'archived' }, outlet: rec.getString('outlet') };
  return view(ctx.app, rec);
}

/** Starter checklists: plain, universal templates with this outlet's temperature points filled in. */
function startersOp(ctx, p) {
  const util = u();
  const o = S().outletOf(ctx, p);
  const pts = util.rows(ctx.app, 'SELECT id, name, kind FROM temp_points WHERE outlet = {:o} AND active = TRUE ORDER BY sort, name', { id: '', name: '', kind: '' }, { o: o.id });
  const temps = (kinds) => pts.filter((x) => kinds.indexOf(x.kind) >= 0).map((x) => ({ text: x.name, kind: 'temp', point: x.id }));
  const c = (text) => ({ text: text, kind: 'check' });
  return {
    starters: [
      {
        key: 'opening',
        name: 'Opening checks',
        kind: 'opening',
        due: '11:00',
        days: [],
        items: [c('Hand wash sinks stocked with soap and paper towels'), c('No signs of pests')]
          .concat(temps(['fridge', 'freezer']))
          .concat([c('Probe thermometer cleaned and working'), c('Work surfaces and equipment clean and sanitised'), c('Staff fit for work, uniforms clean'), c('Food in date and labelled'), { text: 'Notes', kind: 'note' }]),
      },
      {
        key: 'closing',
        name: 'Closing checks',
        kind: 'closing',
        due: '23:00',
        days: [],
        items: [c('Food covered, labelled and dated'), c('Out of date food thrown away')]
          .concat(temps(['fridge', 'freezer']))
          .concat([c('Hot food cooled quickly or thrown away'), c('Surfaces cleaned and sanitised'), c('Floors cleaned'), c('Bins emptied'), c('Equipment switched off'), { text: 'Kitchen at close', kind: 'photo' }]),
      },
      {
        key: 'cleaning',
        name: 'Daily cleaning',
        kind: 'cleaning',
        due: '15:00',
        days: [],
        items: [c('Chopping boards washed and sanitised'), c('Fridge handles and door seals wiped'), c('Sinks and taps cleaned'), c('Cloths changed')],
      },
      {
        key: 'deep_clean',
        name: 'Weekly deep clean',
        kind: 'cleaning',
        due: '16:00',
        days: [1],
        items: [c('Fridges emptied and cleaned'), c('Extraction filters cleaned'), c('Behind and under equipment cleaned'), c('Storage shelves cleaned'), { text: 'Photo of the cleaned kitchen', kind: 'photo' }],
      },
    ],
  };
}

/* ------------------------------------------------------------------ runs */

function answersOf(rec) {
  const a = u().jsonOf(rec, 'answers', {}) || {};
  return a !== null && typeof a === 'object' && !Array.isArray(a) ? a : {};
}

function runState(rec, now) {
  const st = rec.getString('status');
  if (st !== 'open') return st;
  const due = S().msOf(rec.getString('due_at'));
  return due !== null && now > due ? 'late' : 'open';
}

function runView(app, rec, opts) {
  const util = u();
  const items = itemsOf(rec);
  const answers = answersOf(rec);
  const now = Date.now();
  const out = {
    id: rec.id,
    checklist: rec.getString('checklist'),
    outlet: rec.getString('outlet'),
    day: rec.getString('day'),
    name: rec.getString('name'),
    kind: rec.getString('kind'),
    due: rec.getString('due'),
    due_at: rec.getString('due_at'),
    status: rec.getString('status'),
    state: runState(rec, now),
    signed: rec.getBool('signed'),
    late: rec.getBool('late'),
    staff: rec.getString('staff'),
    done_at: rec.getString('done_at'),
    started_by: rec.getString('started_by'),
    started_at: rec.getString('started_at'),
    items: items,
    answers: answers,
    answered: items.filter((i) => answers[i.id] !== undefined).length,
    total: items.length,
    problems: items.filter((i) => answers[i.id] !== undefined && answers[i.id].ok === false).length,
    annotations: util.jsonOf(rec, 'annotations', []) || [],
  };
  if (opts && opts.full) {
    const pts = {};
    for (const i of items) if (i.kind === 'temp' && i.point) pts[i.point] = true;
    out.points = {};
    for (const id of Object.keys(pts)) {
      const pt = util.byId(app, 'temp_points', id);
      if (pt !== null) out.points[id] = { id: pt.id, name: pt.getString('name'), kind: pt.getString('kind'), min: pt.getString('bounds') === 'max' ? null : pt.getFloat('min'), max: pt.getString('bounds') === 'min' ? null : pt.getFloat('max'), bounds: pt.getString('bounds'), unit: pt.getString('unit') };
    }
    out.today = S().clock(app, out.outlet).day;
    out.editable = out.status === 'open' && !out.signed && out.day === out.today;
  }
  return out;
}

/** Today's checklists of an outlet with their runs and states (safety.today). */
function dueToday(app, outlet, clk) {
  const util = u();
  const lists = util.findMany(app, 'checklists', "outlet = {:o} && status = 'active'", 'sort,name', 500, { o: outlet.id });
  const runs = util.findMany(app, 'checklist_runs', 'outlet = {:o} && day = {:d}', '', 500, { o: outlet.id, d: clk.day });
  const byList = {};
  for (const r of runs) byList[r.getString('checklist')] = r;
  const out = [];
  const seen = {};
  const add = (cl, run) => {
    const s = cl !== null ? scheduleOf(cl) : { due: run.getString('due') };
    const dueMs = run !== null ? S().msOf(run.getString('due_at')) : S().dueAt(clk, clk.day, s.due);
    let state = 'todo';
    if (run !== null) state = runState(run, clk.ms);
    else if (dueMs !== null && clk.ms > dueMs) state = 'late';
    const items = run !== null ? itemsOf(run) : itemsOf(cl);
    const answers = run !== null ? answersOf(run) : {};
    out.push({
      checklist: cl !== null ? cl.id : run.getString('checklist'),
      run: run !== null ? run.id : '',
      name: run !== null ? run.getString('name') : cl.getString('name'),
      kind: run !== null ? run.getString('kind') : cl.getString('kind'),
      due: run !== null ? run.getString('due') : s.due,
      due_at: dueMs !== null ? S().iso(dueMs) : '',
      state: state,
      late: run !== null ? run.getBool('late') : false,
      signed: run !== null ? run.getBool('signed') : false,
      staff: run !== null ? run.getString('staff') : '',
      done_at: run !== null ? run.getString('done_at') : '',
      answered: items.filter((i) => answers[i.id] !== undefined).length,
      total: items.length,
      problems: items.filter((i) => answers[i.id] !== undefined && answers[i.id].ok === false).length,
    });
  };
  for (const cl of lists) {
    if (!scheduled(cl, clk.day) && byList[cl.id] === undefined) continue;
    seen[cl.id] = true;
    add(cl, byList[cl.id] || null);
  }
  for (const r of runs) if (!seen[r.getString('checklist')]) add(null, r);
  const rank = { late: 0, open: 1, todo: 2, missed: 3, done: 4 };
  out.sort((a, b) => (rank[a.state] - rank[b.state]) || (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  return out;
}

function makeRun(app, cl, day, clk, status, byName) {
  const util = u();
  const s = scheduleOf(cl);
  const r = util.newRecord(app, 'checklist_runs');
  r.set('checklist', cl.id);
  r.set('outlet', cl.getString('outlet'));
  r.set('day', day);
  r.set('name', cl.getString('name'));
  r.set('kind', cl.getString('kind'));
  r.set('due', s.due);
  r.set('due_at', S().iso(S().dueAt(clk, day, s.due)));
  r.set('items', itemsOf(cl));
  r.set('answers', {});
  r.set('annotations', []);
  r.set('status', status);
  r.set('signed', false);
  r.set('late', false);
  if (status === 'open') {
    r.set('started_by', byName || '');
    r.set('started_at', util.nowIso());
  }
  app.save(r);
  return r;
}

/** runs.start: today's run of a checklist (made the first time someone opens it). */
function startOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const cl = checklistRef(ctx, util.req(p, 'checklist'));
  if (cl.getString('status') !== 'active') throw util.fail(409, cl.getString('name') + ' is ' + cl.getString('status') + ': only a live checklist is done.', 'not_live');
  const clk = S().clock(app, cl.getString('outlet'));
  let run = util.findOne(app, 'checklist_runs', 'checklist = {:c} && day = {:d}', { c: cl.id, d: clk.day });
  if (run !== null) {
    ctx.audited = true;
    return runView(app, run, { full: true });
  }
  try {
    run = makeRun(app, cl, clk.day, clk, 'open', S().who(ctx).name);
  } catch (err) {
    run = util.findOne(app, 'checklist_runs', 'checklist = {:c} && day = {:d}', { c: cl.id, d: clk.day });
    if (run === null) throw err;
  }
  ctx.auditInfo = { collection: 'checklist_runs', record: run.id, summary: 'Started ' + cl.getString('name') + ' for ' + clk.day, outlet: cl.getString('outlet') };
  return runView(app, run, { full: true });
}

function getRunOp(ctx, p) {
  return runView(ctx.app, runRef(ctx, u().req(p, 'run')), { full: true });
}

function listRunsOp(ctx, p) {
  const util = u();
  const o = S().outletOf(ctx, p);
  const clk = S().clock(ctx.app, o.id);
  const to = util.day(p, 'to', clk.day);
  const from = util.day(p, 'from', util.dayAdd(to, -13));
  if (util.daysBetween(from, to) > 400) throw util.fail(400, 'At most 400 days at a time.', 'invalid_param', { param: 'from' });
  const status = util.oneOf(p, 'status', ['open', 'done', 'missed'], '');
  const cl = util.str(p, 'checklist', '');
  let where = 'outlet = {:o} && day >= {:f} && day <= {:t}';
  if (status !== '') where += ' && status = {:s}';
  if (cl !== '') where += ' && checklist = {:c}';
  const rows = util.findMany(ctx.app, 'checklist_runs', where, '-day,due', util.int(p, 'limit', 500, 1, 2000), { o: o.id, f: from, t: to, s: status, c: cl });
  return { outlet: o.id, from: from, to: to, runs: rows.map((r) => runView(ctx.app, r)) };
}

function mustBeOpen(app, run) {
  const util = u();
  if (run.getBool('signed') || run.getString('status') === 'done') throw util.fail(409, run.getString('name') + ' was signed by ' + run.getString('staff') + ': it is locked. Add an annotation instead (runs.annotate).', 'run_locked', { run: run.id });
  if (run.getString('status') === 'missed') throw util.fail(409, run.getString('name') + ' of ' + run.getString('day') + ' was missed: it is closed. Add an annotation instead (runs.annotate).', 'run_missed', { run: run.id });
  const today = S().clock(app, run.getString('outlet')).day;
  if (run.getString('day') !== today) throw util.fail(409, 'The trading day of ' + run.getString('day') + ' is over: this run is closed.', 'day_over', { run: run.id });
}

/** The corrective action given for an out of range reading or a failed check. */
function actionOf(p, presets) {
  const util = u();
  const code = util.str(p, 'action_code', '');
  const text = util.text(p, 'action', 500, '');
  if (code !== '' && presets[code] === undefined) throw util.fail(400, 'action_code is one of ' + Object.keys(presets).join(', '), 'invalid_param', { param: 'action_code' });
  const words = text !== '' ? util.squash(text) : code !== '' ? presets[code] : '';
  return { code: code, text: words };
}

/** runs.answer: one item of an open run of today (saved as it is answered). */
function answerOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const run = runRef(ctx, util.req(p, 'run'));
  mustBeOpen(app, run);
  const itemId = util.req(p, 'item');
  const item = itemsOf(run).find((i) => i.id === itemId);
  if (item === undefined) throw util.fail(400, 'No item ' + itemId + ' on this run (runs.get lists them).', 'invalid_param', { param: 'item' });
  const me = S().who(ctx);
  const ans = { value: null, ok: true, action: '', action_code: '', note: util.text(p, 'note', 500, ''), by: me.name, by_id: me.id, at: util.nowIso() };
  const raw = util.str(p, 'value', '');
  let logView = null;
  if (item.kind === 'check') {
    if (['yes', 'no', 'na'].indexOf(raw) < 0) throw util.fail(400, 'value of a check is yes, no or na (not needed today).', 'invalid_param', { param: 'value' });
    ans.value = raw;
    ans.ok = raw !== 'no';
    if (!ans.ok) {
      const a = actionOf(p, CHECK_ACTIONS);
      if (a.text === '') throw util.fail(409, 'Say what was done about it: a corrective action is needed when a check says no.', 'action_needed', { item: item.id, actions: Object.keys(CHECK_ACTIONS) });
      ans.action = a.text;
      ans.action_code = a.code;
    }
  } else if (item.kind === 'temp' || item.kind === 'number') {
    const v = util.num(p, 'value', {});
    if (v === null) throw util.fail(400, 'value is the reading, e.g. --value 3.5', 'missing_param', { param: 'value' });
    ans.value = v;
    if (item.kind === 'temp' && item.point) {
      const pt = util.byId(app, 'temp_points', item.point);
      if (pt === null) throw util.fail(409, 'The temperature point of this item is gone.', 'not_found');
      const res = L('lib_safety_temps').writeLog(ctx, pt, v, p, { run: run.id });
      logView = res.log;
      ans.ok = res.log.ok;
      ans.action = res.log.action;
      ans.action_code = res.log.action_code;
      ans.log = res.log.id;
      ans.unit = pt.getString('unit');
    } else {
      ans.ok = (item.min === null || item.min === undefined || v >= item.min) && (item.max === null || item.max === undefined || v <= item.max);
      ans.unit = item.unit || '';
      if (!ans.ok) {
        const presets = item.kind === 'temp' ? L('lib_safety_temps').ACTIONS.cold : CHECK_ACTIONS;
        const a = actionOf(p, presets);
        if (a.text === '') throw util.fail(409, 'The reading is out of range (' + [item.min !== null && item.min !== undefined ? 'min ' + item.min : '', item.max !== null && item.max !== undefined ? 'max ' + item.max : ''].filter((x) => x !== '').join(', ') + '): say what was done about it.', 'action_needed', { item: item.id, value: v, min: item.min, max: item.max, actions: Object.keys(presets) });
        ans.action = a.text;
        ans.action_code = a.code;
      }
    }
  } else if (item.kind === 'photo') {
    const f = ctx.e ? L('lib_files').fileParam(ctx, p, 'photo', 'path') : null;
    if (f === null) {
      if (util.bool(p, 'skip', false) && !item.required) ans.value = '';
      else throw util.fail(400, 'Attach the photo (JPEG, PNG or WebP).', 'missing_param', { param: 'photo' });
    } else {
      const mime = L('lib_files').mimeOf(String(f.originalName || f.name || ''));
      if (['image/jpeg', 'image/png', 'image/webp'].indexOf(mime) < 0) throw util.fail(400, 'A photo is a JPEG, PNG or WebP image.', 'invalid_param', { param: 'photo' });
      if (f.size > 8388608) throw util.fail(400, 'The photo is too large (8 MB at most).', 'invalid_param', { param: 'photo' });
      const had = run.getStringSlice('photos') || [];
      run.set('photos+', f);
      app.save(run);
      const now = run.getStringSlice('photos') || [];
      ans.value = now.filter((x) => had.indexOf(x) < 0)[0] || now[now.length - 1] || '';
    }
  } else {
    const text = util.text(p, 'value', 1000, '');
    if (text === '' && item.required) throw util.fail(400, 'value is the note.', 'missing_param', { param: 'value' });
    ans.value = text;
  }
  const fresh = app.findRecordById('checklist_runs', run.id);
  const answers = answersOf(fresh);
  answers[item.id] = ans;
  fresh.set('answers', answers);
  if (fresh.getString('started_by') === '') {
    fresh.set('started_by', me.name);
    fresh.set('started_at', util.nowIso());
  }
  app.save(fresh);
  ctx.auditInfo = { collection: 'checklist_runs', record: run.id, summary: fresh.getString('name') + ': ' + item.text + ' = ' + (ans.value === null ? '' : String(ans.value)) + (ans.ok ? '' : ' (action: ' + ans.action + ')'), outlet: fresh.getString('outlet') };
  return Object.assign(runView(app, fresh, { full: true }), { answer: ans, log: logView });
}

/** runs.sign: the person who finished it signs; the run is done and locked. */
function signOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const run = runRef(ctx, util.req(p, 'run'));
  mustBeOpen(app, run);
  const answers = answersOf(run);
  const missing = itemsOf(run).filter((i) => i.required && answers[i.id] === undefined);
  if (missing.length > 0) throw util.fail(409, missing.length + ' item' + (missing.length === 1 ? ' is' : 's are') + ' not answered: ' + missing.slice(0, 5).map((i) => i.text).join('; '), 'unanswered', { items: missing.map((i) => i.id) });
  const me = S().who(ctx);
  const now = Date.now();
  const due = S().msOf(run.getString('due_at'));
  run.set('status', 'done');
  run.set('signed', true);
  run.set('staff', me.name);
  run.set('staff_id', me.id);
  run.set('by_kind', me.kind);
  run.set('done_at', S().iso(now));
  run.set('late', due !== null && now > due);
  app.save(run);
  ctx.auditInfo = { collection: 'checklist_runs', record: run.id, summary: 'Signed ' + run.getString('name') + ' of ' + run.getString('day') + (run.getBool('late') ? ' (late)' : ''), outlet: run.getString('outlet') };
  return runView(app, run, { full: true });
}

/** runs.annotate: a note added to a run (the only change once it is signed or missed). */
function annotateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const run = runRef(ctx, util.req(p, 'run'));
  const text = util.squash(util.text(p, 'text', 1000, ''));
  if (text === '') throw util.fail(400, 'text is the annotation.', 'missing_param', { param: 'text' });
  const me = S().who(ctx);
  const notes = util.jsonOf(run, 'annotations', []) || [];
  notes.push({ text: text, by: me.name, by_kind: me.kind, at: util.nowIso() });
  run.set('annotations', notes);
  app.save(run);
  ctx.auditInfo = { collection: 'checklist_runs', record: run.id, summary: 'Annotated ' + run.getString('name') + ' of ' + run.getString('day') + ': ' + util.clip(text, 120), outlet: run.getString('outlet') };
  return runView(app, run, { full: true });
}

/** runs.photo: a photo of a run (people get the image; your AI agent gets its path). */
function photoOp(ctx, p) {
  const util = u();
  const run = runRef(ctx, util.req(p, 'run'));
  const name = util.req(p, 'name');
  const list = run.getStringSlice('photos') || [];
  if (list.indexOf(name) < 0) throw util.fail(404, 'No such photo on this run.', 'not_found');
  return L('lib_safety_records').streamFile(ctx, run, name);
}

module.exports = {
  ITEM_KINDS: ITEM_KINDS,
  CHECK_ACTIONS: CHECK_ACTIONS,
  scheduled: scheduled,
  scheduleOf: scheduleOf,
  itemsOf: itemsOf,
  makeRun: makeRun,
  runView: runView,
  dueToday: dueToday,
  listOp: listOp,
  getOp: getOp,
  saveOp: saveOp,
  activateOp: activateOp,
  archiveOp: archiveOp,
  startersOp: startersOp,
  startOp: startOp,
  getRunOp: getRunOp,
  listRunsOp: listRunsOp,
  answerOp: answerOp,
  signOp: signOp,
  annotateOp: annotateOp,
  photoOp: photoOp,
};
