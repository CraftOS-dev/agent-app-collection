/// <reference path="../pb_data/types.d.ts" />
/**
 * Menu core: what is on sale where and when, at which price, routed to which
 * kitchen station (BUILD_SPEC 2.2, phase1-contract.md section 1). Other
 * modules call these, never the collections:
 *
 *   lineSnapshot(app, outletId, itemId, mods, { channel, mode, at })
 *       one order line priced and routed, with its problems
 *   isAvailable(app, outletId, itemId, at) -> { ok, until, reason }
 *   grid(app, outletId, { channel, mode, at }) -> the register's one read
 *   priceLevel(app, outletId, mode, channel, at) -> { level, windows }
 *
 * Rules (plain code, never your AI agent):
 *   - An item is on sale at an outlet when it is live, its category is
 *     active, it is sold there (outlets empty = every outlet) and it has a
 *     price in that outlet's currency (base prices are in the business
 *     currency; another currency needs the outlet's own prices).
 *   - Price level: takeaway, delivery and online orders use those prices
 *     when the item has them, otherwise the default price. A price window
 *     (happy hour) that is open takes its discount off the level price; when
 *     several apply, the lowest price wins.
 *   - Menus: an outlet without active menus sells every category at any
 *     time on every channel. With menus, a category is on a channel when an
 *     active menu of that outlet offers the channel (and lists the category,
 *     or lists none); it is open when such a menu's window covers the time.
 *     Closed is information (open: false), never a problem: the register
 *     may still ring it up.
 *   - Routing: the item's station at that outlet, else its category's, else
 *     the outlet's first prep station. Course: the item's, else the
 *     category's.
 *   - 86: an item or option 86'd at the outlet is unavailable until its time
 *     (cron) or until a person puts it back.
 *
 * Days of the week are 1 Monday to 7 Sunday; times 'HH:MM' local to the outlet.
 */

const CHANNELS = ['dine_in', 'takeaway', 'delivery', 'online', 'qr'];
const LEVELS = ['default', 'takeaway', 'delivery', 'online'];
const MODES = ['dine_in', 'takeaway', 'delivery', 'counter', 'tab', 'online', 'qr'];
const STATION_KINDS = ['prep', 'bar', 'expo'];
const DIETS = [
  { code: 'vegetarian', name: 'Vegetarian' },
  { code: 'vegan', name: 'Vegan' },
  { code: 'gluten_free', name: 'Gluten free' },
  { code: 'dairy_free', name: 'Dairy free' },
  { code: 'nut_free', name: 'Nut free' },
  { code: 'halal', name: 'Halal' },
  { code: 'kosher', name: 'Kosher' },
  { code: 'spicy', name: 'Spicy' },
];
// Lucide icon names a category may wear (the screens draw them; keep in step with components/menu/icons.tsx).
const ICONS = [
  'utensils', 'utensils-crossed', 'chef-hat', 'cooking-pot', 'soup', 'salad', 'sandwich', 'pizza', 'beef', 'drumstick', 'ham', 'fish', 'egg', 'egg-fried', 'banana',
  'wheat', 'croissant', 'cake-slice', 'cake', 'cookie', 'donut', 'dessert', 'ice-cream-cone', 'ice-cream-bowl', 'candy', 'popcorn', 'apple', 'cherry', 'citrus',
  'grape', 'carrot', 'leaf', 'vegan', 'flame', 'coffee', 'cup-soda', 'glass-water', 'milk', 'beer', 'wine', 'martini', 'star', 'baby', 'package',
];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/* ------------------------------------------------------------- basics */

function parse(text, dflt) {
  if (text === undefined || text === null || text === '' || text === 'null') return dflt;
  if (typeof text !== 'string') return text;
  // Most menu JSON is empty: skip the parser for it (the grid reads thousands of these).
  if (text === '[]') return [];
  if (text === '{}') return {};
  try {
    const v = JSON.parse(text);
    return v === null ? dflt : v;
  } catch {
    return dflt;
  }
}

function arr(v) {
  return Array.isArray(v) ? v : [];
}

/** JSON with object keys sorted (stored JSON comes back with sorted keys), for comparing values. */
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v !== null && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}

/** The business currency (base item prices are in it). */
function currency(app) {
  const s = u().one(app, 'SELECT reporting_currency AS c FROM settings LIMIT 1', { c: '' });
  if (s !== null && s.c !== '') return s.c;
  const o = u().one(app, "SELECT currency AS c FROM outlets WHERE currency != '' ORDER BY sort, created LIMIT 1", { c: '' });
  return o !== null ? o.c : 'USD';
}

function outletInfo(app, outletId) {
  const r = u().one(app, 'SELECT id, name, currency, locale, timezone, allergen_list FROM outlets WHERE id = {:id}', { id: '', name: '', currency: '', locale: '', timezone: '', allergen_list: '' }, { id: outletId });
  if (r === null) throw u().fail(404, 'No outlet ' + outletId + '. Run outlets.list.', 'not_found');
  return r;
}

/** The ISO instant an `at` param names, or now. */
function atOf(at) {
  if (at === undefined || at === null || at === '') return new Date().toISOString();
  const ms = Date.parse(String(at).replace(' ', 'T'));
  if (Number.isNaN(ms)) throw u().fail(400, 'at must be a timestamp, e.g. 2026-11-19T12:30:00Z', 'invalid_param', { param: 'at' });
  return new Date(ms).toISOString();
}

/** Local time at the outlet: { day, time, weekday (1 Monday .. 7 Sunday) }. */
function localAt(app, outletId, at) {
  const lt = L('lib_outlets').localTime(app, outletId, at);
  return { day: lt.day, time: lt.time, weekday: lt.weekday === 0 ? 7 : lt.weekday, zone: lt.zone, cutoff: lt.cutoff, trading_day: lt.trading_day };
}

/** Is a window { days, from, to } open at local time lt? Empty days = every day; no times = all day; from after to crosses midnight. */
function windowOpen(w, lt) {
  const days = arr(w.days).map(Number);
  const any = days.length === 0;
  const from = String(w.from || '');
  const to = String(w.to || '');
  if (from === '' && to === '') return any || days.indexOf(lt.weekday) >= 0;
  const f = from === '' ? '00:00' : from;
  const t = to === '' ? '24:00' : to;
  if (f < t) return (any || days.indexOf(lt.weekday) >= 0) && lt.time >= f && lt.time < t;
  if (lt.time >= f) return any || days.indexOf(lt.weekday) >= 0;
  if (lt.time < t) return any || days.indexOf(lt.weekday === 1 ? 7 : lt.weekday - 1) >= 0;
  return false;
}

/** The menu channel of an order: one of CHANNELS (a delivery platform code counts as delivery). */
function channelOf(mode, channel) {
  const c = String(channel || '');
  if (CHANNELS.indexOf(c) >= 0) return c;
  if (c !== '') return 'delivery';
  const m = String(mode || '');
  if (m === 'takeaway' || m === 'delivery' || m === 'online' || m === 'qr') return m;
  return 'dine_in';
}

/** The price level of an order. */
function levelOf(mode, channel) {
  const c = channelOf(mode, channel);
  if (c === 'takeaway' || c === 'delivery' || c === 'online') return c;
  return 'default';
}

/* ------------------------------------------------------------ loaders */

function stationsAll(app) {
  const out = {};
  for (const r of u().rows(app, 'SELECT id, outlet, name, kind, sort, print, active FROM stations ORDER BY sort, name', { id: '', outlet: '', name: '', kind: '', sort: 0, print: false, active: false })) out[r.id] = r;
  return out;
}

function stationList(app, outletId) {
  return u()
    .rows(app, 'SELECT id, outlet, name, kind, sort, print, active FROM stations WHERE outlet = {:o} ORDER BY sort, name', { id: '', outlet: '', name: '', kind: '', sort: 0, print: false, active: false }, { o: outletId })
    .map((r) => ({ id: r.id, outlet: r.outlet, name: r.name, kind: r.kind, sort: r.sort, print: r.print, active: r.active }));
}

const CAT_SHAPE = { id: '', name: '', sort: 0, icon: '', station: '', routes: '', course: '', active: false };
function categoryRow(r) {
  return { id: r.id, name: r.name, sort: r.sort, icon: r.icon, station: r.station, routes: parse(r.routes, {}), course: r.course, active: r.active };
}
function categoriesAll(app) {
  return u().rows(app, 'SELECT id, name, sort, icon, station, routes, course, active FROM menu_categories ORDER BY sort, name', CAT_SHAPE).map(categoryRow);
}

const ITEM_COLS = 'id, category, name, kitchen_name, description, photo, prices, tax_class, station, routes, course, prep_min, allergens, diets, plu, barcode, channels, modifier_groups, status, sort, outlets, favourite, agent_made, [[import]] AS imp, published_at, created, updated';
const ITEM_SHAPE = { id: '', category: '', name: '', kitchen_name: '', description: '', photo: '', prices: '', tax_class: '', station: '', routes: '', course: '', prep_min: 0, allergens: '', diets: '', plu: '', barcode: '', channels: '', modifier_groups: '', status: '', sort: 0, outlets: '', favourite: false, agent_made: false, imp: '', published_at: '', created: '', updated: '' };
function itemRow(r) {
  return {
    id: r.id,
    category: r.category,
    name: r.name,
    kitchen_name: r.kitchen_name,
    description: r.description,
    photo: r.photo,
    prices: parse(r.prices, {}),
    tax_class: r.tax_class,
    station: r.station,
    routes: parse(r.routes, {}),
    course: r.course,
    prep_min: r.prep_min,
    allergens: arr(parse(r.allergens, [])),
    diets: arr(parse(r.diets, [])),
    plu: r.plu,
    barcode: r.barcode,
    channels: arr(parse(r.channels, [])),
    groups: arr(parse(r.modifier_groups, [])),
    status: r.status,
    sort: r.sort,
    outlets: arr(parse(r.outlets, [])),
    favourite: r.favourite,
    agent_made: r.agent_made,
    import: r.imp,
    published_at: r.published_at,
    created: r.created,
    updated: r.updated,
  };
}
/** Items matching a SQL condition (code, never user input), in menu order; tail adds LIMIT and OFFSET. */
function itemsWhere(app, where, bind, tail) {
  return u().rows(app, 'SELECT ' + ITEM_COLS + ' FROM menu_items WHERE ' + where + ' ORDER BY sort, name' + (tail || ''), ITEM_SHAPE, bind || {}).map(itemRow);
}
function itemById(app, itemId) {
  const r = itemsWhere(app, 'id = {:id}', { id: String(itemId || '') });
  return r.length > 0 ? r[0] : null;
}

const GROUP_SHAPE = { id: '', name: '', kitchen_name: '', min: 0, max: 0, free: 0, sort: 0 };
const OPTION_SHAPE = { id: '', grp: '', name: '', kitchen_label: '', delta_minor: 0, item: '', allergens: '', sort: 0, dflt: false };
function optionRow(r) {
  return { id: r.id, group: r.grp, name: r.name, kitchen_label: r.kitchen_label, delta_minor: r.delta_minor, item: r.item, allergens: arr(parse(r.allergens, [])), sort: r.sort, default: r.dflt };
}
function groupsAll(app) {
  const groups = u().rows(app, 'SELECT id, name, kitchen_name, min, max, free, sort FROM modifier_groups ORDER BY sort, name', GROUP_SHAPE).map((g) => ({ id: g.id, name: g.name, kitchen_name: g.kitchen_name, min: g.min, max: g.max, free: g.free, sort: g.sort, options: [] }));
  const byId = {};
  for (const g of groups) byId[g.id] = g;
  const options = u().rows(app, 'SELECT id, [[group]] AS grp, name, kitchen_label, delta_minor, item, allergens, sort, [[default]] AS dflt FROM modifier_options ORDER BY sort, name', OPTION_SHAPE).map(optionRow);
  for (const o of options) if (byId[o.group]) byId[o.group].options.push(o.id);
  return { groups: groups, options: options };
}
function groupsByIds(app, ids) {
  const list = arr(ids).filter((x) => typeof x === 'string' && /^[a-z0-9]{15}$/.test(x));
  if (list.length === 0) return { groups: [], options: [] };
  const inList = list.map((x) => "'" + x + "'").join(',');
  const groups = u().rows(app, 'SELECT id, name, kitchen_name, min, max, free, sort FROM modifier_groups WHERE id IN (' + inList + ')', GROUP_SHAPE).map((g) => ({ id: g.id, name: g.name, kitchen_name: g.kitchen_name, min: g.min, max: g.max, free: g.free, sort: g.sort, options: [] }));
  const options = u().rows(app, 'SELECT id, [[group]] AS grp, name, kitchen_label, delta_minor, item, allergens, sort, [[default]] AS dflt FROM modifier_options WHERE [[group]] IN (' + inList + ') ORDER BY sort, name', OPTION_SHAPE).map(optionRow);
  const byId = {};
  for (const g of groups) byId[g.id] = g;
  for (const o of options) if (byId[o.group]) byId[o.group].options.push(o.id);
  // Keep the item's order of groups.
  const ordered = [];
  for (const gid of list) if (byId[gid]) ordered.push(byId[gid]);
  return { groups: ordered, options: options };
}

const MENU_SHAPE = { id: '', outlet: '', name: '', channels: '', windows: '', categories: '', sort: 0, active: false };
function menusOf(app, outletId) {
  return u()
    .rows(app, 'SELECT id, outlet, name, channels, windows, categories, sort, active FROM menus WHERE outlet = {:o} ORDER BY sort, name', MENU_SHAPE, { o: outletId })
    .map((r) => ({ id: r.id, outlet: r.outlet, name: r.name, channels: arr(parse(r.channels, [])), windows: arr(parse(r.windows, [])), categories: arr(parse(r.categories, [])), sort: r.sort, active: r.active }));
}

const WIN_SHAPE = { id: '', outlet: '', name: '', days: '', wfrom: '', wto: '', kind: '', value: 0, scope: '', levels: '', active: false };
function windowRow(r) {
  const sc = parse(r.scope, {}) || {};
  return { id: r.id, outlet: r.outlet, name: r.name, days: arr(parse(r.days, [])), from: r.wfrom, to: r.wto, kind: r.kind, value: r.value, scope: { categories: arr(sc.categories), items: arr(sc.items) }, levels: arr(parse(r.levels, [])), active: r.active };
}
function windowsOf(app, outletId, activeOnly) {
  return u()
    .rows(app, 'SELECT id, outlet, name, days, [[from]] AS wfrom, [[to]] AS wto, kind, value, scope, levels, active FROM price_windows WHERE outlet = {:o}' + (activeOnly ? ' AND active = TRUE' : '') + ' ORDER BY name', WIN_SHAPE, { o: outletId })
    .map(windowRow);
}

/** PocketBase's text form of an instant, for comparing with date fields in SQL. */
function pbDate(iso) {
  return new Date(Date.parse(iso)).toISOString().replace('T', ' ');
}

const SIX_SHAPE = { id: '', outlet: '', item: '', option: '', until: '', back_kind: '', reason: '', by_kind: '', by_name: '', created: '' };
/** The 86s in force at an outlet at an instant (a time that passed counts as back even before the cron ran). */
function eightySixOf(app, outletId, atIso) {
  const now = pbDate(atIso || new Date().toISOString());
  return u()
    .rows(app, "SELECT id, outlet, item, [[option]] AS option, until, back_kind, reason, by_kind, by_name, created FROM eighty_six WHERE outlet = {:o} AND (ended_at = '' OR ended_at IS NULL) AND (until = '' OR until IS NULL OR until > {:now}) ORDER BY created", SIX_SHAPE, { o: outletId, now: now })
    .map((r) => ({ id: r.id, outlet: r.outlet, item: r.item, option: r.option, until: r.until, back_kind: r.back_kind, reason: r.reason, by_kind: r.by_kind, by_name: r.by_name, since: r.created }));
}

function outletPrices(app, outletId) {
  const out = {};
  for (const r of u().rows(app, 'SELECT item, prices FROM item_outlets WHERE outlet = {:o}', { item: '', prices: '' }, { o: outletId })) out[r.item] = parse(r.prices, {}) || {};
  return out;
}

function taxCodes(app) {
  const out = {};
  for (const r of u().rows(app, 'SELECT id, code FROM tax_classes', { id: '', code: '' })) out[r.id] = r.code;
  return out;
}

/* ---------------------------------------------------------- resolution */

/** The station of a record (item or category) at an outlet: its route there, else its station when that is at the outlet. */
function routeOf(rec, outletId, stations) {
  const r = (rec.routes || {})[outletId];
  if (typeof r === 'string' && stations[r] && stations[r].outlet === outletId && stations[r].active) return r;
  const s = rec.station;
  if (s && stations[s] && stations[s].outlet === outletId && stations[s].active) return s;
  return '';
}

/** The outlet's default station: its first active prep station, else its first active station. */
function defaultStation(outletId, stations) {
  let first = '';
  let firstAny = '';
  const list = Object.keys(stations)
    .map((k) => stations[k])
    .filter((s) => s.outlet === outletId && s.active)
    .sort((a, b) => a.sort - b.sort || (a.name < b.name ? -1 : 1));
  for (const s of list) {
    if (firstAny === '') firstAny = s.id;
    if (first === '' && s.kind === 'prep') first = s.id;
  }
  return first !== '' ? first : firstAny;
}

/** dflt: the outlet's default station when the caller already has it (the grid, per item). */
function stationFor(item, cat, outletId, stations, dflt) {
  return routeOf(item, outletId, stations) || (cat ? routeOf(cat, outletId, stations) : '') || (dflt !== undefined ? dflt : defaultStation(outletId, stations));
}

function soldAt(item, outletId) {
  return item.outlets.length === 0 || item.outlets.indexOf(outletId) >= 0;
}

/** The item's prices at an outlet (minor units by level), or null when it has none in the outlet's currency. */
function pricesAt(item, override, sameCurrency) {
  const out = {};
  if (sameCurrency) for (const k of LEVELS) if (typeof item.prices[k] === 'number') out[k] = item.prices[k];
  for (const k of LEVELS) if (override && typeof override[k] === 'number') out[k] = override[k];
  return typeof out.default === 'number' ? out : null;
}

function levelPrice(prices, level) {
  if (prices === null) return null;
  return typeof prices[level] === 'number' ? prices[level] : prices.default;
}

function windowApplies(w, item, level) {
  const lv = w.levels.length === 0 || w.levels.indexOf(level) >= 0;
  if (!lv) return false;
  const sc = w.scope;
  if (sc.categories.length === 0 && sc.items.length === 0) return true;
  return sc.items.indexOf(item.id) >= 0 || sc.categories.indexOf(item.category) >= 0;
}

function discounted(base, w) {
  if (w.kind === 'pct') return Math.max(0, base - Math.round((base * w.value) / 10000));
  return Math.max(0, base - w.value);
}

/** The level price after the best open price window: { price, base, window }. */
function priceWith(item, prices, level, openWindows) {
  const base = levelPrice(prices, level);
  if (base === null || base === undefined) return { price: null, base: null, window: '' };
  let best = base;
  let win = '';
  for (const w of openWindows) {
    if (!windowApplies(w, item, level)) continue;
    const p = discounted(base, w);
    if (p < best) {
      best = p;
      win = w.id;
    }
  }
  return { price: best, base: base, window: win };
}

/** Is a menu open at local time lt (no windows = always)? */
function menuOpen(m, lt) {
  return m.windows.length === 0 || m.windows.some((w) => windowOpen(w, lt));
}

/** Channel and opening of each category at an outlet: { menus (active, at the outlet), byCat: { id: { on, open, menus } } }. */
function menuState(menus, categories, channel, lt) {
  const active = menus.filter((m) => m.active);
  const byCat = {};
  for (const c of categories) {
    if (active.length === 0) {
      byCat[c.id] = { on: true, open: true, menus: [] };
      continue;
    }
    let on = false;
    let open = false;
    const ids = [];
    for (const m of active) {
      if (m.categories.length > 0 && m.categories.indexOf(c.id) < 0) continue;
      if (m.channels.length > 0 && m.channels.indexOf(channel) < 0) continue;
      on = true;
      ids.push(m.id);
      if (menuOpen(m, lt)) open = true;
    }
    byCat[c.id] = { on: on, open: open, menus: ids };
  }
  return { menus: active, byCat: byCat };
}

/* ----------------------------------------------------------- contracts */

/** The price level of an order and the price windows open at that time. */
function priceLevel(app, outletId, mode, channel, at) {
  const iso = atOf(at);
  const lt = localAt(app, outletId, iso);
  const level = levelOf(mode, channel);
  const open = windowsOf(app, outletId, true).filter((w) => windowOpen(w, lt) && (w.levels.length === 0 || w.levels.indexOf(level) >= 0));
  return { level: level, windows: open.map((w) => ({ id: w.id, name: w.name, kind: w.kind, value: w.value, scope: w.scope, levels: w.levels })) };
}

/** Can the item be sold at the outlet now (or at `at`)? { ok, until, reason }. */
function isAvailable(app, outletId, itemId, at) {
  const iso = atOf(at);
  const item = itemById(app, itemId);
  if (item === null) return { ok: false, until: '', reason: 'unknown' };
  if (item.status !== 'live') return { ok: false, until: '', reason: item.status };
  if (!soldAt(item, outletId)) return { ok: false, until: '', reason: 'not_sold_here' };
  const cat = u().one(app, 'SELECT active FROM menu_categories WHERE id = {:id}', { active: false }, { id: item.category });
  if (cat === null || !cat.active) return { ok: false, until: '', reason: 'category_off' };
  const o = outletInfo(app, outletId);
  const ov = outletPrices(app, outletId)[item.id] || null;
  if (pricesAt(item, ov, o.currency === currency(app)) === null) return { ok: false, until: '', reason: 'no_price' };
  const six = eightySixOf(app, outletId, iso).filter((r) => r.item === item.id)[0];
  if (six !== undefined) return { ok: false, until: six.until, reason: 'eighty_six' };
  return { ok: true, until: '', reason: '' };
}

function problem(code, message, group) {
  const p = { code: code, message: message };
  if (group) p.group = group;
  return p;
}

/**
 * One order line, priced and routed. mods = [{ group?, option, qty? }].
 * Never throws for a sales problem (86, required choice missing, too many,
 * not on the channel, not on sale): those come back in `problems` and the
 * caller refuses to send. An unknown item, option or an option of a group
 * the item does not offer is a 400/404.
 */
function lineSnapshot(app, outletId, itemId, mods, opts) {
  const util = u();
  const o = opts || {};
  const iso = atOf(o.at);
  const item = itemById(app, itemId);
  if (item === null) throw util.fail(404, 'No menu item ' + itemId + '. Run items.list.', 'not_found', { item: itemId });
  const outlet = outletInfo(app, outletId);
  const lt = localAt(app, outletId, iso);
  const channel = channelOf(o.mode, o.channel);
  const level = levelOf(o.mode, o.channel);
  const stations = stationsAll(app);
  const catRows = u().rows(app, 'SELECT id, name, sort, icon, station, routes, course, active FROM menu_categories WHERE id = {:id}', CAT_SHAPE, { id: item.category }).map(categoryRow);
  const cat = catRows.length > 0 ? catRows[0] : null;
  const problems = [];

  // Sale state.
  if (item.status !== 'live') problems.push(problem('unavailable', item.status === 'draft' ? item.name + ' is a draft and not on sale yet.' : item.name + ' is archived.'));
  else if (cat === null || !cat.active) problems.push(problem('unavailable', item.name + ' is in a category that is switched off.'));
  else if (!soldAt(item, outletId)) problems.push(problem('unavailable', item.name + ' is not sold at ' + outlet.name + '.'));
  const ovRow = u().one(app, 'SELECT prices FROM item_outlets WHERE item = {:i} AND outlet = {:o}', { prices: '' }, { i: item.id, o: outletId });
  const prices = pricesAt(item, ovRow !== null ? parse(ovRow.prices, {}) : null, outlet.currency === currency(app));
  if (prices === null) problems.push(problem('unavailable', item.name + ' has no price in ' + outlet.currency + ' at ' + outlet.name + '.'));
  if (item.channels.length > 0 && item.channels.indexOf(channel) < 0) problems.push(problem('not_on_channel', item.name + ' is not sold for ' + channel.replace('_', ' ') + '.'));
  const ms = cat !== null ? menuState(menusOf(app, outletId), [cat], channel, lt) : { byCat: {} };
  const mstate = cat !== null ? ms.byCat[cat.id] : { on: false, open: false };
  if (cat !== null && !mstate.on && !problems.some((p) => p.code === 'not_on_channel')) problems.push(problem('not_on_channel', item.name + ' is on no menu for ' + channel.replace('_', ' ') + ' at ' + outlet.name + '.'));
  const six = eightySixOf(app, outletId, iso);
  const sixItem = six.filter((r) => r.item === item.id)[0];
  if (sixItem !== undefined) problems.push(problem('unavailable', item.name + ' is sold out' + (sixItem.until ? ' until ' + sixItem.until : '') + '.'));

  // Price.
  const open = windowsOf(app, outletId, true).filter((w) => windowOpen(w, lt));
  const pw = prices !== null ? priceWith(item, prices, level, open) : { price: 0, base: 0, window: '' };

  // Modifiers.
  const g = groupsByIds(app, item.groups);
  const groupById = {};
  for (const x of g.groups) groupById[x.id] = x;
  const optById = {};
  for (const x of g.options) optById[x.id] = x;
  const chosen = Array.isArray(mods) ? mods : [];
  const perGroup = {};
  const lines = [];
  chosen.forEach((m, i) => {
    if (!m || typeof m !== 'object') throw util.fail(400, 'mods item ' + (i + 1) + ' must be { group, option, qty }.', 'invalid_param', { param: 'mods' });
    const opt = optById[String(m.option || '')];
    if (opt === undefined) {
      const known = util.byId(app, 'modifier_options', String(m.option || ''));
      throw util.fail(400, 'mods item ' + (i + 1) + ': ' + (known === null ? 'no option ' + m.option : 'the option ' + known.getString('name') + ' is not offered with ' + item.name) + '.', 'invalid_param', { param: 'mods' });
    }
    if (m.group && String(m.group) !== opt.group) throw util.fail(400, 'mods item ' + (i + 1) + ': the option ' + opt.name + ' belongs to another group.', 'invalid_param', { param: 'mods' });
    const qty = m.qty === undefined || m.qty === null || m.qty === '' ? 1 : Number(m.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) throw util.fail(400, 'mods item ' + (i + 1) + ': qty is a whole number from 1 to 99.', 'invalid_param', { param: 'mods' });
    perGroup[opt.group] = (perGroup[opt.group] || 0) + qty;
    lines.push({ opt: opt, qty: qty });
  });
  for (const grp of g.groups) {
    const n = perGroup[grp.id] || 0;
    if (grp.min > 0 && n < grp.min) problems.push(problem('required_missing', 'Choose ' + (grp.min === 1 ? 'one' : grp.min) + ' from ' + grp.name + '.', grp.id));
    if (grp.max > 0 && n > grp.max) problems.push(problem('too_many', grp.name + ' takes at most ' + grp.max + '.', grp.id));
  }
  const freeLeft = {};
  for (const grp of g.groups) freeLeft[grp.id] = grp.free;
  const partIds = [];
  const outMods = lines.map((l) => {
    let charged = 0;
    for (let k = 0; k < l.qty; k++) {
      if (freeLeft[l.opt.group] > 0) freeLeft[l.opt.group]--;
      else charged++;
    }
    if (l.opt.item !== '') partIds.push(l.opt.item);
    const sixOpt = six.filter((r) => r.option === l.opt.id)[0];
    if (sixOpt !== undefined) problems.push(problem('unavailable', l.opt.name + ' is sold out' + (sixOpt.until ? ' until ' + sixOpt.until : '') + '.', l.opt.group));
    return { group: l.opt.group, option: l.opt.id, name: l.opt.name, kitchen_label: l.opt.kitchen_label || l.opt.name, delta_minor: l.opt.delta_minor * charged, unit_delta_minor: l.opt.delta_minor, qty: l.qty, free: l.qty - charged, item: l.opt.item };
  });

  // Set-meal parts: their own kitchen lines.
  const allergens = item.allergens.slice();
  for (const l of lines) for (const a of l.opt.allergens) if (allergens.indexOf(a) < 0) allergens.push(a);
  const parts = [];
  if (partIds.length > 0) {
    const partCats = {};
    for (const c of categoriesAll(app)) partCats[c.id] = c;
    for (const l of lines) {
      if (l.opt.item === '') continue;
      const p = itemById(app, l.opt.item);
      if (p === null) continue;
      const pc = partCats[p.category] || null;
      for (const a of p.allergens) if (allergens.indexOf(a) < 0) allergens.push(a);
      if (six.some((r) => r.item === p.id)) problems.push(problem('unavailable', p.name + ' is sold out.', l.opt.group));
      parts.push({ item: p.id, name: p.name, kitchen_name: p.kitchen_name || p.name, station: stationFor(p, pc, outletId, stations), course: p.course || (pc ? pc.course : '') || item.course || (cat ? cat.course : ''), prep_min: p.prep_min, qty: l.qty, option: l.opt.id });
    }
  }

  const deltas = outMods.reduce((s, x) => s + x.delta_minor, 0);
  const tc = item.tax_class !== '' ? util.one(app, 'SELECT code FROM tax_classes WHERE id = {:id}', { code: '' }, { id: item.tax_class }) : null;
  return {
    item: item.id,
    name: item.name,
    kitchen_name: item.kitchen_name || item.name,
    station: stationFor(item, cat, outletId, stations),
    course: item.course || (cat ? cat.course : ''),
    prep_min: item.prep_min,
    tax_class: item.tax_class,
    tax_class_code: tc !== null ? tc.code : '',
    unit_minor: (pw.price || 0) + deltas,
    base_minor: pw.base || 0,
    window: pw.window,
    mods: outMods,
    parts: parts,
    allergens: allergens,
    price_level: level,
    channel: channel,
    open: mstate ? mstate.open : false,
    problems: problems,
  };
}

/**
 * The register's one read: what is on sale at the outlet for an order of
 * this mode or channel at this time, priced, routed, with modifiers and the
 * 86 list. Categories without anything on sale are left out.
 */
function grid(app, outletId, opts) {
  const o = opts || {};
  const iso = atOf(o.at);
  const lt = localAt(app, outletId, iso);
  const outlet = outletInfo(app, outletId);
  const channel = channelOf(o.mode, o.channel);
  const level = levelOf(o.mode, o.channel);
  const sameCur = outlet.currency === currency(app);
  const stations = stationsAll(app);
  const cats = categoriesAll(app).filter((c) => c.active);
  const catById = {};
  for (const c of cats) catById[c.id] = c;
  const menus = menusOf(app, outletId);
  const ms = menuState(menus, cats, channel, lt);
  const overrides = outletPrices(app, outletId);
  const open = windowsOf(app, outletId, true).filter((w) => windowOpen(w, lt));
  const six = eightySixOf(app, outletId, iso);
  const sixItem = {};
  const sixOpt = {};
  for (const r of six) {
    if (r.item !== '') sixItem[r.item] = r;
    if (r.option !== '') sixOpt[r.option] = r;
  }
  const codes = taxCodes(app);
  const all = groupsAll(app);
  const groupById = {};
  for (const g of all.groups) groupById[g.id] = g;

  const items = [];
  const usedGroups = {};
  const usedCats = {};
  const dflt = defaultStation(outletId, stations);
  for (const it of itemsWhere(app, "status = 'live'", {})) {
    const c = catById[it.category];
    if (c === undefined || !ms.byCat[c.id].on || !soldAt(it, outletId)) continue;
    if (it.channels.length > 0 && it.channels.indexOf(channel) < 0) continue;
    const prices = pricesAt(it, overrides[it.id] || null, sameCur);
    if (prices === null) continue;
    const pw = priceWith(it, prices, level, open);
    const groups = it.groups.filter((gid) => groupById[gid] !== undefined);
    for (const gid of groups) usedGroups[gid] = true;
    usedCats[c.id] = true;
    const s = sixItem[it.id];
    items.push({
      id: it.id,
      category: it.category,
      name: it.name,
      kitchen_name: it.kitchen_name || it.name,
      price_minor: pw.price,
      base_minor: pw.base,
      window: pw.window,
      prices: prices,
      tax_class: it.tax_class,
      tax_class_code: codes[it.tax_class] || '',
      station: stationFor(it, c, outletId, stations, dflt),
      course: it.course || c.course,
      prep_min: it.prep_min,
      allergens: it.allergens,
      diets: it.diets,
      plu: it.plu,
      barcode: it.barcode,
      groups: groups,
      required: groups.some((gid) => groupById[gid].min > 0),
      favourite: it.favourite,
      photo: it.photo !== '' ? it.photo : '',
      sort: it.sort,
      eighty_six: s !== undefined ? { until: s.until, reason: s.reason, back_kind: s.back_kind } : null,
    });
  }
  const groups = all.groups.filter((g) => usedGroups[g.id]);
  const optIds = {};
  for (const g of groups) for (const oid of g.options) optIds[oid] = true;
  return {
    outlet: outletId,
    currency: outlet.currency,
    at: iso,
    local: { day: lt.day, time: lt.time, weekday: lt.weekday },
    channel: channel,
    level: level,
    menus: ms.menus.map((m) => ({ id: m.id, name: m.name, open: menuOpen(m, lt) })),
    categories: cats.filter((c) => usedCats[c.id]).map((c) => ({ id: c.id, name: c.name, icon: c.icon, sort: c.sort, course: c.course, station: routeOf(c, outletId, stations) || dflt, menus: ms.byCat[c.id].menus, open: ms.byCat[c.id].open })),
    items: items,
    groups: groups,
    options: all.options.filter((x) => optIds[x.id]).map((x) => Object.assign({}, x, { eighty_six: sixOpt[x.id] ? { until: sixOpt[x.id].until, reason: sixOpt[x.id].reason } : null })),
    eighty_six: six.map((r) => ({ item: r.item, option: r.option, until: r.until, reason: r.reason, back_kind: r.back_kind })),
    windows: open.filter((w) => w.levels.length === 0 || w.levels.indexOf(level) >= 0).map((w) => ({ id: w.id, name: w.name, kind: w.kind, value: w.value })),
  };
}

/** Setup checklist: the menu step is done when the outlet has at least one live item on sale. */
function setupDone(app, outletId) {
  const where = "status = 'live'" + (outletId ? " AND (outlets = '' OR outlets = '[]' OR outlets IS NULL OR EXISTS (SELECT 1 FROM json_each(menu_items.outlets) WHERE value = {:o}))" : '');
  return u().count(app, 'SELECT COUNT(*) AS n FROM menu_items WHERE ' + where, { o: outletId || '' }) > 0;
}

/* --------------------------------------------------------------- ops */

function outletParam(ctx, p) {
  return L('lib_outlets').outletOf(ctx, p);
}

function gridOp(ctx, p) {
  const util = u();
  const o = outletParam(ctx, p);
  const mode = util.oneOf(p, 'mode', MODES, '');
  return grid(ctx.app, o.id, { mode: mode, channel: util.str(p, 'channel', ''), at: util.str(p, 'at', '') });
}

function lineOp(ctx, p) {
  const util = u();
  const o = outletParam(ctx, p);
  const mods = util.list(p, 'mods') || [];
  return lineSnapshot(ctx.app, o.id, util.req(p, 'item'), mods, { mode: util.oneOf(p, 'mode', MODES, ''), channel: util.str(p, 'channel', ''), at: util.str(p, 'at', '') });
}

/** The Menu place's one read: everything the screens show for an outlet. */
function stateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = outletParam(ctx, p);
  const info = outletInfo(app, o.id);
  const cur = currency(app);
  const stations = stationsAll(app);
  const cats = categoriesAll(app);
  const overrides = outletPrices(app, o.id);
  const six = eightySixOf(app, o.id);
  const sixItem = {};
  const sixOpt = {};
  for (const r of six) {
    if (r.item !== '') sixItem[r.item] = r;
    if (r.option !== '') sixOpt[r.option] = r;
  }
  const catById = {};
  for (const c of cats) catById[c.id] = c;
  const counts = {};
  for (const c of cats) counts[c.id] = { live: 0, draft: 0, archived: 0 };
  const dfltHere = defaultStation(o.id, stations);
  const items = itemsWhere(app, '1=1', {}).map((it) => {
    if (counts[it.category]) counts[it.category][it.status]++;
    const prices = pricesAt(it, overrides[it.id] || null, info.currency === cur);
    const s = sixItem[it.id];
    return {
      id: it.id,
      category: it.category,
      name: it.name,
      kitchen_name: it.kitchen_name,
      status: it.status,
      price_minor: prices !== null ? prices.default : null,
      prices: it.prices,
      outlet_prices: overrides[it.id] || null,
      groups: it.groups,
      allergens: it.allergens,
      diets: it.diets,
      plu: it.plu,
      station: stationFor(it, catById[it.category] || null, o.id, stations, dfltHere),
      favourite: it.favourite,
      agent_made: it.agent_made,
      import: it.import,
      photo: it.photo,
      sort: it.sort,
      sold_here: soldAt(it, o.id),
      eighty_six: s !== undefined ? { id: s.id, until: s.until, back_kind: s.back_kind, reason: s.reason } : null,
    };
  });
  const all = groupsAll(app);
  const usedBy = {};
  const liveUse = {};
  for (const it of items) for (const gid of it.groups) {
    usedBy[gid] = (usedBy[gid] || 0) + 1;
    if (it.status === 'live') liveUse[gid] = true;
  }
  const outlets = u().rows(app, 'SELECT id, name, currency FROM outlets WHERE active = TRUE ORDER BY sort, created', { id: '', name: '', currency: '' });
  const imports = u().rows(app, "SELECT id, status, filename, kind, created FROM menu_imports WHERE status IN ('waiting', 'working') OR created > {:since} ORDER BY created DESC LIMIT 20", { id: '', status: '', filename: '', kind: '', created: '' }, { since: pbDate(new Date(Date.now() - 14 * 86400000).toISOString()) });
  return {
    outlet: { id: info.id, name: info.name, currency: info.currency, locale: info.locale, allergen_list: info.allergen_list },
    currency: cur,
    outlets: outlets.map((x) => ({ id: x.id, name: x.name, currency: x.currency })),
    categories: cats.map((c) => Object.assign({}, c, { station_here: routeOf(c, o.id, stations), counts: counts[c.id] })),
    items: items,
    groups: all.groups.map((g) => Object.assign({}, g, { used_by: usedBy[g.id] || 0, live: liveUse[g.id] === true })),
    options: all.options.map((x) => Object.assign({}, x, { eighty_six: sixOpt[x.id] ? { id: sixOpt[x.id].id, until: sixOpt[x.id].until } : null })),
    stations: stationList(app, o.id),
    default_station: defaultStation(o.id, stations),
    courses: coursesList(app),
    menus: menusOf(app, o.id),
    windows: windowsOf(app, o.id, false),
    eighty_six: six,
    imports: imports.map((x) => ({ id: x.id, status: x.status, filename: x.filename, kind: x.kind, created: x.created })),
    allergens: L('lib_countries').allergens(info.allergen_list || 'eu14'),
    diets: DIETS,
    icons: ICONS,
    tax_classes: u().rows(app, 'SELECT id, code, name FROM tax_classes ORDER BY sort, code', { id: '', code: '', name: '' }),
    channels: CHANNELS,
    levels: LEVELS,
    counts: {
      live: items.filter((x) => x.status === 'live').length,
      draft: items.filter((x) => x.status === 'draft').length,
      archived: items.filter((x) => x.status === 'archived').length,
      agent_drafts: items.filter((x) => x.status === 'draft' && x.agent_made).length,
    },
  };
}

function coursesList(app) {
  return u().rows(app, 'SELECT id, code, name, sort FROM courses ORDER BY sort, code', { id: '', code: '', name: '', sort: 0 });
}

module.exports = {
  CHANNELS: CHANNELS,
  LEVELS: LEVELS,
  MODES: MODES,
  STATION_KINDS: STATION_KINDS,
  DIETS: DIETS,
  ICONS: ICONS,
  parse: parse,
  canon: canon,
  currency: currency,
  outletInfo: outletInfo,
  atOf: atOf,
  localAt: localAt,
  windowOpen: windowOpen,
  menuOpen: menuOpen,
  channelOf: channelOf,
  levelOf: levelOf,
  pbDate: pbDate,
  stationsAll: stationsAll,
  stationList: stationList,
  categoriesAll: categoriesAll,
  itemsWhere: itemsWhere,
  itemById: itemById,
  groupsAll: groupsAll,
  groupsByIds: groupsByIds,
  menusOf: menusOf,
  windowsOf: windowsOf,
  eightySixOf: eightySixOf,
  outletPrices: outletPrices,
  coursesList: coursesList,
  routeOf: routeOf,
  defaultStation: defaultStation,
  stationFor: stationFor,
  soldAt: soldAt,
  pricesAt: pricesAt,
  levelPrice: levelPrice,
  priceWith: priceWith,
  priceLevel: priceLevel,
  isAvailable: isAvailable,
  lineSnapshot: lineSnapshot,
  grid: grid,
  setupDone: setupDone,
  gridOp: gridOp,
  lineOp: lineOp,
  stateOp: stateOp,
};
