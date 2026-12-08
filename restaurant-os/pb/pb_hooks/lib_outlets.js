/// <reference path="../pb_data/types.d.ts" />
/**
 * Outlets (BUILD_SPEC 4.1): a business has one or more outlets and
 * everything operational is per outlet. Each outlet has its own country,
 * currency, time zone, locale, tax mode, tenders, rounding, tips, service
 * charge, receipt, kitchen thresholds, trading-day cutoff and opening hours.
 * New outlets start from the country data (lib_countries) and every value
 * stays editable.
 *
 * Contract other modules call:
 *   ref(app, idOrNameOrCode)        the outlet record (404 when unknown)
 *   pick(ctx, ref)                  the outlet a call is about: the param (checked against the
 *                                   caller's outlets), else the device's, else the member's last,
 *                                   else the first they may see; null before setup
 *   outletOf(ctx, p)                pick(ctx, p.outlet) that must exist (409 no_outlet otherwise)
 *   mustSee(ctx, outletId)          403 unless the caller works that outlet
 *   today(app, outletId)            the trading day 'YYYY-MM-DD' (before the cutoff, still yesterday)
 *   localTime(app, outletId, iso?)  { day, time, trading_day, weekday, zone, offset }
 *   whenWords(app, outletId, iso)   an instant for previews: "2026-11-20 04:00 local time
 *                                   (the end of trading day 2026-11-19)"
 *   list(ctx)                       the outlets the caller may see (summaries)
 *   view(app, rec)                  the full outlet with its tax rates in force today
 */

const DEFAULT_CUTOFF = '04:00';
const DEFAULT_KITCHEN = { amber_min: 8, red_min: 15 };
const SC_APPLIES = ['never', 'always', 'party'];
const ROUND_MODES = ['nearest', 'down', 'up'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/* ---------------------------------------------------------------- time */

function cutoffOf(rec) {
  const c = rec ? rec.getString('trading_cutoff') : '';
  return u().isTime(c) ? c : DEFAULT_CUTOFF;
}

/** Local wall time of an outlet at an instant: { day, time, trading_day, weekday, zone, offset }. */
function localTime(app, outletId, iso) {
  const util = u();
  const rec = outletId ? util.byId(app, 'outlets', outletId) : null;
  const zone = rec && util.isZone(rec.getString('timezone')) ? rec.getString('timezone') : util.zoneOf(app, outletId);
  const ms = iso ? Date.parse(String(iso).replace(' ', 'T')) : Date.now();
  const at = util.localAt(zone, Number.isNaN(ms) ? Date.now() : ms);
  const cutoff = cutoffOf(rec);
  return { day: at.day, time: at.time, trading_day: at.time < cutoff ? util.dayAdd(at.day, -1) : at.day, weekday: at.weekday, zone: zone, offset: at.offset, cutoff: cutoff };
}

/**
 * An instant as previews say it (the 86 previews say it the same way): the
 * outlet's wall clock, said to be local time, and the trading day when it is
 * not the calendar day ("2026-11-20 04:00 local time (the end of trading day
 * 2026-11-19)", "2026-11-21 01:30 local time (trading day 2026-11-20)").
 */
function whenWords(app, outletId, iso) {
  const lt = localTime(app, outletId, iso);
  const words = lt.day + ' ' + lt.time + ' local time';
  if (lt.time === lt.cutoff) return words + ' (the end of trading day ' + u().dayAdd(lt.day, -1) + ')';
  return lt.trading_day !== lt.day ? words + ' (trading day ' + lt.trading_day + ')' : words;
}

/** The trading day of an outlet now: before the cutoff (default 04:00) it is still the day before. */
function today(app, outletId) {
  return localTime(app, outletId).trading_day;
}

/* ----------------------------------------------------------- references */

function ref(app, id) {
  const util = u();
  const r = String(id || '').trim();
  if (r === '') throw util.fail(400, 'Give the outlet id, name or code.', 'missing_param', { param: 'outlet' });
  const rec = util.byId(app, 'outlets', r);
  if (rec !== null) return rec;
  const byCode = util.findOne(app, 'outlets', 'code = {:c}', { c: r.toUpperCase() });
  if (byCode !== null) return byCode;
  return util.byIdOrName(app, 'outlets', r, 'name', 'outlets.list');
}

function mustSee(ctx, outletId) {
  if (!L('lib_auth').inScope(ctx, outletId)) throw u().fail(403, 'You do not work at that outlet.', 'not_permitted', { outlet: outletId });
}

/** The outlet a call is about (see the header); null when there is none yet. */
function pick(ctx, given) {
  const util = u();
  const app = ctx.app;
  if (given) {
    const rec = ref(app, given);
    mustSee(ctx, rec.id);
    return rec;
  }
  if (ctx.device !== null && ctx.outlet) return util.byId(app, 'outlets', ctx.outlet);
  const sc = L('lib_auth').scope(ctx);
  if (ctx.member !== null) {
    const last = ctx.member.getString('last_outlet');
    if (last !== '' && (sc.length === 0 || sc.indexOf(last) >= 0)) {
      const rec = util.byId(app, 'outlets', last);
      if (rec !== null && rec.getBool('active')) return rec;
    }
  }
  for (const rec of util.findMany(app, 'outlets', 'active = true', 'sort,created', 0)) if (sc.length === 0 || sc.indexOf(rec.id) >= 0) return rec;
  return null;
}

function outletOf(ctx, p) {
  const rec = pick(ctx, u().str(p || {}, 'outlet', ''));
  if (rec === null) throw u().fail(409, 'There is no outlet yet. Finish the setup first.', 'no_outlet');
  return rec;
}

/* ---------------------------------------------------------------- views */

function summary(rec) {
  return {
    id: rec.id,
    name: rec.getString('name'),
    code: rec.getString('code'),
    country: rec.getString('country'),
    region: rec.getString('region'),
    city: rec.getString('city'),
    currency: rec.getString('currency'),
    locale: rec.getString('locale'),
    timezone: rec.getString('timezone'),
    tax_mode: rec.getString('tax_mode'),
    language: L('lib_i18n').outletLanguage(rec),
    active: rec.getBool('active'),
  };
}

function view(app, rec) {
  const util = u();
  const j = (f, d) => util.jsonOf(rec, f, d);
  const day = today(app, rec.id);
  return Object.assign(summary(rec), {
    address: rec.getString('address'),
    phone: rec.getString('phone'),
    email: rec.getString('email'),
    tax_id_label: rec.getString('tax_id_label'),
    tax_id: rec.getString('tax_id'),
    service_charge: j('service_charge', {}),
    rounding: j('rounding', {}),
    tenders: j('tenders', []),
    tips: j('tips', {}),
    receipt: j('receipt', {}),
    kitchen: Object.assign({}, DEFAULT_KITCHEN, j('kitchen', {}) || {}),
    fiscal: j('fiscal', {}),
    trading_cutoff: cutoffOf(rec),
    hours: j('hours', []),
    public_slug: rec.getString('public_slug'),
    allergen_list: rec.getString('allergen_list'),
    calendar: rec.getString('calendar'),
    languages: L('lib_countries').restaurant(rec.getString('country')).languages,
    today: day,
    tax_rates: L('lib_tax').inForce(app, rec.id, day),
    created: rec.getString('created'),
  });
}

function list(ctx) {
  const sc = L('lib_auth').scope(ctx);
  return u()
    .findMany(ctx.app, 'outlets', '1=1', 'sort,created', 0)
    .filter((r) => sc.length === 0 || sc.indexOf(r.id) >= 0)
    .map(summary);
}

function get(ctx, p) {
  const rec = outletOf(ctx, p);
  return view(ctx.app, rec);
}

/* ----------------------------------------------------------- validation */

function objOrDefault(p, name, dflt) {
  const v = u().obj(p, name);
  return v === undefined ? dflt : v;
}

function readServiceCharge(raw) {
  const util = u();
  const v = raw || {};
  const rate = v.rate_bp === undefined || v.rate_bp === null ? null : Number(v.rate_bp);
  if (rate !== null && (!Number.isInteger(rate) || rate < 0 || rate > 5000)) throw util.fail(400, 'service_charge.rate_bp is whole basis points from 0 to 5000 (1000 = 10%).', 'invalid_param', { param: 'service_charge' });
  const applies = v.applies === undefined ? 'never' : String(v.applies);
  if (SC_APPLIES.indexOf(applies) < 0) throw util.fail(400, 'service_charge.applies is never, always or party.', 'invalid_param', { param: 'service_charge' });
  if (applies !== 'never' && rate === null) throw util.fail(400, 'Give service_charge.rate_bp to charge a service charge.', 'invalid_param', { param: 'service_charge' });
  const partyMin = v.party_min === undefined || v.party_min === null ? 6 : Number(v.party_min);
  if (!Number.isInteger(partyMin) || partyMin < 1 || partyMin > 100) throw util.fail(400, 'service_charge.party_min is a party size from 1 to 100.', 'invalid_param', { param: 'service_charge' });
  return { rate_bp: rate, applies: applies, party_min: partyMin, taxable: v.taxable === true, label: util.clip(String(v.label || 'Service charge'), 40) };
}

function readRounding(raw) {
  const util = u();
  const v = raw || {};
  const step = v.cash_step_minor === undefined || v.cash_step_minor === null ? 0 : Number(v.cash_step_minor);
  if (!Number.isInteger(step) || step < 0 || step > 100000) throw util.fail(400, 'rounding.cash_step_minor is the smallest coin in minor units (5 = 0.05), 0 for none.', 'invalid_param', { param: 'rounding' });
  const mode = v.mode === undefined ? 'nearest' : String(v.mode);
  if (ROUND_MODES.indexOf(mode) < 0) throw util.fail(400, 'rounding.mode is nearest, down or up.', 'invalid_param', { param: 'rounding' });
  return { cash_step_minor: step, mode: mode };
}

function readTenders(raw) {
  const util = u();
  if (!Array.isArray(raw) || raw.length === 0) throw util.fail(400, 'tenders is a list of {code, name, kind, active}, at least one.', 'invalid_param', { param: 'tenders' });
  if (raw.length > 40) throw util.fail(400, 'At most 40 tenders.', 'invalid_param', { param: 'tenders' });
  // The country kinds, plus platform: a delivery channel's own "Paid by <channel>" tender (lib_channels.platformTender).
  const kinds = L('lib_countries').TENDER_KINDS.concat(['platform']);
  const seen = {};
  const out = raw.map((t, i) => {
    const code = String((t && t.code) || '').trim();
    if (!/^[a-z0-9_]{1,30}$/.test(code)) throw util.fail(400, 'tenders[' + i + '].code is lower case letters, digits and _ (e.g. duitnow_qr).', 'invalid_param', { param: 'tenders' });
    if (seen[code]) throw util.fail(400, 'Two tenders use the code ' + code + '.', 'invalid_param', { param: 'tenders' });
    seen[code] = true;
    const name = util.squash(String((t && t.name) || ''));
    if (name === '' || name.length > 40) throw util.fail(400, 'tenders[' + i + '].name is a short label.', 'invalid_param', { param: 'tenders' });
    if (kinds.indexOf(t.kind) < 0) throw util.fail(400, 'tenders[' + i + '].kind is one of ' + kinds.join(', ') + '.', 'invalid_param', { param: 'tenders' });
    return { code: code, name: name, kind: t.kind, active: t.active !== false };
  });
  if (!out.some((t) => t.active)) throw util.fail(400, 'Keep at least one tender active.', 'invalid_param', { param: 'tenders' });
  return out;
}

function readTips(raw) {
  const util = u();
  const v = raw || {};
  const presets = Array.isArray(v.presets_pct) ? v.presets_pct : [];
  if (presets.length > 5 || presets.some((x) => typeof x !== 'number' || x < 0 || x > 100)) throw util.fail(400, 'tips.presets_pct is up to 5 percentages from 0 to 100.', 'invalid_param', { param: 'tips' });
  const basis = v.basis === undefined ? 'pre_tax' : String(v.basis);
  if (basis !== 'pre_tax' && basis !== 'post_tax') throw util.fail(400, 'tips.basis is pre_tax or post_tax.', 'invalid_param', { param: 'tips' });
  return { enabled: v.enabled === true, presets_pct: presets, basis: basis };
}

function lines(v, name, max) {
  const util = u();
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > max || v.some((x) => typeof x !== 'string' || x.length > 120)) throw util.fail(400, name + ' is a list of up to ' + max + ' lines of 120 characters.', 'invalid_param', { param: 'receipt' });
  return v.map((x) => x.trim());
}

function readReceipt(raw) {
  const v = raw || {};
  return { header: lines(v.header, 'receipt.header', 8), footer: lines(v.footer, 'receipt.footer', 8), legends: lines(v.legends, 'receipt.legends', 8), show_tax_breakdown: v.show_tax_breakdown !== false };
}

function readKitchen(raw) {
  const util = u();
  const v = Object.assign({}, DEFAULT_KITCHEN, raw || {});
  if (!Number.isInteger(v.amber_min) || !Number.isInteger(v.red_min) || v.amber_min < 1 || v.red_min <= v.amber_min || v.red_min > 240) throw util.fail(400, 'kitchen.amber_min and kitchen.red_min are minutes, amber before red.', 'invalid_param', { param: 'kitchen' });
  return { amber_min: v.amber_min, red_min: v.red_min };
}

function readHours(raw) {
  const util = u();
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 28) throw util.fail(400, 'hours is a list of {dow, open, close} (dow 0 = Sunday).', 'invalid_param', { param: 'hours' });
  return raw.map((h, i) => {
    if (!h || !Number.isInteger(h.dow) || h.dow < 0 || h.dow > 6 || !util.isTime(h.open) || !util.isTime(h.close)) throw util.fail(400, 'hours[' + i + '] needs dow 0 to 6 and open, close as HH:MM (close before open runs past midnight).', 'invalid_param', { param: 'hours' });
    return { dow: h.dow, open: h.open, close: h.close };
  });
}

function slugFree(app, slug, exceptId) {
  return u().findOne(app, 'outlets', 'public_slug = {:s} && id != {:x}', { s: slug, x: exceptId || '' }) === null;
}

/** Apply outlet params to a record (create and update share it). */
function apply(ctx, app, rec, p, creating) {
  const util = u();
  const countries = L('lib_countries');
  if (util.has(p, 'name') || creating) {
    const n = util.squash(util.text(p, 'name', 120, ''));
    if (n === '') throw util.fail(400, 'name is required, e.g. --name "Bangsar"', 'missing_param', { param: 'name' });
    if (util.rows(app, 'SELECT id FROM outlets WHERE LOWER(name) = LOWER({:n}) AND id != {:x}', { id: '' }, { n: n, x: rec.id || '' }).length > 0) throw util.fail(409, 'There is already an outlet called ' + n + '.', 'duplicate');
    rec.set('name', n);
  }
  if (util.has(p, 'code')) {
    const c = util.str(p, 'code', '').toUpperCase();
    if (c !== '' && !/^[A-Z0-9][A-Z0-9_-]{0,19}$/.test(c)) throw util.fail(400, 'code is letters, digits, - and _ (e.g. KL1).', 'invalid_param', { param: 'code' });
    if (c !== '' && util.rows(app, 'SELECT id FROM outlets WHERE LOWER(code) = LOWER({:c}) AND id != {:x}', { id: '' }, { c: c, x: rec.id || '' }).length > 0) throw util.fail(409, 'There is already an outlet with the code ' + c + '.', 'duplicate');
    rec.set('code', c);
  }
  const country = countries.get(rec.getString('country'));
  if (util.has(p, 'region')) {
    const r = util.str(p, 'region', '').toUpperCase();
    if (r !== '' && (country.regions || []).length > 0 && !(country.regions || []).some((x) => String(x.code).toUpperCase() === r)) throw util.fail(400, 'region must be one of ' + country.regions.map((x) => x.code + ' (' + x.name + ')').join(', '), 'invalid_param', { param: 'region' });
    rec.set('region', r);
  }
  for (const f of [
    ['city', 120],
    ['address', 600],
    ['phone', 40],
    ['tax_id', 60],
    ['tax_id_label', 60],
  ]) {
    if (util.has(p, f[0])) rec.set(f[0], util.text(p, f[0], f[1], ''));
  }
  if (util.has(p, 'email')) {
    const e = util.str(p, 'email', '').toLowerCase();
    if (e !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw util.fail(400, 'Enter a valid email address.', 'invalid_param', { param: 'email' });
    rec.set('email', e);
  }
  if (util.has(p, 'currency')) {
    const c = util.str(p, 'currency', '').toUpperCase();
    if (!/^[A-Z]{3}$/.test(c)) throw util.fail(400, 'currency is a three-letter code such as MYR.', 'invalid_param', { param: 'currency' });
    if (!creating && c !== rec.getString('currency')) {
      // Modules that hold money of this outlet refuse the change (events_<module>.js: 'outlet.currency' answering { block }).
      for (const r of L('lib_events').emit(ctx, 'outlet.currency', { outlet: rec.id, from: rec.getString('currency'), to: c })) {
        if (r.ok && r.result && r.result.block) throw util.fail(409, String(r.result.block), 'currency_in_use');
      }
    }
    rec.set('currency', c);
  }
  if (util.has(p, 'timezone')) {
    const z = util.str(p, 'timezone', '');
    if (!util.isZone(z)) throw util.fail(400, 'Unknown time zone ' + z + '. Use one of: ' + Object.keys(util.ZONES).join(', '), 'invalid_param', { param: 'timezone' });
    rec.set('timezone', z);
  }
  if (util.has(p, 'locale')) {
    const l = util.str(p, 'locale', '');
    if (!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(l)) throw util.fail(400, 'locale is a language tag such as en-MY.', 'invalid_param', { param: 'locale' });
    rec.set('locale', l);
  }
  if (util.has(p, 'language')) {
    const lang = L('lib_i18n').known(util.str(p, 'language', ''));
    if (lang === '') throw util.fail(400, 'language is one of: ' + L('lib_i18n').languages().join(', ') + '.', 'invalid_param', { param: 'language' });
    rec.set('language', lang);
  }
  if (util.has(p, 'tax_mode')) rec.set('tax_mode', util.oneOf(p, 'tax_mode', ['inclusive', 'exclusive'], 'inclusive'));
  if (util.has(p, 'service_charge')) rec.set('service_charge', readServiceCharge(util.obj(p, 'service_charge')));
  if (util.has(p, 'rounding')) rec.set('rounding', readRounding(util.obj(p, 'rounding')));
  if (util.has(p, 'tenders')) rec.set('tenders', readTenders(util.list(p, 'tenders')));
  if (util.has(p, 'tips')) rec.set('tips', readTips(util.obj(p, 'tips')));
  if (util.has(p, 'receipt')) rec.set('receipt', readReceipt(util.obj(p, 'receipt')));
  if (util.has(p, 'kitchen')) rec.set('kitchen', readKitchen(util.obj(p, 'kitchen')));
  if (util.has(p, 'trading_cutoff')) {
    const c = util.str(p, 'trading_cutoff', '');
    if (!util.isTime(c)) throw util.fail(400, 'trading_cutoff is HH:MM, e.g. 04:00.', 'invalid_param', { param: 'trading_cutoff' });
    rec.set('trading_cutoff', c);
  }
  if (util.has(p, 'hours')) rec.set('hours', readHours(util.list(p, 'hours')));
  if (util.has(p, 'public_slug')) {
    const s = util.slug(util.str(p, 'public_slug', ''));
    if (s !== '' && !slugFree(app, s, rec.id)) throw util.fail(409, 'Another outlet already uses the address ' + s + '.', 'duplicate', { param: 'public_slug' });
    rec.set('public_slug', s);
  }
  if (util.has(p, 'allergen_list')) rec.set('allergen_list', util.oneOf(p, 'allergen_list', countries.ALLERGEN_LISTS, 'eu14'));
  if (util.has(p, 'active')) rec.set('active', util.bool(p, 'active', true));
}

/** The country's default tax rows for a region (regional rows win when the country has them). */
function defaultTaxes(country, region) {
  const r = L('lib_countries').restaurant(country);
  const reg = region && r.regional_tax ? r.regional_tax[String(region).toUpperCase()] : undefined;
  return (Array.isArray(reg) ? reg : r.tax).map((t) => Object.assign({}, t));
}

/**
 * Create an outlet in `app` with the country's defaults under the params
 * (setup and outlets.add). Tax rows come from --taxes or the country data;
 * a row whose rate nobody verified must be given (409 tax_rates_needed).
 */
function create(ctx, app, p) {
  const util = u();
  const countries = L('lib_countries');
  const c = countries.get(util.req(p, 'country', 'MY'));
  const d = countries.defaultsOf(c.code);
  const r = d.restaurant;
  const rec = util.newRecord(app, 'outlets');
  rec.set('country', c.code);
  rec.set('currency', d.currency);
  rec.set('timezone', util.isZone(d.default_timezone) ? d.default_timezone : 'UTC');
  rec.set('locale', d.default_locale);
  rec.set('language', L('lib_i18n').countryLanguage(c.code));
  rec.set('tax_mode', r.tax_mode);
  rec.set('tax_id_label', r.receipt.tax_id_label || 'Tax ID');
  rec.set('service_charge', readServiceCharge({ rate_bp: r.service_charge.rate_bp, applies: 'never', taxable: r.service_charge.taxable === true, label: r.service_charge.label || 'Service charge' }));
  rec.set('rounding', readRounding({ cash_step_minor: r.rounding.cash_step_minor === null ? 0 : r.rounding.cash_step_minor, mode: r.rounding.mode || 'nearest' }));
  rec.set('tenders', readTenders(r.tenders.map((t) => Object.assign({ active: true }, t))));
  rec.set('tips', readTips({ enabled: r.tips.common === true, presets_pct: r.tips.presets_pct || [], basis: r.tips.basis || 'pre_tax' }));
  rec.set('receipt', readReceipt({ header: [], footer: [], legends: r.receipt.legends || [], show_tax_breakdown: true }));
  rec.set('kitchen', DEFAULT_KITCHEN);
  rec.set('fiscal', r.fiscal);
  rec.set('trading_cutoff', DEFAULT_CUTOFF);
  rec.set('hours', []);
  rec.set('allergen_list', r.allergen_list);
  rec.set('active', true);
  rec.set('sort', util.count(app, 'SELECT COUNT(*) AS n FROM outlets') + 1);
  apply(ctx, app, rec, p, true);
  if (rec.getString('public_slug') === '') {
    let s = util.slug(rec.getString('name')) || 'outlet';
    let i = 2;
    while (!slugFree(app, s, '')) s = (util.slug(rec.getString('name')) || 'outlet') + '-' + i++;
    rec.set('public_slug', s);
  }
  rec.set('calendar', L('lib_calendar').calendarFor(app, c.code, rec.getString('region')).id);
  const fiscal = Object.assign({}, r.fiscal);
  const regional = r.fiscal && r.fiscal.regions ? r.fiscal.regions[rec.getString('region')] : undefined;
  if (regional) Object.assign(fiscal, regional);
  delete fiscal.regions;
  rec.set('fiscal', fiscal);
  const taxes = util.has(p, 'taxes') ? util.list(p, 'taxes') : defaultTaxes(c.code, rec.getString('region'));
  const missing = taxes.filter((t) => t && (t.rate_bp === null || t.rate_bp === undefined));
  if (missing.length > 0) {
    throw util.fail(409, 'Fill in the tax rates for ' + c.name + ': ' + missing.map((t) => (t.name || t.class) + (t.mode && t.mode !== 'all' ? ' (' + t.mode + ')' : '')).join(', ') + '. They differ by location, so they are not filled in for you.', 'tax_rates_needed', { rows: missing });
  }
  app.save(rec);
  L('lib_tax').seed(app, rec.id, taxes, util.has(p, 'taxes') ? 'manual' : 'country:' + c.code, today(app, rec.id));
  return rec;
}

function add(ctx, p) {
  const util = u();
  let rec = null;
  ctx.app.runInTransaction((tx) => {
    rec = create(ctx, tx, p);
    L('lib_audit').write(L('lib_auth').withApp(ctx, tx), { op: 'outlets.add', collection: 'outlets', record: rec.id, summary: 'Added the outlet ' + rec.getString('name') + ' (' + rec.getString('country') + ')', after: summary(rec) });
  });
  ctx.audited = true;
  const fresh = ctx.app.findRecordById('outlets', rec.id);
  L('lib_events').emit(ctx, 'outlet.created', { outlet: fresh.id, country: fresh.getString('country'), region: fresh.getString('region') });
  return view(ctx.app, fresh);
}

function update(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = ref(app, util.req(p, 'outlet'));
  mustSee(ctx, rec.id);
  const before = view(app, rec);
  apply(ctx, app, rec, p, false);
  if (util.has(p, 'region')) rec.set('calendar', L('lib_calendar').calendarFor(app, rec.getString('country'), rec.getString('region')).id);
  if (!rec.getBool('active') && util.count(app, "SELECT COUNT(*) AS n FROM outlets WHERE active = TRUE AND id != {:x}", { x: rec.id }) === 0) throw util.fail(409, 'Keep at least one outlet open.', 'last_outlet');
  app.save(rec);
  const after = view(app, rec);
  delete before.tax_rates;
  delete after.tax_rates;
  ctx.auditInfo = { collection: 'outlets', record: rec.id, summary: 'Changed the outlet ' + rec.getString('name'), before: before, after: after };
  return view(app, rec);
}

module.exports = {
  DEFAULT_CUTOFF: DEFAULT_CUTOFF,
  today: today,
  localTime: localTime,
  whenWords: whenWords,
  ref: ref,
  mustSee: mustSee,
  pick: pick,
  outletOf: outletOf,
  summary: summary,
  view: view,
  list: list,
  get: get,
  defaultTaxes: defaultTaxes,
  create: create,
  add: add,
  update: update,
};
