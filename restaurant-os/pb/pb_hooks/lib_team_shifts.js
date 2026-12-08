/// <reference path="../pb_data/types.d.ts" />
/**
 * Schedule writes: shifts (add, change, remove), copy a week, clear a
 * week's drafts, the forecast override and labour target of a week, the
 * ask for your AI agent's draft (schedule_draft, once per week record) and
 * publishing.
 *
 * Every new shift is a draft. A published shift that changes keeps showing
 * and is marked changed until the week is published again; a published
 * shift removed is cancelled until then. Publishing tells only the people
 * whose shifts changed: an in-app notification when they have a member
 * account, a text when they have a phone and a text provider is set,
 * otherwise a notice on the time clock after their PIN. Your AI agent
 * drafts only: it never publishes and never touches a published shift.
 */

const MAX_SPAN = 16 * 60;
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
function R() {
  return L('lib_team_rules');
}

function dayWords(d) {
  return DOW[u().weekday(d)] + ' ' + Number(d.slice(8, 10)) + ' ' + MON[Number(d.slice(5, 7)) - 1];
}

function snap(r) {
  return { staff: r.getString('staff'), role: r.getString('role'), day: r.getString('day'), start: r.getString('start'), end: r.getString('end'), break_min: r.getInt('break_min') };
}

function same(a, b) {
  return a !== null && b !== null && a.staff === b.staff && a.day === b.day && a.start === b.start && a.end === b.end && a.break_min === b.break_min && (a.role || '') === (b.role || '');
}

function shiftRef(ctx, id) {
  const util = u();
  const r = util.byId(ctx.app, 'shifts', String(id || ''));
  if (r === null) throw util.fail(404, 'No shift ' + id + '. Run schedule.week to see them.', 'not_found');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

function agentDraftOnly(ctx, r) {
  if (!ctx.isAgent) return;
  if (r.getString('status') !== 'draft' || u().jsonOf(r, 'published', null) !== null) throw u().fail(403, 'Your AI agent changes draft shifts only. A person changes published shifts.', 'agent_draft_only');
}

function timeParam(p, name, dflt) {
  const util = u();
  const v = util.str(p, name, '');
  if (v === '') return dflt;
  if (!util.isTime(v)) throw util.fail(400, name + ' is a time HH:MM, e.g. 17:30', 'invalid_param', { param: name });
  return v;
}

function staffParam(ctx, p, outletId) {
  const util = u();
  if (!util.has(p, 'staff')) return undefined;
  const v = util.str(p, 'staff', '');
  if (v === '' || v === 'open') return '';
  const s = L('lib_staff').ref(ctx.app, v);
  if (!s.getBool('active')) throw util.fail(409, (s.getString('display_name') || s.getString('name')) + ' is archived.', 'staff_archived');
  if (!T().worksAt(s, outletId)) throw util.fail(409, (s.getString('display_name') || s.getString('name')) + ' does not work at this outlet.', 'wrong_outlet');
  return s;
}

function roleParam(ctx, p) {
  const util = u();
  const v = util.str(p, 'role', '');
  if (v === '') return undefined;
  const r = util.byId(ctx.app, 'roles', v) || util.findOne(ctx.app, 'roles', 'code = {:c} || name = {:c}', { c: v });
  if (r === null) throw util.fail(404, 'No role ' + v + '. Run roles.list.', 'not_found', { param: 'role' });
  return r;
}

/** The warnings of one shift within its week (recomputed for the answer). */
function viewWithWarnings(app, r) {
  const util = u();
  const outletId = r.getString('outlet');
  const wr = util.byId(app, 'schedule_weeks', r.getString('week'));
  const res = T().rulesFor(app, outletId, wr.getString('week'));
  const ppl = T().people(app, outletId, res.rules);
  const recs = util.findMany(app, 'shifts', 'week = {:w}', 'day,start', 0, { w: wr.id });
  const w = T().weekWarnings(app, outletId, wr.getString('week'), recs, ppl, res, wr.getInt('published_version') > 0);
  return T().shiftView(r, w.shifts[r.id]);
}

/** Mark a published shift changed when it differs from what people were told (or clear the mark when it matches again). */
function markChanged(r) {
  const pub = u().jsonOf(r, 'published', null);
  if (pub === null) return;
  r.set('changed_after_publish', !same(pub, snap(r)));
}

/** roster.add: a draft shift (an open shift when no staff). */
function addOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const d = util.day(p, 'day', '');
  if (d === '') throw util.fail(400, 'day is required, e.g. --day 2026-11-24', 'missing_param', { param: 'day' });
  const start = timeParam(p, 'start', '');
  const end = timeParam(p, 'end', '');
  if (start === '' || end === '') throw util.fail(400, 'start and end are required, e.g. --start 09:00 --end 17:00', 'missing_param', { param: start === '' ? 'start' : 'end' });
  const span = R().span(start, end);
  if (span > MAX_SPAN) throw util.fail(400, 'A shift is at most 16 hours.', 'invalid_param', { param: 'end' });
  const s = staffParam(ctx, p, outlet.id);
  const role = roleParam(ctx, p);
  const ws = T().weekStartOf(app, outlet.id);
  const wr = T().ensureWeek(app, outlet.id, T().weekOf(d, ws));
  const res = T().rulesFor(app, outlet.id, d);
  let brk = util.int(p, 'break_min', null, 0, 240);
  if (brk === null) brk = R().requiredBreak(res.rules, span).min;
  const r = util.newRecord(app, 'shifts');
  r.set('week', wr.id);
  r.set('outlet', outlet.id);
  r.set('staff', s ? s.id : '');
  r.set('role', role ? role.id : s ? s.getString('role') : '');
  r.set('station', util.clip(util.squash(util.text(p, 'station', 60, '')), 60));
  r.set('day', d);
  r.set('start', start);
  r.set('end', end);
  r.set('break_min', brk);
  r.set('note', util.clip(util.squash(util.text(p, 'note', 300, '')), 300));
  r.set('status', 'draft');
  r.set('changed_after_publish', false);
  r.set('made_by', ctx.isAgent ? 'agent' : 'person');
  r.set('by_name', util.clip(ctx.isAgent ? 'Your AI agent' : ctx.name || '', 120));
  app.save(r);
  ctx.auditInfo = { collection: 'shifts', record: r.id, outlet: outlet.id, summary: 'Shift ' + dayWords(d) + ' ' + start + ' to ' + end + ' for ' + (s ? s.getString('display_name') || s.getString('name') : 'an open shift') };
  return viewWithWarnings(app, r);
}

/** roster.update: move, resize or reassign a shift. */
function updateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = shiftRef(ctx, util.req(p, 'shift'));
  agentDraftOnly(ctx, r);
  if (r.getString('status') === 'cancelled') throw util.fail(409, 'This shift was removed. Add a new one.', 'shift_cancelled');
  const outletId = r.getString('outlet');
  const before = snap(r);
  const s = staffParam(ctx, p, outletId);
  if (s !== undefined) {
    r.set('staff', s === '' ? '' : s.id);
    if (s !== '' && !util.has(p, 'role')) r.set('role', s.getString('role'));
  }
  const role = roleParam(ctx, p);
  if (role !== undefined) r.set('role', role.id);
  const d = util.day(p, 'day', '');
  if (d !== '' && d !== r.getString('day')) {
    const ws = T().weekStartOf(app, outletId);
    const wr = T().ensureWeek(app, outletId, T().weekOf(d, ws));
    r.set('week', wr.id);
    r.set('day', d);
  }
  const start = timeParam(p, 'start', r.getString('start'));
  const end = timeParam(p, 'end', r.getString('end'));
  if (R().span(start, end) > MAX_SPAN) throw util.fail(400, 'A shift is at most 16 hours.', 'invalid_param', { param: 'end' });
  r.set('start', start);
  r.set('end', end);
  const brk = util.int(p, 'break_min', null, 0, 240);
  if (brk !== null) r.set('break_min', brk);
  if (util.has(p, 'station')) r.set('station', util.clip(util.squash(util.text(p, 'station', 60, '')), 60));
  if (util.has(p, 'note')) r.set('note', util.clip(util.squash(util.text(p, 'note', 300, '')), 300));
  markChanged(r);
  app.save(r);
  const after = snap(r);
  ctx.auditInfo = { collection: 'shifts', record: r.id, outlet: outletId, summary: 'Shift changed to ' + dayWords(after.day) + ' ' + after.start + ' to ' + after.end, before: before, after: after };
  return viewWithWarnings(app, r);
}

const MANY_KEYS = ['shift', 'staff', 'role', 'day', 'start', 'end', 'break_min', 'station', 'note'];

/**
 * roster.update-many: change several draft shifts in one call, all or none
 * (each entry as roster.update takes it). Published shifts change one at a
 * time with roster.update, where the change shows until the week is
 * published again.
 */
function updateManyOp(ctx, p) {
  const util = u();
  const list = util.list(p, 'shifts');
  if (list === undefined || list.length === 0) throw util.fail(400, 'shifts is a JSON list like [{"shift":"<id>","end":"18:30"},{"shift":"<id>","staff":"<staff id>"}].', 'missing_param', { param: 'shifts' });
  if (list.length > 100) throw util.fail(400, 'At most 100 shifts at a time.', 'invalid_param', { param: 'shifts' });
  const out = [];
  let outletId = '';
  ctx.app.runInTransaction((tx) => {
    const c = L('lib_auth').withApp(ctx, tx);
    list.forEach((x, i) => {
      const at = 'shifts[' + i + ']';
      if (!x || typeof x !== 'object' || Array.isArray(x)) throw util.fail(400, at + ' is an object like {"shift":"<id>","end":"18:30"}.', 'invalid_param', { param: 'shifts' });
      const bad = Object.keys(x).filter((k) => MANY_KEYS.indexOf(k) < 0);
      if (bad.length > 0) throw util.fail(400, at + ': unknown key ' + bad.join(', ') + '. Keys: ' + MANY_KEYS.join(', ') + '.', 'invalid_param', { param: 'shifts' });
      const r = shiftRef(c, String(x.shift || ''));
      if (r.getString('status') !== 'draft') throw util.fail(409, at + ' (' + dayWords(r.getString('day')) + ' ' + r.getString('start') + ') is ' + r.getString('status') + ': roster.update-many changes drafts only; use roster.update for it.', 'not_draft', { shift: r.id });
      const v = updateOp(c, x);
      outletId = r.getString('outlet');
      out.push({ id: v.id || r.id, day: v.day, start: v.start, end: v.end, staff: v.staff, warnings: v.warnings || [] });
    });
  });
  L('lib_audit').note(ctx, { collection: 'shifts', record: out.length === 1 ? out[0].id : '', outlet: outletId, summary: (ctx.isAgent ? 'Your AI agent changed ' : 'Changed ') + out.length + ' draft shift' + (out.length === 1 ? '' : 's') });
  return { changed: out.length, shifts: out, warnings: out.reduce((a, x) => a + x.warnings.length, 0) };
}

/**
 * schedule_draft's line for the person who asked (lib_agent summary): the
 * shifts and hours drafted, the labour against the target (or that the
 * forecast is too thin to grade), open shifts and rule warnings.
 */
function askResult(ctx, weekRec, opName, params) {
  const util = u();
  const w = L('lib_team').weekOp(ctx, { outlet: weekRec.getString('outlet'), week: weekRec.getString('week') });
  const drafts = (w.shifts || []).filter((x) => x.status === 'draft');
  const open = (w.shifts || []).filter((x) => x.staff === '').length;
  const warns = (w.shifts || []).reduce((a, x) => a + ((x.warnings || []).length > 0 ? 1 : 0), 0);
  const mins = (w.shifts || []).reduce((a, x) => a + (x.paid_min || 0), 0);
  const parts = ['Draft for the week of ' + w.week + ': ' + (w.shifts || []).length + ' shifts (' + drafts.length + ' drafts), ' + Math.round(mins / 6) / 10 + ' paid hours'];
  const st = w.strip || {};
  if (st.forecast_thin) parts.push('labour not graded: the forecast has sales history for ' + st.forecast_days_with_data + ' of 7 days');
  else if (st.week && typeof st.week.pct_bp === 'number') parts.push('labour ' + (st.week.pct_bp / 100).toFixed(1) + '% of forecast sales' + (st.target && st.target.value ? ' against ' + (st.target.kind === 'splh' ? 'a sales per labour hour target' : (st.target.value / 100).toFixed(1) + '%') : ''));
  if (open > 0) parts.push(open + ' open shift' + (open === 1 ? '' : 's') + ' to fill');
  if (warns > 0) parts.push(warns + ' shift' + (warns === 1 ? '' : 's') + ' with rule warnings');
  const note = util.squash(String(params.note || ''));
  return parts.join('; ') + '.' + (note !== '' ? ' ' + util.clip(note, 400) : '') + ' Review and publish it.';
}

/** roster.remove: a draft goes at once; a published shift is cancelled until the week is published again. */
function removeOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = shiftRef(ctx, util.req(p, 'shift'));
  agentDraftOnly(ctx, r);
  const summary = 'Removed shift ' + dayWords(r.getString('day')) + ' ' + r.getString('start') + ' to ' + r.getString('end');
  ctx.auditInfo = { collection: 'shifts', record: r.id, outlet: r.getString('outlet'), summary: summary, before: Object.assign(snap(r), { outlet: r.getString('outlet') }) };
  if (util.jsonOf(r, 'published', null) === null) {
    app.delete(r);
    return { removed: r.id, cancelled: false };
  }
  r.set('status', 'cancelled');
  r.set('changed_after_publish', true);
  app.save(r);
  return { removed: r.id, cancelled: true };
}

/** shifts.get: one shift with its warnings and open swap requests. */
function getOp(ctx, p) {
  const util = u();
  const r = shiftRef(ctx, util.req(p, 'shift'));
  const v = viewWithWarnings(ctx.app, r);
  v.published = util.jsonOf(r, 'published', null);
  v.by_name = r.getString('by_name');
  v.swaps = util.findMany(ctx.app, 'shift_swaps', "shift = {:s} && (status = 'asked' || status = 'accepted')", '-created', 0, { s: r.id }).map((x) => L('lib_team_people').swapView(ctx.app, x));
  return v;
}

/** schedule.copy: last week's shifts (or another week's) into this week as drafts. */
function copyOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ow = T().outletWeek(ctx, p);
  const outlet = ow.outlet;
  const week = ow.week;
  const ws = T().weekStartOf(app, outlet.id);
  const from = T().weekOf(util.day(p, 'from', util.dayAdd(week, -7)), ws);
  if (from === week) throw util.fail(400, 'from is another week.', 'invalid_param', { param: 'from' });
  const src = T().weekRec(app, outlet.id, from);
  if (src === null) throw util.fail(404, 'The week of ' + from + ' has no shifts to copy.', 'nothing_to_copy');
  const wr = T().ensureWeek(app, outlet.id, week);
  const offset = util.daysBetween(from, week);
  const have = {};
  for (const x of util.findMany(app, 'shifts', "week = {:w} && status != 'cancelled'", '', 0, { w: wr.id })) have[[x.getString('staff'), x.getString('day'), x.getString('start')].join('|')] = true;
  const off = {};
  for (const t of util.findMany(app, 'time_off', "status = 'approved' && to >= {:a} && from <= {:b}", '', 0, { a: week, b: util.dayAdd(week, 6) })) (off[t.getString('staff')] = off[t.getString('staff')] || []).push(t);
  let copied = 0;
  let skipped = 0;
  for (const x of util.findMany(app, 'shifts', "week = {:w} && status != 'cancelled'", 'day,start', 0, { w: src.id })) {
    const d = util.dayAdd(x.getString('day'), offset);
    let sid = x.getString('staff');
    if (sid !== '') {
      const st = util.byId(app, 'staff', sid);
      if (st === null || !st.getBool('active') || !T().worksAt(st, outlet.id)) sid = '';
    }
    if (sid !== '' && (off[sid] || []).some((t) => d >= t.getString('from') && d <= t.getString('to') && t.getString('part') === 'full')) {
      skipped++;
      continue;
    }
    if (have[[sid, d, x.getString('start')].join('|')]) {
      skipped++;
      continue;
    }
    const r = util.newRecord(app, 'shifts');
    r.set('week', wr.id);
    r.set('outlet', outlet.id);
    r.set('staff', sid);
    r.set('role', x.getString('role'));
    r.set('station', x.getString('station'));
    r.set('day', d);
    r.set('start', x.getString('start'));
    r.set('end', x.getString('end'));
    r.set('break_min', x.getInt('break_min'));
    r.set('note', x.getString('note'));
    r.set('status', 'draft');
    r.set('changed_after_publish', false);
    r.set('made_by', ctx.isAgent ? 'agent' : 'copy');
    r.set('by_name', util.clip(ctx.isAgent ? 'Your AI agent' : ctx.name || '', 120));
    app.save(r);
    copied++;
  }
  ctx.auditInfo = { collection: 'schedule_weeks', record: wr.id, outlet: outlet.id, summary: 'Copied ' + copied + ' shifts from the week of ' + from + ' to the week of ' + week };
  return { week: week, from: from, copied: copied, skipped: skipped };
}

/** schedule.clear: remove a week's drafts that were never published. */
function clearOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ow = T().outletWeek(ctx, p);
  const outlet = ow.outlet;
  const week = ow.week;
  const wr = T().weekRec(app, outlet.id, week);
  if (wr === null) return { week: week, removed: 0 };
  let n = 0;
  for (const r of util.findMany(app, 'shifts', "week = {:w} && status = 'draft'", '', 0, { w: wr.id })) {
    if (util.jsonOf(r, 'published', null) !== null) continue;
    if (ctx.isAgent && r.getString('made_by') !== 'agent') continue;
    app.delete(r);
    n++;
  }
  ctx.auditInfo = { collection: 'schedule_weeks', record: wr.id, outlet: outlet.id, summary: 'Cleared ' + n + ' draft shifts of the week of ' + week };
  return { week: week, removed: n };
}

/** schedule.forecast-set: a person's own sales figure for a day (or back to the forecast). */
function forecastSetOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const d = util.day(p, 'day', '');
  if (d === '') throw util.fail(400, 'day is required.', 'missing_param', { param: 'day' });
  const ws = T().weekStartOf(app, outlet.id);
  const wr = T().ensureWeek(app, outlet.id, T().weekOf(d, ws));
  const f = util.jsonOf(wr, 'forecast', {}) || {};
  const ov = f.override || {};
  const v = util.money(p, 'sales', outlet.getString('currency'), {});
  if (v === null) delete ov[d];
  else ov[d] = v;
  f.override = ov;
  wr.set('forecast', f);
  app.save(wr);
  ctx.auditInfo = { collection: 'schedule_weeks', record: wr.id, outlet: outlet.id, summary: v === null ? 'Forecast of ' + d + ' back to the sales history' : 'Forecast of ' + d + ' set' };
  return { week: wr.getString('week'), day: d, sales_minor: v, override: ov };
}

/** schedule.target: the labour target of a week (default: the outlet's). */
function targetOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ow = T().outletWeek(ctx, p);
  const outlet = ow.outlet;
  const week = ow.week;
  const wr = T().ensureWeek(app, outlet.id, week);
  const kind = util.oneOf(p, 'kind', ['pct', 'splh'], '');
  const t = {};
  if (kind !== '') {
    t.kind = kind;
    if (kind === 'pct') t.value = util.int(p, 'value', null, 1, 10000);
    else t.value = util.money(p, 'value', outlet.getString('currency'), { positive: true });
    if (t.value === null) throw util.fail(400, 'value is the target (basis points for pct, money per labour hour for splh).', 'missing_param', { param: 'value' });
  }
  wr.set('labour_target', t);
  app.save(wr);
  ctx.auditInfo = { collection: 'schedule_weeks', record: wr.id, outlet: outlet.id, summary: kind === '' ? 'Labour target of the week back to the outlet default' : 'Labour target of the week set' };
  return { week: week, target: Object.assign({}, T().settingsOf(app, outlet.id).targets, t) };
}

/** schedule.ask-draft: ask your AI agent to draft a week (default next week; once while an ask is open). */
function askDraftOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ow = T().outletWeek(ctx, p);
  const outlet = ow.outlet;
  // The week being worked is already running: without a week the useful draft is next week's.
  const week = util.str(p, 'week', '') === '' ? util.dayAdd(ow.week, 7) : ow.week;
  const wr = T().ensureWeek(app, outlet.id, week);
  const a = L('lib_agent').ask(ctx, wr, 'schedule_draft', { note: util.text(p, 'note', 500, ''), defer: true });
  ctx.auditInfo = { collection: 'schedule_weeks', record: wr.id, outlet: outlet.id, summary: 'Asked your AI agent to draft the week of ' + week };
  return { week: week, record: wr.id, asked: a.asked === true || a.waiting === true, already: a.open === true, ask: L('lib_agent').view(app.findRecordById('schedule_weeks', wr.id), 'schedule_draft') };
}

/** schedule.draft-done: your AI agent's note when its draft of the week is ready (closes the ask). */
function draftDoneOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ow = T().outletWeek(ctx, p);
  const outlet = ow.outlet;
  const week = ow.week;
  const wr = T().ensureWeek(app, outlet.id, week);
  const note = util.squash(util.text(p, 'note', 2000, ''));
  wr.set('notes', note);
  app.save(wr);
  if (ctx.isAgent) L('lib_agent').end(app, wr, 'schedule_draft', 'done', util.clip(note, 300));
  const drafts = util.count(app, "SELECT COUNT(*) AS n FROM shifts WHERE week = {:w} AND status = 'draft'", { w: wr.id });
  ctx.auditInfo = { collection: 'schedule_weeks', record: wr.id, outlet: outlet.id, summary: 'Draft of the week of ' + week + ' ready (' + drafts + ' draft shifts)' };
  return { week: week, record: wr.id, drafts: drafts, notes: note };
}

/* ------------------------------------------------------------- publish */

function linesFor(app, weekId, staffId) {
  return u()
    .findMany(app, 'shifts', "week = {:w} && staff = {:s} && status != 'cancelled'", 'day,start', 0, { w: weekId, s: staffId })
    .map((x) => dayWords(x.getString('day')) + ' ' + x.getString('start') + ' to ' + x.getString('end'));
}

/** Tell one person their week changed: in-app for members, a text with a phone and a provider, else on the time clock. */
function tellStaff(app, st, o) {
  const util = u();
  const channels = [];
  const member = st.getString('member');
  if (member !== '') {
    const ids = L('lib_notify').notify(app, [member], { kind: 'schedule', title: o.title, body: o.body, link: '#/me', ref: o.ref });
    if (ids.length > 0) channels.push('app');
  }
  let texted = false;
  const phone = st.getString('phone');
  if (phone !== '') {
    const msg = L('lib_messaging');
    if (msg.ready(app, 'sms')) {
      try {
        const m = msg.send(app, { outlet: o.outlet, channel: 'sms', to: phone, text: o.title + ': ' + o.body.split('\n').join(', '), purpose: 'transactional', ref_collection: o.ref_collection, ref_id: o.ref_id, by_name: o.by_name });
        texted = m && m.status !== 'blocked';
        if (texted) channels.push('sms');
      } catch (err) {
        console.error('[ro] schedule text failed:', err);
      }
    }
  }
  if (!texted) {
    const n = util.newRecord(app, 'team_notices');
    n.set('outlet', o.outlet);
    n.set('staff', st.id);
    n.set('kind', o.kind || 'schedule');
    n.set('title', util.clip(o.title, 200));
    n.set('body', util.clip(o.body, 1000));
    n.set('ref', util.clip(o.ref, 80));
    n.set('link', '#/me');
    n.set('channel', 'kiosk');
    app.save(n);
    channels.push('kiosk');
  }
  return channels;
}

/** schedule.publish: publish the week; only people whose shifts changed are told. */
function publishOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ow = T().outletWeek(ctx, p);
  const outlet = ow.outlet;
  const week = ow.week;
  const wr = T().weekRec(app, outlet.id, week);
  if (wr === null) throw util.fail(409, 'The week of ' + week + ' has no shifts yet.', 'nothing_to_publish');
  const recs = util.findMany(app, 'shifts', 'week = {:w}', 'day,start', 0, { w: wr.id });
  const res = T().rulesFor(app, outlet.id, week);
  const ppl = T().people(app, outlet.id, res.rules);
  const warn = T().weekWarnings(app, outlet.id, week, recs, ppl, res, wr.getInt('published_version') > 0);
  const blocked = [];
  for (const r of recs) for (const w of warn.shifts[r.id] || []) if (w.block) blocked.push({ shift: r.id, staff: r.getString('staff'), day: r.getString('day'), code: w.code, text: w.text });
  if (blocked.length > 0) throw util.fail(409, blocked.length + (blocked.length === 1 ? ' shift breaks' : ' shifts break') + ' a rule the owner set to block publishing.', 'publish_blocked', { blocked: blocked });
  const affected = {};
  const touch = (sid) => {
    if (sid !== '') affected[sid] = true;
  };
  let changed = 0;
  for (const r of recs) {
    const pub = util.jsonOf(r, 'published', null);
    const st = r.getString('status');
    if (st === 'cancelled') {
      if (pub !== null) touch(pub.staff);
      app.delete(r);
      changed++;
      continue;
    }
    if (st === 'draft' || r.getBool('changed_after_publish') || pub === null) {
      if (pub !== null) touch(pub.staff);
      touch(r.getString('staff'));
      r.set('status', 'published');
      r.set('changed_after_publish', false);
      r.set('published', snap(r));
      app.save(r);
      changed++;
    }
  }
  const version = wr.getInt('published_version') + 1;
  const first = version === 1;
  wr.set('status', 'published');
  wr.set('published_version', version);
  wr.set('published_at', util.nowIso());
  wr.set('published_by', util.clip(ctx.name || '', 120));
  const f = util.jsonOf(wr, 'forecast', {}) || {};
  f.at_publish = T()
    .forecast(app, outlet.id, week)
    .by_day.map((x) => ({ day: x.day, sales_minor: x.sales_minor }));
  wr.set('forecast', f);
  app.save(wr);
  const notified = [];
  const title = (first ? 'Your schedule for the week of ' : 'Your schedule changed for the week of ') + dayWords(week);
  for (const sid of Object.keys(affected)) {
    const st = util.byId(app, 'staff', sid);
    if (st === null || !st.getBool('active')) continue;
    const lines = linesFor(app, wr.id, sid);
    const body = lines.length > 0 ? lines.join('\n') : 'No shifts this week.';
    const channels = tellStaff(app, st, { outlet: outlet.id, title: title, body: body, ref: 'schedule:' + wr.id + ':' + version, ref_collection: 'schedule_weeks', ref_id: wr.id, by_name: ctx.name || '' });
    notified.push({ staff: sid, name: st.getString('display_name') || st.getString('name'), channels: channels });
  }
  L('lib_events').emit(ctx, 'schedule.published', { week: wr.id, outlet: outlet.id, day: week, version: version, staff: Object.keys(affected) });
  ctx.auditInfo = { collection: 'schedule_weeks', record: wr.id, outlet: outlet.id, summary: 'Published the week of ' + week + ' (version ' + version + ', ' + changed + ' changes, ' + notified.length + ' people told)' };
  return { week: week, record: wr.id, version: version, changes: changed, notified: notified };
}

module.exports = {
  updateManyOp: updateManyOp,
  askResult: askResult,
  dayWords: dayWords,
  snap: snap,
  same: same,
  shiftRef: shiftRef,
  tellStaff: tellStaff,
  viewWithWarnings: viewWithWarnings,
  addOp: addOp,
  updateOp: updateOp,
  removeOp: removeOp,
  getOp: getOp,
  copyOp: copyOp,
  clearOp: clearOp,
  forecastSetOp: forecastSetOp,
  targetOp: targetOp,
  askDraftOp: askDraftOp,
  draftDoneOp: draftDoneOp,
  publishOp: publishOp,
};

/** Undo of your AI agent's direct shift changes (Activity, "Put back"): add removes the draft, update puts the old times back, remove brings the draft back. */
function undo(ctx, o) {
  const util = u();
  const app = ctx.app;
  if (o.op === 'roster.add') {
    const r = util.byId(app, 'shifts', o.record || (o.result && o.result.id) || '');
    if (r !== null && r.getString('status') === 'draft' && util.jsonOf(r, 'published', null) === null) app.delete(r);
    return;
  }
  const b = o.before;
  if (!b) return;
  if (o.op === 'roster.update') {
    const r = util.byId(app, 'shifts', o.record);
    if (r === null) return;
    const ws = T().weekStartOf(app, r.getString('outlet'));
    r.set('week', T().ensureWeek(app, r.getString('outlet'), T().weekOf(b.day, ws)).id);
    for (const k of ['staff', 'role', 'day', 'start', 'end']) r.set(k, b[k] || '');
    r.set('break_min', b.break_min || 0);
    markChanged(r);
    app.save(r);
    return;
  }
  if (o.op === 'roster.remove') {
    const outlet = b.outlet || '';
    if (outlet === '' || util.byId(app, 'shifts', o.record) !== null) return;
    const ws = T().weekStartOf(app, outlet);
    const r = util.newRecord(app, 'shifts');
    r.set('week', T().ensureWeek(app, outlet, T().weekOf(b.day, ws)).id);
    r.set('outlet', outlet);
    for (const k of ['staff', 'role', 'day', 'start', 'end']) r.set(k, b[k] || '');
    r.set('break_min', b.break_min || 0);
    r.set('status', 'draft');
    r.set('changed_after_publish', false);
    r.set('made_by', 'agent');
    app.save(r);
  }
}

module.exports.undo = undo;
