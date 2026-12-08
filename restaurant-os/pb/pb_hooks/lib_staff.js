/// <reference path="../pb_data/types.d.ts" />
/**
 * Staff: the people who work the outlets and switch in on paired devices
 * with a 4 to 6 digit PIN (BUILD_SPEC 3.3.2).
 *
 * - A PIN is unique among the active staff of the outlets a person works
 *   (a PIN identifies who rang a sale). It is stored as a keyed hash
 *   (lib_seal.pepper with the app's key file), so a copy of the database
 *   alone cannot be searched for PINs.
 * - Five wrong PINs lock that person for five minutes (POS C-9): device
 *   unlocks and manager approvals count alike.
 * - Pay ({type: 'hourly'|'salary', rate_minor, currency}) is shown only to
 *   team:full, and to your AI agent only when the owner allows it.
 *
 *   ref(app, id)                 the staff record (404 when unknown)
 *   staffOf(ctx)                 the person behind a call: the one switched in on a device,
 *                                or the staff record linked to a member (null when none)
 *   verifyPin(app, staff, pin, o) throws 403 pin_wrong {left} / 409 pin_locked {until}
 *   view(app, rec, ctx)          the staff shape the screens read
 */

const MAX_FAILS = 5;
const LOCK_MINUTES = 5;
const COLOURS = 12;
const TRIVIAL = ['0000', '1111', '1234', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999', '4321', '1212', '0123'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function pinHash(pin) {
  return L('lib_seal').pepper('ro-staff-pin', pin);
}

function checkPinFormat(pin) {
  const s = String(pin === undefined || pin === null ? '' : pin).trim();
  if (!/^\d{4,6}$/.test(s)) throw u().fail(400, 'A staff PIN is 4 to 6 digits.', 'invalid_pin', { param: 'pin' });
  return s;
}

function outletsOf(rec) {
  return (u().jsonOf(rec, 'outlets', []) || []).filter((x) => typeof x === 'string' && x !== '');
}

function overlaps(a, b) {
  if (a.length === 0 || b.length === 0) return true;
  return a.some((x) => b.indexOf(x) >= 0);
}

/** Is this PIN already used by another active person who works one of these outlets? */
function pinTaken(app, pin, outlets, exceptId) {
  const util = u();
  for (const s of util.findMany(app, 'staff', 'active = true && pin_hash = {:h} && id != {:x}', '', 0, { h: pinHash(pin), x: exceptId || '' })) {
    if (overlaps(outlets, outletsOf(s))) return true;
  }
  return false;
}

/** A new 4-digit PIN nobody at these outlets uses. */
function generatePin(app, outlets, exceptId) {
  for (let i = 0; i < 200; i++) {
    const pin = $security.randomStringWithAlphabet(4, '0123456789');
    if (TRIVIAL.indexOf(pin) >= 0) continue;
    if (!pinTaken(app, pin, outlets, exceptId)) return pin;
  }
  throw u().fail(409, 'Could not find a free 4-digit PIN; give a 5 or 6 digit PIN instead.', 'pin_taken');
}

function setPinOn(app, rec, pin) {
  rec.set('pin_hash', pinHash(pin));
  rec.set('pin_set', true);
  rec.set('pin_fails', 0);
  rec.set('pin_locked_until', '');
}

/**
 * Check a person's PIN, counting failures (written at once, outside any
 * transaction the caller may be in). o: { op, device, outlet, as: 'approver' }.
 */
function verifyPin(app, s, pin, o) {
  const util = u();
  const opts = o || {};
  const who = s.getString('display_name') || s.getString('name');
  if (!s.getBool('active')) throw util.fail(403, who + ' is not active.', 'staff_inactive');
  if (!s.getBool('pin_set')) throw util.fail(409, who + ' has no PIN yet. A manager sets it in Settings, Staff.', 'pin_not_set');
  const until = s.getString('pin_locked_until');
  if (until !== '' && Date.parse(until) > Date.now()) throw util.fail(409, 'Too many wrong PINs for ' + who + '. Try again in ' + Math.max(1, Math.ceil((Date.parse(until) - Date.now()) / 60000)) + ' minutes.', 'pin_locked', { until: until, staff: s.id });
  const given = String(pin === undefined || pin === null ? '' : pin).trim();
  const ok = /^\d{4,6}$/.test(given) && $security.equal(pinHash(given), s.getString('pin_hash'));
  const fresh = app.findRecordById('staff', s.id);
  if (ok) {
    if (fresh.getInt('pin_fails') !== 0 || fresh.getString('pin_locked_until') !== '') {
      fresh.set('pin_fails', 0);
      fresh.set('pin_locked_until', '');
      app.save(fresh);
    }
    return true;
  }
  const fails = fresh.getInt('pin_fails') + 1;
  const audit = (summary) => L('lib_audit').write({ app: app, actor: 'system', isAgent: false, memberId: '', staffId: '', deviceId: opts.device || '', outlet: opts.outlet || '', name: 'Restaurant OS' }, { op: opts.op || 'pin', collection: 'staff', record: s.id, summary: summary });
  if (fails >= MAX_FAILS) {
    const lockUntil = new Date(Date.now() + LOCK_MINUTES * 60000).toISOString();
    fresh.set('pin_fails', 0);
    fresh.set('pin_locked_until', lockUntil);
    app.save(fresh);
    audit(who + ' was locked for ' + LOCK_MINUTES + ' minutes after ' + MAX_FAILS + ' wrong PINs');
    throw util.fail(409, 'Too many wrong PINs. ' + who + ' is locked for ' + LOCK_MINUTES + ' minutes.', 'pin_locked', { until: lockUntil, staff: s.id });
  }
  fresh.set('pin_fails', fails);
  app.save(fresh);
  audit('Wrong PIN for ' + who + (opts.as === 'approver' ? ' (manager approval)' : ''));
  const left = MAX_FAILS - fails;
  throw util.fail(403, 'Wrong PIN. ' + left + (left === 1 ? ' try left.' : ' tries left.'), opts.as === 'approver' ? 'approver_pin_wrong' : 'pin_wrong', { left: left, staff: s.id });
}

/* ---------------------------------------------------------------- views */

function canSeePay(ctx) {
  if (ctx.isAgent) return L('lib_settings').row(ctx.app).getBool('agent_sees_pay');
  return L('lib_auth').can(ctx, 'team', 'full');
}

function view(app, s, ctx, roles) {
  const util = u();
  const role = roles ? roles[s.getString('role')] || null : util.byId(app, 'roles', s.getString('role'));
  const m = util.byId(app, 'members', s.getString('member'));
  const until = s.getString('pin_locked_until');
  const out = {
    id: s.id,
    name: s.getString('name'),
    display_name: s.getString('display_name') || s.getString('name'),
    role: role ? { id: role.id, code: role.getString('code'), name: role.getString('name') } : null,
    outlets: outletsOf(s),
    pin_set: s.getBool('pin_set'),
    pin_locked: until !== '' && Date.parse(until) > Date.now(),
    pin_locked_until: until !== '' && Date.parse(until) > Date.now() ? until : '',
    phone: s.getString('phone'),
    email: s.getString('email'),
    colour: s.getInt('colour') || 1,
    photo: s.getString('photo'),
    active: s.getBool('active'),
    member: m ? { id: m.id, name: m.getString('name'), email: m.getString('email') } : null,
    starts: s.getString('starts'),
    notes: s.getString('notes'),
    training: s.getBool('training'),
    created: s.getString('created'),
  };
  if (ctx && canSeePay(ctx)) out.pay = util.jsonOf(s, 'pay', null);
  return out;
}

function ref(app, id) {
  const util = u();
  const r = String(id || '').trim();
  const s = util.byId(app, 'staff', r);
  if (s !== null) return s;
  if (r !== '') {
    const rows = util.rows(app, 'SELECT id FROM staff WHERE LOWER(name) = LOWER({:n}) OR LOWER(display_name) = LOWER({:n}) LIMIT 2', { id: '' }, { n: r });
    if (rows.length === 1) return app.findRecordById('staff', rows[0].id);
    if (rows.length > 1) throw util.fail(409, 'More than one person is called "' + r + '". Use the id.', 'ambiguous');
  }
  throw util.fail(404, 'No staff member ' + r + '. Run staff.list.', 'not_found');
}

/** The person behind a call (device session, or a member's linked staff record), or null. */
function staffOf(ctx) {
  if (ctx.staff) return ctx.staff;
  if (ctx.staffId) return u().byId(ctx.app, 'staff', ctx.staffId);
  return null;
}

function rolesById(app) {
  const out = {};
  for (const r of u().findMany(app, 'roles', '1=1', 'sort')) out[r.id] = r;
  return out;
}

/* ------------------------------------------------------------------ ops */

function list(ctx, p) {
  const util = u();
  const app = ctx.app;
  const where = [];
  const bind = {};
  const active = util.str(p, 'active', 'true');
  if (active === 'true' || active === 'false') where.push('active = ' + active);
  const role = util.str(p, 'role', '');
  if (role !== '') {
    where.push('role = {:r}');
    bind.r = L('lib_auth').roleRef(app, role).id;
  }
  const outlet = util.str(p, 'outlet', '');
  const oid = outlet !== '' ? L('lib_outlets').ref(app, outlet).id : '';
  const sc = L('lib_auth').scope(ctx);
  const roles = rolesById(app);
  return util
    .findMany(app, 'staff', where.length > 0 ? where.join(' && ') : '1=1', 'name', 0, bind)
    .filter((s) => {
      const outs = outletsOf(s);
      if (oid !== '' && outs.length > 0 && outs.indexOf(oid) < 0) return false;
      return sc.length === 0 || outs.length === 0 || overlaps(outs, sc);
    })
    .map((s) => view(app, s, ctx, roles));
}

function get(ctx, p) {
  return view(ctx.app, ref(ctx.app, u().req(p, 'staff')), ctx);
}

function outletsParam(ctx, p) {
  const util = u();
  const raw = util.list(p, 'outlets');
  if (raw === undefined) return undefined;
  const out = [];
  for (const r of raw) {
    const o = L('lib_outlets').ref(ctx.app, String(r));
    L('lib_outlets').mustSee(ctx, o.id);
    if (out.indexOf(o.id) < 0) out.push(o.id);
  }
  return out;
}

function roleParam(ctx, ref0) {
  const role = L('lib_auth').roleRef(ctx.app, ref0);
  if (role.getString('code') === 'owner' && !ctx.owner) throw u().fail(403, 'Only an owner can give someone the Owner role.', 'not_permitted');
  return role;
}

function payParam(ctx, p) {
  const util = u();
  const raw = util.obj(p, 'pay');
  if (raw === undefined) return undefined;
  if (!L('lib_auth').can(ctx, 'team', 'full')) throw util.fail(403, 'Pay is set by someone with full access to Team.', 'not_permitted');
  if (Object.keys(raw).length === 0) return null;
  const type = raw.type;
  if (type !== 'hourly' && type !== 'salary') throw util.fail(400, 'pay.type is hourly or salary.', 'invalid_param', { param: 'pay' });
  if (!Number.isInteger(raw.rate_minor) || raw.rate_minor < 0) throw util.fail(400, 'pay.rate_minor is a whole number of minor units.', 'invalid_param', { param: 'pay' });
  if (!/^[A-Z]{3}$/.test(String(raw.currency || ''))) throw util.fail(400, 'pay.currency is a three-letter code.', 'invalid_param', { param: 'pay' });
  return { type: type, rate_minor: raw.rate_minor, currency: raw.currency };
}

function applyFields(ctx, p, s) {
  const util = u();
  if (util.has(p, 'name')) {
    const n = util.squash(util.text(p, 'name', 120, ''));
    if (n === '') throw util.fail(400, 'name cannot be empty', 'invalid_param', { param: 'name' });
    s.set('name', n);
  }
  if (util.has(p, 'display_name')) s.set('display_name', util.squash(util.text(p, 'display_name', 40, '')));
  if (util.has(p, 'role')) s.set('role', roleParam(ctx, util.str(p, 'role', '')).id);
  const outs = outletsParam(ctx, p);
  if (outs !== undefined) s.set('outlets', outs);
  if (util.has(p, 'phone')) s.set('phone', util.text(p, 'phone', 40, ''));
  if (util.has(p, 'email')) {
    const e = util.str(p, 'email', '').toLowerCase();
    if (e !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw util.fail(400, 'Enter a valid email address.', 'invalid_param', { param: 'email' });
    s.set('email', e);
  }
  if (util.has(p, 'colour')) s.set('colour', util.int(p, 'colour', 1, 1, COLOURS));
  if (util.has(p, 'starts')) s.set('starts', util.day(p, 'starts', ''));
  if (util.has(p, 'notes')) s.set('notes', util.text(p, 'notes', 2000, ''));
  if (util.has(p, 'training')) s.set('training', util.bool(p, 'training', false));
  const pay = payParam(ctx, p);
  if (pay !== undefined) s.set('pay', pay);
}

/** Create a staff record in `app` (setup and staff.add). Returns { rec, pin_once }. */
function create(ctx, app, p) {
  const util = u();
  const s = util.newRecord(app, 'staff');
  const name = util.squash(util.text(p, 'name', 120, ''));
  if (name === '') throw util.fail(400, 'name is required, e.g. --name "Aisha Rahman"', 'missing_param', { param: 'name' });
  s.set('name', name);
  s.set('display_name', name.split(' ')[0].slice(0, 40));
  s.set('active', true);
  s.set('outlets', []);
  s.set('colour', 1 + (util.count(app, 'SELECT COUNT(*) AS n FROM staff') % COLOURS));
  s.set('role', roleParam(ctx, util.req(p, 'role', 'server')).id);
  applyFields(Object.assign({}, ctx, { app: app }), p, s);
  const outs = outletsOf(s);
  let pinOnce = '';
  const given = util.str(p, 'pin', '');
  if (given !== '') {
    const pin = checkPinFormat(given);
    if (pinTaken(app, pin, outs, '')) throw util.fail(409, 'Someone at this outlet already uses that PIN. Choose another.', 'pin_taken', { param: 'pin' });
    setPinOn(app, s, pin);
  } else {
    pinOnce = generatePin(app, outs, '');
    setPinOn(app, s, pinOnce);
  }
  app.save(s);
  return { rec: s, pin_once: pinOnce };
}

function add(ctx, p) {
  const made = create(ctx, ctx.app, p);
  const out = view(ctx.app, made.rec, ctx);
  if (made.pin_once !== '') out.pin_once = made.pin_once;
  ctx.auditInfo = { collection: 'staff', record: made.rec.id, summary: 'Added ' + made.rec.getString('name') + ' to the staff', after: view(ctx.app, made.rec, null) };
  L('lib_events').emit(ctx, 'staff.changed', { staff: made.rec.id, change: 'added' });
  return out;
}

function update(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = ref(app, util.req(p, 'staff'));
  const before = view(app, s, null);
  applyFields(ctx, p, s);
  if (util.has(p, 'outlets') && s.getBool('pin_set') && s.getString('pin_hash') !== '') {
    for (const o of util.findMany(app, 'staff', 'active = true && pin_hash = {:h} && id != {:x}', '', 0, { h: s.getString('pin_hash'), x: s.id })) {
      if (overlaps(outletsOf(s), outletsOf(o))) throw util.fail(409, 'At that outlet someone else already uses the same PIN. Set a new PIN first.', 'pin_taken');
    }
  }
  app.save(s);
  const after = view(app, s, null);
  ctx.auditInfo = { collection: 'staff', record: s.id, summary: 'Changed ' + s.getString('name'), before: before, after: after };
  L('lib_events').emit(ctx, 'staff.changed', { staff: s.id, change: 'updated' });
  return view(app, s, ctx);
}

function setPin(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = ref(app, util.req(p, 'staff'));
  const given = util.str(p, 'pin', '');
  let pinOnce = '';
  if (given !== '') {
    const pin = checkPinFormat(given);
    if (pinTaken(app, pin, outletsOf(s), s.id)) throw util.fail(409, 'Someone at this outlet already uses that PIN. Choose another.', 'pin_taken', { param: 'pin' });
    setPinOn(app, s, pin);
  } else {
    pinOnce = generatePin(app, outletsOf(s), s.id);
    setPinOn(app, s, pinOnce);
  }
  app.save(s);
  ctx.auditInfo = { collection: 'staff', record: s.id, summary: 'Set a new PIN for ' + s.getString('name') };
  L('lib_events').emit(ctx, 'staff.changed', { staff: s.id, change: 'pin' });
  return pinOnce !== '' ? { pin_once: pinOnce } : {};
}

function setActive(ctx, p, active) {
  const util = u();
  const app = ctx.app;
  const s = ref(app, util.req(p, 'staff'));
  if (!active && s.getString('member') !== '' && s.getString('member') === ctx.memberId) throw util.fail(409, 'You cannot archive yourself.', 'invalid');
  // Coming back while someone at the same outlet took the same PIN: this person needs a new one.
  if (active && s.getBool('pin_set') && s.getString('pin_hash') !== '') {
    for (const o of util.findMany(app, 'staff', 'active = true && pin_hash = {:h} && id != {:x}', '', 0, { h: s.getString('pin_hash'), x: s.id })) {
      if (overlaps(outletsOf(s), outletsOf(o))) {
        s.set('pin_hash', '');
        s.set('pin_set', false);
      }
    }
  }
  s.set('active', active);
  app.save(s);
  if (!active) L('lib_devices').endOpen(app, 'staff', s.id, 'archived');
  ctx.auditInfo = { collection: 'staff', record: s.id, summary: (active ? 'Restored ' : 'Archived ') + s.getString('name') };
  L('lib_events').emit(ctx, 'staff.changed', { staff: s.id, change: active ? 'restored' : 'archived' });
  return view(app, s, ctx);
}

function archive(ctx, p) {
  return setActive(ctx, p, false);
}

function restore(ctx, p) {
  return setActive(ctx, p, true);
}

/* ---------------------------------------------------------------- photo */

/** staff.photo: the picture of a staff member (protected file, through the session or a paired device). */
function photoOp(ctx, p) {
  const s = ref(ctx.app, u().req(p, 'staff'));
  if (s === null) throw u().fail(404, 'No staff member ' + p.staff + '.', 'not_found', { param: 'staff' });
  return L('lib_files').serve(ctx, s, 'photo', s.getString('display_name') || s.getString('name'), false);
}

/** staff.set-photo: a person sets their own photo; Team edit sets anyone's. */
function setPhotoOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = ref(app, util.req(p, 'staff'));
  if (s === null) throw util.fail(404, 'No staff member ' + p.staff + '.', 'not_found', { param: 'staff' });
  if (s.id !== ctx.staffId && !L('lib_auth').can(ctx, 'team', 'edit')) throw util.fail(403, 'Only your own photo, unless you have Team edit.', 'not_permitted', { module: 'team', level: 'edit' });
  const who = s.getString('display_name') || s.getString('name');
  if (util.bool(p, 'remove', false)) {
    s.set('photo', null);
    app.save(s);
    ctx.auditInfo = { collection: 'staff', record: s.id, summary: 'Removed the photo of ' + who };
    return { id: s.id, photo: '' };
  }
  const f = L('lib_files').fileParam(ctx, p, 'photo', 'path');
  if (f === null) throw util.fail(400, 'Attach the photo, or give --path with the absolute path of a JPEG, PNG or WebP image of 5 MB at most (your AI agent), or --remove true.', 'missing_param', { param: 'photo' });
  const mime = L('lib_files').mimeOf(String(f.originalName || f.name || ''));
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(mime) < 0) throw util.fail(400, 'A photo is a JPEG, PNG or WebP image.', 'invalid_param', { param: 'photo' });
  if (f.size > 5242880) throw util.fail(400, 'The photo is too large (5 MB at most).', 'invalid_param', { param: 'photo' });
  s.set('photo', f);
  app.save(s);
  ctx.auditInfo = { collection: 'staff', record: s.id, summary: 'Set the photo of ' + who };
  return { id: s.id, photo: app.findRecordById('staff', s.id).getString('photo') };
}

module.exports = {
  photoOp: photoOp,
  setPhotoOp: setPhotoOp,
  MAX_FAILS: MAX_FAILS,
  LOCK_MINUTES: LOCK_MINUTES,
  COLOURS: COLOURS,
  pinHash: pinHash,
  checkPinFormat: checkPinFormat,
  pinTaken: pinTaken,
  generatePin: generatePin,
  verifyPin: verifyPin,
  outletsOf: outletsOf,
  view: view,
  ref: ref,
  staffOf: staffOf,
  create: create,
  list: list,
  get: get,
  add: add,
  update: update,
  setPin: setPin,
  archive: archive,
  restore: restore,
};
