/// <reference path="../pb_data/types.d.ts" />
/**
 * Guests (BUILD_SPEC 2.3, phase2-contract 1): one profile per person, built
 * from closed checks (visits, spend, favourite items), with allergy chips,
 * occasions, staff tags beside read-only auto-tags, the consent ledger per
 * channel and purpose (lib_guests_consent.js), loyalty (lib_loyalty.js),
 * merge, export and delete with purge (lib_guests_ops.js).
 *
 * Contract others call (phase2-contract 1):
 *   find(app, { phone?, email?, name?, outlet? }) -> [guest]     phone normalised by the outlet's country
 *   upsert(ctx, { name, phone, email, outlet, source }) -> guest
 *   onCheckClosed(app, check, sale)                             the visit, totals, auto-tags, loyalty, feedback
 *
 * Phones are stored E.164 ('+60123456789'), emails lower case. A guest that
 * was merged into another keeps `merged_into` and is hidden; a deleted guest
 * keeps only its id and its anonymous history (visits, points).
 *
 * Auto-tags (computed, read-only; AUTO_TAGS) sit beside staff tags (free words).
 */

const AUTO_TAGS = ['first_timer', 'regular', 'lapsed', 'big_spender', 'no_shows', 'birthday_soon', 'happy', 'unhappy', 'allergy'];
const REGULAR_AT = 4;
const LAPSED_DAYS = 90;
const BIRTHDAY_SOON_DAYS = 14;
const CHANNELS = ['sms', 'whatsapp', 'email'];
const PURPOSES = ['marketing', 'feedback'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/* -------------------------------------------------------- normalising */

let _rules = null;
function rules() {
  if (_rules === null) _rules = require(`${__hooks}/data/messaging_rules.js`);
  return _rules;
}

/** The messaging rule of a country (dial code, trunk prefix, windows, opt-out words). */
function ruleOf(country) {
  const r = rules();
  return r.rules[String(country || '').toUpperCase()] || r.DEFAULT;
}

/** The country of an outlet (the first active outlet when none is given). */
function countryOf(app, outletId) {
  const util = u();
  if (outletId) {
    const r = util.one(app, 'SELECT country FROM outlets WHERE id = {:id}', { country: '' }, { id: outletId });
    if (r !== null && r.country !== '') return r.country;
  }
  const r = util.one(app, "SELECT country FROM outlets WHERE active = TRUE ORDER BY sort, created LIMIT 1", { country: '' });
  return r === null ? '' : r.country;
}

/**
 * A phone number as E.164 ('+60123456789'), read the way a person types it
 * in the outlet's country: '+' or '00' starts an international number, the
 * trunk prefix (often '0') is dropped before the calling code. '' when it
 * cannot be a phone number.
 */
function normPhone(raw, country) {
  const s = String(raw === undefined || raw === null ? '' : raw).trim();
  if (s === '') return '';
  let digits = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (c >= '0' && c <= '9') digits += c;
  }
  if (digits.length < 6) return '';
  let full;
  if (s.charAt(0) === '+') full = digits;
  else if (digits.indexOf('00') === 0) full = digits.slice(2);
  else {
    const r = ruleOf(country);
    if (r.dial === '') return digits.length >= 8 && digits.length <= 15 ? '+' + digits : '';
    let nat = digits;
    if (r.dial === '1' && nat.length === 11 && nat.charAt(0) === '1') nat = nat.slice(1);
    else if (r.trunk !== '' && r.trunk !== '1' && nat.indexOf(r.trunk) === 0) nat = nat.slice(r.trunk.length);
    else if (nat.indexOf(r.dial) === 0 && nat.length > (r.national_len || 8) + 1) return '+' + nat;
    full = r.dial + nat;
  }
  if (full.length < 8 || full.length > 15 || full.charAt(0) === '0') return '';
  return '+' + full;
}

function normEmail(raw) {
  const s = String(raw === undefined || raw === null ? '' : raw)
    .trim()
    .toLowerCase();
  if (s === '') return '';
  if (s.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return '';
  return s;
}

function nameKey(name) {
  return u().squash(String(name || '')).toLowerCase();
}

/** 'MM-DD' or 'YYYY-MM-DD' (a birthday or an anniversary), '' when empty; throws on a bad value. */
function occasion(p, field) {
  const util = u();
  const v = util.str(p, field, '');
  if (v === '') return '';
  const m = /^(\d{4}-)?(\d{2})-(\d{2})$/.exec(v);
  if (m === null) throw util.fail(400, field + ' is MM-DD, or YYYY-MM-DD with the year, e.g. 04-21.', 'invalid_param', { param: field });
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]) throw util.fail(400, field + ' is not a real date.', 'invalid_param', { param: field });
  return v;
}

/* ------------------------------------------------------------- views */

function firstName(name) {
  const t = u().squash(name);
  const i = t.indexOf(' ');
  return i > 0 ? t.slice(0, i) : t;
}

/** The current consent per channel and purpose: { sms: { marketing: 'granted'|'revoked'|'none', feedback }, ... }. */
function consentView(g) {
  const raw = u().jsonOf(g, 'consent', {}) || {};
  const out = {};
  for (const c of CHANNELS) {
    out[c] = {};
    for (const p of PURPOSES) out[c][p] = raw[c + ':' + p] || 'none';
  }
  return out;
}

/** One guest for lists and pickers. */
function view(g) {
  const util = u();
  const allergies = util.jsonOf(g, 'allergies', {}) || {};
  return {
    id: g.id,
    name: g.getString('name'),
    first_name: firstName(g.getString('name')),
    phone: g.getString('phone'),
    email: g.getString('email'),
    vip: g.getBool('vip'),
    visits: g.getInt('visits'),
    spend_minor: g.getInt('spend_minor'),
    currency: g.getString('currency'),
    first_visit: g.getString('first_visit'),
    last_visit: g.getString('last_visit'),
    tags: util.jsonOf(g, 'tags', []) || [],
    auto_tags: util.jsonOf(g, 'auto_tags', []) || [],
    allergies: { codes: allergies.codes || [], note: allergies.note || '' },
    points: g.getInt('points'),
    tier: g.getString('tier'),
    consent: consentView(g),
    deleted: g.getBool('deleted'),
    merged_into: g.getString('merged_into'),
  };
}

/** The whole profile (guests.get adds visits, consent history, loyalty and feedback). */
function full(g) {
  const util = u();
  return Object.assign(view(g), {
    birthday: g.getString('birthday'),
    anniversary: g.getString('anniversary'),
    language: g.getString('language'),
    diets: util.jsonOf(g, 'diets', []) || [],
    notes: g.getString('notes'),
    no_shows: g.getInt('no_shows'),
    outlets: util.jsonOf(g, 'outlets', []) || [],
    last_outlet: g.getString('last_outlet'),
    aliases: util.jsonOf(g, 'aliases', []) || [],
    offers: (util.jsonOf(g, 'offers', []) || []).filter((o) => !o.used_at),
    source: g.getString('source'),
    deleted_at: g.getString('deleted_at'),
    created: g.getString('created'),
  });
}

/* --------------------------------------------------------- references */

/** A live guest (not merged, not deleted), or a 404 naming guests.find. */
function ref(app, id, opts) {
  const util = u();
  const r = String(id || '').trim();
  if (r === '') throw util.fail(400, 'Give the guest id.', 'missing_param', { param: 'guest' });
  let g = util.byId(app, 'guests', r);
  if (g === null) throw util.fail(404, 'No guest ' + r + '. Find one with guests.find --phone or --name.', 'not_found', { guest: r });
  const o = opts || {};
  if (g.getString('merged_into') !== '' && o.follow !== false) {
    const to = util.byId(app, 'guests', g.getString('merged_into'));
    if (to !== null) g = to;
  }
  if (g.getBool('deleted') && o.deleted !== true) throw util.fail(410, 'This guest was deleted.', 'guest_deleted', { guest: g.id });
  return g;
}

/* ------------------------------------------------------------ finding */

/**
 * Guests matching a phone (normalised by the outlet's country), an email or
 * a name (contains, case-insensitive). Merged and deleted guests are left out.
 */
function findRecs(app, q) {
  const util = u();
  const p = q || {};
  const country = countryOf(app, p.outlet || '');
  const out = [];
  const seen = {};
  const add = (list) => {
    for (const g of list) {
      if (seen[g.id] || g.getBool('deleted') || g.getString('merged_into') !== '') continue;
      seen[g.id] = true;
      out.push(g);
    }
  };
  const phone = normPhone(p.phone, country);
  if (phone !== '') {
    add(util.findMany(app, 'guests', 'phone = {:p} && deleted = false', '-last_visit', 10, { p: phone }));
    add(util.findMany(app, 'guests', 'aliases ~ {:p} && deleted = false', '-last_visit', 10, { p: '"' + phone + '"' }));
  }
  const email = normEmail(p.email);
  if (email !== '') {
    add(util.findMany(app, 'guests', 'email = {:e} && deleted = false', '-last_visit', 10, { e: email }));
    add(util.findMany(app, 'guests', 'aliases ~ {:e} && deleted = false', '-last_visit', 10, { e: '"' + email + '"' }));
  }
  const name = nameKey(p.name);
  if (name.length >= 2) {
    const rows = util.rows(app, "SELECT id FROM guests WHERE deleted = FALSE AND merged_into = '' AND name_key LIKE {:q} ESCAPE '\\' ORDER BY (name_key LIKE {:s} ESCAPE '\\') DESC, last_visit DESC LIMIT 12", { id: '' }, { q: util.like(name), s: name.replace(/[\\%_]/g, (c) => '\\' + c) + '%' });
    add(rows.map((r) => app.findRecordById('guests', r.id)));
  }
  return out.slice(0, 12);
}

/** Contract: guests matching a phone, an email or a name, as plain views (id, name, phone, email, visits, allergies, consent...). */
function find(app, q) {
  return findRecs(app, q).map(view);
}

function newGuest(app) {
  const util = u();
  const g = util.newRecord(app, 'guests');
  g.set('tags', []);
  g.set('auto_tags', []);
  g.set('allergies', { codes: [], note: '' });
  g.set('diets', []);
  g.set('outlets', []);
  g.set('aliases', []);
  g.set('consent', {});
  g.set('offers', []);
  g.set('agent_asks', {});
  g.set('visits', 0);
  g.set('spend_minor', 0);
  g.set('points', 0);
  g.set('unsub_token', util.token(24));
  g.set('currency', L('lib_settings').row(app).getString('reporting_currency'));
  return g;
}

/**
 * Find a guest by phone, then email, and fill what is missing; otherwise
 * make one. p: { name, phone, email, outlet, source }. Answers the record.
 */
function upsertRec(ctx, p) {
  const util = u();
  const app = ctx.app;
  const country = countryOf(app, p.outlet || '');
  const rawPhone = String(p.phone || '').trim();
  const phone = normPhone(rawPhone, country);
  if (rawPhone !== '' && phone === '') throw util.fail(400, 'That phone number does not look right. Write it with the country code, e.g. +60 12 345 6789.', 'invalid_param', { param: 'phone' });
  const rawEmail = String(p.email || '').trim();
  const email = normEmail(rawEmail);
  if (rawEmail !== '' && email === '') throw util.fail(400, 'That is not an email address.', 'invalid_param', { param: 'email' });
  const name = util.clip(util.squash(p.name || ''), 160);
  if (phone === '' && email === '' && name === '') throw util.fail(400, 'Give at least a name, a phone or an email.', 'missing_param', { param: 'name' });
  let g = null;
  if (phone !== '') g = findRecs(app, { phone: phone })[0] || null;
  if (g === null && email !== '') g = findRecs(app, { email: email })[0] || null;
  const fresh = g === null;
  if (fresh) {
    g = newGuest(app);
    g.set('source', util.clip(p.source || (ctx.isAgent ? 'agent' : ctx.device !== null ? 'register' : 'staff'), 40));
  }
  if (name !== '' && g.getString('name') === '') g.set('name', name);
  if (fresh && name === '') g.set('name', phone !== '' ? phone : email);
  if (phone !== '' && g.getString('phone') === '') g.set('phone', phone);
  if (email !== '' && g.getString('email') === '') g.set('email', email);
  g.set('name_key', nameKey(g.getString('name')));
  if (p.outlet) {
    const outs = util.jsonOf(g, 'outlets', []) || [];
    if (outs.indexOf(p.outlet) < 0) g.set('outlets', outs.concat([p.outlet]));
  }
  app.save(g);
  return { rec: g, created: fresh };
}

/** Contract: upsert(ctx, { name, phone, email, outlet, source }) -> guest (the list view). */
function upsert(ctx, p) {
  return view(upsertRec(ctx, p).rec);
}

/* ------------------------------------------------------- totals, tags */

function addDaysText(dayText, n) {
  return u().dayAdd(dayText, n);
}

/** Days from today (MM-DD) to the next occurrence of an 'MM-DD' or 'YYYY-MM-DD' occasion. */
function daysUntil(todayText, occ) {
  if (!occ) return null;
  const md = occ.length === 10 ? occ.slice(5) : occ;
  const y = Number(todayText.slice(0, 4));
  let next = y + '-' + md;
  if (md === '02-29' && !u().isDay(next)) next = y + '-02-28';
  if (next < todayText) {
    next = y + 1 + '-' + md;
    if (md === '02-29' && !u().isDay(next)) next = y + 1 + '-02-28';
  }
  return u().daysBetween(todayText, next);
}

let _avg = null;
let _avgAt = 0;
/** The average spend of a guest visit over the last 180 days (cached a minute). */
function avgVisitSpend(app) {
  if (_avg !== null && Date.now() - _avgAt < 60000) return _avg;
  const util = u();
  const since = util.dayAdd(util.today(app), -180);
  const r = util.one(app, 'SELECT CAST(COALESCE(AVG(spend_minor - refund_minor), 0) AS INTEGER) AS a, COUNT(*) AS n FROM guest_visits WHERE day >= {:d}', { a: 0, n: 0 }, { d: since });
  _avg = r !== null && r.n >= 20 ? r.a : 0;
  _avgAt = Date.now();
  return _avg;
}

/** The auto-tags of a guest now (read-only words the screens translate). */
function autoTags(app, g, todayText) {
  const util = u();
  const out = [];
  const visits = g.getInt('visits');
  const last = g.getString('last_visit');
  if (visits === 1) out.push('first_timer');
  if (visits >= REGULAR_AT) out.push('regular');
  if (visits >= 2 && last !== '' && util.daysBetween(last, todayText) > LAPSED_DAYS) out.push('lapsed');
  const avg = avgVisitSpend(app);
  if (visits >= 2 && avg > 0 && g.getInt('spend_minor') / visits >= 2 * avg) out.push('big_spender');
  if (g.getInt('no_shows') >= 2) out.push('no_shows');
  const b = daysUntil(todayText, g.getString('birthday'));
  if (b !== null && b <= BIRTHDAY_SOON_DAYS) out.push('birthday_soon');
  const fb = util.one(app, 'SELECT score FROM feedback WHERE guest = {:g} AND score > 0 ORDER BY answered_at DESC LIMIT 1', { score: 0 }, { g: g.id });
  if (fb !== null && fb.score >= 4) out.push('happy');
  if (fb !== null && fb.score <= 2) out.push('unhappy');
  const al = util.jsonOf(g, 'allergies', {}) || {};
  if ((al.codes || []).length > 0 || String(al.note || '').trim() !== '') out.push('allergy');
  return out;
}

/** Visits, spend (in the guest's currency), first and last visit, outlets and auto-tags, from the visits. */
function recompute(app, guestId) {
  const util = u();
  const g = util.byId(app, 'guests', guestId);
  if (g === null) return null;
  const cur = g.getString('currency') || L('lib_settings').row(app).getString('reporting_currency');
  const t = util.one(
    app,
    'SELECT COUNT(*) AS n, CAST(COALESCE(SUM(CASE WHEN currency = {:c} THEN spend_minor - refund_minor ELSE 0 END), 0) AS INTEGER) AS spend, COALESCE(MIN(day), \'\') AS first, COALESCE(MAX(day), \'\') AS last FROM guest_visits WHERE guest = {:g}',
    { n: 0, spend: 0, first: '', last: '' },
    { g: g.id, c: cur },
  );
  g.set('currency', cur);
  g.set('visits', t.n);
  g.set('spend_minor', t.spend);
  g.set('first_visit', t.first);
  g.set('last_visit', t.last);
  const lastRow = util.one(app, 'SELECT outlet FROM guest_visits WHERE guest = {:g} ORDER BY day DESC, created DESC LIMIT 1', { outlet: '' }, { g: g.id });
  if (lastRow !== null) g.set('last_outlet', lastRow.outlet);
  const outs = util.jsonOf(g, 'outlets', []) || [];
  for (const r of util.rows(app, 'SELECT DISTINCT outlet FROM guest_visits WHERE guest = {:g}', { outlet: '' }, { g: g.id })) if (outs.indexOf(r.outlet) < 0) outs.push(r.outlet);
  g.set('outlets', outs);
  g.set('auto_tags', autoTags(app, g, util.today(app)));
  app.save(g);
  return g;
}

/** Recompute only the auto-tags (a feedback answer, an allergy edit). */
function retag(app, g) {
  g.set('auto_tags', autoTags(app, g, u().today(app)));
  app.save(g);
  return g;
}

/* ------------------------------------------------- closed checks */

/** The top items of a sale for the visit: [{ item, name, qty }]. */
function itemsOf(sale) {
  const by = {};
  for (const l of sale.lines || []) {
    if (!l || !l.name) continue;
    const k = l.item || l.name;
    if (by[k] === undefined) by[k] = { item: l.item || '', name: l.name, qty: 0 };
    by[k].qty += Number(l.qty || 0);
  }
  return Object.keys(by)
    .map((k) => by[k])
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 12);
}

/**
 * Contract: a check closed into a sale (inside the close transaction).
 * Writes the feedback row (every sale: receipts carry its link), and for a
 * check with a guest the visit, the guest's totals and auto-tags, and the
 * loyalty points. A re-closed check (reopened, paid again) replaces its visit.
 */
function onCheckClosed(app, check, sale) {
  const util = u();
  if (!sale || sale.training === true) return { visit: null };
  const checkRec = util.byId(app, 'checks', check.id);
  const guestId = checkRec !== null ? checkRec.getString('guest') : '';
  let guest = guestId !== '' ? util.byId(app, 'guests', guestId) : null;
  if (guest !== null && guest.getString('merged_into') !== '') guest = util.byId(app, 'guests', guest.getString('merged_into'));
  if (guest !== null && guest.getBool('deleted')) guest = null;
  L('lib_feedback').forSale(app, sale, checkRec, guest);
  if (guest === null) return { visit: null };
  let v = util.findOne(app, 'guest_visits', 'check = {:c}', { c: check.id });
  const prevGuest = v !== null ? v.getString('guest') : '';
  if (v === null) {
    v = util.newRecord(app, 'guest_visits');
    v.set('check', check.id);
  }
  v.set('guest', guest.id);
  v.set('outlet', sale.outlet);
  v.set('sale', sale.id);
  v.set('day', sale.day);
  v.set('covers', Math.max(1, Number(sale.covers || 0)));
  v.set('spend_minor', Number(sale.net_minor || 0));
  v.set('refund_minor', 0);
  v.set('currency', sale.currency);
  v.set('items', itemsOf(sale));
  v.set('mode', sale.mode || '');
  v.set('table_label', util.clip(sale.table_label || '', 40));
  v.set('staff_name', util.clip(sale.staff_name || '', 120));
  if (checkRec !== null && checkRec.getString('booking') !== '') v.set('booking', checkRec.getString('booking'));
  app.save(v);
  if (prevGuest !== '' && prevGuest !== guest.id) recompute(app, prevGuest);
  const g = recompute(app, guest.id);
  L('lib_loyalty').onVisit(app, g, v, sale, checkRec);
  return { visit: v.id };
}

/** events_guests: check.closed { check, sale }. */
function onCheckClosedEvent(ctx, payload) {
  const r = onCheckClosed(ctx.app, payload.check, payload.sale);
  if (r.visit) {
    const v = ctx.app.findRecordById('guest_visits', r.visit);
    L('lib_events').emit(ctx, 'guest.visited', { guest: v.getString('guest'), visit: v.id, check: payload.check.id, sale: payload.sale.id });
  }
  return r;
}

/** events_guests: sale.refunded { sale, refund }: the visit's spend goes down by the refund before tax and tips. */
function onSaleRefunded(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const rf = payload.refund || {};
  if (rf.kind === 'reopen' || !payload.sale) return null;
  const v = util.findOne(app, 'guest_visits', 'sale = {:s}', { s: payload.sale.id });
  if (v === null) return null;
  const net = Math.max(0, Number(rf.amount_minor || 0) - Number(rf.tax_minor || 0) - Number(rf.tips_minor || 0));
  v.set('refund_minor', Math.min(v.getInt('spend_minor'), v.getInt('refund_minor') + net));
  app.save(v);
  recompute(app, v.getString('guest'));
  return { visit: v.id };
}

/** events_guests: check.voided { check, whole }: a voided check has no visit and gives back redeemed points. */
function onCheckVoided(ctx, payload) {
  const util = u();
  const app = ctx.app;
  if (!payload.whole || !payload.check) return null;
  const v = util.findOne(app, 'guest_visits', 'check = {:c}', { c: payload.check.id });
  if (v !== null) {
    const gid = v.getString('guest');
    app.delete(v);
    recompute(app, gid);
  }
  L('lib_loyalty').onCheckVoided(app, payload.check.id);
  return null;
}

/* -------------------------------------------------------- housekeeping */

/** Nightly: no-shows from the bookings, then every guest's auto-tags (lapsed, birthdays move with the date). */
function daily(app) {
  const util = u();
  const todayText = util.today(app);
  const noShows = {};
  for (const r of util.rows(app, "SELECT guest, COUNT(*) AS n FROM bookings WHERE status = 'no_show' AND guest != '' GROUP BY guest", { guest: '', n: 0 })) noShows[r.guest] = r.n;
  let n = 0;
  for (let offset = 0; ; offset += 500) {
    const page = app.findRecordsByFilter('guests', "deleted = false && merged_into = ''", 'created', 500, offset, {});
    for (const g of page) {
      const ns = noShows[g.id] || 0;
      const nsChanged = g.getInt('no_shows') !== ns;
      if (nsChanged) g.set('no_shows', ns);
      const tags = autoTags(app, g, todayText);
      if (!nsChanged && JSON.stringify(tags) === JSON.stringify(util.jsonOf(g, 'auto_tags', []) || [])) continue;
      g.set('auto_tags', tags);
      app.save(g);
      n++;
    }
    if (page.length < 500) break;
  }
  return n;
}

module.exports = {
  AUTO_TAGS: AUTO_TAGS,
  CHANNELS: CHANNELS,
  PURPOSES: PURPOSES,
  REGULAR_AT: REGULAR_AT,
  LAPSED_DAYS: LAPSED_DAYS,
  ruleOf: ruleOf,
  countryOf: countryOf,
  normPhone: normPhone,
  normEmail: normEmail,
  nameKey: nameKey,
  occasion: occasion,
  firstName: firstName,
  consentView: consentView,
  view: view,
  full: full,
  ref: ref,
  find: find,
  findRecs: findRecs,
  newGuest: newGuest,
  upsertRec: upsertRec,
  upsert: upsert,
  daysUntil: daysUntil,
  addDaysText: addDaysText,
  autoTags: autoTags,
  recompute: recompute,
  retag: retag,
  itemsOf: itemsOf,
  onCheckClosed: onCheckClosed,
  onCheckClosedEvent: onCheckClosedEvent,
  onSaleRefunded: onSaleRefunded,
  onCheckVoided: onCheckVoided,
  daily: daily,
};
