/// <reference path="../pb_data/types.d.ts" />
/**
 * Journeys (BUILD_SPEC 2.3, phase2-contract 1): messages plain code sends
 * by itself once the owner switches a journey on (every one starts off).
 * A cron finds who is due every five minutes; it never fires a trigger.
 * Each journey sends at most once per guest per occasion (the message keeps
 * the journey and the occasion in `journey` and `ref_id`), only on the
 * journey's channel, only with consent, inside the send window, and the
 * marketing ones count against the monthly budget and the gap between
 * marketing messages.
 *
 *   post_visit    after every visit: thank you and the feedback link (feedback consent)
 *   first_visit   after a first visit: thank you and the feedback link (feedback consent)
 *   fourth_visit  after the third visit: a reason to come back a fourth time (marketing)
 *   birthday      some days before the birthday (marketing; the birthday reward is given)
 *   lapsed        no visit for some days (marketing; once per lapse)
 *   rebook        after a cancelled booking or a no-show (marketing; once per booking)
 *   slow_shift    when a slow shift is found, to regulars (marketing; once per shift)
 */

const KEYS = ['post_visit', 'first_visit', 'fourth_visit', 'birthday', 'lapsed', 'rebook', 'slow_shift'];
const FEEDBACK_KEYS = ['post_visit', 'first_visit'];
const PER_RUN = 200;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function M() {
  return L('lib_messaging');
}

function purposeOf(key) {
  return FEEDBACK_KEYS.indexOf(key) >= 0 ? 'feedback' : 'marketing';
}

function settingsOf(r) {
  return u().jsonOf(r, 'settings', {}) || {};
}

/** A journey's own words (the owner's), else the default ones in the outlet's language (null: the first outlet). */
function words(app, key, part, outlet) {
  const I = L('lib_i18n');
  const o = outlet || u().findMany(app, 'outlets', 'active = true', 'sort,created', 1)[0] || null;
  return I.t(I.outletLanguage(o), 'journey.' + key + '.' + part);
}

function view(app, r) {
  const util = u();
  const key = r.getString('key');
  const since = new Date(Date.now() - 30 * 86400000).toISOString().replace('T', ' ');
  const s = util.one(app, "SELECT CAST(COALESCE(SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END), 0) AS INTEGER) AS sent, CAST(COALESCE(SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END), 0) AS INTEGER) AS queued FROM messages WHERE journey = {:k} AND created >= {:s}", { sent: 0, queued: 0 }, { k: key, s: since });
  return {
    id: r.id,
    key: key,
    active: r.getBool('active'),
    channel: r.getString('channel'),
    subject: r.getString('subject'),
    template: r.getString('template'),
    // While subject and template are empty the journey sends these words, in each outlet's language
    // (data/i18n/<lang>.js journey.<key>.*); shown here in the first outlet's.
    default_subject: words(app, key, 'subject', null),
    default_template: words(app, key, 'text', null),
    settings: settingsOf(r),
    outlets: util.jsonOf(r, 'outlets', []) || [],
    purpose: purposeOf(key),
    needs_link: FEEDBACK_KEYS.indexOf(key) >= 0,
    sent_30d: s.sent,
    queued: s.queued,
  };
}

function rec(app, key) {
  const r = u().findOne(app, 'journeys', 'key = {:k}', { k: key });
  if (r === null) throw u().fail(404, 'No journey ' + key + '. Keys: ' + KEYS.join(', ') + '.', 'not_found');
  return r;
}

/** journeys.list: every journey with its message, settings and what it sent in 30 days. */
function listOp(ctx) {
  const app = ctx.app;
  return { journeys: u().findMany(app, 'journeys', '1=1', 'sort', 0).map((r) => view(app, r)), public_base_url: M().baseUrl(app), budget: M().budget(app) };
}

const SETTING_KEYS = { post_visit: ['delay_min'], first_visit: ['delay_min'], fourth_visit: ['delay_days', 'after_visits'], birthday: ['days_before'], lapsed: ['days'], rebook: ['delay_days'], slow_shift: ['regulars_only', 'gap_days'] };

/** journeys.save: switch a journey on or off and change its channel, message and timing. */
function saveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const key = util.oneOf(p, 'key', KEYS, '');
  if (key === '') throw util.fail(400, 'key is one of: ' + KEYS.join(', ') + '.', 'missing_param', { param: 'key' });
  const r = rec(app, key);
  const before = view(app, r);
  if (util.has(p, 'channel')) r.set('channel', util.oneOf(p, 'channel', ['sms', 'whatsapp', 'email'], r.getString('channel')));
  if (util.has(p, 'subject')) r.set('subject', util.text(p, 'subject', 200, ''));
  if (util.has(p, 'template')) {
    const t = util.text(p, 'template', 1000, '');
    if (util.squash(t) === '') throw util.fail(400, 'Write the message.', 'missing_param', { param: 'template' });
    r.set('template', t);
  }
  if (util.has(p, 'settings')) {
    const raw = util.obj(p, 'settings');
    util.keysOnly(raw, SETTING_KEYS[key], 'settings');
    const s = settingsOf(r);
    for (const k of Object.keys(raw)) {
      if (k === 'regulars_only') {
        s[k] = raw[k] === true;
        continue;
      }
      const n = Number(raw[k]);
      if (!Number.isInteger(n) || n < 0 || n > 10000) throw util.fail(400, 'settings.' + k + ' is a whole number.', 'invalid_param', { param: 'settings' });
      s[k] = n;
    }
    r.set('settings', s);
  }
  if (util.has(p, 'outlets')) r.set('outlets', (util.list(p, 'outlets') || []).map((x) => L('lib_outlets').ref(app, String(x)).id));
  if (util.has(p, 'active')) {
    const on = util.bool(p, 'active', false);
    if (on && FEEDBACK_KEYS.indexOf(key) >= 0 && M().baseUrl(app) === '') throw util.fail(409, 'This journey sends the feedback link: set the public address guests open in Settings, Business first.', 'public_url_needed');
    r.set('active', on);
  }
  app.save(r);
  const after = view(app, r);
  L('lib_audit').note(ctx, { collection: 'journeys', record: r.id, summary: 'Journey ' + key + (before.active !== after.active ? (after.active ? ' switched on' : ' switched off') : ' changed') });
  return { journey: after };
}

/* ------------------------------------------------------------- running */

/** Guests messaged by this journey for these occasions already: { 'guest|ref': true }. */
function doneSet(app, key, since) {
  const out = {};
  for (const r of u().rows(app, "SELECT guest, ref_id FROM messages WHERE journey = {:k} AND created >= {:s}", { guest: '', ref_id: '' }, { k: key, s: since })) out[r.guest + '|' + r.ref_id] = true;
  return out;
}

/** Guests messaged with marketing in the last `days` days. */
function recentSet(app, days) {
  const out = {};
  if (days <= 0) return out;
  const since = new Date(Date.now() - days * 86400000).toISOString().replace('T', ' ');
  for (const r of u().rows(app, "SELECT DISTINCT guest FROM messages WHERE purpose = 'marketing' AND status IN ('sent', 'queued') AND created >= {:s} AND guest != ''", { guest: '' }, { s: since })) out[r.guest] = true;
  return out;
}

function inOutlets(j, outletId) {
  const outs = u().jsonOf(j, 'outlets', []) || [];
  return outs.length === 0 || outs.indexOf(outletId) >= 0;
}

/** Room left in the month's marketing budget (Infinity without a cap). */
function roomLeft(app) {
  const b = M().budget(app);
  return b.cap_minor === null ? Infinity : b.left_minor;
}

/**
 * Send one journey message (queued for the window). Answers the message, or
 * null when the guest is not reachable (no consent, no address, recently
 * messaged, over the budget).
 */
function sendOne(app, j, g, o) {
  const util = u();
  const key = j.getString('key');
  const channel = j.getString('channel');
  const purpose = purposeOf(key);
  if (g.getBool('deleted') || g.getString('merged_into') !== '') return null;
  if (!M().consented(g, channel, purpose)) return null;
  if ((channel === 'email' ? g.getString('email') : g.getString('phone')) === '') return null;
  if (purpose === 'marketing') {
    if (o.recent[g.id]) return null;
    const outlet = M().outletRec(app, o.outlet);
    const per = M().costOf(app, outlet, channel, 'marketing', 1).per_message_minor;
    if (o.room !== Infinity && (per === null || per > o.room)) return null;
    if (o.room !== Infinity) o.room -= per;
  }
  const own = j.getString('template') !== '';
  const target = own ? null : M().outletRec(app, o.outlet);
  let text = own ? j.getString('template') : words(app, key, 'text', target);
  if (FEEDBACK_KEYS.indexOf(key) >= 0 && text.indexOf('{feedback_link}') < 0) text = text + ' {feedback_link}';
  const subject = own ? j.getString('subject') : words(app, key, 'subject', target);
  const m = M().send(app, { outlet: o.outlet, guest: g, channel: channel, purpose: purpose, text: text, subject: subject, vars: o.vars || {}, journey: key, ref_collection: o.ref_collection || '', ref_id: o.ref_id }, { queue: true });
  if (purpose === 'marketing') o.recent[g.id] = true;
  return m;
}

function feedbackJourney(app, j, firstOnly) {
  const util = u();
  const st = settingsOf(j);
  const delay = Number(st.delay_min || 120);
  const latest = new Date(Date.now() - delay * 60000).toISOString().replace('T', ' ');
  const earliest = new Date(Date.now() - (delay * 60000 + 2 * 86400000)).toISOString().replace('T', ' ');
  const firstOn = !firstOnly && util.findOne(app, 'journeys', "key = 'first_visit' && active = true", {}) !== null;
  let n = 0;
  for (const f of util.findMany(app, 'feedback', "guest != '' && asked_at = '' && answered_at = '' && created <= {:l} && created >= {:e}", 'created', PER_RUN, { l: latest, e: earliest })) {
    if (!inOutlets(j, f.getString('outlet'))) continue;
    const g = util.byId(app, 'guests', f.getString('guest'));
    if (g === null) continue;
    const first = g.getInt('visits') <= 1;
    if (firstOnly && !first) continue;
    if (!firstOnly && first && firstOn) continue;
    const m = sendOne(app, j, g, { outlet: f.getString('outlet'), ref_id: f.id, ref_collection: 'feedback', recent: {}, room: Infinity, vars: { feedback_link: M().link(app, '/p/feedback/' + f.getString('token')) } });
    if (m === null) continue;
    f.set('asked_at', util.nowIso());
    f.set('asked_by', j.getString('key'));
    app.save(f);
    n++;
  }
  return n;
}

function fourthVisit(app, j, o) {
  const util = u();
  const st = settingsOf(j);
  const after = Number(st.after_visits || 3);
  const delay = Number(st.delay_days || 2);
  const today = util.today(app);
  const done = doneSet(app, 'fourth_visit', '2000-01-01');
  let n = 0;
  for (const g of util.findMany(app, 'guests', "deleted = false && merged_into = '' && visits = {:v} && last_visit <= {:to} && last_visit >= {:from}", 'last_visit', PER_RUN, { v: after, to: util.dayAdd(today, -delay), from: util.dayAdd(today, -delay - 7) })) {
    if (done[g.id + '|once'] || !inOutlets(j, g.getString('last_outlet'))) continue;
    if (sendOne(app, j, g, { outlet: g.getString('last_outlet'), ref_id: 'once', recent: o.recent, room: o.room }) !== null) n++;
  }
  return n;
}

function birthday(app, j, o) {
  const util = u();
  const st = settingsOf(j);
  const before = Number(st.days_before === undefined ? 7 : st.days_before);
  const today = util.today(app);
  const done = doneSet(app, 'birthday', new Date(Date.now() - 400 * 86400000).toISOString().replace('T', ' '));
  const prog = L('lib_loyalty').programRec(app);
  const reward = prog !== null && prog.getBool('active') ? util.jsonOf(prog, 'birthday_reward', null) : null;
  let n = 0;
  const days = [];
  const bind = {};
  for (let i = 0; i <= before; i++) days.push(((bind['d' + i] = util.dayAdd(today, i).slice(5)), '{:d' + i + '}'));
  const ids = util.rows(app, "SELECT id FROM guests WHERE deleted = FALSE AND merged_into = '' AND birthday != '' AND substr(birthday, -5) IN (" + days.join(',') + ')', { id: '' }, bind);
  for (const row of ids) {
    const g = app.findRecordById('guests', row.id);
    const d = L('lib_guests').daysUntil(today, g.getString('birthday'));
    if (d === null || d > before) continue;
    const year = util.dayAdd(today, d).slice(0, 4);
    if (done[g.id + '|' + year] || !inOutlets(j, g.getString('last_outlet'))) continue;
    const m = sendOne(app, j, g, { outlet: g.getString('last_outlet'), ref_id: year, recent: o.recent, room: o.room });
    if (m === null) continue;
    if (reward) L('lib_loyalty').grantOffer(app, g, { name: reward.name, kind: reward.kind, value_minor: reward.value_minor, item: reward.item, item_name: reward.item_name, from: 'birthday', days: before + 14 });
    n++;
    if (n >= PER_RUN) break;
  }
  return n;
}

function lapsed(app, j, o) {
  const util = u();
  const st = settingsOf(j);
  const days = Number(st.days || 60);
  const today = util.today(app);
  const done = doneSet(app, 'lapsed', '2000-01-01');
  let n = 0;
  for (const g of util.findMany(app, 'guests', "deleted = false && merged_into = '' && visits >= 2 && last_visit != '' && last_visit <= {:cut}", '-last_visit', PER_RUN * 2, { cut: util.dayAdd(today, -days) })) {
    if (done[g.id + '|' + g.getString('last_visit')] || !inOutlets(j, g.getString('last_outlet'))) continue;
    if (sendOne(app, j, g, { outlet: g.getString('last_outlet'), ref_id: g.getString('last_visit'), recent: o.recent, room: o.room }) !== null) n++;
    if (n >= PER_RUN) break;
  }
  return n;
}

function rebook(app, j, o) {
  const util = u();
  const st = settingsOf(j);
  const delay = Number(st.delay_days || 1);
  const today = util.today(app);
  const done = doneSet(app, 'rebook', new Date(Date.now() - 30 * 86400000).toISOString().replace('T', ' '));
  let n = 0;
  const rows = util.rows(app, "SELECT id, guest, outlet, day FROM bookings WHERE status IN ('cancelled', 'no_show') AND guest != '' AND day <= {:to} AND day >= {:from} LIMIT " + PER_RUN, { id: '', guest: '', outlet: '', day: '' }, { to: util.dayAdd(today, -delay), from: util.dayAdd(today, -delay - 3) });
  for (const b of rows) {
    if (done[b.guest + '|' + b.id] || !inOutlets(j, b.outlet)) continue;
    const g = util.byId(app, 'guests', b.guest);
    if (g === null || (g.getString('last_visit') !== '' && g.getString('last_visit') >= b.day)) continue;
    if (sendOne(app, j, g, { outlet: b.outlet, ref_id: b.id, ref_collection: 'bookings', recent: o.recent, room: o.room, vars: { day: b.day } }) !== null) n++;
  }
  return n;
}

/** Every five minutes: each active journey sends to whoever is due (never a trigger). */
function runDue(app) {
  const util = u();
  const out = {};
  const active = util.findMany(app, 'journeys', 'active = true', 'sort', 0);
  if (active.length === 0) return out;
  const o = { recent: recentSet(app, M().optionsOf(M().row(app)).gap_days), room: roomLeft(app) };
  for (const j of active) {
    const key = j.getString('key');
    try {
      if (key === 'post_visit') out[key] = feedbackJourney(app, j, false);
      else if (key === 'first_visit') out[key] = feedbackJourney(app, j, true);
      else if (key === 'fourth_visit') out[key] = fourthVisit(app, j, o);
      else if (key === 'birthday') out[key] = birthday(app, j, o);
      else if (key === 'lapsed') out[key] = lapsed(app, j, o);
      else if (key === 'rebook') out[key] = rebook(app, j, o);
    } catch (err) {
      console.error('[ro] journey ' + key + ' failed:', err);
    }
  }
  return out;
}

/** lib_reach.noteSlowShift: a new slow shift starts the slow-shift journey (regulars, once per shift, its own gap). */
function onSlowShift(app, shift) {
  const util = u();
  const j = util.findOne(app, 'journeys', "key = 'slow_shift' && active = true", {});
  if (j === null || !inOutlets(j, shift.getString('outlet'))) return 0;
  const st = settingsOf(j);
  const recent = recentSet(app, M().optionsOf(M().row(app)).gap_days);
  const own = {};
  const since = new Date(Date.now() - Number(st.gap_days || 14) * 86400000).toISOString().replace('T', ' ');
  for (const r of util.rows(app, "SELECT DISTINCT guest FROM messages WHERE journey = 'slow_shift' AND created >= {:s}", { guest: '' }, { s: since })) own[r.guest] = true;
  const o = { recent: Object.assign(recent, own), room: roomLeft(app) };
  const filter = st.regulars_only === false ? "deleted = false && merged_into = ''" : "deleted = false && merged_into = '' && visits >= " + L('lib_guests').REGULAR_AT;
  let n = 0;
  for (const g of util.findMany(app, 'guests', filter + ' && outlets ~ {:o}', '-last_visit', 500, { o: shift.getString('outlet') })) {
    if (sendOne(app, j, g, { outlet: shift.getString('outlet'), ref_id: shift.id, ref_collection: 'slow_shifts', recent: o.recent, room: o.room, vars: { day: shift.getString('day'), period: shift.getString('period') } }) !== null) n++;
  }
  return n;
}

module.exports = { KEYS: KEYS, FEEDBACK_KEYS: FEEDBACK_KEYS, purposeOf: purposeOf, view: view, listOp: listOp, saveOp: saveOp, sendOne: sendOne, runDue: runDue, onSlowShift: onSlowShift };
