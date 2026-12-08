/// <reference path="../pb_data/types.d.ts" />
/**
 * Country data, auto-discovered from pb/pb_hooks/data/countries/<cc>.js
 * (plain data modules): code, name, currency, time zones, date format, week
 * start, weekend days, regions, public holidays (the calendars of outlets),
 * the HR facts the team module reads later (minimum wage, leave types), and
 * the `restaurant` block (BUILD_SPEC 5): tax mode and dated tax rows by class
 * and consumption mode, cash rounding, service charge and tipping norms,
 * tenders (cards, cash, the country's wallets and QR schemes), the allergen
 * list, receipt legends and the tax id label, the fiscal regime, delivery,
 * booking and review channels, languages and right-to-left.
 *
 * A value nobody verified is null and the block says verified: false: the
 * outlet form shows it empty for the owner to fill. Nothing here is a guess.
 *
 * Speed: boot (warm) builds a small index of summaries once and keeps it in
 * the app store (shared by every runtime); get(code) loads only that
 * country's file.
 */

const STORE_COUNTRIES = 'ro_country_index_v1';
const TAX_MODES = ['all', 'dine_in', 'takeaway', 'delivery'];
const TENDER_KINDS = ['cash', 'card', 'wallet', 'qr', 'voucher', 'account', 'other'];
const ALLERGEN_LISTS = ['eu14', 'us9', 'ca', 'au', 'jp', 'kr', 'cn', 'none'];

let cache = null;
let countryIndex = null;

function dir() {
  return $filepath.join(__hooks, 'data', 'countries');
}

function load() {
  const out = {};
  let entries = [];
  try {
    entries = $os.readDir(dir());
  } catch {
    entries = [];
  }
  for (const f of entries) {
    const n = f.name();
    if (!/^[a-z]{2}\.js$/.test(n)) continue;
    const c = require(`${__hooks}/data/countries/${n}`);
    if (!c || String(c.code || '').toUpperCase() !== n.slice(0, 2).toUpperCase()) {
      console.error('[ro] data/countries/' + n + ': code must be ' + n.slice(0, 2).toUpperCase());
      continue;
    }
    out[n.slice(0, 2).toUpperCase()] = c;
  }
  return out;
}

function all() {
  if (cache === null) cache = load();
  return cache;
}

/** Problems with a country module (the shape the kernel reads). */
function problems(c) {
  const out = [];
  for (const k of ['code', 'name', 'currency', 'timezone']) if (typeof c[k] !== 'string' || c[k] === '') out.push(k + ' is required');
  for (const h of c.holidays || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(h.day || ''))) out.push('holiday with a bad day: ' + JSON.stringify(h));
    if (['public', 'company', 'optional', 'observed'].indexOf(h.kind || 'public') < 0) out.push('holiday kind must be public, company, optional or observed: ' + JSON.stringify(h));
  }
  const r = c.restaurant;
  if (!r || typeof r !== 'object') {
    out.push('restaurant block is required');
    return out;
  }
  if (typeof r.verified !== 'boolean') out.push('restaurant.verified is true or false');
  if (r.tax_mode !== 'inclusive' && r.tax_mode !== 'exclusive') out.push('restaurant.tax_mode is inclusive or exclusive');
  for (const t of r.tax || []) {
    if (typeof t.class !== 'string' || t.class === '') out.push('restaurant.tax row without a class: ' + JSON.stringify(t));
    if (t.rate_bp !== null && (typeof t.rate_bp !== 'number' || t.rate_bp < 0 || Math.round(t.rate_bp * 100) !== t.rate_bp * 100)) out.push('restaurant.tax rate_bp is basis points (at most two decimals) or null: ' + JSON.stringify(t));
    if (TAX_MODES.indexOf(t.mode || 'all') < 0) out.push('restaurant.tax mode is one of ' + TAX_MODES.join(', ') + ': ' + JSON.stringify(t));
  }
  for (const t of r.tenders || []) if (!t.code || !t.name || TENDER_KINDS.indexOf(t.kind) < 0) out.push('restaurant.tenders entry needs code, name and a kind (' + TENDER_KINDS.join(', ') + '): ' + JSON.stringify(t));
  if (ALLERGEN_LISTS.indexOf(r.allergen_list) < 0) out.push('restaurant.allergen_list is one of ' + ALLERGEN_LISTS.join(', '));
  if (JSON.stringify(c).match(/[\u2013\u2014]/)) out.push('no en or em dashes');
  return out;
}

function years(c) {
  const ys = {};
  for (const h of c.holidays || []) ys[String(h.day).slice(0, 4)] = true;
  return Object.keys(ys).sort();
}

/** A short view for lists and setup. */
function summary(c) {
  const r = c.restaurant || {};
  return {
    code: c.code,
    name: c.name,
    currency: c.currency,
    timezone: c.timezone,
    timezones: c.timezones || [c.timezone],
    date_format: c.date_format || 'YYYY-MM-DD',
    week_start: typeof c.week_start === 'number' ? c.week_start : 1,
    regions: c.regions || [],
    verified: r.verified === true,
    languages: r.languages || ['en'],
    rtl: r.rtl === true,
    holiday_years: years(c),
  };
}

/** A JSON value kept in the app store (shared by every runtime); each runtime parses it once. */
function stored(key, build) {
  let raw = null;
  try {
    raw = $app.store().get(key);
  } catch {
    raw = null;
  }
  if (typeof raw === 'string' && raw !== '') return JSON.parse(raw);
  const value = build();
  try {
    $app.store().set(key, JSON.stringify(value));
  } catch {
    /* outside PocketBase (Node tools) there is no store */
  }
  return value;
}

function countrySummaries() {
  const a = all();
  const out = {};
  for (const k of Object.keys(a)) out[k] = summary(a[k]);
  return out;
}

function index() {
  if (countryIndex === null) countryIndex = stored(STORE_COUNTRIES, countrySummaries);
  return countryIndex;
}

/** Every discovered country, by name. */
function list() {
  const a = index();
  return Object.keys(a)
    .map((k) => a[k])
    .sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
}

/** One country's summary or null, without loading the file. */
function info(code) {
  return index()[String(code || '').toUpperCase()] || null;
}

/** The full country module (throws 400 for an unknown code). Loads only that country's file. */
function get(code) {
  const k = String(code || '')
    .trim()
    .toUpperCase();
  if (cache !== null && cache[k] !== undefined) return cache[k];
  if (index()[k] === undefined) {
    const u = require(`${__hooks}/lib_util.js`);
    const known = Object.keys(index()).sort();
    throw u.fail(400, 'Unknown country "' + code + '". Countries: ' + (known.length > 0 ? known.join(', ') : 'none installed') + '.', 'unknown_country', { country: k });
  }
  return require(`${__hooks}/data/countries/${k.toLowerCase()}.js`);
}

function has(code) {
  return index()[String(code || '').toUpperCase()] !== undefined;
}

/** Holidays of a country for the given years: national rows plus the region's rows. */
function holidays(code, yearsWanted, region) {
  const c = get(code);
  const ys = (yearsWanted || []).map(String);
  return (c.holidays || []).filter((h) => (ys.length === 0 || ys.indexOf(String(h.day).slice(0, 4)) >= 0) && (!h.region || h.region === '' || h.region === (region || '')));
}

/** The restaurant block of a country, with every key present (a copy). */
function restaurant(code) {
  const c = get(code);
  const r = JSON.parse(JSON.stringify(c.restaurant || {}));
  return {
    verified: r.verified === true,
    sources: r.sources || [],
    tax_mode: r.tax_mode || 'inclusive',
    tax: r.tax || [],
    regional_tax: r.regional_tax || {},
    rounding: r.rounding || { cash_step_minor: null, mode: 'nearest' },
    service_charge: r.service_charge || { common: false, rate_bp: null, label: 'Service charge', taxable: null, note_code: '' },
    tips: r.tips || { common: false, presets_pct: [], basis: 'pre_tax' },
    tenders: r.tenders || [{ code: 'cash', name: 'Cash', kind: 'cash' }, { code: 'card', name: 'Card', kind: 'card' }],
    allergen_list: r.allergen_list || 'eu14',
    receipt: r.receipt || { legends: [], tax_id_label: 'Tax ID' },
    fiscal: r.fiscal || { required: false, kind: 'none', note_code: '' },
    channels: r.channels || [],
    languages: r.languages || ['en'],
    rtl: r.rtl === true,
    notes: r.notes || [],
  };
}

/** Locales from the country's languages: 'en-MY', 'ms-MY', ... (English first when the country uses it). */
function locales(code) {
  const r = restaurant(code);
  const out = r.languages.map((l) => l + '-' + String(code).toUpperCase());
  return out.length > 0 ? out : ['en-' + String(code).toUpperCase()];
}

/** Boot: the country index into the app store. */
function warm(app) {
  const countries = countrySummaries();
  app.store().set(STORE_COUNTRIES, JSON.stringify(countries));
  countryIndex = countries;
  return { countries: Object.keys(countries).length };
}

/* ------------------------------------------------------------------- ops */

/** setup.countries and countries.list: [{ code, name, currency, verified }] by name. */
function listOp() {
  return list().map((c) => ({ code: c.code, name: c.name, currency: c.currency, verified: c.verified }));
}

/** setup.country: the defaults the setup and outlet forms start from. */
function defaultsOf(code) {
  const c = get(code);
  const money = require(`${__hooks}/lib_money.js`);
  const loc = locales(c.code);
  return {
    code: c.code,
    name: c.name,
    currency: c.currency,
    currency_exponent: money.exponent(c.currency),
    timezones: c.timezones || [c.timezone],
    default_timezone: c.timezone,
    regions: c.regions || [],
    locales: loc,
    default_locale: loc.indexOf('en-' + c.code) >= 0 ? 'en-' + c.code : loc[0],
    restaurant: restaurant(c.code),
    holidays_known: (c.holidays || []).length > 0,
  };
}

function defaultsOp(ctx, p) {
  const u = require(`${__hooks}/lib_util.js`);
  return defaultsOf(u.req(p, 'code', 'MY'));
}

/** countries.get: one country in full (the restaurant block, regions, holiday years, sources). */
function getOp(ctx, p) {
  const u = require(`${__hooks}/lib_util.js`);
  const c = get(u.req(p, 'code', 'MY'));
  return Object.assign(defaultsOf(c.code), {
    date_format: c.date_format || 'YYYY-MM-DD',
    week_start: typeof c.week_start === 'number' ? c.week_start : 1,
    weekend: c.weekend || [0, 6],
    holiday_years: years(c),
    min_wage: c.min_wage || null,
    problems: problems(c),
  });
}

/** An allergen list by id (data/allergens.js): [{ code, name, level? }]. */
/**
 * An allergen list by id: [{ code, name }]. With a language other than
 * English (a guest page: the outlet's), each name reads in it
 * (data/i18n/<lang>.js allergen.<code>); English keeps the list's own names.
 */
function allergens(listId, lang) {
  const lists = require(`${__hooks}/data/allergens.js`);
  const list = lists[listId] || [];
  if (!lang || lang === 'en') return list;
  const i = require(`${__hooks}/lib_i18n.js`);
  return list.map((a) => Object.assign({}, a, { name: i.has('allergen.' + a.code) ? i.t(lang, 'allergen.' + a.code) : a.name }));
}

/** allergens.list: the allergen codes of an outlet (its list), or of a list by id. */
function allergensOp(ctx, p) {
  const u = require(`${__hooks}/lib_util.js`);
  let id = u.str(p, 'list', '');
  if (id === '') {
    const o = require(`${__hooks}/lib_outlets.js`).pick(ctx, u.str(p, 'outlet', ''));
    id = o !== null ? o.getString('allergen_list') : 'eu14';
  }
  if (ALLERGEN_LISTS.indexOf(id) < 0) throw u.fail(400, 'list is one of ' + ALLERGEN_LISTS.join(', '), 'invalid_param', { param: 'list' });
  return { list: id, allergens: allergens(id) };
}

module.exports = {
  allergens: allergens,
  allergensOp: allergensOp,
  TAX_MODES: TAX_MODES,
  TENDER_KINDS: TENDER_KINDS,
  ALLERGEN_LISTS: ALLERGEN_LISTS,
  warm: warm,
  all: all,
  list: list,
  info: info,
  get: get,
  has: has,
  holidays: holidays,
  restaurant: restaurant,
  locales: locales,
  problems: problems,
  summary: summary,
  defaultsOf: defaultsOf,
  listOp: listOp,
  defaultsOp: defaultsOp,
  getOp: getOp,
};
