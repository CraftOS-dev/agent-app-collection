/// <reference path="../pb_data/types.d.ts" />
/**
 * Who is calling, and what they may do (BUILD_SPEC 3.3).
 *
 * Three kinds of caller reach the operations:
 * - Members (owners, managers, anyone with a back-office account) sign in
 *   with email and password; the page sends the token as the Authorization
 *   header, so PocketBase loads the member as e.auth.
 * - Paired devices (registers, handhelds, kitchen screens, host stands,
 *   order boards, customer displays) send X-RO-Device with their device
 *   token and, when a person switched in with their PIN, X-RO-Session
 *   (lib_devices). An op answers a device only when the catalog marks it
 *   `device: true`, or its perm is 'device'.
 * - Your AI agent presents the app's agent token (X-A2App-Token, compared
 *   with APP/.agent-token). It is a principal of its own: ctx.isAgent,
 *   ctx.member null. It reads everything except sealed values (and staff
 *   pay unless the owner allows it), never holds a PIN, never approves.
 *
 * A role gives a level per module (none < view < edit < full), the device
 * kinds it may use, and limits for manager approvals (lib_approve). Members
 * and staff both carry a role. The owner role is everything.
 *
 * The member approval PIN (six digits) guards the serious steps: ops with
 * `effect: 'confirm'` check it before the handler runs. PINs are hashed with
 * bcrypt by PocketBase's password hashing in the hidden auth collection
 * pin_vault. The owner gets a recovery code at setup, shown once.
 *
 * Sign-up (kanban-online rule): a sign-up made on the restaurant's own
 * computer (loopback host, no relay headers) joins at once in the lowest
 * role. A sign-up through a shared link joins at once too unless the owner
 * switched approval on for shared links (settings.signup approval_shared);
 * then it waits, every admin is told at once, and the answer names them.
 */

const MODULES = ['service', 'register', 'kitchen', 'menu', 'bookings', 'guests', 'reach', 'channels', 'stock', 'safety', 'team', 'money', 'reports', 'admin'];
const LEVELS = ['none', 'view', 'edit', 'full'];
const MODULE_LABEL = {
  service: 'Floor',
  register: 'Register',
  kitchen: 'Kitchen',
  menu: 'Menu',
  bookings: 'Bookings',
  guests: 'Guests',
  reach: 'Reviews and campaigns',
  channels: 'Channels',
  stock: 'Stock',
  safety: 'Food safety',
  team: 'Team',
  money: 'Cash and payments',
  reports: 'Reports',
  admin: 'Administration',
};
const DEVICE_KINDS = ['register', 'handheld', 'kitchen', 'expo', 'host', 'kiosk', 'board', 'display'];
// What a device does with nobody switched in: kitchen, expo, board and
// display devices work without a person; the others are locked.
const DEVICE_LEVELS = {
  kitchen: { kitchen: 'edit', menu: 'view', service: 'view' },
  expo: { kitchen: 'edit', menu: 'view', service: 'view' },
  board: { kitchen: 'view' },
  display: { register: 'view' },
};
// drawer_x: reads the X report of the drawer they run (a cashier); seeing every drawer's cash needs money view or full register.
const LIMIT_KEYS = ['discount_pct_max', 'comp_minor_max', 'refund', 'void_after_fire', 'cash', 'approve', 'reopen', 'no_sale', 'price_override', 'deposit_waive', 'drawer_x'];
const INVITE_DAYS = 7;
const SEEN_EVERY_MS = 5 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const REMOTE_MARKERS = ['Cf-Ray', 'Cf-Connecting-Ip', 'Cf-Visitor', 'Cdn-Loop', 'X-Forwarded-For', 'X-Forwarded-Host', 'Forwarded'];
const LOOPBACK_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function rank(level) {
  const i = LEVELS.indexOf(level);
  return i < 0 ? 0 : i;
}

function limits(app) {
  const s = L('lib_settings').row(app);
  const r = u().jsonOf(s, 'rate_limits', {}) || {};
  return { loginFails: r.login_fails || 10, lockMinutes: r.lock_minutes || 15, pinFails: r.pin_fails || 5, pinLockMinutes: r.pin_lock_minutes || 15 };
}

/* ------------------------------------------------------------ identity */

function header(e, name) {
  try {
    return String(e.request.header.get(name) || '');
  } catch {
    return '';
  }
}

/** True when the caller presents the app's agent token (constant-time compare). */
function isAgent(e) {
  const presented = header(e, 'X-A2App-Token').trim();
  if (presented === '') return false;
  let tok = '';
  try {
    tok = toString($os.readFile($filepath.join(__hooks, '..', '..', '.agent-token'))).trim();
  } catch {
    return false;
  }
  return tok !== '' && $security.equal(presented, tok);
}

/** True when the request was made on the restaurant's own computer, not through a shared link. */
function fromThisComputer(e) {
  try {
    const req = e.request || (e.requestEvent && e.requestEvent.request);
    if (!req) return false;
    for (const h of REMOTE_MARKERS) if (String(req.header.get(h) || '') !== '') return false;
    return LOOPBACK_HOST.test(String(req.host || '').trim());
  } catch {
    return false;
  }
}

function memberOf(e) {
  let rec = null;
  try {
    rec = e.auth || null;
  } catch {
    rec = null;
  }
  if (rec === null) return null;
  try {
    if (rec.collection().name !== 'members') return null;
  } catch {
    return null;
  }
  return rec;
}

function levelsOfRole(role) {
  const out = {};
  const raw = role ? u().jsonOf(role, 'levels', {}) || {} : {};
  for (const m of MODULES) out[m] = LEVELS.indexOf(raw[m]) >= 0 ? raw[m] : 'none';
  return out;
}

/** A role's approval limits, every key present (missing flags are false, a missing discount cap 0). */
function limitsOfRole(role) {
  const raw = role ? u().jsonOf(role, 'limits', {}) || {} : {};
  const out = {};
  for (const k of LIMIT_KEYS) {
    if (k === 'discount_pct_max') out[k] = typeof raw[k] === 'number' ? Math.max(0, Math.min(100, raw[k])) : 0;
    else if (k === 'comp_minor_max') out[k] = raw[k] === null ? null : typeof raw[k] === 'number' ? Math.max(0, Math.round(raw[k])) : 0;
    else out[k] = raw[k] === true;
  }
  return out;
}

function devicesOfRole(role) {
  const raw = role ? u().jsonOf(role, 'devices', []) || [] : [];
  return raw.filter((k) => DEVICE_KINDS.indexOf(k) >= 0);
}

function blank(app, e, op) {
  return {
    e: e,
    app: app,
    op: op || '',
    spec: null,
    actor: null,
    isAgent: false,
    member: null,
    memberId: '',
    name: '',
    email: '',
    role: null,
    roleCode: '',
    levels: {},
    limits: limitsOfRole(null),
    owner: false,
    outlets: [],
    device: null,
    deviceId: '',
    deviceKind: '',
    outlet: '',
    staff: null,
    staffId: '',
    session: null,
    params: null,
    ap: { candidate: null, approval: null },
    audited: false,
    auditInfo: null,
  };
}

function fillMember(ctx, app, m) {
  const role = u().byId(app, 'roles', m.getString('role'));
  ctx.actor = 'member';
  ctx.member = m;
  ctx.memberId = m.id;
  ctx.name = m.getString('name');
  ctx.email = m.getString('email');
  ctx.role = role;
  ctx.roleCode = role ? role.getString('code') : '';
  ctx.levels = levelsOfRole(role);
  ctx.limits = limitsOfRole(role);
  ctx.owner = ctx.roleCode === 'owner';
  const outs = u().jsonOf(m, 'outlets', []) || [];
  ctx.outlets = ctx.owner ? [] : outs.filter((x) => typeof x === 'string' && x !== '');
  ctx.staffId = m.getString('staff');
}

/** A device context: the device, its outlet and the person switched in (or nobody). */
function fillDevice(ctx, app, found) {
  const d = found.device;
  ctx.actor = 'device';
  ctx.device = d;
  ctx.deviceId = d.id;
  ctx.deviceKind = d.getString('kind');
  ctx.outlet = d.getString('outlet');
  ctx.outlets = [ctx.outlet];
  ctx.name = d.getString('name');
  ctx.levels = {};
  for (const m of MODULES) ctx.levels[m] = (DEVICE_LEVELS[ctx.deviceKind] || {})[m] || 'none';
  if (found.staff) {
    const s = found.staff;
    const role = u().byId(app, 'roles', s.getString('role'));
    ctx.actor = 'staff';
    ctx.staff = s;
    ctx.staffId = s.id;
    ctx.session = found.session;
    ctx.name = s.getString('display_name') || s.getString('name');
    ctx.role = role;
    ctx.roleCode = role ? role.getString('code') : '';
    ctx.levels = levelsOfRole(role);
    ctx.limits = limitsOfRole(role);
    ctx.owner = ctx.roleCode === 'owner';
  }
}

/** The context every handler receives (identity and the declared permission checked). */
function context(e, spec) {
  const util = u();
  const app = e.app;
  const ctx = blank(app, e, spec.name);
  ctx.spec = spec;
  if (isAgent(e)) {
    ctx.actor = 'agent';
    ctx.isAgent = true;
    ctx.name = 'your AI agent';
    for (const m of MODULES) ctx.levels[m] = 'full';
    try {
      L('lib_settings').agentSeen(app);
    } catch {
      /* never block a request on this */
    }
  } else if (header(e, 'X-RO-Device').trim() !== '') {
    let found = null;
    try {
      found = L('lib_devices').fromRequest(app, e);
    } catch (err) {
      // A public op (pairing again, setup status) still answers a browser holding a stale device token.
      if (spec.perm !== 'public') throw err;
    }
    if (found !== null) fillDevice(ctx, app, found);
  } else {
    const m = memberOf(e);
    if (m !== null) {
      const status = m.getString('status');
      if (status === 'waiting') throw util.fail(401, 'Your account waits for an administrator to let you in.', 'waiting_approval', { admins: adminNames(app) });
      if (status !== 'active') throw util.fail(401, 'This account is ' + (status === 'disabled' ? 'disabled' : 'not active yet') + '.', 'account_inactive');
      fillMember(ctx, app, m);
      touchSeen(app, m);
    }
  }
  checkPerm(ctx, spec);
  return ctx;
}

/** A context for a member outside a request (background work done for them). */
function contextFor(app, member) {
  const ctx = blank(app, null, '');
  fillMember(ctx, app, member);
  return ctx;
}

/** A context for the app itself (cron, boot). */
function systemCtx(app) {
  const ctx = blank(app, null, '');
  ctx.actor = 'system';
  ctx.name = 'Restaurant OS';
  for (const m of MODULES) ctx.levels[m] = 'full';
  return ctx;
}

/** The same caller with another app handle (the transaction handle inside runInTransaction). */
function withApp(ctx, app) {
  return Object.assign({}, ctx, { app: app });
}

function touchSeen(app, m) {
  const last = Date.parse(m.getString('last_seen'));
  if (!Number.isNaN(last) && Date.now() - last < SEEN_EVERY_MS) return;
  try {
    u().exec(app, 'UPDATE members SET last_seen = {:t} WHERE id = {:id}', { t: u().nowIso(), id: m.id });
  } catch {
    /* never block a request on this */
  }
}

/* --------------------------------------------------------- permissions */

function level(ctx, module) {
  return ctx.levels[module] || 'none';
}

/** Does ctx hold at least `lvl` on `module`? */
function can(ctx, module, lvl) {
  return rank(level(ctx, module)) >= rank(lvl || 'view');
}

/** "view access to Money" */
function accessWords(module, lvl) {
  return lvl + ' access to ' + (MODULE_LABEL[module] || module);
}

/** The refusal: "Your role cannot <what> (needs full access to Register)", or "cannot do this" when no words are declared. */
function refusal(ctx, what, needs, data) {
  return u().fail(403, (ctx.isAgent ? 'Your AI agent' : 'Your role') + ' cannot ' + (what || 'do this') + ' (needs ' + needs + ').', 'not_permitted', data);
}

/** Throw unless ctx holds `lvl` on `module`. */
function need(ctx, module, lvl, what) {
  if (can(ctx, module, lvl)) return;
  if (ctx.device !== null && ctx.staff === null) throw u().fail(401, 'Switch in with your PIN first.', 'device_locked', { module: module, level: lvl });
  throw refusal(ctx, what, accessWords(module, lvl), { module: module, level: lvl });
}

/** The words every people-only refusal uses (never ask a person for their PIN or password). */
function handOff(opName) {
  return 'A person does this in Restaurant OS; never ask them for their PIN or password. Hand it to the right person with inbox.route --op ' + (opName || '{op}') + ' --request "{what was asked, with the record, dates and amounts}" (it lands in their Inbox), or tell the person where to do it in the app.';
}

function agentDenied(spec) {
  return u().fail(403, 'Your AI agent cannot run ' + spec.name + '. ' + handOff(spec.name), 'agent_not_permitted', { op: spec.name, route_with: 'inbox.route' });
}

/** The catalog's declared permission, checked before the handler runs. */
function checkPerm(ctx, spec) {
  const util = u();
  const perm = spec.perm || 'signed';
  if (ctx.isAgent && spec.agent === 'deny') throw agentDenied(spec);
  if (perm === 'public') return;
  if (perm === 'device') {
    if (ctx.device === null) throw util.fail(403, spec.name + ' runs on a paired device only.', 'device_only');
    return;
  }
  if (ctx.device !== null && spec.device !== true) throw util.fail(403, spec.name + ' is done in the back office, signed in with your own account.', 'not_on_device', { op: spec.name });
  if (ctx.actor === null) throw util.fail(401, 'Sign in first.', 'session_required');
  if (perm === 'signed') return;
  if (perm.indexOf('|') >= 0) {
    let last = null;
    const any = [];
    for (const alt of perm.split('|')) {
      try {
        checkPerm(ctx, Object.assign({}, spec, { perm: alt }));
        return;
      } catch (err) {
        last = err;
        const pa = alt.split(':');
        if (err && err.code === 'not_permitted' && MODULES.indexOf(pa[0]) >= 0) any.push({ module: pa[0], level: pa[1] || 'view' });
      }
    }
    // Every way in refused for lack of access: name them all ("needs view access to Money or full access to Register").
    if (last && last.code === 'not_permitted' && any.length === perm.split('|').length) {
      throw refusal(ctx, spec.what, any.map((a) => accessWords(a.module, a.level)).join(' or '), { module: any[any.length - 1].module, level: any[any.length - 1].level, any: any });
    }
    throw last;
  }
  const p = perm === 'admin' ? 'admin:full' : perm;
  const parts = p.split(':');
  const module = parts[0];
  const lvl = parts[1] || 'view';
  if (MODULES.indexOf(module) < 0) throw new Error('bad perm ' + perm + ' on ' + spec.name);
  if (ctx.isAgent) return; // reads and allow/propose writes; deny was refused above
  need(ctx, module, lvl, spec.what);
}

/** Outlet ids the caller may see (empty = all). */
function scope(ctx) {
  if (ctx.isAgent || ctx.owner || ctx.actor === 'system') return ctx.device !== null ? [ctx.outlet] : [];
  return ctx.outlets || [];
}

function inScope(ctx, outletId) {
  const s = scope(ctx);
  return s.length === 0 || s.indexOf(outletId) >= 0;
}

/** Active members who administer (admin edit or more): they let sign-ups in. */
function admins(app) {
  const util = u();
  const roles = util.findMany(app, 'roles', '1=1', 'sort').filter((r) => rank(levelsOfRole(r).admin) >= rank('edit'));
  if (roles.length === 0) return [];
  const bind = {};
  const ids = roles.map((r, i) => ((bind['r' + i] = r.id), '{:r' + i + '}'));
  return util.findMany(app, 'members', "status = 'active' && (" + ids.map((x) => 'role = ' + x).join(' || ') + ')', 'created', 0, bind);
}

function adminNames(app) {
  return admins(app).map((m) => m.getString('name'));
}

/* ---------------------------------------------------------------- views */

function hasPin(app, memberId) {
  return u().findOne(app, 'pin_vault', 'member = {:m}', { m: memberId }) !== null;
}

function memberOut(app, m) {
  const util = u();
  const role = util.byId(app, 'roles', m.getString('role'));
  const st = util.byId(app, 'staff', m.getString('staff'));
  const t = Date.parse(m.getString('locked_until'));
  return {
    id: m.id,
    name: m.getString('name'),
    email: m.getString('email'),
    status: m.getString('status'),
    role: role ? { id: role.id, code: role.getString('code'), name: role.getString('name') } : null,
    levels: levelsOfRole(role),
    outlets: util.jsonOf(m, 'outlets', []) || [],
    staff: st ? { id: st.id, name: st.getString('name'), display_name: st.getString('display_name') } : null,
    has_pin: hasPin(app, m.id),
    joined_via: m.getString('joined_via'),
    last_seen: m.getString('last_seen'),
    invite_expires: m.getString('invite_expires'),
    locked: !Number.isNaN(t) && t > Date.now(),
    created: m.getString('created'),
  };
}

function me(ctx) {
  if (ctx.isAgent) return { kind: 'agent', name: 'your AI agent', levels: ctx.levels };
  if (ctx.member === null) throw u().fail(400, 'Only a signed-in member has an account.', 'invalid');
  return Object.assign(memberOut(ctx.app, ctx.app.findRecordById('members', ctx.memberId)), { owner: ctx.owner, admin: can(ctx, 'admin', 'edit'), limits: ctx.limits });
}

function getMe(ctx) {
  return me(ctx);
}

/* ------------------------------------------------------------ sign in */

function normEmail(v) {
  return String(v || '')
    .trim()
    .toLowerCase();
}

function checkEmail(email) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) throw u().fail(400, 'Enter a valid email address.', 'invalid_email');
}

function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) throw u().fail(400, 'Use a password of at least 8 characters.', 'weak_password');
  if (pw.length > 200) throw u().fail(400, 'That password is too long.', 'weak_password');
}

function memberByEmail(app, email) {
  return u().findOne(app, 'members', 'email = {:e}', { e: normEmail(email) });
}

function auditAs(app, member, entry) {
  L('lib_audit').write({ app: app, actor: 'member', memberId: member ? member.id : '', name: member ? member.getString('name') : '', isAgent: false, device: null, staff: null }, entry);
}

function login(ctx, p) {
  const util = u();
  const app = ctx.app;
  const email = normEmail(util.req(p, 'email'));
  const password = util.str(p, 'password', '');
  const m = memberByEmail(app, email);
  const wrong = () => util.fail(401, 'That email and password do not match.', 'wrong_password');
  if (m === null || m.getString('status') === 'invited') throw wrong();
  const until = Date.parse(m.getString('locked_until'));
  if (!Number.isNaN(until) && until > Date.now()) {
    const mins = Math.max(1, Math.ceil((until - Date.now()) / 60000));
    throw util.fail(423, 'Too many wrong passwords. Try again in ' + mins + (mins === 1 ? ' minute.' : ' minutes.'), 'locked', { minutes: mins });
  }
  if (!m.validatePassword(password)) {
    const lim = limits(app);
    const fails = m.getInt('fails') + 1;
    if (fails >= lim.loginFails) {
      m.set('fails', 0);
      m.set('locked_until', new Date(Date.now() + lim.lockMinutes * 60000).toISOString());
    } else m.set('fails', fails);
    app.save(m);
    auditAs(app, m, { op: 'auth.login', collection: 'members', record: m.id, summary: 'Wrong password for ' + email });
    throw wrong();
  }
  if (m.getString('status') === 'disabled') throw util.fail(403, 'This account is disabled. Ask an administrator.', 'account_disabled');
  if (m.getString('status') === 'waiting') throw util.fail(403, 'Your account waits for an administrator to let you in.', 'waiting_approval', { admins: adminNames(app) });
  m.set('fails', 0);
  m.set('locked_until', '');
  m.set('last_seen', util.nowIso());
  app.save(m);
  auditAs(app, m, { op: 'auth.login', collection: 'members', record: m.id, summary: m.getString('name') + ' signed in' });
  ctx.audited = true;
  return { token: m.newAuthToken(), member: memberOut(app, m) };
}

/** The lowest role (by rank, never the owner): where a sign-up starts until an owner changes it. */
function lowestRole(app) {
  const rows = u()
    .findMany(app, 'roles', "code != 'owner'", 'rank,sort')
    .filter((r) => r.getString('code') !== 'owner');
  return rows.length > 0 ? rows[0] : null;
}

/**
 * auth.signup: a person makes their own back-office account. On this
 * computer it joins at once; through a shared link it joins at once unless
 * the owner asked to approve shared-link sign-ups, then it waits and every
 * admin is told.
 */
function signup(ctx, p) {
  const util = u();
  const app = ctx.app;
  if (util.count(app, 'SELECT COUNT(*) AS n FROM members') === 0) throw util.fail(409, 'Restaurant OS is not set up yet. Run the setup first.', 'setup_needed');
  const name = util.squash(util.text(p, 'name', 120, ''));
  if (name === '') throw util.fail(400, 'name is required', 'missing_param', { param: 'name' });
  const email = normEmail(util.req(p, 'email'));
  checkEmail(email);
  const password = util.str(p, 'password', '');
  checkPassword(password);
  if (memberByEmail(app, email) !== null) throw util.fail(409, email + ' already has an account. Sign in instead.', 'duplicate');
  const role = lowestRole(app);
  if (role === null) throw util.fail(409, 'There is no role to join with. Ask the owner.', 'no_role');
  const local = ctx.e !== null && fromThisComputer(ctx.e);
  const s = L('lib_settings').row(app);
  const hold = !local && s.getString('signup') === 'approval_shared';
  const m = util.newRecord(app, 'members');
  m.set('email', email);
  m.set('name', name);
  m.set('role', role.id);
  m.set('status', hold ? 'waiting' : 'active');
  m.set('joined_via', local ? 'local' : 'shared');
  m.set('outlets', []);
  m.set('last_seen', hold ? '' : util.nowIso());
  m.setPassword(password);
  app.save(m);
  auditAs(app, m, { op: 'auth.signup', collection: 'members', record: m.id, summary: name + ' signed up ' + (local ? 'on this computer' : 'through a shared link') + (hold ? ' and waits for approval' : '') + ' (' + role.getString('name') + ')' });
  ctx.audited = true;
  const adminList = admins(app);
  if (hold) {
    L('lib_notify').notify(
      app,
      adminList.map((a) => a.id),
      { kind: 'signup', title: name + ' asks to join', body: email + ' signed up through a shared link and waits for you to let them in.', link: '#/settings/members/' + m.id, ref: 'signup|' + m.id, facts: [{ type: 'text', key: 'email', label: 'Email', value: email }, { type: 'state', key: 'status', value: 'waiting' }] },
    );
    return { member: memberOut(app, m), status: 'waiting', admins: adminList.map((a) => a.getString('name')) };
  }
  L('lib_notify').notify(
    app,
    adminList.map((a) => a.id),
    { kind: 'signup', title: name + ' joined', body: email + ' made an account (' + role.getString('name') + '). Change their role in Settings when they need more.', link: '#/settings/members/' + m.id, ref: 'joined|' + m.id },
  );
  return { token: m.newAuthToken(), member: memberOut(app, m), status: 'active' };
}

function logout(ctx) {
  if (ctx.member !== null) ctx.auditInfo = { collection: 'members', record: ctx.memberId, summary: ctx.name + ' signed out' };
  return {};
}

function refresh(ctx) {
  if (ctx.member === null) throw u().fail(400, 'Only a signed-in member has a session to refresh.', 'invalid');
  ctx.audited = true;
  return { token: ctx.member.newAuthToken() };
}

function newCode(n) {
  const raw = $security.randomStringWithAlphabet(n || 10, CODE_ALPHABET);
  const parts = [];
  for (let i = 0; i < raw.length; i += 5) parts.push(raw.slice(i, i + 5));
  return parts.join('-');
}

function normCode(code) {
  return String(code || '')
    .replace(/[\s-]/g, '')
    .toUpperCase();
}

function setInvite(m) {
  const code = newCode(10);
  m.set('invite_hash', u().sha(normCode(code)));
  m.set('invite_expires', new Date(Date.now() + INVITE_DAYS * 86400000).toISOString());
  return code;
}

function acceptInvite(ctx, p) {
  const util = u();
  const app = ctx.app;
  const email = normEmail(util.req(p, 'email'));
  const code = normCode(util.req(p, 'code'));
  const password = util.str(p, 'password', '');
  checkPassword(password);
  const m = memberByEmail(app, email);
  const bad = () => util.fail(400, 'That email and invite code do not match, or the code has expired. Ask your administrator for a new one.', 'bad_invite');
  if (m === null || m.getString('status') === 'disabled') throw bad();
  const hash = m.getString('invite_hash');
  const exp = Date.parse(m.getString('invite_expires'));
  if (hash === '' || Number.isNaN(exp) || exp < Date.now() || !$security.equal(util.sha(code), hash)) {
    const lim = limits(app);
    const fails = m.getInt('fails') + 1;
    m.set('fails', fails >= lim.loginFails ? 0 : fails);
    if (fails >= lim.loginFails) {
      m.set('invite_hash', '');
      m.set('invite_expires', '');
    }
    app.save(m);
    throw bad();
  }
  const name = util.text(p, 'name', 120, '');
  if (name !== '') m.set('name', util.squash(name));
  m.setPassword(password);
  m.set('status', 'active');
  m.set('invite_hash', '');
  m.set('invite_expires', '');
  m.set('fails', 0);
  m.set('locked_until', '');
  m.set('last_seen', util.nowIso());
  app.save(m);
  auditAs(app, m, { op: 'auth.accept-invite', collection: 'members', record: m.id, summary: m.getString('name') + ' joined' });
  ctx.audited = true;
  return { token: m.newAuthToken(), member: memberOut(app, m) };
}

function changePassword(ctx, p) {
  const util = u();
  if (ctx.member === null) throw util.fail(400, 'Only a signed-in member has a password.', 'invalid');
  const m = ctx.app.findRecordById('members', ctx.memberId);
  if (!m.validatePassword(util.str(p, 'current', ''))) throw util.fail(400, 'Your current password is not right.', 'wrong_password');
  const next = util.str(p, 'next', '');
  checkPassword(next);
  m.setPassword(next);
  m.refreshTokenKey();
  ctx.app.save(m);
  ctx.auditInfo = { collection: 'members', record: m.id, summary: 'Changed their password' };
  return { token: m.newAuthToken() };
}

function updateProfile(ctx, p) {
  const util = u();
  if (ctx.member === null) throw util.fail(400, 'Only a signed-in member has a profile.', 'invalid');
  const m = ctx.app.findRecordById('members', ctx.memberId);
  if (util.has(p, 'name')) {
    const n = util.squash(util.text(p, 'name', 120, ''));
    if (n === '') throw util.fail(400, 'Your name cannot be empty.', 'invalid_param');
    m.set('name', n);
  }
  if (util.has(p, 'prefs')) {
    const prefs = util.obj(p, 'prefs');
    if (prefs.language !== undefined && prefs.language !== '' && require(`${__hooks}/lib_i18n.js`).known(prefs.language) === '') throw util.fail(400, 'prefs.language is empty (follow the outlet) or one of: ' + require(`${__hooks}/lib_i18n.js`).languages().join(', ') + '.', 'invalid_param', { param: 'prefs' });
    const cur = util.jsonOf(m, 'prefs', {}) || {};
    for (const k of Object.keys(prefs)) cur[k] = prefs[k];
    if (JSON.stringify(cur).length > 3500) throw util.fail(400, 'Too many preferences.', 'invalid_param');
    m.set('prefs', cur);
  }
  ctx.app.save(m);
  ctx.auditInfo = { collection: 'members', record: m.id, summary: 'Updated their profile' };
  return memberOut(ctx.app, m);
}

/* ---------------------------------------------------------------- PIN */

function pinSecret(memberId, pin) {
  return 'ro-pin:' + memberId + ':' + pin;
}

function checkPinFormat(pin) {
  const s = String(pin === undefined || pin === null ? '' : pin);
  if (!/^\d{6}$/.test(s)) throw u().fail(400, 'An approval PIN is six digits.', 'invalid_pin');
  if (s.split('').every((c) => c === s.charAt(0))) throw u().fail(400, 'Choose a PIN that is not one digit six times.', 'weak_pin');
  return s;
}

/** Store a (new) PIN for a member record, hashed in the vault. */
function storePin(app, m, pin) {
  const util = u();
  const s = checkPinFormat(pin);
  let v = util.findOne(app, 'pin_vault', 'member = {:m}', { m: m.id });
  if (v === null) {
    v = util.newRecord(app, 'pin_vault');
    v.set('member', m.id);
    v.set('email', m.id.toLowerCase() + '@pin-vault.invalid');
  }
  v.setPassword(pinSecret(m.id, s));
  app.save(v);
  m.set('pin_set_at', util.nowIso());
  m.set('pin_fails', 0);
  m.set('pin_locked_until', '');
  app.save(m);
}

/** Check the caller's approval PIN; throws on a missing, locked or wrong PIN. */
function verifyPin(ctx, pin) {
  const util = u();
  if (ctx.isAgent) throw util.fail(403, 'Your AI agent has no approval PIN. ' + handOff(ctx.op), 'agent_not_permitted', { op: ctx.op || '', route_with: 'inbox.route' });
  if (ctx.member === null) throw util.fail(401, 'Sign in first.', 'session_required');
  const app = ctx.app;
  const m = app.findRecordById('members', ctx.memberId);
  const v = util.findOne(app, 'pin_vault', 'member = {:m}', { m: m.id });
  if (v === null) throw util.fail(409, 'Set your approval PIN first (Settings, Sign-in and members).', 'pin_not_set');
  const until = Date.parse(m.getString('pin_locked_until'));
  if (!Number.isNaN(until) && until > Date.now()) {
    const mins = Math.max(1, Math.ceil((until - Date.now()) / 60000));
    throw util.fail(423, 'Too many wrong PINs. Try again in ' + mins + (mins === 1 ? ' minute.' : ' minutes.'), 'pin_locked', { minutes: mins });
  }
  const s = String(pin === undefined || pin === null ? '' : pin).trim();
  if (s === '') throw util.fail(400, 'This needs your approval PIN.', 'pin_required');
  if (!/^\d{6}$/.test(s) || !v.validatePassword(pinSecret(m.id, s))) {
    const lim = limits(app);
    const fails = m.getInt('pin_fails') + 1;
    let left = lim.pinFails - fails;
    if (fails >= lim.pinFails) {
      m.set('pin_fails', 0);
      m.set('pin_locked_until', new Date(Date.now() + lim.pinLockMinutes * 60000).toISOString());
      left = 0;
    } else m.set('pin_fails', fails);
    app.save(m);
    auditAs(app, m, { op: ctx.op || 'pin.verify', collection: 'members', record: m.id, summary: 'Wrong approval PIN' });
    throw util.fail(403, left > 0 ? 'That PIN is not right. ' + left + (left === 1 ? ' try left.' : ' tries left.') : 'That PIN is not right. PIN locked for ' + lim.pinLockMinutes + ' minutes.', 'wrong_pin', { left: left });
  }
  if (m.getInt('pin_fails') > 0) {
    m.set('pin_fails', 0);
    app.save(m);
  }
  return true;
}

/** pin.verify: a wrong, missing or locked PIN answers 200 { ok: false, code } (tries still count). */
function pinVerify(ctx, p) {
  try {
    verifyPin(ctx, u().str(p, 'pin', ''));
  } catch (err) {
    const code = err && err.code;
    const extra = (err && err.extra) || {};
    if (code === 'wrong_pin') return { ok: false, code: code, attempts_left: extra.left, message: err.message };
    if (code === 'pin_locked') return { ok: false, code: code, minutes: extra.minutes, message: err.message };
    if (code === 'pin_not_set' || code === 'pin_required') return { ok: false, code: code, message: err.message };
    throw err;
  }
  ctx.audited = true;
  return { ok: true };
}

function pinStatus(ctx) {
  const util = u();
  if (ctx.member === null) throw util.fail(400, 'Only a signed-in member has an approval PIN.', 'invalid');
  const m = ctx.app.findRecordById('members', ctx.memberId);
  const until = Date.parse(m.getString('pin_locked_until'));
  return { has_pin: hasPin(ctx.app, m.id), set_at: m.getString('pin_set_at'), locked: !Number.isNaN(until) && until > Date.now(), locked_until: m.getString('pin_locked_until'), owner_recovery: ctx.owner ? m.getString('recovery_set_at') !== '' : false };
}

/** First PIN: proves identity with the sign-in password. */
function pinSet(ctx, p) {
  const util = u();
  if (ctx.member === null) throw util.fail(400, 'Only a signed-in member has an approval PIN.', 'invalid');
  const m = ctx.app.findRecordById('members', ctx.memberId);
  if (hasPin(ctx.app, m.id)) throw util.fail(409, 'You already have an approval PIN. Change it with your current PIN.', 'pin_exists');
  if (!m.validatePassword(util.str(p, 'password', ''))) throw util.fail(400, 'Your password is not right.', 'wrong_password');
  storePin(ctx.app, m, util.req(p, 'new_pin'));
  ctx.auditInfo = { collection: 'members', record: m.id, summary: 'Set their approval PIN' };
  return pinStatus(contextFor(ctx.app, ctx.app.findRecordById('members', m.id)));
}

function pinChange(ctx, p) {
  const util = u();
  verifyPin(ctx, util.str(p, 'current_pin', ''));
  const m = ctx.app.findRecordById('members', ctx.memberId);
  storePin(ctx.app, m, util.req(p, 'new_pin'));
  ctx.auditInfo = { collection: 'members', record: m.id, summary: 'Changed their approval PIN' };
  return pinStatus(contextFor(ctx.app, ctx.app.findRecordById('members', m.id)));
}

/** An administrator clears someone's PIN (they set a new one with their password). */
function pinReset(ctx, p) {
  const util = u();
  const m = memberRef(ctx.app, util.req(p, 'member'));
  guardOwner(ctx, m);
  if (m.id === ctx.memberId) throw util.fail(409, 'Change your own PIN with pin.change, or use your recovery code.', 'invalid');
  ctx.app.runInTransaction((tx) => {
    const v = util.findOne(tx, 'pin_vault', 'member = {:m}', { m: m.id });
    if (v !== null) tx.delete(v);
    const fresh = tx.findRecordById('members', m.id);
    fresh.set('pin_set_at', '');
    fresh.set('pin_fails', 0);
    fresh.set('pin_locked_until', '');
    tx.save(fresh);
    L('lib_audit').write(withApp(ctx, tx), { op: 'pin.reset', collection: 'members', record: m.id, summary: 'Cleared the approval PIN of ' + m.getString('name') });
  });
  L('lib_notify').notify(ctx.app, [m.id], { kind: 'security', title: 'Your approval PIN was cleared', body: 'An administrator cleared your approval PIN. Set a new one in Settings.', link: '#/settings/members' });
  return memberOut(ctx.app, ctx.app.findRecordById('members', m.id));
}

/** A new owner recovery code (shown once). */
function issueRecovery(app, m) {
  const code = newCode(20);
  m.set('recovery_hash', u().sha(normCode(code)));
  m.set('recovery_set_at', u().nowIso());
  app.save(m);
  return code;
}

function checkRecovery(app, m, code) {
  const util = u();
  const hash = m.getString('recovery_hash');
  const ok = hash !== '' && $security.equal(util.sha(normCode(code)), hash);
  if (!ok) {
    const lim = limits(app);
    const fails = m.getInt('fails') + 1;
    if (fails >= lim.loginFails) {
      m.set('fails', 0);
      m.set('locked_until', new Date(Date.now() + lim.lockMinutes * 60000).toISOString());
    } else m.set('fails', fails);
    app.save(m);
    auditAs(app, m, { op: 'auth.recover', collection: 'members', record: m.id, summary: 'Wrong recovery code' });
    throw util.fail(400, 'That recovery code is not right.', 'bad_recovery_code');
  }
}

/** The signed-in owner resets a forgotten PIN with the recovery code (a new code is issued). */
function pinRecover(ctx, p) {
  const util = u();
  if (!ctx.owner) throw util.fail(403, 'Only an owner has a recovery code. Ask an administrator to clear your PIN.', 'not_permitted');
  const m = ctx.app.findRecordById('members', ctx.memberId);
  checkRecovery(ctx.app, m, util.req(p, 'recovery_code'));
  storePin(ctx.app, m, util.req(p, 'new_pin'));
  const code = issueRecovery(ctx.app, ctx.app.findRecordById('members', m.id));
  ctx.auditInfo = { collection: 'members', record: m.id, summary: 'Reset their approval PIN with the recovery code' };
  return { pin: pinStatus(contextFor(ctx.app, ctx.app.findRecordById('members', m.id))), recovery_code: code };
}

/** An owner who lost the password signs in with the recovery code (and may set a new PIN). */
function recover(ctx, p) {
  const util = u();
  const app = ctx.app;
  const m = memberByEmail(app, util.req(p, 'email'));
  if (m === null || m.getString('status') !== 'active') throw util.fail(400, 'That recovery code is not right.', 'bad_recovery_code');
  const role = util.byId(app, 'roles', m.getString('role'));
  if (role === null || role.getString('code') !== 'owner') throw util.fail(400, 'That recovery code is not right.', 'bad_recovery_code');
  const until = Date.parse(m.getString('locked_until'));
  if (!Number.isNaN(until) && until > Date.now()) throw util.fail(423, 'Too many wrong tries. Wait a few minutes.', 'locked');
  checkRecovery(app, m, util.req(p, 'recovery_code'));
  const pw = util.str(p, 'password', '');
  checkPassword(pw);
  m.setPassword(pw);
  m.refreshTokenKey();
  m.set('fails', 0);
  m.set('locked_until', '');
  app.save(m);
  if (util.str(p, 'new_pin', '') !== '') storePin(app, app.findRecordById('members', m.id), util.str(p, 'new_pin', ''));
  const fresh = app.findRecordById('members', m.id);
  const code = issueRecovery(app, fresh);
  auditAs(app, fresh, { op: 'auth.recover', collection: 'members', record: m.id, summary: 'Signed in with the recovery code and set a new password' });
  ctx.audited = true;
  return { token: fresh.newAuthToken(), recovery_code: code, member: memberOut(app, fresh) };
}

/** The signed-in owner replaces the recovery code (needs the PIN). */
function recoveryNew(ctx) {
  const util = u();
  if (!ctx.owner) throw util.fail(403, 'Only an owner has a recovery code.', 'not_permitted');
  const code = issueRecovery(ctx.app, ctx.app.findRecordById('members', ctx.memberId));
  ctx.auditInfo = { collection: 'members', record: ctx.memberId, summary: 'Made a new recovery code' };
  return { recovery_code: code };
}

/* ------------------------------------------------------------ members */

function memberRef(app, ref) {
  const util = u();
  const r = String(ref || '').trim();
  const byId = util.byId(app, 'members', r);
  if (byId !== null) return byId;
  const byEmail = memberByEmail(app, r);
  if (byEmail !== null) return byEmail;
  throw util.fail(404, 'No member ' + r + '. Run members.list.', 'not_found');
}

function listMembers(ctx, p) {
  const util = u();
  const app = ctx.app;
  const pg = util.page(p, 100, 1000);
  const where = ['1 = 1'];
  const bind = {};
  const q = util.str(p, 'q', '');
  if (q !== '') {
    where.push("(name LIKE {:q} ESCAPE '\\' OR email LIKE {:q} ESCAPE '\\')");
    bind.q = util.like(q);
  }
  const status = util.str(p, 'status', '');
  if (status !== '') {
    where.push('status = {:s}');
    bind.s = status;
  }
  const role = util.str(p, 'role', '');
  if (role !== '') {
    where.push('role = {:r}');
    bind.r = roleRef(app, role).id;
  }
  const w = where.join(' AND ');
  const total = util.count(app, 'SELECT COUNT(*) AS n FROM members WHERE ' + w, bind);
  const ids = util.rows(app, "SELECT id FROM members WHERE " + w + " ORDER BY status = 'disabled', status != 'waiting', name COLLATE NOCASE LIMIT " + pg.limit + ' OFFSET ' + pg.offset, { id: '' }, bind);
  const counts = {};
  for (const r of util.rows(app, 'SELECT status, COUNT(*) AS n FROM members GROUP BY status', { status: '', n: 0 })) counts[r.status] = r.n;
  return { members: ids.map((r) => memberOut(app, app.findRecordById('members', r.id))), total: total, counts: counts };
}

function getMember(ctx, p) {
  return memberOut(ctx.app, memberRef(ctx.app, u().req(p, 'member')));
}

function roleRef(app, ref) {
  const util = u();
  const r = String(ref || '').trim();
  const rec = util.byId(app, 'roles', r) || util.findOne(app, 'roles', 'code = {:c}', { c: r });
  if (rec !== null) return rec;
  return util.byIdOrName(app, 'roles', r, 'name', 'roles.list');
}

function roleByCode(app, code) {
  return u().findOne(app, 'roles', 'code = {:c}', { c: code });
}

function roleParam(ctx, ref) {
  const role = roleRef(ctx.app, ref);
  if (role.getString('code') === 'owner' && !ctx.owner) throw u().fail(403, 'Only an owner can give someone the Owner role.', 'not_permitted');
  if (role.getString('code') !== 'owner' && !ctx.owner && !can(ctx, 'admin', 'full')) {
    const lv = levelsOfRole(role);
    if (rank(lv.admin) >= rank('full')) throw u().fail(403, 'Only someone with full administration rights can give that role.', 'not_permitted');
  }
  return role;
}

function outletsParam(ctx, p) {
  const util = u();
  const raw = util.list(p, 'outlets');
  if (raw === undefined) return undefined;
  const out = [];
  for (const ref of raw) {
    const o = L('lib_outlets').ref(ctx.app, String(ref));
    if (out.indexOf(o.id) < 0) out.push(o.id);
  }
  return out;
}

function guardOwner(ctx, m) {
  const role = u().byId(ctx.app, 'roles', m.getString('role'));
  if (role && role.getString('code') === 'owner' && !ctx.owner) throw u().fail(403, 'Only an owner can change an owner.', 'not_permitted');
}

function ownersLeft(app, exceptId) {
  const owner = roleByCode(app, 'owner');
  return u().count(app, "SELECT COUNT(*) AS n FROM members WHERE role = {:r} AND status = 'active' AND id != {:x}", { r: owner.id, x: exceptId });
}

/** Link a member to a staff record (the person's device identity); '' unlinks. */
function linkStaff(app, m, ref) {
  const util = u();
  if (ref === '') {
    m.set('staff', '');
    return null;
  }
  const st = L('lib_staff').ref(app, ref);
  const taken = util.findOne(app, 'members', 'staff = {:s} && id != {:m}', { s: st.id, m: m.id || '' });
  if (taken !== null) throw util.fail(409, st.getString('name') + ' is already linked to ' + taken.getString('email') + '.', 'duplicate');
  m.set('staff', st.id);
  return st;
}

function invite(ctx, p) {
  const util = u();
  const app = ctx.app;
  const email = normEmail(util.req(p, 'email', 'sam@example.com'));
  checkEmail(email);
  if (memberByEmail(app, email) !== null) throw util.fail(409, email + ' is already a member.', 'duplicate');
  const name = util.squash(util.text(p, 'name', 120, ''));
  if (name === '') throw util.fail(400, 'name is required', 'missing_param', { param: 'name' });
  const role = roleParam(ctx, util.req(p, 'role', 'manager'));
  const outs = outletsParam(ctx, p);
  const m = util.newRecord(app, 'members');
  m.set('email', email);
  m.set('name', name);
  m.set('role', role.id);
  m.set('status', 'invited');
  m.set('joined_via', 'invite');
  m.set('outlets', outs || []);
  m.setPassword(util.token(40));
  const code = setInvite(m);
  app.runInTransaction((tx) => {
    if (util.str(p, 'staff', '') !== '') linkStaff(tx, m, util.str(p, 'staff', ''));
    tx.save(m);
    L('lib_audit').write(withApp(ctx, tx), { op: 'members.invite', collection: 'members', record: m.id, summary: 'Invited ' + name + ' (' + email + ') as ' + role.getString('name') });
  });
  ctx.audited = true;
  return { member: memberOut(app, app.findRecordById('members', m.id)), code: code, expires: m.getString('invite_expires') };
}

function updateMember(ctx, p) {
  const util = u();
  const app = ctx.app;
  const m = memberRef(app, util.req(p, 'member'));
  guardOwner(ctx, m);
  const changes = [];
  if (util.has(p, 'name')) {
    const n = util.squash(util.text(p, 'name', 120, ''));
    if (n === '') throw util.fail(400, 'name cannot be empty', 'invalid_param');
    m.set('name', n);
    changes.push('name');
  }
  if (util.has(p, 'email')) {
    const email = normEmail(util.str(p, 'email', ''));
    checkEmail(email);
    const other = memberByEmail(app, email);
    if (other !== null && other.id !== m.id) throw util.fail(409, email + ' is already a member.', 'duplicate');
    m.set('email', email);
    changes.push('email');
  }
  if (util.has(p, 'role')) {
    const role = roleParam(ctx, util.str(p, 'role', ''));
    const owner = roleByCode(app, 'owner');
    if (m.getString('role') === owner.id && role.id !== owner.id && ownersLeft(app, m.id) === 0) throw util.fail(409, 'Keep at least one active owner: give someone else the Owner role first.', 'last_owner');
    if (m.id === ctx.memberId && role.id !== m.getString('role')) throw util.fail(409, 'You cannot change your own role.', 'invalid');
    m.set('role', role.id);
    changes.push('role');
  }
  const outs = outletsParam(ctx, p);
  if (outs !== undefined) {
    m.set('outlets', outs);
    changes.push('outlets');
  }
  app.runInTransaction((tx) => {
    if (util.has(p, 'staff')) {
      linkStaff(tx, m, util.str(p, 'staff', ''));
      changes.push('staff');
    }
    tx.save(m);
    L('lib_audit').write(withApp(ctx, tx), { op: 'members.update', collection: 'members', record: m.id, summary: 'Changed ' + (changes.length > 0 ? changes.join(', ') : 'nothing') + ' of ' + m.getString('name') });
  });
  ctx.audited = true;
  return memberOut(app, app.findRecordById('members', m.id));
}

function setActive(ctx, p, active) {
  const util = u();
  const app = ctx.app;
  const m = memberRef(app, util.req(p, 'member'));
  guardOwner(ctx, m);
  if (m.id === ctx.memberId && !active) throw util.fail(409, 'You cannot disable yourself.', 'invalid');
  if (!active) {
    const owner = roleByCode(app, 'owner');
    if (m.getString('role') === owner.id && ownersLeft(app, m.id) === 0) throw util.fail(409, 'Keep at least one active owner.', 'last_owner');
    m.set('status', 'disabled');
    m.refreshTokenKey();
  } else {
    m.set('status', m.getString('invite_hash') !== '' ? 'invited' : 'active');
  }
  app.save(m);
  ctx.auditInfo = { collection: 'members', record: m.id, summary: (active ? 'Enabled ' : 'Disabled ') + m.getString('name') };
  return memberOut(app, m);
}

function disable(ctx, p) {
  return setActive(ctx, p, false);
}

function enable(ctx, p) {
  return setActive(ctx, p, true);
}

/** members.approve: let a waiting shared-link sign-up in. */
function approveMember(ctx, p) {
  const util = u();
  const app = ctx.app;
  const m = memberRef(app, util.req(p, 'member'));
  if (m.getString('status') !== 'waiting') throw util.fail(409, m.getString('name') + ' is not waiting to join (' + m.getString('status') + ').', 'conflict');
  m.set('status', 'active');
  app.save(m);
  // The other admins' notices about this sign-up are done.
  util.exec(app, "UPDATE notifications SET read = TRUE WHERE kind = 'signup' AND ref = {:r}", { r: 'signup|' + m.id });
  L('lib_bus').touch('notifications');
  ctx.auditInfo = { collection: 'members', record: m.id, summary: 'Let ' + m.getString('name') + ' in' };
  return {};
}

/** A new sign-in code: an invite that expired, or a forgotten password. */
function resetMember(ctx, p) {
  const util = u();
  const app = ctx.app;
  const m = memberRef(app, util.req(p, 'member'));
  guardOwner(ctx, m);
  if (m.getString('status') === 'disabled') throw util.fail(409, 'Enable the member first.', 'invalid');
  const code = setInvite(m);
  m.set('fails', 0);
  m.set('locked_until', '');
  if (m.getString('status') === 'active') m.refreshTokenKey();
  app.save(m);
  ctx.auditInfo = { collection: 'members', record: m.id, summary: 'New sign-in code for ' + m.getString('name') };
  return { member: memberOut(app, m), code: code, expires: m.getString('invite_expires') };
}

function signoutEverywhere(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ref = util.str(p, 'member', '');
  let m;
  if (ref === '' || (ctx.member !== null && ref === ctx.memberId)) {
    if (ctx.member === null) throw util.fail(400, 'member is required', 'missing_param');
    m = app.findRecordById('members', ctx.memberId);
  } else {
    need(ctx, 'admin', 'edit', 'sign others out');
    m = memberRef(app, ref);
    guardOwner(ctx, m);
  }
  m.refreshTokenKey();
  app.save(m);
  ctx.auditInfo = { collection: 'members', record: m.id, summary: 'Signed ' + m.getString('name') + ' out everywhere' };
  return { token: m.id === ctx.memberId ? m.newAuthToken() : '' };
}

function deleteMember(ctx, p) {
  const util = u();
  const app = ctx.app;
  const m = memberRef(app, util.req(p, 'member'));
  guardOwner(ctx, m);
  const neverUsed = (m.getString('status') === 'invited' || m.getString('status') === 'waiting') && m.getString('last_seen') === '';
  if (!neverUsed) throw util.fail(409, m.getString('name') + ' has used the app; disable the account instead so their history keeps its name.', 'has_history');
  app.runInTransaction((tx) => {
    tx.delete(tx.findRecordById('members', m.id));
    L('lib_audit').write(withApp(ctx, tx), { op: 'members.delete', collection: 'members', record: m.id, summary: 'Removed ' + m.getString('name') + ' (' + m.getString('status') + ')' });
  });
  ctx.audited = true;
  return { deleted: true };
}

/* -------------------------------------------------------------- roles */

function roleOut(app, r) {
  return {
    id: r.id,
    code: r.getString('code'),
    name: r.getString('name'),
    levels: levelsOfRole(r),
    devices: devicesOfRole(r),
    limits: limitsOfRole(r),
    lands_on: r.getString('lands_on'),
    rank: r.getInt('rank'),
    description: r.getString('description'),
    system: r.getBool('system'),
    members: u().count(app, "SELECT COUNT(*) AS n FROM members WHERE role = {:r} AND status != 'disabled'", { r: r.id }),
    staff: u().count(app, 'SELECT COUNT(*) AS n FROM staff WHERE role = {:r} AND active = TRUE', { r: r.id }),
  };
}

function listRoles(ctx) {
  const app = ctx.app;
  return app.findRecordsByFilter('roles', '', 'sort,name', 0, 0).map((r) => roleOut(app, r));
}

function readLevels(p) {
  const util = u();
  const raw = util.obj(p, 'levels');
  if (raw === undefined) return undefined;
  for (const k of Object.keys(raw)) if (MODULES.indexOf(k) < 0) throw util.fail(400, 'Unknown module "' + k + '" in levels. Modules: ' + MODULES.join(', '), 'invalid_param');
  const out = {};
  for (const m of MODULES) {
    const v = raw[m] === undefined ? 'none' : String(raw[m]);
    if (LEVELS.indexOf(v) < 0) throw util.fail(400, 'levels.' + m + ' must be one of: ' + LEVELS.join(', '), 'invalid_param');
    out[m] = v;
  }
  return out;
}

function readLimits(p, cur) {
  const util = u();
  const raw = util.obj(p, 'limits');
  if (raw === undefined) return undefined;
  const out = Object.assign({}, cur);
  for (const k of Object.keys(raw)) {
    if (LIMIT_KEYS.indexOf(k) < 0) throw util.fail(400, 'Unknown limit "' + k + '". Limits: ' + LIMIT_KEYS.join(', '), 'invalid_param', { param: 'limits' });
    const v = raw[k];
    if (k === 'discount_pct_max') {
      if (typeof v !== 'number' || v < 0 || v > 100) throw util.fail(400, 'limits.discount_pct_max is a percentage from 0 to 100.', 'invalid_param', { param: 'limits' });
      out[k] = v;
    } else if (k === 'comp_minor_max') {
      if (v !== null && (typeof v !== 'number' || !Number.isInteger(v) || v < 0)) throw util.fail(400, 'limits.comp_minor_max is a whole number of minor units, or null for no cap.', 'invalid_param', { param: 'limits' });
      out[k] = v;
    } else {
      if (typeof v !== 'boolean') throw util.fail(400, 'limits.' + k + ' is true or false.', 'invalid_param', { param: 'limits' });
      out[k] = v;
    }
  }
  return out;
}

function readDevices(p) {
  const util = u();
  const raw = util.list(p, 'devices');
  if (raw === undefined) return undefined;
  for (const k of raw) if (DEVICE_KINDS.indexOf(k) < 0) throw util.fail(400, 'Unknown device kind "' + k + '". Kinds: ' + DEVICE_KINDS.join(', '), 'invalid_param', { param: 'devices' });
  return raw.filter((k, i) => raw.indexOf(k) === i);
}

function saveRole(ctx, p, rec) {
  const util = u();
  const app = ctx.app;
  if (util.has(p, 'name')) {
    const n = util.squash(util.text(p, 'name', 80, ''));
    if (n === '') throw util.fail(400, 'name cannot be empty', 'invalid_param');
    const dup = util.rows(app, 'SELECT id FROM roles WHERE LOWER(name) = LOWER({:n}) AND id != {:x}', { id: '' }, { n: n, x: rec.id || '' });
    if (dup.length > 0) throw util.fail(409, 'There is already a role called ' + n + '.', 'duplicate');
    rec.set('name', n);
  }
  const lv = readLevels(p);
  if (lv !== undefined) {
    if (rank(lv.admin) >= rank('full') && !ctx.owner) throw util.fail(403, 'Only an owner can give a role full administration rights.', 'not_permitted');
    rec.set('levels', lv);
  }
  const lim = readLimits(p, limitsOfRole(rec.id ? rec : null));
  if (lim !== undefined) rec.set('limits', lim);
  const dev = readDevices(p);
  if (dev !== undefined) rec.set('devices', dev);
  if (util.has(p, 'lands_on')) {
    const to = util.str(p, 'lands_on', '');
    if (to !== '' && !/^#\/[a-z0-9\-/]*$/.test(to)) throw util.fail(400, 'lands_on is an in-app route such as #/register.', 'invalid_param', { param: 'lands_on' });
    rec.set('lands_on', to);
  }
  if (util.has(p, 'rank')) rec.set('rank', util.int(p, 'rank', 50, 1, 99));
  if (util.has(p, 'description')) rec.set('description', util.text(p, 'description', 400, ''));
  app.save(rec);
  return rec;
}

function addRole(ctx, p) {
  const util = u();
  const name = util.req(p, 'name', 'Supervisor');
  const rec = util.newRecord(ctx.app, 'roles');
  const code = util.str(p, 'code', '') || util.slug(name).replace(/-/g, '_');
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(code)) throw util.fail(400, 'code must be lower case letters, digits and _ (e.g. shift_lead).', 'invalid_param', { param: 'code' });
  if (roleByCode(ctx.app, code) !== null) throw util.fail(409, 'There is already a role with the code ' + code + '.', 'duplicate');
  rec.set('code', code);
  rec.set('system', false);
  rec.set('levels', readLevels({ levels: '{}' }));
  rec.set('limits', limitsOfRole(null));
  rec.set('devices', []);
  rec.set('rank', 50);
  rec.set('sort', 100);
  saveRole(ctx, p, rec);
  ctx.auditInfo = { collection: 'roles', record: rec.id, summary: 'Added the role ' + rec.getString('name'), after: roleOut(ctx.app, rec) };
  return roleOut(ctx.app, rec);
}

function updateRole(ctx, p) {
  const util = u();
  const rec = roleRef(ctx.app, util.req(p, 'role'));
  if (rec.getString('code') === 'owner') throw util.fail(409, 'The Owner role cannot be changed.', 'invalid');
  const before = roleOut(ctx.app, rec);
  saveRole(ctx, p, rec);
  const after = roleOut(ctx.app, rec);
  ctx.auditInfo = { collection: 'roles', record: rec.id, summary: 'Changed the role ' + rec.getString('name'), before: before, after: after };
  L('lib_events').emit(ctx, 'staff.changed', { role: rec.id, change: 'role' });
  return after;
}

function deleteRole(ctx, p) {
  const util = u();
  const rec = roleRef(ctx.app, util.req(p, 'role'));
  if (rec.getBool('system')) throw util.fail(409, 'Built-in roles cannot be deleted.', 'invalid');
  const n = util.count(ctx.app, 'SELECT COUNT(*) AS n FROM members WHERE role = {:r}', { r: rec.id }) + util.count(ctx.app, 'SELECT COUNT(*) AS n FROM staff WHERE role = {:r}', { r: rec.id });
  if (n > 0) throw util.fail(409, n + (n === 1 ? ' person has' : ' people have') + ' this role. Give them another role first.', 'in_use');
  const out = roleOut(ctx.app, rec);
  ctx.app.delete(rec);
  ctx.auditInfo = { collection: 'roles', record: rec.id, summary: 'Deleted the role ' + rec.getString('name'), before: out };
  return out;
}

module.exports = {
  refusal: refusal,
  accessWords: accessWords,
  MODULES: MODULES,
  LEVELS: LEVELS,
  MODULE_LABEL: MODULE_LABEL,
  DEVICE_KINDS: DEVICE_KINDS,
  DEVICE_LEVELS: DEVICE_LEVELS,
  LIMIT_KEYS: LIMIT_KEYS,
  rank: rank,
  header: header,
  isAgent: isAgent,
  fromThisComputer: fromThisComputer,
  context: context,
  contextFor: contextFor,
  systemCtx: systemCtx,
  withApp: withApp,
  checkPerm: checkPerm,
  handOff: handOff,
  level: level,
  can: can,
  need: need,
  scope: scope,
  inScope: inScope,
  admins: admins,
  adminNames: adminNames,
  levelsOfRole: levelsOfRole,
  limitsOfRole: limitsOfRole,
  devicesOfRole: devicesOfRole,
  me: me,
  getMe: getMe,
  login: login,
  signup: signup,
  lowestRole: lowestRole,
  logout: logout,
  refresh: refresh,
  acceptInvite: acceptInvite,
  changePassword: changePassword,
  updateProfile: updateProfile,
  recover: recover,
  normEmail: normEmail,
  checkEmail: checkEmail,
  checkPassword: checkPassword,
  memberByEmail: memberByEmail,
  hasPin: hasPin,
  storePin: storePin,
  verifyPin: verifyPin,
  checkPinFormat: checkPinFormat,
  pinStatus: pinStatus,
  pinVerify: pinVerify,
  pinSet: pinSet,
  pinChange: pinChange,
  pinReset: pinReset,
  pinRecover: pinRecover,
  recoveryNew: recoveryNew,
  issueRecovery: issueRecovery,
  memberRef: memberRef,
  memberOut: memberOut,
  listMembers: listMembers,
  getMember: getMember,
  invite: invite,
  updateMember: updateMember,
  disable: disable,
  enable: enable,
  approveMember: approveMember,
  resetMember: resetMember,
  signoutEverywhere: signoutEverywhere,
  deleteMember: deleteMember,
  roleRef: roleRef,
  roleByCode: roleByCode,
  roleOut: roleOut,
  listRoles: listRoles,
  addRole: addRole,
  updateRole: updateRole,
  deleteRole: deleteRole,
};
