/// <reference path="../pb_data/types.d.ts" />
/**
 * The restaurant's own online ordering page of an outlet (online_settings):
 * pickup and delivery on or off, delivery zones (postcodes or a radius
 * around the outlet, each with its fee and minimum), time slots (size, how
 * many days ahead, a cap per slot), a note to guests, and how guests pay
 * (at pickup, cash on delivery; card payment online needs a processor,
 * none in this version). Every fee is shown to the guest before they order.
 */

const DEFAULTS = { pickup: true, delivery: false, zones: [], origin: null, slot_min: 15, days_ahead: 0, slot_max: 0, scheduled: true, note: '', fee_tax_class: '' };
const PAY_DEFAULTS = { at_pickup: true, cash_on_delivery: false };

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function row(app, outletId) {
  return u().findOne(app, 'online_settings', 'outlet = {:o}', { o: outletId });
}

/** The settings row of an outlet, made with the defaults when missing. */
function ensure(app, outletId) {
  let r = row(app, outletId);
  if (r !== null) return r;
  r = u().newRecord(app, 'online_settings');
  r.set('outlet', outletId);
  r.set('public', DEFAULTS);
  r.set('payment', PAY_DEFAULTS);
  app.save(r);
  return r;
}

/** The settings of an outlet with every default filled in. */
function settingsOf(app, outletId) {
  const r = row(app, outletId);
  const pub = Object.assign({}, DEFAULTS, r !== null ? u().jsonOf(r, 'public', {}) || {} : {});
  const pay = Object.assign({}, PAY_DEFAULTS, r !== null ? u().jsonOf(r, 'payment', {}) || {} : {});
  return { public: pub, payment: pay };
}

/* --------------------------------------------------------------- zones */

function normCode(s) {
  return String(s || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function rad(d) {
  return (d * Math.PI) / 180;
}

/** Kilometres between two points. */
function km(a, b) {
  const r = 6371;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The zone a delivery address falls in: { zone } or { reason }. A postcode
 * zone matches a postcode equal to or starting with one of its codes; a
 * radius zone needs the guest's location (shared from the phone).
 */
function zoneFor(pub, postcode, loc) {
  const code = normCode(postcode);
  for (const z of pub.zones || []) {
    if (z.kind === 'postcodes') {
      if (code !== '' && (z.postcodes || []).some((c) => normCode(c) !== '' && code.indexOf(normCode(c)) === 0)) return { zone: z };
    } else if (z.kind === 'radius') {
      if (loc && pub.origin && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) && km(pub.origin, loc) <= Number(z.radius_km || 0)) return { zone: z };
    }
  }
  return { reason: (pub.zones || []).some((z) => z.kind === 'radius') && !loc && code === '' ? 'location' : 'outside' };
}

/* --------------------------------------------------------------- slots */

/** Pickup or delivery times of a day: [{ time, at, full }] from the hours, after the quote. */
function slotsOf(app, chRec, pub, dayText, quoteMin) {
  const util = u();
  const outletId = chRec.getString('outlet');
  const zone = util.zoneOf(app, outletId);
  const hours = L('lib_channels').hoursOf(app, chRec);
  const step = Math.max(5, Math.min(120, Number(pub.slot_min) || 15));
  const earliest = Date.now() + quoteMin * 60000;
  const wd = util.localAt(zone, util.utcOf(zone, dayText, '12:00')).weekday;
  const spans = [];
  if (hours.length === 0) spans.push(['00:00', '24:00']);
  for (const h of hours) {
    if (h.dow !== wd) continue;
    spans.push([h.open, h.close <= h.open ? '24:00' : h.close]);
  }
  const out = [];
  const seen = {};
  for (const s of spans) {
    const from = Number(s[0].slice(0, 2)) * 60 + Number(s[0].slice(3, 5));
    const to = Number(s[1].slice(0, 2)) * 60 + Number(s[1].slice(3, 5));
    for (let m = Math.ceil(from / step) * step; m < to; m += step) {
      const hhmm = util.pad(Math.floor(m / 60)) + ':' + util.pad(m % 60);
      if (seen[hhmm]) continue;
      const at = util.utcOf(zone, dayText, hhmm);
      if (at < earliest) continue;
      seen[hhmm] = true;
      out.push({ time: hhmm, at: new Date(at).toISOString(), full: false });
    }
  }
  out.sort((a, b) => (a.at < b.at ? -1 : 1));
  const cap = Number(pub.slot_max) || 0;
  if (cap > 0 && out.length > 0) {
    const counts = {};
    const from = new Date(Date.parse(out[0].at)).toISOString().replace('T', ' ');
    const to = new Date(Date.parse(out[out.length - 1].at) + step * 60000).toISOString().replace('T', ' ');
    for (const r of util.rows(app, "SELECT due_at FROM channel_orders WHERE channel = {:c} AND due_at >= {:f} AND due_at < {:t} AND status NOT IN ('rejected', 'cancelled')", { due_at: '' }, { c: chRec.id, f: from, t: to })) {
      const ms = Date.parse(String(r.due_at).replace(' ', 'T'));
      for (const s of out) {
        const a = Date.parse(s.at);
        if (ms >= a && ms < a + step * 60000) counts[s.at] = (counts[s.at] || 0) + 1;
      }
    }
    for (const s of out) s.full = (counts[s.at] || 0) >= cap;
  }
  return out;
}

/** The days a guest may order for, with their slots (today, then the days ahead). */
function daysOf(app, chRec, pub, quoteMin) {
  const util = u();
  const today = L('lib_outlets').localTime(app, chRec.getString('outlet')).day;
  const out = [];
  const n = pub.scheduled === false ? 0 : Math.max(0, Math.min(7, Number(pub.days_ahead) || 0));
  for (let i = 0; i <= n; i++) {
    const d = util.dayAdd(today, i);
    const slots = pub.scheduled === false ? [] : slotsOf(app, chRec, pub, d, quoteMin);
    if (slots.length > 0 || i === 0) out.push({ day: d, slots: slots });
  }
  return out;
}

/* ----------------------------------------------------------- reading */

function readZones(raw, currency) {
  const util = u();
  if (!Array.isArray(raw)) throw util.fail(400, 'zones is a list.', 'invalid_param', { param: 'public' });
  if (raw.length > 30) throw util.fail(400, 'At most 30 delivery zones.', 'invalid_param', { param: 'public' });
  return raw.map((z, i) => {
    const at = 'zones[' + i + ']';
    if (!z || typeof z !== 'object') throw util.fail(400, at + ' must be an object.', 'invalid_param', { param: 'public' });
    util.keysOnly(z, ['id', 'name', 'kind', 'postcodes', 'radius_km', 'fee_minor', 'min_minor'], at);
    const kind = z.kind === 'radius' ? 'radius' : 'postcodes';
    const codes = kind === 'postcodes' ? (Array.isArray(z.postcodes) ? z.postcodes : String(z.postcodes || '').split(/[,\s]+/)).map((c) => String(c || '').trim()).filter((c) => c !== '').slice(0, 500) : [];
    if (kind === 'postcodes' && codes.length === 0) throw util.fail(400, at + ': give at least one postcode.', 'invalid_param', { param: 'public' });
    const r = Number(z.radius_km);
    if (kind === 'radius' && (!Number.isFinite(r) || r <= 0 || r > 100)) throw util.fail(400, at + ': radius_km is more than 0 and at most 100.', 'invalid_param', { param: 'public' });
    const fee = Number(z.fee_minor || 0);
    const min = Number(z.min_minor || 0);
    if (!Number.isInteger(fee) || fee < 0 || !Number.isInteger(min) || min < 0) throw util.fail(400, at + ': fee_minor and min_minor are whole minor units (' + currency + ').', 'invalid_param', { param: 'public' });
    return { id: String(z.id || '').slice(0, 20) || 'z' + (i + 1), name: util.clip(util.squash(z.name || ''), 60) || 'Zone ' + (i + 1), kind: kind, postcodes: codes, radius_km: kind === 'radius' ? r : 0, fee_minor: fee, min_minor: min };
  });
}

/* --------------------------------------------------------------- ops */

function own(app, outletId) {
  return u().findOne(app, 'channels', "outlet = {:o} && provider = 'own' && kind = 'online' && archived = false", { o: outletId });
}

/** online.settings: the own ordering page of an outlet. */
function settingsOp(ctx, p) {
  const util = u();
  const o = L('lib_outlets').outletOf(ctx, p);
  const s = settingsOf(ctx.app, o.id);
  const ch = own(ctx.app, o.id);
  const b = L('lib_channels').base(ctx.app);
  const slug = o.getString('public_slug');
  return {
    outlet: { id: o.id, name: o.getString('name'), currency: o.getString('currency'), slug: slug, hours: util.jsonOf(o, 'hours', []) || [] },
    channel: ch !== null ? L('lib_channels').view(ctx.app, ch, {}) : null,
    path: slug !== '' ? '#/p/order/' + slug : '',
    link: slug !== '' && b !== '' ? b + '/#/p/order/' + slug : '',
    base: b,
    public: s.public,
    payment: s.payment,
    tax_classes: util.rows(ctx.app, 'SELECT id, code, name FROM tax_classes ORDER BY code', { id: '', code: '', name: '' }),
  };
}

/** online.save: change the page (any of public, payment). */
function saveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const r = ensure(app, o.id);
  const cur = settingsOf(app, o.id);
  const before = { public: cur.public, payment: cur.payment };
  if (util.has(p, 'public')) {
    const raw = util.obj(p, 'public');
    util.keysOnly(raw, Object.keys(DEFAULTS), 'public');
    const next = Object.assign({}, cur.public);
    for (const k of ['pickup', 'delivery', 'scheduled']) if (raw[k] !== undefined) next[k] = raw[k] === true;
    if (raw.zones !== undefined) next.zones = readZones(raw.zones, o.getString('currency'));
    if (raw.origin !== undefined) {
      if (raw.origin === null) next.origin = null;
      else {
        const lat = Number(raw.origin && raw.origin.lat);
        const lng = Number(raw.origin && raw.origin.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw util.fail(400, 'origin is { lat, lng }.', 'invalid_param', { param: 'public' });
        next.origin = { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
      }
    }
    if (raw.slot_min !== undefined) {
      const n = Number(raw.slot_min);
      if ([5, 10, 15, 20, 30, 60].indexOf(n) < 0) throw util.fail(400, 'slot_min is 5, 10, 15, 20, 30 or 60.', 'invalid_param', { param: 'public' });
      next.slot_min = n;
    }
    if (raw.days_ahead !== undefined) {
      const n = Number(raw.days_ahead);
      if (!Number.isInteger(n) || n < 0 || n > 7) throw util.fail(400, 'days_ahead is 0 to 7.', 'invalid_param', { param: 'public' });
      next.days_ahead = n;
    }
    if (raw.slot_max !== undefined) {
      const n = Number(raw.slot_max);
      if (!Number.isInteger(n) || n < 0 || n > 500) throw util.fail(400, 'slot_max is 0 (no cap) to 500.', 'invalid_param', { param: 'public' });
      next.slot_max = n;
    }
    if (raw.note !== undefined) next.note = util.clip(util.squash(String(raw.note || '')), 300);
    if (raw.fee_tax_class !== undefined) {
      const id = String(raw.fee_tax_class || '');
      if (id !== '' && util.byId(app, 'tax_classes', id) === null) throw util.fail(400, 'fee_tax_class is a tax class id (tax.classes).', 'invalid_param', { param: 'public' });
      next.fee_tax_class = id;
    }
    if (next.delivery && next.zones.length === 0) throw util.fail(400, 'Delivery needs at least one zone.', 'invalid_param', { param: 'public' });
    if (next.zones.some((z) => z.kind === 'radius') && next.origin === null) throw util.fail(400, 'A radius zone needs the outlet location (origin).', 'invalid_param', { param: 'public' });
    r.set('public', next);
  }
  if (util.has(p, 'payment')) {
    const raw = util.obj(p, 'payment');
    util.keysOnly(raw, Object.keys(PAY_DEFAULTS), 'payment');
    const next = Object.assign({}, cur.payment);
    for (const k of Object.keys(PAY_DEFAULTS)) if (raw[k] !== undefined) next[k] = raw[k] === true;
    if (!next.at_pickup && !next.cash_on_delivery) throw util.fail(400, 'Keep at least one way to pay.', 'invalid_param', { param: 'payment' });
    r.set('payment', next);
  }
  app.save(r);
  const after = settingsOf(app, o.id);
  ctx.auditInfo = { collection: 'online_settings', record: r.id, outlet: o.id, summary: 'Changed the online ordering page of ' + o.getString('name'), before: before, after: { public: after.public, payment: after.payment } };
  return settingsOp(ctx, { outlet: o.id });
}

module.exports = { DEFAULTS: DEFAULTS, ensure: ensure, settingsOf: settingsOf, zoneFor: zoneFor, slotsOf: slotsOf, daysOf: daysOf, own: own, settingsOp: settingsOp, saveOp: saveOp, normCode: normCode, km: km };
