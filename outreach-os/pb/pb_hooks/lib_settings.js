/// <reference path="../pb_data/types.d.ts" />
/**
 * The one settings row (SPEC 6; Venture OS lib_settings, trimmed): sending
 * (review, follow-ups, waits, the daily limit, the gap, send hours and
 * days, the time zone, stopping a company on a reply), the sender, your AI
 * agent's two switches, the sweep interval, demo, and the Gmail state the
 * app keeps (address, connected, checked_at, error).
 *
 * The time zone is set once by setup.init from the browser (and can be
 * changed in Settings). Demo is set only by the demo seed; Settings can only
 * turn it off.
 */

const SEND_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** The settings record (created by the migration). */
function row(app) {
  return app.findRecordsByFilter('settings', '1=1', 'created', 1, 0)[0];
}

function agentOf(s) {
  const raw = L('lib_util').jsonOf(s, 'agent', {}) || {};
  return { prepare_auto: raw.prepare_auto !== false, replies_auto: raw.replies_auto !== false };
}

function mailOf(s) {
  const raw = L('lib_util').jsonOf(s, 'mail', {}) || {};
  return { address: String(raw.address || ''), connected: raw.connected === true, checked_at: String(raw.checked_at || ''), error: String(raw.error || '') };
}

function daysOf(s) {
  const raw = L('lib_util').jsonOf(s, 'send_days', []) || [];
  return SEND_DAYS.filter((d) => raw.indexOf(d) >= 0);
}

/** Plain values of the row (what the rules read). */
function values(s) {
  return {
    review_before_send: s.getBool('review_before_send'),
    followups: s.getInt('followups'),
    wait_days: s.getInt('wait_days'),
    daily_limit: s.getInt('daily_limit'),
    gap_minutes: s.getInt('gap_minutes'),
    send_start: s.getString('send_start'),
    send_end: s.getString('send_end'),
    send_days: daysOf(s),
    timezone: s.getString('timezone'),
    stop_company_on_reply: s.getBool('stop_company_on_reply'),
    sender_name: s.getString('sender_name'),
    signature: s.getString('signature'),
    agent: agentOf(s),
    sweep_minutes: s.getInt('sweep_minutes'),
    review_every_sends: s.getInt('review_every_sends'),
    demo: s.getBool('demo'),
    mail: mailOf(s),
  };
}

/** The current values (read fresh). */
function current(app) {
  return values(row(app));
}

/** The send window { zone, start, end, days }, or null while no time zone is set. */
function sendWindow(app) {
  const v = current(app);
  if (!L('lib_eng_days').isZone(v.timezone)) return null;
  return { zone: v.timezone, start: v.send_start, end: v.send_end, days: v.send_days };
}

function view(app, s) {
  const out = values(s);
  out.zones = L('lib_eng_days').zoneNames();
  out.triggers = L('lib_agent').triggersOut();
  return out;
}

function get(ctx) {
  return view(ctx.app, row(ctx.app));
}

/** Machinery writes to the mail state (raw SQL, never an audit row): patch { address, connected, checked_at, error }. */
function setMail(app, patch) {
  const u = L('lib_util');
  const s = row(app);
  const m = Object.assign({}, u.jsonOf(s, 'mail', {}) || {}, patch || {});
  u.exec(app, 'UPDATE settings SET mail = {:m} WHERE id = {:id}', { m: JSON.stringify(m), id: s.id });
  L('lib_bus').touch('settings');
  app.store().set('oo_dv', String(Date.now()) + '.mail');
  return m;
}

function intIn(u, p, name, min, max) {
  const n = u.num(p, name, { whole: true, min: min, max: max });
  if (n === null) throw u.fail(400, name + ' is a whole number from ' + min + ' to ' + max + '.', 'invalid_param', { param: name });
  return n;
}

/** settings.update (people): change any setting; demo can only be turned off. */
function update(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const s = row(app);
  const changed = [];
  const set = (k, v) => {
    s.set(k, v);
    changed.push(k);
  };
  if (u.has(p, 'review_before_send')) set('review_before_send', u.bool(p, 'review_before_send', true));
  if (u.has(p, 'followups')) set('followups', intIn(u, p, 'followups', 0, 3));
  if (u.has(p, 'wait_days')) set('wait_days', intIn(u, p, 'wait_days', 1, 14));
  if (u.has(p, 'daily_limit')) set('daily_limit', intIn(u, p, 'daily_limit', 1, 200));
  if (u.has(p, 'gap_minutes')) set('gap_minutes', intIn(u, p, 'gap_minutes', 1, 30));
  if (u.has(p, 'sweep_minutes')) set('sweep_minutes', intIn(u, p, 'sweep_minutes', 1, 60));
  if (u.has(p, 'review_every_sends')) set('review_every_sends', intIn(u, p, 'review_every_sends', 0, 500));
  const start = u.has(p, 'send_start') ? u.str(p, 'send_start', '') : s.getString('send_start');
  const end = u.has(p, 'send_end') ? u.str(p, 'send_end', '') : s.getString('send_end');
  if (u.has(p, 'send_start') || u.has(p, 'send_end')) {
    if (!u.isTime(start)) throw u.fail(400, 'send_start is a time HH:MM, e.g. 09:00.', 'invalid_param', { param: 'send_start' });
    if (!u.isTime(end)) throw u.fail(400, 'send_end is a time HH:MM, e.g. 17:00.', 'invalid_param', { param: 'send_end' });
    if (start >= end) throw u.fail(400, 'send_start must be before send_end.', 'invalid_param', { param: 'send_start' });
    if (u.has(p, 'send_start')) set('send_start', start);
    if (u.has(p, 'send_end')) set('send_end', end);
  }
  if (u.has(p, 'send_days')) {
    const raw = u.list(p, 'send_days');
    const days = [];
    for (const d of raw) {
      const k = String(d).toLowerCase();
      if (SEND_DAYS.indexOf(k) < 0) throw u.fail(400, 'send_days takes: ' + SEND_DAYS.join(', ') + ' (got "' + d + '").', 'invalid_param', { param: 'send_days' });
      if (days.indexOf(k) < 0) days.push(k);
    }
    if (days.length === 0) throw u.fail(400, 'Choose at least one send day.', 'invalid_param', { param: 'send_days' });
    set('send_days', SEND_DAYS.filter((d) => days.indexOf(d) >= 0));
  }
  if (u.has(p, 'timezone')) {
    const z = u.str(p, 'timezone', '');
    if (!L('lib_eng_days').isZone(z)) throw u.fail(400, 'timezone must be one of: ' + L('lib_eng_days').zoneNames().join(', '), 'invalid_param', { param: 'timezone' });
    set('timezone', z);
  }
  if (u.has(p, 'stop_company_on_reply')) set('stop_company_on_reply', u.bool(p, 'stop_company_on_reply', true));
  if (u.has(p, 'sender_name')) set('sender_name', u.squash(u.text(p, 'sender_name', 120, '')));
  if (u.has(p, 'signature')) set('signature', u.text(p, 'signature', 2000, ''));
  if (u.has(p, 'agent')) {
    const raw = u.obj(p, 'agent');
    const cur = agentOf(s);
    for (const k of Object.keys(raw)) {
      if (k !== 'prepare_auto' && k !== 'replies_auto') throw u.fail(400, 'agent takes: prepare_auto, replies_auto (true or false).', 'invalid_param', { param: 'agent' });
      if (typeof raw[k] !== 'boolean') throw u.fail(400, 'agent.' + k + ' is true or false.', 'invalid_param', { param: 'agent' });
      cur[k] = raw[k];
    }
    set('agent', cur);
  }
  if (u.has(p, 'demo')) {
    if (u.bool(p, 'demo', false) !== false) throw u.fail(400, 'Demo mode can only be turned off here.', 'invalid_param', { param: 'demo' });
    set('demo', false);
  }
  if (changed.length === 0) throw u.fail(400, 'Nothing to change: give at least one setting.', 'missing_param');
  app.save(s);
  u.zoneReset();
  L('lib_bus').touch('settings');
  L('lib_audit').note(ctx, { collection: 'settings', record: s.id, summary: 'Changed settings: ' + changed.join(', ') });
  return view(app, s);
}

/** setup.init (people): the time zone from the browser, set once (later changes go through settings.update). */
function setupInit(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const s = row(app);
  const z = u.req(p, 'timezone', 'Europe/London');
  if (!L('lib_eng_days').isZone(z)) throw u.fail(400, 'timezone must be one of: ' + L('lib_eng_days').zoneNames().join(', '), 'invalid_param', { param: 'timezone' });
  if (s.getString('timezone') === '') {
    s.set('timezone', z);
    app.save(s);
    u.zoneReset();
    L('lib_audit').note(ctx, { collection: 'settings', record: s.id, summary: 'Time zone set to ' + z });
    return { timezone: z, set: true };
  }
  L('lib_audit').note(ctx, { collection: 'settings', record: s.id, summary: 'Time zone already set (' + s.getString('timezone') + ')' });
  return { timezone: s.getString('timezone'), set: false };
}

/* ------------------------------------------- one outreach's overrides */

/**
 * An outreach's settings (outreaches.settings): only what it overrides; a
 * key that is not set is the global setting. Keys: review_before_send,
 * followups, wait_days, daily_share (at most this many of the day's emails
 * go to this outreach, never more than the daily limit), send_start and
 * send_end (set together), send_days, stop_company_on_reply, prepare_auto.
 * The time zone, the daily limit and the gap stay global (one mailbox).
 */
const OVERRIDE_KEYS = ['review_before_send', 'followups', 'wait_days', 'daily_share', 'send_start', 'send_end', 'send_days', 'stop_company_on_reply', 'prepare_auto', 'review_every_sends'];
const RESET_KEYS = ['review_before_send', 'followups', 'wait_days', 'daily_share', 'send_window', 'send_days', 'stop_company_on_reply', 'prepare_auto', 'review_every_sends'];

function outreachRec(app, o) {
  if (o === null || o === undefined || o === '') return null;
  if (typeof o === 'string') return L('lib_util').byId(app, 'outreaches', o);
  return o;
}

/** The overrides as stored, kept to the known keys and shapes. */
function overridesOf(o) {
  if (o === null || o === undefined) return {};
  const raw = L('lib_util').jsonOf(o, 'settings', {}) || {};
  const out = {};
  if (typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k of ['review_before_send', 'stop_company_on_reply', 'prepare_auto']) if (typeof raw[k] === 'boolean') out[k] = raw[k];
  for (const k of ['followups', 'wait_days', 'daily_share', 'review_every_sends']) if (Number.isInteger(raw[k])) out[k] = raw[k];
  if (typeof raw.send_start === 'string' && typeof raw.send_end === 'string' && raw.send_start < raw.send_end) {
    out.send_start = raw.send_start;
    out.send_end = raw.send_end;
  }
  if (Array.isArray(raw.send_days)) {
    const days = SEND_DAYS.filter((d) => raw.send_days.indexOf(d) >= 0);
    if (days.length > 0) out.send_days = days;
  }
  return out;
}

/**
 * The settings one outreach runs with: the global values with its
 * overrides on top, daily_share (null when it has none) and `overridden`
 * (the keys it sets). o: the record, its id, or null (the global values).
 */
function forOutreach(app, o) {
  const base = current(app);
  const rec = outreachRec(app, o);
  const ov = overridesOf(rec);
  const eff = Object.assign({}, base, { agent: Object.assign({}, base.agent) });
  for (const k of ['review_before_send', 'followups', 'wait_days', 'send_start', 'send_end', 'send_days', 'stop_company_on_reply', 'review_every_sends']) if (ov[k] !== undefined) eff[k] = ov[k];
  if (ov.prepare_auto !== undefined) eff.agent.prepare_auto = ov.prepare_auto;
  eff.daily_share = ov.daily_share !== undefined ? Math.min(ov.daily_share, base.daily_limit) : null;
  eff.overridden = Object.keys(ov);
  return eff;
}

/** The send window of a values object (global or one outreach's): { zone, start, end, days }, or null while no time zone is set. */
function windowOfValues(v) {
  if (!L('lib_eng_days').isZone(v.timezone)) return null;
  return { zone: v.timezone, start: v.send_start, end: v.send_end, days: v.send_days };
}

/** One outreach's send window (its own hours and days, the global time zone). */
function windowFor(app, o) {
  return windowOfValues(forOutreach(app, o));
}

/** The rows the Settings tab shows: { key, value, global, overridden }. */
function overrideRows(base, eff, ov) {
  const row = (key, value, global, set) => ({ key: key, value: value, global: global, overridden: set });
  return [
    row('review_before_send', eff.review_before_send, base.review_before_send, ov.review_before_send !== undefined),
    row('followups', eff.followups, base.followups, ov.followups !== undefined),
    row('wait_days', eff.wait_days, base.wait_days, ov.wait_days !== undefined),
    row('daily_share', eff.daily_share === null ? base.daily_limit : eff.daily_share, base.daily_limit, ov.daily_share !== undefined),
    row('send_window', { start: eff.send_start, end: eff.send_end }, { start: base.send_start, end: base.send_end }, ov.send_start !== undefined),
    row('send_days', eff.send_days, base.send_days, ov.send_days !== undefined),
    row('stop_company_on_reply', eff.stop_company_on_reply, base.stop_company_on_reply, ov.stop_company_on_reply !== undefined),
    row('prepare_auto', eff.agent.prepare_auto, base.agent.prepare_auto, ov.prepare_auto !== undefined),
    row('review_every_sends', eff.review_every_sends, base.review_every_sends, ov.review_every_sends !== undefined),
  ];
}

function outreachView(app, o) {
  const base = current(app);
  const eff = forOutreach(app, o);
  const ov = overridesOf(o);
  return {
    outreach: o.id,
    rows: overrideRows(base, eff, ov),
    overrides: ov,
    effective: { review_every_sends: eff.review_every_sends, review_before_send: eff.review_before_send, followups: eff.followups, wait_days: eff.wait_days, daily_share: eff.daily_share, daily_limit: base.daily_limit, send_start: eff.send_start, send_end: eff.send_end, send_days: eff.send_days, timezone: eff.timezone, stop_company_on_reply: eff.stop_company_on_reply, prepare_auto: eff.agent.prepare_auto },
  };
}

/** outreach.settings-get: what this outreach runs with, each row with the global value and whether it is changed here. */
function outreachGet(ctx, p) {
  const u = L('lib_util');
  const o = L('lib_outreach').ref(ctx.app, u.req(p, 'outreach'));
  return outreachView(ctx.app, o);
}

function saveOverrides(ctx, o, ov, summary) {
  const app = ctx.app;
  o.set('settings', ov);
  app.save(o);
  app.store().set('oo_dv', String(Date.now()) + '.settings');
  L('lib_bus').touch('outreaches');
  L('lib_activity').write(ctx, { verb: 'settings_changed', outreach: o, value: summary });
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Settings of ' + o.getString('name') + ': ' + summary });
  // Prepare automatically may have turned on: the chain may go on now.
  L('lib_agent').tick(ctx);
}

/** Check a set of override values; answers the overrides to store (validated). */
function checkOverrides(u, p, cur) {
  const ov = Object.assign({}, cur);
  const changed = [];
  for (const k of ['review_before_send', 'stop_company_on_reply', 'prepare_auto']) {
    if (!u.has(p, k)) continue;
    ov[k] = u.bool(p, k, true);
    changed.push(k);
  }
  if (u.has(p, 'followups')) {
    ov.followups = intIn(u, p, 'followups', 0, 3);
    changed.push('followups');
  }
  if (u.has(p, 'wait_days')) {
    ov.wait_days = intIn(u, p, 'wait_days', 1, 14);
    changed.push('wait_days');
  }
  if (u.has(p, 'daily_share')) {
    ov.daily_share = intIn(u, p, 'daily_share', 1, 200);
    changed.push('daily_share');
  }
  if (u.has(p, 'review_every_sends')) {
    ov.review_every_sends = intIn(u, p, 'review_every_sends', 0, 500);
    changed.push('review_every_sends');
  }
  if (u.has(p, 'send_start') || u.has(p, 'send_end')) {
    if (!u.has(p, 'send_start') || !u.has(p, 'send_end')) throw u.fail(400, 'Give send_start and send_end together (the hours this outreach sends in).', 'missing_param', { param: u.has(p, 'send_start') ? 'send_end' : 'send_start' });
    const start = u.str(p, 'send_start', '');
    const end = u.str(p, 'send_end', '');
    if (!u.isTime(start)) throw u.fail(400, 'send_start is a time HH:MM, e.g. 09:00.', 'invalid_param', { param: 'send_start' });
    if (!u.isTime(end)) throw u.fail(400, 'send_end is a time HH:MM, e.g. 17:00.', 'invalid_param', { param: 'send_end' });
    if (start >= end) throw u.fail(400, 'send_start must be before send_end.', 'invalid_param', { param: 'send_start' });
    ov.send_start = start;
    ov.send_end = end;
    changed.push('send_window');
  }
  if (u.has(p, 'send_days')) {
    const raw = u.list(p, 'send_days');
    const days = [];
    for (const d of raw) {
      const k = String(d).toLowerCase();
      if (SEND_DAYS.indexOf(k) < 0) throw u.fail(400, 'send_days takes: ' + SEND_DAYS.join(', ') + ' (got "' + d + '").', 'invalid_param', { param: 'send_days' });
      if (days.indexOf(k) < 0) days.push(k);
    }
    if (days.length === 0) throw u.fail(400, 'Choose at least one send day.', 'invalid_param', { param: 'send_days' });
    ov.send_days = SEND_DAYS.filter((d) => days.indexOf(d) >= 0);
    changed.push('send_days');
  }
  return { ov: ov, changed: changed };
}

/** outreach.settings-update: override settings for this outreach only (unset keys keep the global setting). */
function outreachUpdate(ctx, p) {
  const u = L('lib_util');
  const o = L('lib_outreach').ref(ctx.app, u.req(p, 'outreach'));
  const c = checkOverrides(u, p, overridesOf(o));
  if (c.changed.length === 0) throw u.fail(400, 'Nothing to change: give at least one of ' + RESET_KEYS.filter((k) => k !== 'send_window').concat(['send_start', 'send_end']).join(', ') + '.', 'missing_param');
  saveOverrides(ctx, o, c.ov, c.changed.join(', '));
  return outreachView(ctx.app, ctx.app.findRecordById('outreaches', o.id));
}

/** outreach.settings-reset: back to the global setting (one key, or every key when none is given). */
function outreachReset(ctx, p) {
  const u = L('lib_util');
  const o = L('lib_outreach').ref(ctx.app, u.req(p, 'outreach'));
  const key = u.oneOf(p, 'key', RESET_KEYS, '');
  const ov = overridesOf(o);
  if (key === '') {
    if (Object.keys(ov).length === 0) throw u.fail(409, 'This outreach already uses every global setting.', 'nothing_to_do');
    saveOverrides(ctx, o, {}, 'all back to the global settings');
  } else {
    const keys = key === 'send_window' ? ['send_start', 'send_end'] : [key];
    if (keys.every((k) => ov[k] === undefined)) throw u.fail(409, key + ' already uses the global setting.', 'nothing_to_do', { param: 'key' });
    for (const k of keys) delete ov[k];
    saveOverrides(ctx, o, ov, key + ' back to the global setting');
  }
  return outreachView(ctx.app, ctx.app.findRecordById('outreaches', o.id));
}

/** Overrides for an outreach from a typed action ({ key, value }); used by suggestions.apply. */
function applyOverride(ctx, o, key, value) {
  const u = L('lib_util');
  const p = {};
  if (key === 'send_window') {
    const v = value && typeof value === 'object' ? value : {};
    p.send_start = v.start;
    p.send_end = v.end;
  } else p[key] = value;
  const prev = overridesOf(o);
  const c = checkOverrides(u, p, prev);
  if (c.changed.length === 0) throw u.fail(400, 'The suggestion names no setting to change.', 'invalid_param', { param: 'action' });
  saveOverrides(ctx, o, c.ov, c.changed.join(', '));
  // The change log: what each changed key was (null: the global setting) and is now.
  const before = {};
  const after = {};
  for (const k of Object.keys(c.ov)) {
    if (JSON.stringify(prev[k]) === JSON.stringify(c.ov[k])) continue;
    before[k] = prev[k] === undefined ? null : prev[k];
    after[k] = c.ov[k];
  }
  L('lib_changes').log(ctx, o, 'settings', 'settings', 'Set ' + c.changed.map((k) => k.replace(/_/g, ' ')).join(', '), before, after, '', ctx.isAgent || ctx.actor === 'app' ? 'agent' : 'suggestion');
  return outreachView(ctx.app, ctx.app.findRecordById('outreaches', o.id));
}

module.exports = { SEND_DAYS: SEND_DAYS, row: row, values: values, current: current, sendWindow: sendWindow, view: view, get: get, setMail: setMail, update: update, setupInit: setupInit, agentOf: agentOf, mailOf: mailOf, OVERRIDE_KEYS: OVERRIDE_KEYS, RESET_KEYS: RESET_KEYS, overridesOf: overridesOf, forOutreach: forOutreach, windowFor: windowFor, windowOfValues: windowOfValues, outreachView: outreachView, outreachGet: outreachGet, outreachUpdate: outreachUpdate, outreachReset: outreachReset, applyOverride: applyOverride, checkOverrides: checkOverrides };
