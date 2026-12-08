/// <reference path="../pb_data/types.d.ts" />
/**
 * Paired devices and the PIN switch (BUILD_SPEC 3.3.3).
 *
 * - A manager adds a device in Settings (outlet, name, kind, station) and
 *   gets a 6-character pairing code (valid 15 minutes, stored hashed) and a
 *   QR link #/pair/{code}. The device trades the code for a device token
 *   (devices.pair, stored hashed). A member signed in on the browser can
 *   also pair it directly (devices.pair-here).
 * - Every request from a device sends X-RO-Device: {device token} and, when
 *   a person switched in, X-RO-Session: {session token}. fromRequest()
 *   resolves both; lib_auth builds the device context from them.
 * - The lock view lists the staff of the outlet whose role may use this
 *   device kind (devices.tiles); a PIN switches a person in
 *   (devices.unlock): five wrong PINs lock that person for five minutes.
 * - A staff session ends on Switch (devices.lock), on auto-lock (the
 *   device's auto_lock_min idle minutes; default 5 on registers, handhelds,
 *   host stands and kiosks, never on kitchen, expo, board and display
 *   screens, which need no person), on unpairing and when the device is
 *   removed or the person archived.
 */

const KINDS = ['register', 'handheld', 'kitchen', 'expo', 'host', 'kiosk', 'board', 'display'];
// The module that brings each kind's job (routes.tsx KIND_MODULE says the same for the screens).
const KIND_MODULE = { register: 'register', handheld: 'register', display: 'register', kitchen: 'kitchen', expo: 'kitchen', board: 'kitchen', host: 'bookings', kiosk: 'team' };
const PERSONLESS = ['kitchen', 'expo', 'board', 'display'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_MINUTES = 15;
const SEEN_EVERY_MS = 60 * 1000;
const ACTIVE_EVERY_MS = 30 * 1000;
const ONLINE_MS = 2 * 60 * 1000;
const PREF_KEYS = { theme: ['host', 'light', 'dark'], text_size: ['normal', 'large', 'larger'], layout: null, receipt_width: [58, 80], auto_lock_min: null, printer: null, language: null };

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function defaultPrefs(kind) {
  return { theme: 'host', text_size: 'normal', layout: '', receipt_width: 80, auto_lock_min: PERSONLESS.indexOf(kind) >= 0 ? 0 : 5 };
}

function prefsOf(d) {
  return Object.assign(defaultPrefs(d.getString('kind')), u().jsonOf(d, 'prefs', {}) || {});
}

function online(d) {
  const t = Date.parse(d.getString('last_seen'));
  return !Number.isNaN(t) && Date.now() - t < ONLINE_MS;
}

function view(app, d) {
  const util = u();
  const o = util.byId(app, 'outlets', d.getString('outlet'));
  const open = util.one(app, "SELECT s.staff AS staff, COALESCE(NULLIF(t.display_name, ''), t.name) AS name FROM staff_sessions s JOIN staff t ON t.id = s.staff WHERE s.device = {:d} AND s.ended = '' ORDER BY s.started DESC LIMIT 1", { staff: '', name: '' }, { d: d.id });
  return {
    id: d.id,
    name: d.getString('name'),
    kind: d.getString('kind'),
    outlet: d.getString('outlet'),
    outlet_name: o ? o.getString('name') : '',
    station: d.getString('station'),
    status: d.getString('status'),
    paired_by: d.getString('paired_by'),
    paired_at: d.getString('paired_at'),
    last_seen: d.getString('last_seen'),
    online: d.getString('status') === 'paired' && online(d),
    code_expires: d.getString('code_hash') !== '' ? d.getString('code_expires') : '',
    prefs: prefsOf(d),
    person: open ? { staff: open.staff, name: open.name } : null,
  };
}

/** The compact device the shell and devices.me show. */
function brief(d) {
  return { id: d.id, name: d.getString('name'), kind: d.getString('kind'), outlet: d.getString('outlet'), station: d.getString('station'), prefs: prefsOf(d) };
}

function ref(app, id) {
  const d = u().byId(app, 'devices', String(id || '').trim());
  if (d === null || d.getString('status') === 'removed') throw u().fail(404, 'No device ' + id + '. Run devices.list.', 'not_found');
  return d;
}

function newCode() {
  return $security.randomStringWithAlphabet(6, CODE_ALPHABET);
}

function setCode(d) {
  const code = newCode();
  d.set('code_hash', u().sha('ro-pair:' + code));
  d.set('code_expires', new Date(Date.now() + CODE_MINUTES * 60000).toISOString());
  return code;
}

/* ------------------------------------------------------------ requests */

/**
 * The device (and the person switched in) a request names. An unknown or
 * removed device token answers 401 device_unknown (the screen forgets its
 * token); a session that ended or went idle is ignored (the device is
 * locked). Seen marks are throttled writes.
 */
function fromRequest(app, e) {
  const util = u();
  const auth = L('lib_auth');
  const tok = auth.header(e, 'X-RO-Device').trim();
  const d = tok === '' ? null : util.findOne(app, 'devices', "token_hash = {:h} && status = 'paired'", { h: util.sha('ro-device:' + tok) });
  if (d === null) throw util.fail(401, 'This device is not paired any more. Pair it again in Settings, Devices.', 'device_unknown');
  const now = Date.now();
  const seen = Date.parse(d.getString('last_seen'));
  if (Number.isNaN(seen) || now - seen > SEEN_EVERY_MS) {
    try {
      util.exec(app, 'UPDATE devices SET last_seen = {:t} WHERE id = {:id}', { t: util.nowIso(), id: d.id });
    } catch {
      /* never block a request on this */
    }
  }
  const out = { device: d, session: null, staff: null };
  const st = auth.header(e, 'X-RO-Session').trim();
  if (st === '') return out;
  const s = util.findOne(app, 'staff_sessions', "token_hash = {:h} && device = {:d} && ended = ''", { h: util.sha('ro-session:' + st), d: d.id });
  if (s === null) return out;
  const last = Date.parse(s.getString('last_active'));
  const idleMin = Number(prefsOf(d).auto_lock_min) || 0;
  if (idleMin > 0 && !Number.isNaN(last) && now - last > idleMin * 60000) {
    endSession(app, s, 'idle');
    return out;
  }
  const staff = util.byId(app, 'staff', s.getString('staff'));
  if (staff === null || !staff.getBool('active')) {
    endSession(app, s, 'archived');
    return out;
  }
  if (Number.isNaN(last) || now - last > ACTIVE_EVERY_MS) {
    try {
      util.exec(app, 'UPDATE staff_sessions SET last_active = {:t} WHERE id = {:id}', { t: util.nowIso(), id: s.id });
    } catch {
      /* never block a request on this */
    }
  }
  out.session = s;
  out.staff = staff;
  return out;
}

function endSession(app, s, reason) {
  s.set('ended', u().nowIso());
  s.set('end_reason', reason);
  app.save(s);
}

/** End every open session of a device (or of a staff member). */
function endOpen(app, field, id, reason) {
  let n = 0;
  for (const s of u().findMany(app, 'staff_sessions', field + " = {:x} && ended = ''", '', 0, { x: id })) {
    endSession(app, s, reason);
    n++;
  }
  return n;
}

/** Minute job: end sessions idle past their device's auto-lock. */
function expireSessions(app) {
  const util = u();
  const rows = util.rows(app, "SELECT s.id AS id, s.last_active AS last, d.kind AS kind, d.prefs AS prefs FROM staff_sessions s JOIN devices d ON d.id = s.device WHERE s.ended = ''", { id: '', last: '', kind: '', prefs: '' });
  let n = 0;
  for (const r of rows) {
    let prefs = {};
    try {
      prefs = JSON.parse(r.prefs || '{}') || {};
    } catch {
      prefs = {};
    }
    const idle = Number(Object.assign(defaultPrefs(r.kind), prefs).auto_lock_min) || 0;
    const last = Date.parse(r.last);
    if (idle > 0 && !Number.isNaN(last) && Date.now() - last > idle * 60000) {
      endSession(app, app.findRecordById('staff_sessions', r.id), 'idle');
      n++;
    }
  }
  return n;
}

/* ------------------------------------------------------- manager side */

function kindParam(p, required) {
  const util = u();
  const k = util.str(p, 'kind', '');
  if (k === '') {
    if (required) throw util.fail(400, 'kind is required: ' + KINDS.join(', '), 'missing_param', { param: 'kind' });
    return '';
  }
  if (KINDS.indexOf(k) < 0) throw util.fail(400, 'kind must be one of: ' + KINDS.join(', '), 'invalid_param', { param: 'kind' });
  // A device's job comes from its module: a kind whose module is not in this app cannot be added.
  const needs = KIND_MODULE[k];
  const shipped = L('lib_catalog').modules();
  if (needs && Array.isArray(shipped) && shipped.indexOf(needs) < 0) throw util.fail(409, 'A ' + k + ' device needs the ' + needs + ' module, which this app does not have yet.', 'module_missing', { param: 'kind', module: needs });
  return k;
}

function stationParam(p, kind) {
  const util = u();
  const st = util.text(p, 'station', 30, '');
  if (st !== '' && !/^[a-z0-9]{15}$/.test(st)) throw util.fail(400, 'station is the id of a kitchen station.', 'invalid_param', { param: 'station' });
  if (st !== '' && kind !== 'kitchen') throw util.fail(400, 'Only a kitchen screen has a station.', 'invalid_param', { param: 'station' });
  return st;
}

function list(ctx, p) {
  const util = u();
  const app = ctx.app;
  const where = ["status != 'removed'"];
  const bind = {};
  const outlet = util.str(p, 'outlet', '');
  if (outlet !== '') {
    where.push('outlet = {:o}');
    bind.o = L('lib_outlets').ref(app, outlet).id;
  }
  const sc = L('lib_auth').scope(ctx);
  return util
    .findMany(app, 'devices', where.join(' && '), 'outlet,name', 0, bind)
    .filter((d) => sc.length === 0 || sc.indexOf(d.getString('outlet')) >= 0)
    .map((d) => view(app, d));
}

function make(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').ref(app, util.req(p, 'outlet'));
  L('lib_outlets').mustSee(ctx, outlet.id);
  const name = util.squash(util.text(p, 'name', 80, ''));
  if (name === '') throw util.fail(400, 'name is required, e.g. --name "Bar register"', 'missing_param', { param: 'name' });
  const kind = kindParam(p, true);
  const d = util.newRecord(app, 'devices');
  d.set('outlet', outlet.id);
  d.set('name', name);
  d.set('kind', kind);
  d.set('station', stationParam(p, kind));
  d.set('status', 'unpaired');
  d.set('prefs', defaultPrefs(kind));
  return d;
}

/** devices.add: a device waiting for its pairing code to be entered on it. */
function add(ctx, p) {
  const d = make(ctx, p);
  const code = setCode(d);
  ctx.app.save(d);
  ctx.auditInfo = { collection: 'devices', record: d.id, summary: 'Added the ' + d.getString('kind') + ' device ' + d.getString('name') };
  return { device: view(ctx.app, d), code: code, expires: d.getString('code_expires') };
}

/** devices.code: a new pairing code (the device pairs again; the old browser stops when the new one pairs). */
function code(ctx, p) {
  const util = u();
  const d = ref(ctx.app, util.req(p, 'device'));
  L('lib_outlets').mustSee(ctx, d.getString('outlet'));
  const c = setCode(d);
  ctx.app.save(d);
  ctx.auditInfo = { collection: 'devices', record: d.id, summary: 'New pairing code for ' + d.getString('name') };
  return { code: c, expires: d.getString('code_expires') };
}

function issueToken(app, d, by) {
  const util = u();
  const tok = $security.randomString(48);
  d.set('token_hash', util.sha('ro-device:' + tok));
  d.set('code_hash', '');
  d.set('code_expires', '');
  d.set('status', 'paired');
  d.set('paired_by', util.clip(by, 160));
  d.set('paired_at', util.nowIso());
  d.set('last_seen', util.nowIso());
  app.save(d);
  endOpen(app, 'device', d.id, 'replaced');
  return tok;
}

/** devices.pair (public): the device trades its code for its token. */
function pair(ctx, p) {
  const util = u();
  const app = ctx.app;
  const c = util.req(p, 'code').replace(/[\s-]/g, '').toUpperCase();
  const bad = () => util.fail(400, 'That pairing code is not right or has expired. Ask a manager for a new one.', 'bad_code');
  if (!/^[A-Z0-9]{6}$/.test(c)) throw bad();
  const d = util.findOne(app, 'devices', "code_hash = {:h} && status != 'removed'", { h: util.sha('ro-pair:' + c) });
  if (d === null) throw bad();
  const exp = Date.parse(d.getString('code_expires'));
  if (Number.isNaN(exp) || exp < Date.now()) throw bad();
  const tok = issueToken(app, d, 'pairing code');
  ctx.auditInfo = { collection: 'devices', record: d.id, summary: 'Paired ' + d.getString('name') + ' with its code' };
  ctx.device = d;
  ctx.outlet = d.getString('outlet');
  L('lib_events').emit(ctx, 'device.paired', { device: d.id, outlet: d.getString('outlet'), kind: d.getString('kind') });
  return { device_token: tok, device: brief(d) };
}

/** devices.pair-here: a signed-in member turns this browser into a device. */
function pairHere(ctx, p) {
  const d = make(ctx, p);
  ctx.app.save(d);
  const tok = issueToken(ctx.app, d, ctx.name);
  ctx.auditInfo = { collection: 'devices', record: d.id, summary: 'Paired this browser as ' + d.getString('name') };
  L('lib_events').emit(ctx, 'device.paired', { device: d.id, outlet: d.getString('outlet'), kind: d.getString('kind') });
  return { device_token: tok, device: brief(d) };
}

function readPrefs(raw, cur) {
  const util = u();
  const out = Object.assign({}, cur);
  for (const k of Object.keys(raw || {})) {
    if (PREF_KEYS[k] === undefined) throw util.fail(400, 'Unknown device setting "' + k + '". Settings: ' + Object.keys(PREF_KEYS).join(', '), 'invalid_param', { param: 'prefs' });
    const v = raw[k];
    if (PREF_KEYS[k] !== null && PREF_KEYS[k].indexOf(v) < 0) throw util.fail(400, 'prefs.' + k + ' must be one of: ' + PREF_KEYS[k].join(', '), 'invalid_param', { param: 'prefs' });
    if (k === 'auto_lock_min' && (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 240)) throw util.fail(400, 'prefs.auto_lock_min is whole minutes from 0 (never) to 240.', 'invalid_param', { param: 'prefs' });
    if ((k === 'layout' || k === 'printer' || k === 'language') && (typeof v !== 'string' || v.length > 60)) throw util.fail(400, 'prefs.' + k + ' is a short text.', 'invalid_param', { param: 'prefs' });
    if (k === 'language' && v !== '' && L('lib_i18n').known(v) === '') throw util.fail(400, 'prefs.language is empty (follow the outlet) or one of: ' + L('lib_i18n').languages().join(', ') + '.', 'invalid_param', { param: 'prefs' });
    out[k] = v;
  }
  return out;
}

function update(ctx, p) {
  const util = u();
  const app = ctx.app;
  const d = ref(app, util.req(p, 'device'));
  L('lib_outlets').mustSee(ctx, d.getString('outlet'));
  const before = view(app, d);
  if (util.has(p, 'name')) {
    const n = util.squash(util.text(p, 'name', 80, ''));
    if (n === '') throw util.fail(400, 'name cannot be empty', 'invalid_param', { param: 'name' });
    d.set('name', n);
  }
  if (util.has(p, 'kind')) d.set('kind', kindParam(p, true));
  if (util.has(p, 'station')) d.set('station', stationParam(p, d.getString('kind')));
  else if (d.getString('kind') !== 'kitchen') d.set('station', '');
  if (util.has(p, 'prefs')) d.set('prefs', readPrefs(util.obj(p, 'prefs'), prefsOf(d)));
  app.save(d);
  const after = view(app, d);
  ctx.auditInfo = { collection: 'devices', record: d.id, summary: 'Changed the device ' + d.getString('name'), before: before, after: after };
  return after;
}

function remove(ctx, p) {
  const util = u();
  const app = ctx.app;
  const d = ref(app, util.req(p, 'device'));
  L('lib_outlets').mustSee(ctx, d.getString('outlet'));
  d.set('status', 'removed');
  d.set('token_hash', '');
  d.set('code_hash', '');
  d.set('code_expires', '');
  app.save(d);
  endOpen(app, 'device', d.id, 'removed');
  ctx.auditInfo = { collection: 'devices', record: d.id, summary: 'Removed the device ' + d.getString('name') };
  return {};
}

/* -------------------------------------------------------- device side */

function staffBrief(app, s) {
  const auth = L('lib_auth');
  const role = u().byId(app, 'roles', s.getString('role'));
  return {
    id: s.id,
    name: s.getString('name'),
    display_name: s.getString('display_name') || s.getString('name'),
    colour: s.getInt('colour') || 1,
    role: role ? { code: role.getString('code'), name: role.getString('name') } : null,
    levels: auth.levelsOfRole(role),
    limits: auth.limitsOfRole(role),
    training: s.getBool('training'),
  };
}

function me(ctx) {
  const app = ctx.app;
  const o = u().byId(app, 'outlets', ctx.outlet);
  return {
    device: brief(ctx.device),
    outlet: o ? { id: o.id, name: o.getString('name'), currency: o.getString('currency'), locale: o.getString('locale'), timezone: o.getString('timezone') } : null,
    staff: ctx.staff ? staffBrief(app, ctx.staff) : null,
  };
}

/** Staff who may switch in on this device: active, with a PIN, at this outlet, whose role may use this kind. */
function eligible(app, d) {
  const auth = L('lib_auth');
  const util = u();
  const kind = d.getString('kind');
  const outlet = d.getString('outlet');
  const roles = {};
  for (const r of util.findMany(app, 'roles', '1=1', 'sort')) roles[r.id] = r;
  return util.findMany(app, 'staff', 'active = true && pin_set = true', 'name').filter((s) => {
    const r = roles[s.getString('role')];
    if (!r || auth.devicesOfRole(r).indexOf(kind) < 0) return false;
    const outs = util.jsonOf(s, 'outlets', []) || [];
    return outs.length === 0 || outs.indexOf(outlet) >= 0;
  });
}

function tiles(ctx) {
  const app = ctx.app;
  const util = u();
  const roles = {};
  for (const r of util.findMany(app, 'roles', '1=1', 'sort')) roles[r.id] = r;
  return eligible(app, ctx.device).map((s) => {
    const r = roles[s.getString('role')];
    return { id: s.id, display_name: s.getString('display_name') || s.getString('name'), colour: s.getInt('colour') || 1, role: r ? { code: r.getString('code'), name: r.getString('name') } : null };
  });
}

/** devices.unlock: a person switches in with their PIN (one person at a time on a device). */
function unlock(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = L('lib_staff').ref(app, util.req(p, 'staff'));
  const ok = eligible(app, ctx.device).some((x) => x.id === s.id);
  if (!ok) throw util.fail(403, (s.getString('display_name') || s.getString('name')) + ' cannot use this ' + ctx.deviceKind + '.', 'not_permitted');
  L('lib_staff').verifyPin(app, s, util.str(p, 'pin', ''), { op: 'devices.unlock', device: ctx.deviceId, outlet: ctx.outlet });
  endOpen(app, 'device', ctx.deviceId, 'replaced');
  const tok = $security.randomString(48);
  const ses = util.newRecord(app, 'staff_sessions');
  ses.set('device', ctx.deviceId);
  ses.set('staff', s.id);
  ses.set('token_hash', util.sha('ro-session:' + tok));
  ses.set('started', util.nowIso());
  ses.set('last_active', util.nowIso());
  ses.set('ended', '');
  app.save(ses);
  ctx.staff = s;
  ctx.staffId = s.id;
  ctx.actor = 'staff';
  ctx.name = s.getString('display_name') || s.getString('name');
  ctx.auditInfo = { collection: 'staff_sessions', record: ses.id, summary: ctx.name + ' switched in on ' + ctx.device.getString('name') };
  return { session_token: tok, staff: staffBrief(app, s) };
}

/** devices.lock: Switch (the person in leaves; the device shows its lock view). */
function lock(ctx) {
  const n = endOpen(ctx.app, 'device', ctx.deviceId, 'switch');
  ctx.auditInfo = { collection: 'devices', record: ctx.deviceId, summary: n > 0 ? (ctx.staff ? ctx.name : 'The person') + ' switched out of ' + ctx.device.getString('name') : 'Locked ' + ctx.device.getString('name') };
  return {};
}

function prefs(ctx, p) {
  const util = u();
  const raw = util.obj(p, 'prefs');
  if (raw === undefined) throw util.fail(400, 'prefs is required, e.g. --prefs \'{"text_size":"large"}\'', 'missing_param', { param: 'prefs' });
  const d = ctx.app.findRecordById('devices', ctx.deviceId);
  d.set('prefs', readPrefs(raw, prefsOf(d)));
  ctx.app.save(d);
  ctx.auditInfo = { collection: 'devices', record: d.id, summary: 'Changed the settings of ' + d.getString('name') };
  return brief(d);
}

/** devices.unpair: the device forgets itself (a manager pairs it again with a new code). */
function unpair(ctx) {
  const d = ctx.app.findRecordById('devices', ctx.deviceId);
  d.set('status', 'unpaired');
  d.set('token_hash', '');
  ctx.app.save(d);
  endOpen(ctx.app, 'device', d.id, 'sign_out');
  ctx.auditInfo = { collection: 'devices', record: d.id, summary: 'Unpaired ' + d.getString('name') };
  return {};
}

module.exports = {
  KINDS: KINDS,
  PERSONLESS: PERSONLESS,
  fromRequest: fromRequest,
  expireSessions: expireSessions,
  endOpen: endOpen,
  view: view,
  brief: brief,
  ref: ref,
  prefsOf: prefsOf,
  staffBrief: staffBrief,
  list: list,
  add: add,
  code: code,
  pair: pair,
  pairHere: pairHere,
  update: update,
  remove: remove,
  me: me,
  tiles: tiles,
  unlock: unlock,
  lock: lock,
  prefs: prefs,
  unpair: unpair,
};
