/// <reference path="../pb_data/types.d.ts" />
/**
 * The one settings row (BUILD_SPEC 4.1) and the first-run setup.
 *
 *   business_name, reporting_currency, default_locale, service_style
 *   (counter | tables | both), autonomy per proposal kind (propose | auto),
 *   automation (the switches that may ask your AI agent without a click; all
 *   off), guards (limits automatic changes stay within), signup (open |
 *   approval_shared), agent_sees_pay, public_base_url (where guests reach
 *   the public pages; empty = the local network only), rate_limits (sign-in
 *   lockouts), setup (checklist state).
 *
 * Setup (setup.complete, only while nobody has an account): the business,
 * the first outlet from the chosen country's data (every value editable),
 * the owner's account with their six-digit approval PIN and a recovery code
 * shown once, and the owner's own staff record with a 4-digit device PIN
 * shown once.
 */

const KINDS = ['menu', 'stock', 'purchasing', 'team', 'guests', 'reach', 'channels', 'bookings', 'packs'];
const STYLES = ['counter', 'tables', 'both'];
const AGENT_SEEN_EVERY_MS = 5 * 60 * 1000;
const KERNEL_STEPS = ['outlet', 'menu', 'floor', 'staff', 'devices'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** The settings record (created by the kernel migration). */
function row(app) {
  return app.findRecordsByFilter('settings', '1=1', 'created', 1, 0)[0];
}

function autonomyOf(s) {
  const raw = L('lib_util').jsonOf(s, 'autonomy', {}) || {};
  const out = {};
  for (const k of KINDS) out[k] = raw[k] === 'auto' ? 'auto' : 'propose';
  return out;
}

/** May your AI agent run a `propose` op of this kind directly (within guards)? */
function autoAllowed(app, kind) {
  return autonomyOf(row(app))[kind] === 'auto';
}

function guardsOf(s) {
  const raw = L('lib_util').jsonOf(s, 'guards', {}) || {};
  return {
    max_price_change_pct: typeof raw.max_price_change_pct === 'number' ? raw.max_price_change_pct : 10,
    min_margin_pct: typeof raw.min_margin_pct === 'number' ? raw.min_margin_pct : null,
    po_ceiling_minor: raw.po_ceiling_minor && typeof raw.po_ceiling_minor === 'object' && !Array.isArray(raw.po_ceiling_minor) ? raw.po_ceiling_minor : {},
    recovery_offer_cap_minor: typeof raw.recovery_offer_cap_minor === 'number' ? raw.recovery_offer_cap_minor : null,
    campaign_budget_minor_month: typeof raw.campaign_budget_minor_month === 'number' ? raw.campaign_budget_minor_month : null,
  };
}

/** The guards automatic changes stay within (modules' guard functions read them). */
function guards(app) {
  return guardsOf(row(app));
}

function view(app, s) {
  const u = L('lib_util');
  return {
    business_name: s.getString('business_name'),
    reporting_currency: s.getString('reporting_currency'),
    default_locale: s.getString('default_locale'),
    service_style: s.getString('service_style') || 'both',
    autonomy: autonomyOf(s),
    automation: L('lib_agent').automaticOf(app, s),
    automation_switches: L('lib_agent').automaticList(app, s),
    guards: guardsOf(s),
    signup: s.getString('signup') || 'open',
    agent_sees_pay: s.getBool('agent_sees_pay'),
    public_base_url: s.getString('public_base_url'),
    rate_limits: u.jsonOf(s, 'rate_limits', {}) || {},
    setup_done: s.getBool('setup_done'),
  };
}

function get(ctx) {
  return view(ctx.app, row(ctx.app));
}

function update(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const s = row(app);
  const before = view(app, s);
  if (u.has(p, 'business_name')) {
    const n = u.squash(u.text(p, 'business_name', 160, ''));
    if (n === '') throw u.fail(400, 'business_name cannot be empty', 'invalid_param', { param: 'business_name' });
    s.set('business_name', n);
  }
  if (u.has(p, 'reporting_currency')) {
    const c = u.str(p, 'reporting_currency', '').toUpperCase();
    if (!/^[A-Z]{3}$/.test(c)) throw u.fail(400, 'reporting_currency is a three-letter code such as MYR.', 'invalid_param', { param: 'reporting_currency' });
    s.set('reporting_currency', c);
  }
  if (u.has(p, 'default_locale')) {
    const l = u.str(p, 'default_locale', '');
    if (!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(l)) throw u.fail(400, 'default_locale is a language tag such as en-MY.', 'invalid_param', { param: 'default_locale' });
    s.set('default_locale', l);
  }
  if (u.has(p, 'service_style')) s.set('service_style', u.oneOf(p, 'service_style', STYLES, 'both'));
  if (u.has(p, 'signup')) s.set('signup', u.oneOf(p, 'signup', ['open', 'approval_shared'], 'open'));
  if (u.has(p, 'agent_sees_pay')) s.set('agent_sees_pay', u.bool(p, 'agent_sees_pay', false));
  if (u.has(p, 'public_base_url')) {
    const url = u.str(p, 'public_base_url', '').replace(/\/+$/, '');
    if (url !== '' && (!/^https?:\/\/[A-Za-z0-9.\-]+(:\d+)?(\/[A-Za-z0-9._~\-\/]*)?$/.test(url) || url.length > 300)) throw u.fail(400, 'public_base_url is the address guests open, such as https://order.example.com.', 'invalid_param', { param: 'public_base_url' });
    s.set('public_base_url', url);
  }
  if (u.has(p, 'rate_limits')) {
    const r = u.obj(p, 'rate_limits');
    const cur = u.jsonOf(s, 'rate_limits', {}) || {};
    const ranges = { login_fails: [3, 50], lock_minutes: [1, 1440], pin_fails: [3, 20], pin_lock_minutes: [1, 1440] };
    for (const k of Object.keys(r)) {
      if (ranges[k] === undefined) throw u.fail(400, 'rate_limits takes: ' + Object.keys(ranges).join(', '), 'invalid_param', { param: 'rate_limits' });
      const n = Number(r[k]);
      if (!Number.isInteger(n) || n < ranges[k][0] || n > ranges[k][1]) throw u.fail(400, 'rate_limits.' + k + ' is a whole number from ' + ranges[k][0] + ' to ' + ranges[k][1], 'invalid_param', { param: 'rate_limits' });
      cur[k] = n;
    }
    s.set('rate_limits', cur);
  }
  app.save(s);
  const after = view(app, s);
  L('lib_audit').note(ctx, { collection: 'settings', record: s.id, summary: 'Changed the business settings', before: before, after: after });
  return after;
}

/** settings.autonomy: one proposal kind to propose (Inbox) or auto (runs within the guards). */
function autonomy(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const s = row(app);
  const kind = u.oneOf(p, 'kind', KINDS, '');
  if (kind === '') throw u.fail(400, 'kind is required: ' + KINDS.join(', '), 'missing_param', { param: 'kind' });
  const mode = u.oneOf(p, 'mode', ['propose', 'auto'], '');
  if (mode === '') throw u.fail(400, 'mode is propose or auto', 'missing_param', { param: 'mode' });
  const before = autonomyOf(s);
  const cur = Object.assign({}, before);
  cur[kind] = mode;
  s.set('autonomy', cur);
  app.save(s);
  L('lib_audit').note(ctx, { collection: 'settings', record: s.id, summary: "Your AI agent's " + kind + ' changes: ' + (mode === 'auto' ? 'automatic within the guards' : 'proposed for approval'), before: before, after: cur });
  return view(app, s);
}

/** settings.automatic: switch one automatic source on or off (all are off until the owner switches them on). */
function automatic(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const s = row(app);
  const key = u.req(p, 'key');
  const on = u.bool(p, 'on', null);
  if (on === null) throw u.fail(400, 'on is true or false', 'missing_param', { param: 'on' });
  const known = L('lib_agent').automaticDefs();
  if (known[key] === undefined) throw u.fail(400, 'Unknown switch "' + key + '".' + (Object.keys(known).length > 0 ? ' Switches: ' + Object.keys(known).join(', ') : ' There are no switches yet.'), 'invalid_param', { param: 'key' });
  const before = L('lib_agent').automaticOf(app, s);
  const raw = u.jsonOf(s, 'automation', {}) || {};
  raw[key] = on;
  s.set('automation', raw);
  app.save(s);
  L('lib_audit').note(ctx, { collection: 'settings', record: s.id, summary: 'Automatic: ' + known[key].label + (on ? ' on' : ' off'), before: before, after: L('lib_agent').automaticOf(app, s) });
  return view(app, s);
}

function numOrNull(p, name, min, max, whole) {
  const u = L('lib_util');
  const raw = u.scalar(p[name]);
  if (raw === '' || raw === null || raw === 'null') return null;
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n) || n < min || n > max || (whole && !Number.isInteger(n))) throw u.fail(400, name + ' is ' + (whole ? 'a whole number' : 'a number') + ' from ' + min + ' to ' + max + ', or empty for none.', 'invalid_param', { param: name });
  return n;
}

/** settings.guards: the limits automatic changes by your AI agent stay within. */
function guardsOp(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const s = row(app);
  const before = guardsOf(s);
  const g = Object.assign({}, before);
  if (u.has(p, 'max_price_change_pct')) {
    const v = numOrNull(p, 'max_price_change_pct', 0, 100, false);
    if (v === null) throw u.fail(400, 'max_price_change_pct is a percentage from 0 to 100.', 'invalid_param', { param: 'max_price_change_pct' });
    g.max_price_change_pct = v;
  }
  if (u.has(p, 'min_margin_pct')) g.min_margin_pct = numOrNull(p, 'min_margin_pct', 0, 100, false);
  if (u.has(p, 'recovery_offer_cap_minor')) g.recovery_offer_cap_minor = numOrNull(p, 'recovery_offer_cap_minor', 0, 1e12, true);
  if (u.has(p, 'campaign_budget_minor_month')) g.campaign_budget_minor_month = numOrNull(p, 'campaign_budget_minor_month', 0, 1e12, true);
  if (u.has(p, 'po_ceiling_minor')) {
    const raw = u.obj(p, 'po_ceiling_minor');
    const out = {};
    for (const k of Object.keys(raw)) {
      const o = L('lib_outlets').ref(app, k);
      const v = raw[k];
      if (v !== null && (!Number.isInteger(v) || v < 0)) throw u.fail(400, 'po_ceiling_minor maps an outlet to a whole number of minor units (or null).', 'invalid_param', { param: 'po_ceiling_minor' });
      if (v !== null) out[o.id] = v;
    }
    g.po_ceiling_minor = out;
  }
  s.set('guards', g);
  app.save(s);
  L('lib_audit').note(ctx, { collection: 'settings', record: s.id, summary: 'Changed the guards for automatic changes', before: before, after: g });
  return view(app, s);
}

/** Your AI agent called the app: remember when (throttled; the shell shows whether it is connected). */
function agentSeen(app) {
  const store = app.store();
  const last = Number(store.get('ro_agent_seen') || 0);
  const now = Date.now();
  store.set('ro_agent_seen', now);
  if (now - last < AGENT_SEEN_EVERY_MS && last > 0) return;
  try {
    L('lib_util').exec(app, 'UPDATE settings SET agent_last_seen = {:t}', { t: new Date(now).toISOString() });
    // A raw write marks nothing: tell open screens, so the agent shows as connected everywhere at once.
    L('lib_bus').touch('settings');
  } catch {
    /* never block a request on this */
  }
}

/** When your AI agent last called the app ('' when never). */
function agentLastSeen(app) {
  const mem = Number(app.store().get('ro_agent_seen') || 0);
  if (mem > 0) return new Date(mem).toISOString();
  const r = L('lib_util').one(app, 'SELECT agent_last_seen AS t FROM settings LIMIT 1', { t: '' });
  return r ? r.t : '';
}

/* -------------------------------------------------------------- setup */

/**
 * The setup checklist of an outlet: the kernel's steps (outlet details,
 * staff, devices) and the steps modules add in events_<module>.js
 * (`setup: [{ key, label, to, done: 'lib_x.fn' }]`, done(app, outletId) -> bool).
 * Once every step was done the checklist ends for good.
 */
function steps(app, outletId) {
  const u = L('lib_util');
  const s = row(app);
  const state = u.jsonOf(s, 'setup', {}) || {};
  const out = [];
  const o = outletId ? u.byId(app, 'outlets', outletId) : null;
  out.push({ key: 'outlet', label: 'Outlet details', done: o !== null && o.getString('address') !== '', to: o !== null ? '#/settings/outlets/' + o.id : '#/settings/outlets' });
  for (const st of L('lib_events').setupSteps()) {
    let done = false;
    try {
      done = st.fn(app, outletId || '') === true;
    } catch (err) {
      console.error('[ro] setup step ' + st.key + ' failed:', err);
    }
    out.push({ key: st.key, label: st.label, done: done, to: st.to });
  }
  out.push({ key: 'staff', label: 'Staff and PINs', done: u.count(app, 'SELECT COUNT(*) AS n FROM staff WHERE active = TRUE') > 1, to: '#/settings/staff' });
  out.push({ key: 'devices', label: 'Devices', done: u.count(app, "SELECT COUNT(*) AS n FROM devices WHERE status = 'paired'") > 0, to: '#/settings/devices' });
  out.sort((a, b) => {
    const ia = KERNEL_STEPS.indexOf(a.key);
    const ib = KERNEL_STEPS.indexOf(b.key);
    return (ia < 0 ? 50 : ia) - (ib < 0 ? 50 : ib);
  });
  let done = state.completed_at ? true : out.every((x) => x.done);
  if (done && !state.completed_at && s.getBool('setup_done')) {
    state.completed_at = u.nowIso();
    try {
      u.exec(app, 'UPDATE settings SET setup = {:s} WHERE id = {:id}', { s: JSON.stringify(state), id: s.id });
    } catch {
      /* remembered next time */
    }
  }
  return { done: done, steps: out };
}

function setupStatus(ctx) {
  return { needed: L('lib_util').count(ctx.app, 'SELECT COUNT(*) AS n FROM members') === 0 };
}

/**
 * setup.complete: the business, the first outlet, the owner (password and
 * approval PIN) and the owner's staff record. Refused once anyone has an
 * account. Answers the owner's session, the recovery code (shown once) and
 * the owner's device PIN (shown once).
 */
function setupComplete(ctx, p) {
  const u = L('lib_util');
  const auth = L('lib_auth');
  const app = ctx.app;
  if (u.count(app, 'SELECT COUNT(*) AS n FROM members') > 0) throw u.fail(409, 'Restaurant OS is already set up. Sign in instead.', 'already_set_up');
  const business = u.squash(u.text(p, 'business_name', 160, ''));
  if (business === '') throw u.fail(400, 'business_name is required', 'missing_param', { param: 'business_name' });
  const style = u.oneOf(p, 'service_style', STYLES, 'both');
  const outletIn = u.obj(p, 'outlet');
  if (outletIn === undefined) throw u.fail(400, 'outlet is required: {name, country, ...}', 'missing_param', { param: 'outlet' });
  const owner = u.obj(p, 'owner');
  if (owner === undefined) throw u.fail(400, 'owner is required: {name, email, password}', 'missing_param', { param: 'owner' });
  const ownerName = u.squash(String(owner.name || ''));
  if (ownerName === '' || ownerName.length > 120) throw u.fail(400, 'owner.name is required', 'missing_param', { param: 'owner' });
  const email = auth.normEmail(owner.email);
  auth.checkEmail(email);
  auth.checkPassword(owner.password);
  const pin = auth.checkPinFormat(u.req(p, 'pin'));
  const allowed = ['name', 'code', 'country', 'region', 'city', 'address', 'phone', 'email', 'currency', 'timezone', 'locale', 'tax_mode', 'tax_id_label', 'tax_id', 'taxes', 'tenders', 'service_charge', 'tips', 'rounding', 'receipt', 'kitchen', 'trading_cutoff', 'hours', 'public_slug', 'allergen_list'];
  for (const k of Object.keys(outletIn)) if (allowed.indexOf(k) < 0) throw u.fail(400, 'outlet.' + k + ' is not an outlet field. Fields: ' + allowed.join(', '), 'invalid_param', { param: 'outlet' });
  const outletParams = Object.assign({}, outletIn);
  if (!outletParams.name) outletParams.name = business;
  let member = null;
  let outlet = null;
  let staffMade = null;
  let code = '';
  app.runInTransaction((tx) => {
    const s = row(tx);
    const ownerRole = auth.roleByCode(tx, 'owner');
    member = u.newRecord(tx, 'members');
    member.set('email', email);
    member.set('name', ownerName);
    member.set('role', ownerRole.id);
    member.set('status', 'active');
    member.set('joined_via', 'setup');
    member.set('outlets', []);
    member.set('last_seen', u.nowIso());
    member.setPassword(owner.password);
    tx.save(member);
    auth.storePin(tx, member, pin);
    code = auth.issueRecovery(tx, tx.findRecordById('members', member.id));
    const octx = auth.withApp(auth.contextFor(tx, tx.findRecordById('members', member.id)), tx);
    outlet = L('lib_outlets').create(octx, tx, outletParams);
    staffMade = L('lib_staff').create(octx, tx, { name: ownerName, role: 'owner' });
    const st = tx.findRecordById('staff', staffMade.rec.id);
    st.set('member', member.id);
    tx.save(st);
    const m2 = tx.findRecordById('members', member.id);
    m2.set('staff', st.id);
    m2.set('last_outlet', outlet.id);
    tx.save(m2);
    s.set('business_name', business);
    s.set('service_style', style);
    s.set('reporting_currency', outlet.getString('currency'));
    s.set('default_locale', outlet.getString('locale'));
    s.set('setup_done', true);
    tx.save(s);
    L('lib_audit').write(octx, { op: 'setup.complete', collection: 'settings', record: s.id, summary: 'Set up ' + business + ' with the outlet ' + outlet.getString('name') + ' (' + outlet.getString('country') + ')' });
  });
  ctx.audited = true;
  const m = app.findRecordById('members', member.id);
  const octx = auth.contextFor(app, m);
  L('lib_events').emit(octx, 'outlet.created', { outlet: outlet.id, country: outlet.getString('country'), region: outlet.getString('region') });
  const st = app.findRecordById('staff', staffMade.rec.id);
  return {
    token: m.newAuthToken(),
    member: auth.memberOut(app, m),
    outlet: L('lib_outlets').view(app, app.findRecordById('outlets', outlet.id)),
    recovery_code: code,
    staff: { id: st.id, display_name: st.getString('display_name'), pin_once: staffMade.pin_once },
  };
}

module.exports = {
  KINDS: KINDS,
  STYLES: STYLES,
  row: row,
  view: view,
  get: get,
  update: update,
  autonomy: autonomy,
  automatic: automatic,
  guardsOp: guardsOp,
  guards: guards,
  autonomyOf: autonomyOf,
  autoAllowed: autoAllowed,
  agentSeen: agentSeen,
  agentLastSeen: agentLastSeen,
  steps: steps,
  setupStatus: setupStatus,
  setupComplete: setupComplete,
};
