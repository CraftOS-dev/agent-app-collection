/// <reference path="../pb_data/types.d.ts" />
/**
 * The team's people side: availability, work terms (birth date for the
 * minor rules, contract hours, overtime exemption), time off requests,
 * swaps, give-aways and open shift pick-ups with a manager's approval, the
 * person's own view (team.me: the /me page and the time clock after a PIN)
 * and the notices they have not seen.
 *
 * A person acts for themselves (the one switched in on a device, or the
 * member linked to a staff record); Team editors act for anyone. Approving
 * a swap changes the published shifts at once and tells both people.
 */

const PARTS = ['full', 'am', 'pm'];
const OFF_KINDS = ['holiday', 'sick', 'personal', 'other'];
const SWAP_KINDS = ['swap', 'give_away', 'pick_up'];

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

function canEdit(ctx) {
  return ctx.isAgent || L('lib_auth').can(ctx, 'team', 'edit');
}

/** The staff record a call is about: --staff for Team editors, else the caller themselves. */
function subject(ctx, p, editLevel) {
  const util = u();
  const sid = util.str(p, 'staff', '');
  const mine = L('lib_staff').staffOf(ctx);
  if (sid !== '' && (mine === null || sid !== mine.id)) {
    if (!(ctx.isAgent || L('lib_auth').can(ctx, 'team', editLevel || 'edit'))) throw util.fail(403, 'You can only do this for yourself.', 'not_permitted');
    return L('lib_staff').ref(ctx.app, sid);
  }
  if (mine !== null) return mine;
  if (ctx.device !== null) throw util.fail(401, 'Switch in with your PIN first.', 'device_locked');
  throw util.fail(sid === '' ? 400 : 409, sid === '' ? 'staff is required.' : 'Your account is not linked to a staff record.', sid === '' ? 'missing_param' : 'no_staff', { param: 'staff' });
}

function nameOf(s) {
  return s ? s.getString('display_name') || s.getString('name') : '';
}

/** The outlet a person is told from: their first outlet, else the first outlet. */
function homeOutlet(app, s) {
  const outs = u().jsonOf(s, 'outlets', []) || [];
  if (outs.length > 0) return outs[0];
  const o = u().findMany(app, 'outlets', '1=1', 'created', 1);
  return o.length > 0 ? o[0].id : '';
}

function brief(app, sid) {
  const s = sid ? u().byId(app, 'staff', sid) : null;
  return s ? { id: s.id, display_name: nameOf(s), colour: s.getInt('colour') || 1 } : null;
}

/* ---------------------------------------------------------- availability */

function readWeekly(p) {
  const util = u();
  const raw = util.obj(p, 'weekly');
  if (raw === undefined) return undefined;
  const out = {};
  for (let d = 1; d <= 7; d++) {
    const list = raw[String(d)];
    if (list === undefined || list === null) {
      out[String(d)] = [{ from: '00:00', to: '24:00' }];
      continue;
    }
    if (!Array.isArray(list)) throw util.fail(400, 'weekly.' + d + ' is a list of { from, to }.', 'invalid_param', { param: 'weekly' });
    out[String(d)] = list.slice(0, 4).map((w) => {
      const ok = (v) => util.isTime(v) || v === '24:00';
      if (!w || !ok(w.from) || !ok(w.to) || w.from === w.to) throw util.fail(400, 'weekly.' + d + ': each window is { from: "HH:MM", to: "HH:MM" }.', 'invalid_param', { param: 'weekly' });
      return { from: w.from, to: w.to };
    });
  }
  for (const k of Object.keys(raw)) if (!/^[1-7]$/.test(k)) throw util.fail(400, 'weekly keys are 1 (Monday) to 7 (Sunday).', 'invalid_param', { param: 'weekly' });
  return out;
}

function availabilityView(app, s) {
  const util = u();
  const a = util.findOne(app, 'availability', 'staff = {:s}', { s: s.id });
  const t = util.findOne(app, 'work_terms', 'staff = {:s}', { s: s.id });
  return {
    staff: s.id,
    display_name: nameOf(s),
    colour: s.getInt('colour') || 1,
    role: s.getString('role'),
    weekly: a ? util.jsonOf(a, 'weekly', null) : null,
    notes: a ? a.getString('notes') : '',
    updated: a ? a.getString('updated') : '',
    terms: t ? { birth_day: t.getString('birth_day'), employment: t.getString('employment'), contract_week_min: t.getInt('contract_week_min'), ot_exempt: t.getBool('ot_exempt'), note: t.getString('note') } : null,
  };
}

/** availability.get: one person's weekly availability (any time when never set). */
function availabilityGet(ctx, p) {
  return availabilityView(ctx.app, subject(ctx, p, 'view'));
}

/** availability.list: everyone at the outlet. */
function availabilityList(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return util
    .findMany(ctx.app, 'staff', 'active = true', 'name', 0)
    .filter((s) => T().worksAt(s, outlet.id))
    .map((s) => availabilityView(ctx.app, s));
}

/** availability.save: a person's weekly availability (keys 1 Monday to 7 Sunday; an empty list is a day off). */
function availabilitySave(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = subject(ctx, p, 'edit');
  const weekly = readWeekly(p);
  let a = util.findOne(app, 'availability', 'staff = {:s}', { s: s.id });
  if (a === null) {
    a = util.newRecord(app, 'availability');
    a.set('staff', s.id);
  }
  if (weekly !== undefined) a.set('weekly', weekly);
  if (util.has(p, 'notes')) a.set('notes', util.clip(util.squash(util.text(p, 'notes', 500, '')), 500));
  a.set('by_name', util.clip(ctx.name || '', 120));
  app.save(a);
  ctx.auditInfo = { collection: 'availability', record: a.id, summary: 'Availability of ' + nameOf(s) + ' saved' };
  return availabilityView(app, s);
}

/** team.terms-save: birth date (for the minor rules), employment, contract hours a week, overtime exemption. */
function termsSave(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = L('lib_staff').ref(app, util.req(p, 'staff'));
  let t = util.findOne(app, 'work_terms', 'staff = {:s}', { s: s.id });
  if (t === null) {
    t = util.newRecord(app, 'work_terms');
    t.set('staff', s.id);
  }
  if (util.has(p, 'birth_day')) t.set('birth_day', util.day(p, 'birth_day', ''));
  if (util.has(p, 'employment')) t.set('employment', util.oneOf(p, 'employment', ['full_time', 'part_time', 'casual'], ''));
  if (util.has(p, 'contract_week_min')) t.set('contract_week_min', util.int(p, 'contract_week_min', 0, 0, 7 * 1440));
  if (util.has(p, 'ot_exempt')) t.set('ot_exempt', util.bool(p, 'ot_exempt', false));
  if (util.has(p, 'note')) t.set('note', util.clip(util.squash(util.text(p, 'note', 500, '')), 500));
  app.save(t);
  ctx.auditInfo = { collection: 'work_terms', record: t.id, summary: 'Work terms of ' + nameOf(s) + ' saved' };
  return availabilityView(app, s);
}

/* -------------------------------------------------------------- time off */

function offView(app, r) {
  const s = u().byId(app, 'staff', r.getString('staff'));
  return {
    id: r.id,
    staff: r.getString('staff'),
    display_name: nameOf(s),
    colour: s ? s.getInt('colour') || 1 : 1,
    from: r.getString('from'),
    to: r.getString('to'),
    part: r.getString('part'),
    kind: r.getString('kind'),
    status: r.getString('status'),
    note: r.getString('note'),
    decided_by: r.getString('decided_by'),
    decided_at: r.getString('decided_at'),
    by_name: r.getString('by_name'),
    created: r.getString('created'),
  };
}

function offRef(ctx, id) {
  const r = u().byId(ctx.app, 'time_off', String(id || ''));
  if (r === null) throw u().fail(404, 'No time off request ' + id + '.', 'not_found');
  return r;
}

/** time-off.list: requests of the outlet's people (open first). */
function offList(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const status = util.oneOf(p, 'status', ['requested', 'approved', 'declined', 'cancelled', 'all'], 'all');
  const from = util.day(p, 'from', util.dayAdd(L('lib_outlets').today(app, outlet.id), -30));
  const staff = {};
  for (const s of util.findMany(app, 'staff', '1=1', '', 0)) if (T().worksAt(s, outlet.id)) staff[s.id] = true;
  const rows = util
    .findMany(app, 'time_off', 'to >= {:f}' + (status !== 'all' ? ' && status = {:st}' : ''), 'from', 0, { f: from, st: status })
    .filter((r) => staff[r.getString('staff')])
    .map((r) => offView(app, r));
  const rank = { requested: 0, approved: 1, declined: 2, cancelled: 3 };
  return rows.sort((a, b) => rank[a.status] - rank[b.status] || (a.from < b.from ? -1 : 1));
}

/** time-off.request: ask for time off (yourself; Team editors for anyone). */
function offRequest(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = subject(ctx, p, 'edit');
  const from = util.day(p, 'from', '');
  if (from === '') throw util.fail(400, 'from is the first day off.', 'missing_param', { param: 'from' });
  const to = util.day(p, 'to', from);
  if (to < from) throw util.fail(400, 'to is on or after from.', 'invalid_param', { param: 'to' });
  if (util.daysBetween(from, to) > 92) throw util.fail(400, 'At most 3 months at a time.', 'invalid_param', { param: 'to' });
  const part = util.oneOf(p, 'part', PARTS, 'full');
  if (part !== 'full' && to !== from) throw util.fail(400, 'Half days are one day.', 'invalid_param', { param: 'part' });
  const r = util.newRecord(app, 'time_off');
  r.set('staff', s.id);
  r.set('from', from);
  r.set('to', to);
  r.set('part', part);
  r.set('kind', util.oneOf(p, 'kind', OFF_KINDS, 'holiday'));
  r.set('status', 'requested');
  r.set('note', util.clip(util.squash(util.text(p, 'note', 500, '')), 500));
  r.set('by_name', util.clip(ctx.name || '', 120));
  app.save(r);
  try {
    L('lib_notify').notify(app, L('lib_team_clock').managers(app), { kind: 'time_off', title: nameOf(s) + ' asks for time off ' + from + (to !== from ? ' to ' + to : ''), link: '#/team?tab=requests', ref: 'time_off:' + r.id });
  } catch (err) {
    console.error('[ro] time off notify failed:', err);
  }
  ctx.auditInfo = { collection: 'time_off', record: r.id, summary: 'Time off asked for ' + nameOf(s) + ' ' + from + (to !== from ? ' to ' + to : '') };
  return offView(app, r);
}

function decideOff(ctx, p, status) {
  const util = u();
  const app = ctx.app;
  const r = offRef(ctx, util.req(p, 'request'));
  if (r.getString('status') !== 'requested' && !(status === 'declined' && r.getString('status') === 'approved')) throw util.fail(409, 'This request is ' + r.getString('status') + '.', 'conflict');
  r.set('status', status);
  r.set('decided_by', util.clip(ctx.name || '', 120));
  r.set('decided_at', util.nowIso());
  if (util.has(p, 'note')) r.set('note', util.clip(util.squash(util.text(p, 'note', 500, '')), 500));
  app.save(r);
  const s = util.byId(app, 'staff', r.getString('staff'));
  if (s !== null) {
    const span = r.getString('from') + (r.getString('to') !== r.getString('from') ? ' to ' + r.getString('to') : '');
    L('lib_team_shifts').tellStaff(app, s, { kind: 'time_off', outlet: homeOutlet(app, s), title: 'Time off ' + span + ' ' + status, body: status === 'approved' ? 'Approved by ' + (ctx.name || 'a manager') + '.' : 'Declined by ' + (ctx.name || 'a manager') + '.', ref: 'time_off:' + r.id + ':' + status, ref_collection: 'time_off', ref_id: r.id, by_name: ctx.name || '' });
  }
  ctx.auditInfo = { collection: 'time_off', record: r.id, summary: 'Time off of ' + nameOf(s) + ' ' + status };
  return offView(app, r);
}

function offApprove(ctx, p) {
  return decideOff(ctx, p, 'approved');
}

function offDecline(ctx, p) {
  return decideOff(ctx, p, 'declined');
}

/** time-off.cancel: the person (or a Team editor) withdraws a request. */
function offCancel(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = offRef(ctx, util.req(p, 'request'));
  const mine = L('lib_staff').staffOf(ctx);
  if (!(mine !== null && mine.id === r.getString('staff')) && !canEdit(ctx)) throw util.fail(403, 'You can only cancel your own requests.', 'not_permitted');
  if (r.getString('status') === 'cancelled' || r.getString('status') === 'declined') throw util.fail(409, 'This request is ' + r.getString('status') + '.', 'conflict');
  r.set('status', 'cancelled');
  app.save(r);
  ctx.auditInfo = { collection: 'time_off', record: r.id, summary: 'Time off cancelled' };
  return offView(app, r);
}

/* ---------------------------------------------------------------- swaps */

function swapView(app, r) {
  const util = u();
  const sh = util.byId(app, 'shifts', r.getString('shift'));
  const other = r.getString('other_shift') !== '' ? util.byId(app, 'shifts', r.getString('other_shift')) : null;
  const sv = (x) => (x ? { id: x.id, day: x.getString('day'), start: x.getString('start'), end: x.getString('end'), staff: x.getString('staff'), role: x.getString('role'), status: x.getString('status') } : null);
  return {
    id: r.id,
    kind: r.getString('kind'),
    status: r.getString('status'),
    outlet: r.getString('outlet'),
    shift: sv(sh),
    other_shift: sv(other),
    from: brief(app, r.getString('from_staff')),
    to: brief(app, r.getString('to_staff')),
    note: r.getString('note'),
    decided_by: r.getString('decided_by'),
    decided_at: r.getString('decided_at'),
    created: r.getString('created'),
  };
}

function swapRef(ctx, id) {
  const r = u().byId(ctx.app, 'shift_swaps', String(id || ''));
  if (r === null) throw u().fail(404, 'No swap request ' + id + '.', 'not_found');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

/** Warnings the receiving person would have if this request were approved. */
function swapWarnings(app, r) {
  const util = u();
  const sh = util.byId(app, 'shifts', r.getString('shift'));
  if (sh === null) return [];
  const wr = util.byId(app, 'schedule_weeks', sh.getString('week'));
  const outletId = sh.getString('outlet');
  const res = T().rulesFor(app, outletId, wr.getString('week'));
  const ppl = T().people(app, outletId, res.rules);
  const recs = util.findMany(app, 'shifts', 'week = {:w}', 'day,start', 0, { w: wr.id });
  const to = r.getString('to_staff');
  const from = r.getString('from_staff');
  const other = r.getString('other_shift');
  for (const x of recs) {
    if (x.id === sh.id && to !== '') x.set('staff', to);
    if (other !== '' && x.id === other) x.set('staff', from);
  }
  const w = T().weekWarnings(app, outletId, wr.getString('week'), recs, ppl, res, false);
  return (w.shifts[sh.id] || []).filter((x) => x.code !== 'notice');
}

/** swaps.list: requests waiting for a manager (and the recent decisions). */
function swapList(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const open = util.bool(p, 'open', true);
  const rows = util.findMany(app, 'shift_swaps', 'outlet = {:o}' + (open ? " && (status = 'asked' || status = 'accepted')" : ''), '-created', 100, { o: outlet.id });
  return rows.map((r) => {
    const v = swapView(app, r);
    v.waiting_for = r.getString('status') === 'accepted' || (r.getString('kind') === 'pick_up' && r.getString('status') === 'asked') ? 'manager' : 'colleague';
    if (v.waiting_for === 'manager') v.warnings = swapWarnings(app, r);
    return v;
  });
}

/** swaps.ask: give a shift away, swap it with a colleague's, or pick up an open shift (yourself). */
function swapAsk(ctx, p) {
  const util = u();
  const app = ctx.app;
  const me = subject(ctx, {}, 'edit');
  const kind = util.oneOf(p, 'kind', SWAP_KINDS, '');
  if (kind === '') throw util.fail(400, 'kind is swap, give_away or pick_up.', 'missing_param', { param: 'kind' });
  const sh = L('lib_team_shifts').shiftRef(ctx, util.req(p, 'shift'));
  if (sh.getString('status') !== 'published') throw util.fail(409, 'Only published shifts can be swapped or picked up.', 'not_published');
  if (util.findOne(app, 'shift_swaps', "shift = {:s} && (status = 'asked' || status = 'accepted')", { s: sh.id }) !== null) throw util.fail(409, 'This shift already has an open request.', 'swap_open');
  const r = util.newRecord(app, 'shift_swaps');
  r.set('shift', sh.id);
  r.set('outlet', sh.getString('outlet'));
  r.set('kind', kind);
  r.set('note', util.clip(util.squash(util.text(p, 'note', 300, '')), 300));
  if (kind === 'pick_up') {
    if (sh.getString('staff') !== '') throw util.fail(409, 'This shift is not open.', 'not_open');
    if (!T().worksAt(me, sh.getString('outlet'))) throw util.fail(409, 'You do not work at this outlet.', 'wrong_outlet');
    r.set('from_staff', '');
    r.set('to_staff', me.id);
    r.set('status', 'asked');
  } else {
    if (sh.getString('staff') !== me.id) throw util.fail(403, 'You can only give away or swap your own shifts.', 'not_permitted');
    r.set('from_staff', me.id);
    const to = util.str(p, 'to_staff', '');
    if (kind === 'swap' && to === '') throw util.fail(400, 'to_staff is the colleague to swap with.', 'missing_param', { param: 'to_staff' });
    if (to !== '') {
      const ts = L('lib_staff').ref(app, to);
      if (!ts.getBool('active') || !T().worksAt(ts, sh.getString('outlet'))) throw util.fail(409, nameOf(ts) + ' cannot work this shift here.', 'wrong_outlet');
      r.set('to_staff', ts.id);
    }
    if (kind === 'swap') {
      const other = L('lib_team_shifts').shiftRef(ctx, util.req(p, 'other_shift'));
      if (other.getString('staff') !== r.getString('to_staff')) throw util.fail(409, 'other_shift is a shift of the colleague you swap with.', 'invalid_param', { param: 'other_shift' });
      r.set('other_shift', other.id);
    }
    r.set('status', 'asked');
  }
  app.save(r);
  const target = r.getString('to_staff');
  if (kind !== 'pick_up' && target !== '') {
    const ts = util.byId(app, 'staff', target);
    if (ts !== null) L('lib_team_shifts').tellStaff(app, ts, { kind: 'swap', outlet: sh.getString('outlet'), title: nameOf(me) + (kind === 'swap' ? ' asks to swap shifts with you' : ' offers you a shift'), body: L('lib_team_shifts').dayWords(sh.getString('day')) + ' ' + sh.getString('start') + ' to ' + sh.getString('end'), ref: 'swap:' + r.id, ref_collection: 'shift_swaps', ref_id: r.id, by_name: nameOf(me) });
  }
  if (kind === 'pick_up') L('lib_notify').notify(app, L('lib_team_clock').managers(app), { kind: 'swap', title: nameOf(me) + ' wants the open shift ' + sh.getString('day') + ' ' + sh.getString('start'), link: '#/team?tab=requests', ref: 'swap:' + r.id });
  ctx.auditInfo = { collection: 'shift_swaps', record: r.id, outlet: sh.getString('outlet'), summary: nameOf(me) + ' asked: ' + kind.replace('_', ' ') + ' ' + sh.getString('day') + ' ' + sh.getString('start') };
  return swapView(app, r);
}

/** swaps.accept: the colleague takes the shift or the swap (then a manager approves). */
function swapAccept(ctx, p) {
  const util = u();
  const app = ctx.app;
  const me = subject(ctx, {}, 'edit');
  const r = swapRef(ctx, util.req(p, 'swap'));
  if (r.getString('status') !== 'asked' || r.getString('kind') === 'pick_up') throw util.fail(409, 'This request does not wait for a colleague.', 'conflict');
  const to = r.getString('to_staff');
  if (to !== '' && to !== me.id) throw util.fail(403, 'This request names someone else.', 'not_permitted');
  if (r.getString('from_staff') === me.id) throw util.fail(409, 'This is your own request.', 'conflict');
  if (!T().worksAt(me, r.getString('outlet'))) throw util.fail(409, 'You do not work at this outlet.', 'wrong_outlet');
  r.set('to_staff', me.id);
  r.set('status', 'accepted');
  app.save(r);
  L('lib_notify').notify(app, L('lib_team_clock').managers(app), { kind: 'swap', title: nameOf(me) + ' takes a shift of ' + nameOf(util.byId(app, 'staff', r.getString('from_staff'))), link: '#/team?tab=requests', ref: 'swap:' + r.id });
  ctx.auditInfo = { collection: 'shift_swaps', record: r.id, outlet: r.getString('outlet'), summary: nameOf(me) + ' accepted a ' + r.getString('kind').replace('_', ' ') };
  return swapView(app, r);
}

/** Give a shift to someone. A published shift with no pending change stays published as is (both people are told now). */
function moveShift(app, sh, staffId) {
  const S = L('lib_team_shifts');
  const pub = u().jsonOf(sh, 'published', null);
  const pending = sh.getBool('changed_after_publish');
  sh.set('staff', staffId);
  if (pub !== null && !pending) {
    pub.staff = staffId;
    sh.set('published', pub);
  } else if (pub !== null) sh.set('changed_after_publish', !S.same(pub, S.snap(sh)));
  app.save(sh);
}

/** swaps.approve: a manager approves; the shifts change at once and both people are told. */
function swapApprove(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = swapRef(ctx, util.req(p, 'swap'));
  const kind = r.getString('kind');
  const ready = r.getString('status') === 'accepted' || (kind === 'pick_up' && r.getString('status') === 'asked');
  if (!ready) throw util.fail(409, r.getString('status') === 'asked' ? 'The colleague has not accepted yet.' : 'This request is ' + r.getString('status') + '.', 'conflict');
  const sh = util.byId(app, 'shifts', r.getString('shift'));
  if (sh === null || sh.getString('status') === 'cancelled') throw util.fail(409, 'The shift was removed.', 'shift_cancelled');
  const to = r.getString('to_staff');
  const from = r.getString('from_staff');
  if (kind === 'pick_up' && sh.getString('staff') !== '') throw util.fail(409, 'Someone already has this shift.', 'not_open');
  moveShift(app, sh, to);
  if (kind === 'swap') {
    const other = util.byId(app, 'shifts', r.getString('other_shift'));
    if (other !== null) moveShift(app, other, from);
  }
  r.set('status', 'approved');
  r.set('decided_by', util.clip(ctx.name || '', 120));
  r.set('decided_at', util.nowIso());
  app.save(r);
  const when = L('lib_team_shifts').dayWords(sh.getString('day')) + ' ' + sh.getString('start') + ' to ' + sh.getString('end');
  for (const sid of [to, from]) {
    const s = sid ? util.byId(app, 'staff', sid) : null;
    if (s === null) continue;
    L('lib_team_shifts').tellStaff(app, s, { kind: 'swap', outlet: r.getString('outlet'), title: sid === to ? 'Shift approved: ' + when : 'Your shift ' + when + ' went to ' + nameOf(util.byId(app, 'staff', to)), body: 'Approved by ' + (ctx.name || 'a manager') + '.', ref: 'swap:' + r.id + ':approved', ref_collection: 'shift_swaps', ref_id: r.id, by_name: ctx.name || '' });
  }
  ctx.auditInfo = { collection: 'shift_swaps', record: r.id, outlet: r.getString('outlet'), summary: 'Approved ' + kind.replace('_', ' ') + ' of ' + when };
  return swapView(app, r);
}

/** swaps.decline: a manager declines; the asker is told. */
function swapDecline(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = swapRef(ctx, util.req(p, 'swap'));
  if (r.getString('status') !== 'asked' && r.getString('status') !== 'accepted') throw util.fail(409, 'This request is ' + r.getString('status') + '.', 'conflict');
  r.set('status', 'declined');
  r.set('decided_by', util.clip(ctx.name || '', 120));
  r.set('decided_at', util.nowIso());
  app.save(r);
  const asker = r.getString('kind') === 'pick_up' ? r.getString('to_staff') : r.getString('from_staff');
  const s = asker ? util.byId(app, 'staff', asker) : null;
  const sh = util.byId(app, 'shifts', r.getString('shift'));
  if (s !== null && sh !== null) L('lib_team_shifts').tellStaff(app, s, { kind: 'swap', outlet: r.getString('outlet'), title: 'Request declined: ' + L('lib_team_shifts').dayWords(sh.getString('day')) + ' ' + sh.getString('start'), body: 'Declined by ' + (ctx.name || 'a manager') + '.', ref: 'swap:' + r.id + ':declined', ref_collection: 'shift_swaps', ref_id: r.id, by_name: ctx.name || '' });
  ctx.auditInfo = { collection: 'shift_swaps', record: r.id, outlet: r.getString('outlet'), summary: 'Declined a ' + r.getString('kind').replace('_', ' ') };
  return swapView(app, r);
}

/** swaps.cancel: the asker (or a Team editor) withdraws a request. */
function swapCancel(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = swapRef(ctx, util.req(p, 'swap'));
  const mine = L('lib_staff').staffOf(ctx);
  const asker = r.getString('kind') === 'pick_up' ? r.getString('to_staff') : r.getString('from_staff');
  if (!(mine !== null && mine.id === asker) && !canEdit(ctx)) throw util.fail(403, 'You can only cancel your own requests.', 'not_permitted');
  if (r.getString('status') !== 'asked' && r.getString('status') !== 'accepted') throw util.fail(409, 'This request is ' + r.getString('status') + '.', 'conflict');
  r.set('status', 'cancelled');
  app.save(r);
  ctx.auditInfo = { collection: 'shift_swaps', record: r.id, outlet: r.getString('outlet'), summary: 'Cancelled a ' + r.getString('kind').replace('_', ' ') };
  return swapView(app, r);
}

/* ----------------------------------------------------------- the person */

/** team.me: your shifts, open shifts you could take, offers, time off, availability, tips, the clock and notices. */
function meOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = L('lib_team_clock').me(ctx);
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const today = L('lib_outlets').today(app, outlet.id);
  const until = util.dayAdd(today, 20);
  const outlets = {};
  for (const o of util.findMany(app, 'outlets', '1=1', '', 0)) outlets[o.id] = o.getString('name');
  const roles = T().rolesById(app);
  const roleName = (id) => (roles[id] ? roles[id].getString('name') : '');
  const open = {};
  for (const r of util.findMany(app, 'shift_swaps', "status = 'asked' || status = 'accepted'", '-created', 200)) open[r.getString('shift')] = r;
  const shifts = util
    .findMany(app, 'shifts', "staff = {:s} && status = 'published' && day >= {:a} && day <= {:b}", 'day,start', 0, { s: s.id, a: today, b: until })
    .map((x) => {
      const sw = open[x.id];
      return { id: x.id, day: x.getString('day'), start: x.getString('start'), end: x.getString('end'), break_min: x.getInt('break_min'), role: roleName(x.getString('role')), station: x.getString('station'), note: x.getString('note'), outlet: x.getString('outlet'), outlet_name: outlets[x.getString('outlet')] || '', paid_min: T().paidOf(x.getString('start'), x.getString('end'), x.getInt('break_min')), swap: sw ? swapView(app, sw) : null };
    });
  const myRole = s.getString('role');
  const openShifts = util
    .findMany(app, 'shifts', "staff = '' && status = 'published' && day >= {:a} && day <= {:b}", 'day,start', 0, { a: today, b: until })
    .filter((x) => T().worksAt(s, x.getString('outlet')) && (x.getString('role') === '' || x.getString('role') === myRole))
    .map((x) => ({ id: x.id, day: x.getString('day'), start: x.getString('start'), end: x.getString('end'), role: roleName(x.getString('role')), outlet_name: outlets[x.getString('outlet')] || '', asked: open[x.id] ? open[x.id].getString('to_staff') === s.id : false, taken: open[x.id] ? open[x.id].getString('to_staff') !== s.id : false }));
  const offers = util
    .findMany(app, 'shift_swaps', "status = 'asked' && kind != 'pick_up' && from_staff != {:s} && (to_staff = {:s} || to_staff = '')", '-created', 50, { s: s.id })
    .filter((r) => T().worksAt(s, r.getString('outlet')))
    .filter((r) => {
      const sh = util.byId(app, 'shifts', r.getString('shift'));
      return sh !== null && (r.getString('to_staff') === s.id || sh.getString('role') === '' || sh.getString('role') === myRole);
    })
    .map((r) => swapView(app, r));
  const mySwaps = util.findMany(app, 'shift_swaps', '(from_staff = {:s} || to_staff = {:s}) && created >= {:t}', '-created', 30, { s: s.id, t: new Date(Date.now() - 30 * 86400000).toISOString().replace('T', ' ') }).map((r) => swapView(app, r));
  const timeOff = util.findMany(app, 'time_off', 'staff = {:s} && to >= {:a}', 'from', 30, { s: s.id, a: util.dayAdd(today, -60) }).map((r) => offView(app, r));
  const tips = [];
  for (const run of util.findMany(app, 'tip_runs', "(status = 'approved' || status = 'exported') && to >= {:a}", '-to', 40, { a: util.dayAdd(today, -120) })) {
    for (const sh of util.jsonOf(run, 'shares', []) || []) {
      if (sh.staff !== s.id) continue;
      const pool = util.byId(app, 'tip_pools', run.getString('pool'));
      tips.push({ run: run.id, pool: pool ? pool.getString('name') : '', from: run.getString('from'), to: run.getString('to'), hours: sh.hours, share_minor: sh.share_minor, currency: run.getString('currency') });
    }
  }
  return {
    staff: { id: s.id, name: s.getString('name'), display_name: nameOf(s), colour: s.getInt('colour') || 1, photo: s.getString('photo'), role: roleName(myRole) },
    outlet: { id: outlet.id, name: outlet.getString('name'), currency: outlet.getString('currency') },
    today: today,
    clock: L('lib_team_clock').stateFor(ctx, s, outlet.id),
    shifts: shifts,
    open_shifts: openShifts,
    offers: offers,
    swaps: mySwaps,
    availability: availabilityView(app, s),
    time_off: timeOff,
    tips: tips.slice(0, 12),
  };
}

/** team.notices-seen: the person saw their notices (the time clock after the PIN, or /me). */
function noticesSeen(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = L('lib_team_clock').me(ctx);
  const ids = util.list(p, 'notices');
  let n = 0;
  for (const r of util.findMany(app, 'team_notices', "staff = {:s} && seen_at = ''", '', 0, { s: s.id })) {
    if (ids !== undefined && ids.indexOf(r.id) < 0) continue;
    r.set('seen_at', util.nowIso());
    app.save(r);
    n++;
  }
  return { seen: n };
}

module.exports = {
  subject: subject,
  availabilityView: availabilityView,
  availabilityGet: availabilityGet,
  availabilityList: availabilityList,
  availabilitySave: availabilitySave,
  termsSave: termsSave,
  offView: offView,
  offList: offList,
  offRequest: offRequest,
  offApprove: offApprove,
  offDecline: offDecline,
  offCancel: offCancel,
  swapView: swapView,
  swapList: swapList,
  swapAsk: swapAsk,
  swapAccept: swapAccept,
  swapApprove: swapApprove,
  swapDecline: swapDecline,
  swapCancel: swapCancel,
  meOp: meOp,
  noticesSeen: noticesSeen,
};

/** staff.changed: a person archived; their shifts from today on become open shifts. */
function onStaffChanged(ctx, payload) {
  const util = u();
  if (!payload || payload.change !== 'archived') return null;
  const sid = typeof payload.staff === 'string' ? payload.staff : payload.staff && payload.staff.id ? payload.staff.id : '';
  if (sid === '') return null;
  const app = ctx.app;
  let n = 0;
  for (const r of util.findMany(app, 'shifts', "staff = {:s} && day >= {:d} && status != 'cancelled'", '', 0, { s: sid, d: util.today(app) })) {
    r.set('staff', '');
    const pub = util.jsonOf(r, 'published', null);
    if (pub !== null) r.set('changed_after_publish', true);
    app.save(r);
    n++;
  }
  return { opened: n };
}

module.exports.onStaffChanged = onStaffChanged;
