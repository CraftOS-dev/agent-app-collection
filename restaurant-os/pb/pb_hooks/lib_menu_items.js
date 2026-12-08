/// <reference path="../pb_data/types.d.ts" />
/**
 * Menu items: add, change, publish, archive, photos (cat_menu_items.js).
 *
 * Your AI agent's rules (BUILD_SPEC 8): it adds and edits DRAFTS directly
 * (agent_made, tagged as its own and revertible from Activity); a change to
 * a LIVE item (items.change), publishing and unpublishing are proposals with
 * a before and after, kept within the price guard when the owner made menu
 * changes automatic, and undoable; archiving and deleting are for people.
 *
 * Money params are major units of the business currency ("12.50"); an
 * outlet with another currency gets its own prices (outlet_prices). Every
 * write answers a compact result with `undo` (the values it replaced), so
 * Activity and the Inbox can put it back.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function M() {
  return L('lib_menu');
}

const FIELDS = ['name', 'kitchen_name', 'description', 'category', 'prices', 'tax_class', 'station', 'routes', 'course', 'prep_min', 'allergens', 'diets', 'plu', 'barcode', 'channels', 'modifier_groups', 'outlets', 'favourite'];
const PARAMS = ['name', 'kitchen_name', 'description', 'category', 'price', 'prices', 'outlet_prices', 'tax_class', 'station', 'course', 'prep_min', 'allergens', 'diets', 'plu', 'barcode', 'channels', 'modifier_groups', 'outlets', 'favourite'];

/* ---------------------------------------------------------- reading */

function money(v, cur, name) {
  const util = u();
  if (v === undefined || v === null || v === '') return null;
  const minor = L('lib_money').toMinor(typeof v === 'number' ? String(v) : String(v).trim(), cur, false);
  if (minor === null) throw util.fail(400, name + ' must be an amount in ' + cur + ' with "." as the decimal point, e.g. 12.50 (got "' + v + '")', 'invalid_amount', { param: name });
  return minor;
}

/** A prices object of major units -> minor units by level (null removes a level). */
function readPrices(raw, cur, name, base) {
  const util = u();
  const out = Object.assign({}, base || {});
  util.keysOnly(raw, M().LEVELS, name);
  for (const k of Object.keys(raw)) {
    const v = money(raw[k], cur, name + '.' + k);
    if (v === null) delete out[k];
    else out[k] = v;
  }
  return out;
}

function listParam(p, name) {
  const util = u();
  const v = util.list(p, name);
  if (v === undefined) return undefined;
  return v.map((x) => (typeof x === 'string' ? x.trim() : x)).filter((x) => x !== '' && x !== null && x !== undefined);
}

function stationRef(app, ref, outletId) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') return '';
  const byId = util.one(app, 'SELECT id, outlet FROM stations WHERE id = {:id}', { id: '', outlet: '' }, { id: r });
  if (byId !== null) {
    if (byId.outlet !== outletId) throw util.fail(400, 'That station is at another outlet. Give a station of this outlet (stations.list).', 'invalid_param', { param: 'station' });
    return byId.id;
  }
  // By name: an active station first, else a removed one of that name (a CSV round trip names it).
  const rows = util.rows(app, 'SELECT id FROM stations WHERE outlet = {:o} AND LOWER(name) = LOWER({:n}) ORDER BY active DESC, sort', { id: '' }, { o: outletId, n: r });
  if (rows.length >= 1) return rows[0].id;
  const names = M().stationList(app, outletId).filter((s) => s.active).map((s) => s.name);
  throw util.fail(404, 'No station "' + r + '" at this outlet. Stations: ' + (names.join(', ') || 'none') + '.', 'not_found', { param: 'station', matches: names });
}

/** Set the station of a record at an outlet (station rel when free or at that outlet, else routes[outlet]). */
function setRoute(app, cur, outletId, stationId) {
  const stations = M().stationsAll(app);
  const routes = Object.assign({}, cur.routes || {});
  let station = cur.station || '';
  const atO = (sid) => sid !== '' && stations[sid] !== undefined && stations[sid].outlet === outletId;
  if (stationId === '') {
    delete routes[outletId];
    if (atO(station)) station = '';
  } else if (station === '' || stations[station] === undefined || atO(station)) {
    station = stationId;
    delete routes[outletId];
  } else routes[outletId] = stationId;
  return { station: station, routes: routes };
}

function courseRef(app, ref) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') return '';
  const row = util.one(app, 'SELECT code FROM courses WHERE code = {:c} OR id = {:c} OR LOWER(name) = LOWER({:c})', { code: '' }, { c: r });
  if (row === null) throw util.fail(404, 'No course "' + r + '". Courses: ' + M().coursesList(app).map((c) => c.code).join(', ') + '.', 'not_found', { param: 'course' });
  return row.code;
}

function groupRefs(app, list) {
  const util = u();
  return list.map((ref) => {
    const r = String(ref);
    const byId = util.one(app, 'SELECT id FROM modifier_groups WHERE id = {:id}', { id: '' }, { id: r });
    if (byId !== null) return byId.id;
    const rows = util.rows(app, 'SELECT id FROM modifier_groups WHERE LOWER(name) = LOWER({:n})', { id: '' }, { n: r });
    if (rows.length === 1) return rows[0].id;
    if (rows.length > 1) throw util.fail(409, 'More than one modifier group is called "' + r + '". Use the id (modifiers.list).', 'ambiguous', { param: 'modifier_groups' });
    throw util.fail(404, 'No modifier group "' + r + '". Run modifiers.list, or add it with modifiers.add-group.', 'not_found', { param: 'modifier_groups' });
  });
}

function outletRefs(app, list) {
  return list.map((ref) => L('lib_outlets').ref(app, String(ref)).id);
}

/** The category of an items.add: an id or a name (exact, any case); a new name makes the category when create is true. */
function categoryRef(ctx, ref, create) {
  const util = u();
  const app = ctx.app;
  const r = String(ref || '').trim();
  if (r === '') throw util.fail(400, 'category is required (an id or a name; categories.list).', 'missing_param', { param: 'category' });
  const byId = util.one(app, 'SELECT id FROM menu_categories WHERE id = {:id}', { id: '' }, { id: r });
  if (byId !== null) return { id: byId.id, created: false };
  const rows = util.rows(app, 'SELECT id FROM menu_categories WHERE LOWER(name) = LOWER({:n})', { id: '' }, { n: r });
  if (rows.length === 1) return { id: rows[0].id, created: false };
  if (rows.length > 1) throw util.fail(409, 'More than one category is called "' + r + '". Use the id.', 'ambiguous', { param: 'category' });
  if (!create) throw util.fail(404, 'No category "' + r + '". Run categories.list.', 'not_found', { param: 'category' });
  const c = util.newRecord(app, 'menu_categories');
  c.set('name', util.clip(util.squash(r), 80));
  c.set('sort', 10 + util.count(app, 'SELECT COALESCE(MAX(sort), 0) AS n FROM menu_categories'));
  c.set('icon', 'utensils');
  c.set('menus', []);
  c.set('routes', {});
  c.set('active', true);
  app.save(c);
  return { id: c.id, created: true };
}

function allergenCodes(app, outletId) {
  const o = M().outletInfo(app, outletId);
  return L('lib_countries')
    .allergens(o.allergen_list || 'eu14')
    .map((a) => a.code);
}

/**
 * Read the item params into record values. cur: the record's current values
 * (itemRow) or null when adding. Answers { set, outletPrices, category }.
 */
function readFields(ctx, p, cur, outletId) {
  const util = u();
  const app = ctx.app;
  const menu = M();
  const ccy = menu.currency(app);
  const set = {};
  if (util.has(p, 'name')) {
    const v = util.squash(util.text(p, 'name', 120, ''));
    if (v === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
    set.name = v;
  }
  if (util.has(p, 'kitchen_name')) set.kitchen_name = util.squash(util.text(p, 'kitchen_name', 60, ''));
  if (util.has(p, 'description')) set.description = util.text(p, 'description', 1000, '').trim();
  let prices = cur !== null ? Object.assign({}, cur.prices) : {};
  let pricesTouched = false;
  if (util.has(p, 'prices') && p.prices !== '') {
    prices = readPrices(util.obj(p, 'prices'), ccy, 'prices', prices);
    pricesTouched = true;
  }
  if (util.has(p, 'price') && p.price !== '') {
    prices.default = money(util.scalar(p.price), ccy, 'price');
    pricesTouched = true;
  }
  if (pricesTouched) set.prices = prices;
  if (util.has(p, 'tax_class')) {
    const tc = util.str(p, 'tax_class', '');
    set.tax_class = tc === '' ? '' : L('lib_tax').classRef(app, tc, '', false).id;
  }
  if (util.has(p, 'station')) {
    const sid = stationRef(app, util.str(p, 'station', ''), outletId);
    const r = setRoute(app, cur || { station: '', routes: {} }, outletId, sid);
    set.station = r.station;
    set.routes = r.routes;
  }
  if (util.has(p, 'course')) set.course = courseRef(app, util.str(p, 'course', ''));
  if (util.has(p, 'prep_min') && p.prep_min !== '') set.prep_min = util.int(p, 'prep_min', 0, 0, 600);
  if (util.has(p, 'allergens')) {
    const list = listParam(p, 'allergens');
    const known = allergenCodes(app, outletId);
    for (const a of list) if (known.indexOf(a) < 0) throw util.fail(400, 'Unknown allergen "' + a + '" for this outlet\'s list. Codes: ' + known.join(', ') + '.', 'invalid_param', { param: 'allergens' });
    set.allergens = list.filter((x, i) => list.indexOf(x) === i);
  }
  if (util.has(p, 'diets')) {
    const list = listParam(p, 'diets');
    const known = menu.DIETS.map((d) => d.code);
    for (const d of list) if (known.indexOf(d) < 0) throw util.fail(400, 'Unknown diet "' + d + '". Codes: ' + known.join(', ') + '.', 'invalid_param', { param: 'diets' });
    set.diets = list.filter((x, i) => list.indexOf(x) === i);
  }
  if (util.has(p, 'plu')) set.plu = util.squash(util.text(p, 'plu', 30, ''));
  if (util.has(p, 'barcode')) set.barcode = util.squash(util.text(p, 'barcode', 60, ''));
  if (util.has(p, 'channels')) {
    const list = listParam(p, 'channels');
    for (const c of list) if (menu.CHANNELS.indexOf(c) < 0) throw util.fail(400, 'channels are ' + menu.CHANNELS.join(', ') + ' (empty means every channel).', 'invalid_param', { param: 'channels' });
    set.channels = list.length === menu.CHANNELS.length ? [] : list.filter((x, i) => list.indexOf(x) === i);
  }
  if (util.has(p, 'modifier_groups')) {
    const ids = groupRefs(app, listParam(p, 'modifier_groups'));
    set.modifier_groups = ids.filter((x, i) => ids.indexOf(x) === i);
  }
  if (util.has(p, 'outlets')) {
    const ids = outletRefs(app, listParam(p, 'outlets'));
    const all = util.count(app, 'SELECT COUNT(*) AS n FROM outlets WHERE active = TRUE');
    const uniq = ids.filter((x, i) => ids.indexOf(x) === i);
    set.outlets = uniq.length >= all ? [] : uniq;
  }
  if (util.has(p, 'favourite')) set.favourite = util.bool(p, 'favourite', false);
  let outletPrices;
  if (util.has(p, 'outlet_prices') && p.outlet_prices !== '') {
    const raw = util.obj(p, 'outlet_prices');
    outletPrices = {};
    for (const k of Object.keys(raw)) {
      const o = L('lib_outlets').ref(app, k);
      if (raw[k] === null) {
        outletPrices[o.id] = null;
        continue;
      }
      if (typeof raw[k] !== 'object' || Array.isArray(raw[k])) throw util.fail(400, 'outlet_prices maps an outlet to { default, takeaway, delivery, online } (or null to use the base prices).', 'invalid_param', { param: 'outlet_prices' });
      const pr = readPrices(raw[k], o.getString('currency'), 'outlet_prices.' + o.getString('name'), {});
      outletPrices[o.id] = Object.keys(pr).length > 0 ? pr : null;
    }
  }
  // Codes are unique among items not archived.
  for (const f of ['plu', 'barcode']) {
    if (set[f] === undefined || set[f] === '') continue;
    const dup = util.one(app, 'SELECT id, name FROM menu_items WHERE ' + f + " = {:v} AND status != 'archived' AND id != {:id}", { id: '', name: '' }, { v: set[f], id: cur !== null ? cur.id : '' });
    if (dup !== null) throw util.fail(409, 'The ' + (f === 'plu' ? 'PLU' : 'barcode') + ' ' + set[f] + ' is already on ' + dup.name + '.', 'duplicate', { param: f, item: dup.id });
  }
  return { set: set, outletPrices: outletPrices };
}

function applySet(rec, set) {
  for (const k of Object.keys(set)) rec.set(k, set[k]);
}

/** Raw values of the fields a change touches (for undo). */
function rawBefore(cur, set) {
  const out = {};
  for (const k of Object.keys(set)) {
    if (k === 'modifier_groups') out[k] = cur.groups;
    else out[k] = cur[k] === undefined ? '' : cur[k];
  }
  return out;
}

function outletPricesBefore(app, itemId, map) {
  if (map === undefined) return undefined;
  const out = {};
  for (const k of Object.keys(map)) {
    const r = u().one(app, 'SELECT prices FROM item_outlets WHERE item = {:i} AND outlet = {:o}', { prices: '' }, { i: itemId, o: k });
    out[k] = r !== null ? M().parse(r.prices, null) : null;
  }
  return out;
}

/** Write per-outlet prices: { outlet: prices | null }. */
function writeOutletPrices(app, itemId, map) {
  const util = u();
  for (const k of Object.keys(map || {})) {
    const row = util.findOne(app, 'item_outlets', 'item = {:i} && outlet = {:o}', { i: itemId, o: k });
    if (map[k] === null) {
      if (row !== null) app.delete(row);
      continue;
    }
    const r = row !== null ? row : util.newRecord(app, 'item_outlets');
    r.set('item', itemId);
    r.set('outlet', k);
    r.set('prices', map[k]);
    app.save(r);
  }
}

/* ------------------------------------------------------------- views */

function itemRef(ctx, ref) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') throw util.fail(400, 'item is required (an id; items.list).', 'missing_param', { param: 'item' });
  const it = M().itemById(ctx.app, r);
  if (it !== null) return it;
  const rows = util.rows(ctx.app, "SELECT id FROM menu_items WHERE LOWER(name) = LOWER({:n}) AND status != 'archived'", { id: '' }, { n: r });
  if (rows.length === 1) return M().itemById(ctx.app, rows[0].id);
  if (rows.length > 1) throw util.fail(409, 'More than one item is called "' + r + '". Use the id.', 'ambiguous', { param: 'item' });
  const close = util.closeNames(ctx.app, 'menu_items', 'name', r);
  throw util.fail(404, 'No menu item "' + r + '".' + (close.length > 0 ? ' Did you mean ' + close.map((x) => '"' + x + '"').join(' or ') + '?' : '') + ' Run items.list.', 'not_found', { param: 'item', matches: close });
}

/** One item in full, resolved at an outlet. */
function fullView(ctx, it, outletId) {
  const app = ctx.app;
  const menu = M();
  const info = menu.outletInfo(app, outletId);
  const stations = menu.stationsAll(app);
  const cat = menu.categoriesAll(app).filter((c) => c.id === it.category)[0] || null;
  const overrides = {};
  for (const r of u().rows(app, 'SELECT outlet, prices FROM item_outlets WHERE item = {:i}', { outlet: '', prices: '' }, { i: it.id })) overrides[r.outlet] = menu.parse(r.prices, {});
  const prices = menu.pricesAt(it, overrides[outletId] || null, info.currency === menu.currency(app));
  const g = menu.groupsByIds(app, it.groups);
  const six = menu.eightySixOf(app, outletId).filter((r) => r.item === it.id)[0];
  const tc = it.tax_class !== '' ? u().one(app, 'SELECT code, name FROM tax_classes WHERE id = {:id}', { code: '', name: '' }, { id: it.tax_class }) : null;
  const imp = it.import !== '' ? u().one(app, 'SELECT id, filename, status FROM menu_imports WHERE id = {:id}', { id: '', filename: '', status: '' }, { id: it.import }) : null;
  const station = menu.stationFor(it, cat, outletId, stations);
  return Object.assign({}, it, {
    modifier_groups: it.groups,
    outlet_prices: overrides,
    at_outlet: {
      outlet: outletId,
      currency: info.currency,
      prices: prices,
      sold: menu.soldAt(it, outletId),
      station: station,
      station_name: station !== '' && stations[station] ? stations[station].name : '',
      station_own: menu.routeOf(it, outletId, stations),
      category_station: cat !== null ? menu.routeOf(cat, outletId, stations) : '',
      course: it.course || (cat ? cat.course : ''),
      eighty_six: six !== undefined ? { id: six.id, until: six.until, back_kind: six.back_kind, reason: six.reason } : null,
    },
    category_name: cat !== null ? cat.name : '',
    tax_class_code: tc !== null ? tc.code : '',
    tax_class_name: tc !== null ? tc.name : '',
    groups: g.groups.map((x) => Object.assign({}, x, { options: g.options.filter((o) => o.group === x.id) })),
    import_file: imp,
    ask: null,
  });
}

/* --------------------------------------------------------------- ops */

function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const where = [];
  const bind = {};
  const status = util.oneOf(p, 'status', ['draft', 'live', 'archived', 'current', 'all'], 'current');
  if (status === 'current') where.push("status != 'archived'");
  else if (status !== 'all') {
    where.push('status = {:s}');
    bind.s = status;
  }
  const cat = util.str(p, 'category', '');
  if (cat !== '') {
    where.push('category = {:c}');
    bind.c = categoryRef(ctx, cat, false).id;
  }
  const imp = util.str(p, 'import', '');
  if (imp !== '') {
    where.push('[[import]] = {:imp}');
    bind.imp = imp;
  }
  if (util.has(p, 'agent_made') && p.agent_made !== '') {
    where.push('agent_made = {:am}');
    bind.am = util.bool(p, 'agent_made', false);
  }
  const q = util.squash(util.str(p, 'q', ''));
  if (q !== '') {
    where.push("(name LIKE {:q} ESCAPE '\\' OR kitchen_name LIKE {:q} ESCAPE '\\' OR plu LIKE {:q} ESCAPE '\\' OR barcode = {:qe})");
    bind.q = util.like(q);
    bind.qe = q;
  }
  const w = where.length > 0 ? where.join(' AND ') : '1=1';
  const pg = util.page(p, 100, 1000);
  const total = util.count(app, 'SELECT COUNT(*) AS n FROM menu_items WHERE ' + w, bind);
  const menu = M();
  const info = menu.outletInfo(app, o.id);
  const same = info.currency === menu.currency(app);
  const overrides = menu.outletPrices(app, o.id);
  const six = {};
  for (const r of menu.eightySixOf(app, o.id)) if (r.item !== '') six[r.item] = r;
  const cats = {};
  for (const c of menu.categoriesAll(app)) cats[c.id] = c.name;
  const rows = menu.itemsWhere(app, w, bind, ' LIMIT ' + pg.limit + ' OFFSET ' + pg.offset);
  return {
    items: rows.map((it) => {
      const pr = menu.pricesAt(it, overrides[it.id] || null, same);
      return { id: it.id, name: it.name, category: it.category, category_name: cats[it.category] || '', status: it.status, price_minor: pr !== null ? pr.default : null, prices: pr, plu: it.plu, allergens: it.allergens, modifier_groups: it.groups, sold_here: menu.soldAt(it, o.id), agent_made: it.agent_made, import: it.import, eighty_six: six[it.id] ? { until: six[it.id].until } : null };
    }),
    total: total,
    currency: info.currency,
  };
}

function getOp(ctx, p) {
  const o = L('lib_outlets').outletOf(ctx, p);
  const it = itemRef(ctx, u().req(p, 'item'));
  const v = fullView(ctx, it, o.id);
  v.history = L('lib_audit').forRecord(ctx.app, 'menu_items', it.id, 10).map((h) => ({ at: h.at, who: h.who, actor_kind: h.actor_kind, summary: h.summary }));
  return v;
}

function compact(app, id, extra) {
  const it = M().itemById(app, id);
  return Object.assign({ id: id, name: it !== null ? it.name : '', status: it !== null ? it.status : '' }, extra || {});
}

function addOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const status = util.oneOf(p, 'status', ['draft', 'live'], ctx.isAgent ? 'draft' : 'live');
  if (ctx.isAgent && status === 'live') throw util.fail(400, 'Items you add start as drafts. Propose putting them on sale with items.publish.', 'invalid_param', { param: 'status' });
  let id = '';
  let catMade = false;
  app.runInTransaction((tx) => {
    const c = L('lib_auth').withApp(ctx, tx);
    if (!util.has(p, 'name') || util.squash(util.str(p, 'name', '')) === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
    const cat = categoryRef(c, util.str(p, 'category', ''), true);
    catMade = cat.created;
    const f = readFields(c, p, null, o.id);
    if (status === 'live' && (f.set.prices === undefined || typeof f.set.prices.default !== 'number')) throw util.fail(400, 'An item on sale needs a price (--price).', 'missing_param', { param: 'price' });
    const rec = util.newRecord(tx, 'menu_items');
    rec.set('category', cat.id);
    rec.set('prices', {});
    rec.set('allergens', []);
    rec.set('diets', []);
    rec.set('channels', []);
    rec.set('modifier_groups', []);
    rec.set('outlets', []);
    rec.set('routes', {});
    rec.set('agent_asks', {});
    if (f.set.tax_class === undefined) {
      // The category's tax class: the one most of its items carry, else food.
      const same = util.one(tx, "SELECT tax_class AS id, COUNT(*) AS n FROM menu_items WHERE category = {:c} AND tax_class != '' AND status != 'archived' GROUP BY tax_class ORDER BY n DESC LIMIT 1", { id: '', n: 0 }, { c: cat.id });
      const food = same === null ? util.one(tx, "SELECT id FROM tax_classes WHERE code = 'food'", { id: '' }) : null;
      const tcId = same !== null ? same.id : food !== null ? food.id : '';
      if (tcId !== '') {
        rec.set('tax_class', tcId);
        const code = util.one(tx, 'SELECT code FROM tax_classes WHERE id = {:id}', { code: '' }, { id: tcId });
        util.note(ctx, 'Tax class ' + (code !== null ? code.code : tcId) + (same !== null ? ' taken from the other items of the category' : ' (the default: the category has no items yet)') + '; give --tax_class to change it.');
      }
    }
    if (f.set.station === undefined && ctx.isAgent) {
      const menu = M();
      const stations = menu.stationsAll(tx);
      const catRow = menu.categoriesAll(tx).filter((x) => x.id === cat.id)[0] || null;
      const st = catRow !== null ? menu.routeOf(catRow, o.id, stations) : '';
      const used = st !== '' ? st : menu.defaultStation(o.id, stations);
      if (used !== '' && stations[used]) util.note(ctx, 'Kitchen station ' + stations[used].name + (st !== '' ? " (the category's)" : " (the outlet's default: the category names none)") + '; give --station to change it.');
    }
    applySet(rec, f.set);
    rec.set('category', cat.id);
    rec.set('status', status);
    if (status === 'live') rec.set('published_at', util.nowIso());
    rec.set('sort', 10 + util.count(tx, 'SELECT COALESCE(MAX(sort), 0) AS n FROM menu_items WHERE category = {:c}', { c: cat.id }));
    rec.set('agent_made', ctx.isAgent);
    const imp = util.str(p, 'import', '');
    if (imp !== '') {
      const ir = util.byId(tx, 'menu_imports', imp);
      if (ir === null) throw util.fail(404, 'No menu import ' + imp + '.', 'not_found', { param: 'import' });
      rec.set('import', imp);
    }
    tx.save(rec);
    if (f.outletPrices !== undefined) writeOutletPrices(tx, rec.id, f.outletPrices);
    id = rec.id;
  });
  L('lib_audit').note(ctx, { collection: 'menu_items', record: id, summary: (ctx.isAgent ? 'Your AI agent drafted ' : 'Added ') + util.str(p, 'name', '') + (status === 'draft' ? ' (draft)' : ''), outlet: o.id });
  return compact(app, id, { category_created: catMade, undo: { collection: 'menu_items', id: id, created: true } });
}

/** items.update: any item for people; drafts only for your AI agent. */
function updateOp(ctx, p) {
  return change(ctx, p, 'update');
}

/** items.change: the proposal path for a live item (people may use it as items.update). */
function changeOp(ctx, p) {
  return change(ctx, p, 'change');
}

function change(ctx, p, how) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const cur = itemRef(ctx, util.req(p, 'item'));
  if (ctx.isAgent && how === 'update' && cur.status !== 'draft') throw util.fail(409, cur.name + ' is ' + cur.status + '. Change a live item with items.change (it becomes a proposal for a person).', 'live_item', { item: cur.id });
  if (ctx.isAgent && how === 'change' && cur.status === 'draft') throw util.fail(409, cur.name + ' is a draft: change it directly with items.update.', 'draft_item', { item: cur.id });
  let before = {};
  let opBefore;
  let catTo = '';
  app.runInTransaction((tx) => {
    const c = L('lib_auth').withApp(ctx, tx);
    const f = readFields(c, p, cur, o.id);
    if (util.has(p, 'category') && util.str(p, 'category', '') !== '') {
      catTo = categoryRef(c, util.str(p, 'category', ''), false).id;
      if (catTo !== cur.category) {
        f.set.category = catTo;
        f.set.sort = 10 + util.count(tx, 'SELECT COALESCE(MAX(sort), 0) AS n FROM menu_items WHERE category = {:c}', { c: catTo });
      }
    }
    if (cur.status === 'live' && f.set.prices !== undefined && typeof f.set.prices.default !== 'number') throw util.fail(400, 'An item on sale keeps a default price.', 'invalid_param', { param: 'prices' });
    if (Object.keys(f.set).length === 0 && f.outletPrices === undefined) throw util.fail(400, 'Nothing to change: give at least one of ' + PARAMS.join(', ') + '.', 'missing_param');
    before = rawBefore(cur, f.set);
    opBefore = outletPricesBefore(tx, cur.id, f.outletPrices);
    const rec = tx.findRecordById('menu_items', cur.id);
    applySet(rec, f.set);
    tx.save(rec);
    if (f.outletPrices !== undefined) writeOutletPrices(tx, cur.id, f.outletPrices);
  });
  const changed = Object.keys(before).concat(opBefore !== undefined ? ['outlet_prices'] : []);
  L('lib_audit').note(ctx, { collection: 'menu_items', record: cur.id, summary: 'Changed ' + cur.name + ' (' + changed.join(', ') + ')', before: before, outlet: o.id });
  const undo = { collection: 'menu_items', id: cur.id, before: before };
  if (opBefore !== undefined) undo.outlet_prices = opBefore;
  return compact(app, cur.id, { changed: changed, undo: undo });
}

/** Ids from `items` (JSON list) or `item`. */
function idsParam(ctx, p) {
  const util = u();
  const list = util.list(p, 'items');
  const ids = [];
  if (list !== undefined) for (const x of list) ids.push(itemRef(ctx, String(x)).id);
  if (util.str(p, 'item', '') !== '') ids.push(itemRef(ctx, util.str(p, 'item', '')).id);
  if (ids.length === 0) throw util.fail(400, 'Give --item {id} or --items \'["id", ...]\'.', 'missing_param', { param: 'items' });
  if (ids.length > 500) throw util.fail(400, 'At most 500 items at once.', 'invalid_param', { param: 'items' });
  return ids.filter((x, i) => ids.indexOf(x) === i);
}

function setStatus(ctx, ids, to, verb) {
  const util = u();
  const app = ctx.app;
  const changed = [];
  app.runInTransaction((tx) => {
    for (const id of ids) {
      const rec = tx.findRecordById('menu_items', id);
      const from = rec.getString('status');
      if (from === to) continue;
      if (to === 'live') {
        const prices = M().parse(rec.getString('prices'), {});
        if (typeof prices.default !== 'number') throw util.fail(400, rec.getString('name') + ' has no price yet: give it one first (items.update --price).', 'missing_price', { item: id });
        const cat = util.one(tx, 'SELECT active FROM menu_categories WHERE id = {:id}', { active: false }, { id: rec.getString('category') });
        if (cat === null) throw util.fail(400, rec.getString('name') + ' has no category.', 'invalid_param', { item: id });
      }
      if (to === 'draft' && from === 'archived' && verb === 'unpublish') continue;
      changed.push({ id: id, name: rec.getString('name'), before: { status: from } });
      rec.set('status', to);
      if (to === 'live' && rec.getString('published_at') === '') rec.set('published_at', util.nowIso());
      tx.save(rec);
      if (to === 'archived') u().exec(tx, "UPDATE eighty_six SET ended_at = {:t}, ended_kind = 'person', ended_by = {:b} WHERE item = {:i} AND (ended_at = '' OR ended_at IS NULL)", { t: M().pbDate(util.nowIso()), b: util.clip(ctx.name || '', 160), i: id });
    }
  });
  const names = changed.map((c) => c.name);
  L('lib_audit').note(ctx, { collection: 'menu_items', record: changed.length === 1 ? changed[0].id : '', summary: verb.charAt(0).toUpperCase() + verb.slice(1) + 'ed ' + (names.length <= 5 ? names.join(', ') : names.length + ' items') });
  return { items: changed.map((c) => ({ id: c.id, name: c.name, status: to })), count: changed.length, undo: { collection: 'menu_items', items: changed.map((c) => ({ id: c.id, before: c.before })) } };
}

function publishOp(ctx, p) {
  return setStatus(ctx, idsParam(ctx, p), 'live', 'publish');
}
function unpublishOp(ctx, p) {
  return setStatus(ctx, idsParam(ctx, p), 'draft', 'unpublish');
}
function archiveOp(ctx, p) {
  return setStatus(ctx, idsParam(ctx, p), 'archived', 'archive');
}
function restoreOp(ctx, p) {
  const util = u();
  const ids = idsParam(ctx, p).filter((id) => util.one(ctx.app, 'SELECT status FROM menu_items WHERE id = {:id}', { status: '' }, { id: id }).status === 'archived');
  if (ids.length === 0) throw util.fail(409, 'Nothing here is archived.', 'conflict');
  return setStatus(ctx, ids, 'draft', 'restore');
}

/** Delete items that were never on sale (drafts from an import a person discards). */
function deleteOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ids = idsParam(ctx, p);
  const names = [];
  app.runInTransaction((tx) => {
    for (const id of ids) {
      const rec = tx.findRecordById('menu_items', id);
      if (rec.getString('published_at') !== '') throw util.fail(409, rec.getString('name') + ' has been on sale: archive it instead (sales keep pointing to it).', 'was_live', { item: id });
      names.push(rec.getString('name'));
      tx.delete(rec);
    }
  });
  L('lib_audit').note(ctx, { collection: 'menu_items', record: ids.length === 1 ? ids[0] : '', summary: 'Deleted ' + (names.length <= 5 ? names.join(', ') : names.length + ' draft items') });
  return { deleted: ids.length, names: names };
}

function duplicateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const src = itemRef(ctx, util.req(p, 'item'));
  const name = util.squash(util.text(p, 'name', 120, '')) || src.name;
  let id = '';
  app.runInTransaction((tx) => {
    const from = tx.findRecordById('menu_items', src.id);
    const rec = util.newRecord(tx, 'menu_items');
    for (const f of ['category', 'kitchen_name', 'description', 'prices', 'tax_class', 'station', 'routes', 'course', 'prep_min', 'allergens', 'diets', 'channels', 'modifier_groups', 'outlets']) rec.set(f, from.get(f));
    rec.set('name', name);
    rec.set('status', 'draft');
    rec.set('agent_made', ctx.isAgent);
    rec.set('favourite', false);
    rec.set('agent_asks', {});
    rec.set('sort', from.getInt('sort') + 1);
    tx.save(rec);
    for (const r of util.findMany(tx, 'item_outlets', 'item = {:i}', '', 0, { i: src.id })) {
      const c = util.newRecord(tx, 'item_outlets');
      c.set('item', rec.id);
      c.set('outlet', r.getString('outlet'));
      c.set('prices', r.get('prices'));
      tx.save(c);
    }
    id = rec.id;
  });
  L('lib_audit').note(ctx, { collection: 'menu_items', record: id, summary: 'Copied ' + src.name + ' as a draft' });
  return compact(app, id, { undo: { collection: 'menu_items', id: id, created: true } });
}

function reorderOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const cat = categoryRef(ctx, util.req(p, 'category'), false).id;
  const ids = util.list(p, 'items') || [];
  if (ids.length === 0) throw util.fail(400, 'Give --items \'["id", ...]\' in the new order.', 'missing_param', { param: 'items' });
  const before = [];
  app.runInTransaction((tx) => {
    ids.forEach((id, i) => {
      const rec = util.byId(tx, 'menu_items', String(id));
      if (rec === null || rec.getString('category') !== cat) throw util.fail(400, 'Item ' + id + ' is not in this category.', 'invalid_param', { param: 'items' });
      before.push({ id: rec.id, before: { sort: rec.getInt('sort') } });
      rec.set('sort', (i + 1) * 10);
      tx.save(rec);
    });
  });
  L('lib_audit').note(ctx, { collection: 'menu_categories', record: cat, summary: 'Reordered ' + ids.length + ' items' });
  return { count: ids.length, undo: { collection: 'menu_items', items: before } };
}

function photoOp(ctx, p) {
  const util = u();
  const it = itemRef(ctx, util.req(p, 'item'));
  const rec = ctx.app.findRecordById('menu_items', it.id);
  return L('lib_files').serve(ctx, rec, 'photo', it.name, false);
}

function setPhotoOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const it = itemRef(ctx, util.req(p, 'item'));
  if (ctx.isAgent && it.status !== 'draft') throw util.fail(409, it.name + ' is ' + it.status + ': a person sets the photo of an item on sale.', 'live_item', { item: it.id });
  const rec = app.findRecordById('menu_items', it.id);
  if (util.bool(p, 'remove', false)) {
    rec.set('photo', null);
    app.save(rec);
    L('lib_audit').note(ctx, { collection: 'menu_items', record: it.id, summary: 'Removed the photo of ' + it.name });
    return { id: it.id, photo: '' };
  }
  const f = L('lib_files').fileParam(ctx, p, 'photo', 'path');
  if (f === null) throw util.fail(400, 'Attach the photo, or give --path with the absolute path of a JPEG, PNG or WebP image of 5 MB at most (your AI agent), or --remove true.', 'missing_param', { param: 'photo' });
  const mime = L('lib_files').mimeOf(String(f.originalName || f.name || ''));
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(mime) < 0) throw util.fail(400, 'A photo is a JPEG, PNG or WebP image.', 'invalid_param', { param: 'photo' });
  if (f.size > 5242880) throw util.fail(400, 'The photo is too large (5 MB at most).', 'invalid_param', { param: 'photo' });
  rec.set('photo', f);
  app.save(rec);
  L('lib_audit').note(ctx, { collection: 'menu_items', record: it.id, summary: 'Set the photo of ' + it.name });
  return { id: it.id, photo: app.findRecordById('menu_items', it.id).getString('photo') };
}

/* ------------------------------------------------- proposals: preview */

function fmt(app, minor) {
  if (minor === null || minor === undefined) return '';
  return L('lib_money').format(minor, M().currency(app));
}

function shownField(app, k, v) {
  if (k === 'prices') return Object.keys(v || {})
    .map((l) => l + ' ' + fmt(app, v[l]))
    .join(', ');
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (v !== null && typeof v === 'object') return JSON.stringify(v);
  return v === undefined || v === null ? '' : String(v);
}

/** items.change: what would change, before and after, in words. */
function previewChange(ctx, p) {
  const util = u();
  const app = ctx.app;
  const cur = itemRef(ctx, util.req(p, 'item'));
  const o = L('lib_outlets').outletOf(ctx, p);
  const f = readFields(ctx, p, cur, o.id);
  const fields = [];
  for (const k of Object.keys(f.set)) {
    const b = k === 'modifier_groups' ? cur.groups : cur[k];
    const a = f.set[k];
    if (M().canon(b) === M().canon(a)) continue;
    if (k === 'prices') {
      for (const l of M().LEVELS) {
        const bv = (b || {})[l];
        const av = (a || {})[l];
        if (bv === av) continue;
        fields.push({ name: l === 'default' ? 'price' : 'price ' + l, before: fmt(app, bv), after: fmt(app, av) });
      }
      continue;
    }
    fields.push({ name: k, before: shownField(app, k, b), after: shownField(app, k, a) });
  }
  if (f.outletPrices !== undefined) fields.push({ name: 'outlet prices', before: '', after: JSON.stringify(f.outletPrices) });
  return { label: 'Change ' + cur.name, target: 'menu_items:' + cur.id, fields: fields, notes: [], risk: fields.some((x) => x.name.indexOf('price') === 0) ? 'medium' : 'low' };
}

/** Within the price guard: every price moves by at most max_price_change_pct (a new price where there was none is outside it). */
function guardChange(ctx, p, guards) {
  const util = u();
  const app = ctx.app;
  const cur = itemRef(ctx, util.req(p, 'item'));
  const o = L('lib_outlets').outletOf(ctx, p);
  const f = readFields(ctx, p, cur, o.id);
  const reasons = [];
  const max = typeof guards.max_price_change_pct === 'number' ? guards.max_price_change_pct : 10;
  if (f.set.prices !== undefined) {
    for (const l of M().LEVELS) {
      const b = cur.prices[l];
      const a = f.set.prices[l];
      if (a === b || a === undefined) continue;
      if (typeof b !== 'number' || b === 0) {
        reasons.push('A new ' + (l === 'default' ? '' : l + ' ') + 'price needs a person.');
        continue;
      }
      const pct = (Math.abs(a - b) * 100) / b;
      if (pct > max) reasons.push('The ' + (l === 'default' ? '' : l + ' ') + 'price moves ' + (Math.round(pct * 10) / 10) + '%, more than the ' + max + '% guard.');
    }
  }
  if (f.outletPrices !== undefined) reasons.push('Outlet prices change by a person.');
  // The minimum margin, once the dish's plate cost is known (lib_stock.costOf: a live recipe, every cost known).
  const minPct = typeof guards.min_margin_pct === 'number' ? guards.min_margin_pct : null;
  const newPrice = f.set.prices !== undefined ? f.set.prices.default : undefined;
  if (minPct !== null && typeof newPrice === 'number' && newPrice !== cur.prices.default) {
    const c = L('lib_stock').costOf(app, cur.id, o.id);
    if (c.known === true && c.cost_minor !== null && c.price_minor > 0 && c.net_minor !== null) {
      // The new price before tax, in the same proportion as the price now (the outlet's tax stays).
      const net = Math.round((newPrice * c.net_minor) / c.price_minor);
      const bp = net > 0 ? Math.round(((net - c.cost_minor) * 10000) / net) : -10000;
      if (bp < minPct * 100) reasons.push('At the new price the margin is ' + bp / 100 + '%, under the ' + minPct + '% minimum margin guard.');
    }
  }
  return { ok: reasons.length === 0, reasons: reasons };
}

function previewStatus(ctx, p, to) {
  const ids = idsParam(ctx, p);
  const fields = [];
  for (const id of ids) {
    const it = M().itemById(ctx.app, id);
    if (it === null || it.status === to) continue;
    fields.push({ name: it.name, before: it.status, after: to });
  }
  const verb = to === 'live' ? 'Publish' : 'Take off sale';
  return { label: verb + ' ' + (fields.length === 1 ? fields[0].name : fields.length + ' items'), target: ids.length === 1 ? 'menu_items:' + ids[0] : '', fields: fields, notes: [], risk: to === 'live' ? 'medium' : 'low' };
}
function previewPublish(ctx, p) {
  return previewStatus(ctx, p, 'live');
}
function previewUnpublish(ctx, p) {
  return previewStatus(ctx, p, 'draft');
}
/** Publishing within the guards: every item has a price and is not new to a channel (always true once validated). */
function guardPublish(ctx, p) {
  const reasons = [];
  for (const id of idsParam(ctx, p)) {
    const it = M().itemById(ctx.app, id);
    if (it !== null && typeof it.prices.default !== 'number') reasons.push(it.name + ' has no price.');
  }
  return { ok: reasons.length === 0, reasons: reasons };
}

module.exports = {
  FIELDS: FIELDS,
  PARAMS: PARAMS,
  money: money,
  readPrices: readPrices,
  readFields: readFields,
  applySet: applySet,
  writeOutletPrices: writeOutletPrices,
  setRoute: setRoute,
  stationRef: stationRef,
  courseRef: courseRef,
  groupRefs: groupRefs,
  categoryRef: categoryRef,
  itemRef: itemRef,
  fullView: fullView,
  setStatus: setStatus,
  listOp: listOp,
  getOp: getOp,
  addOp: addOp,
  updateOp: updateOp,
  changeOp: changeOp,
  publishOp: publishOp,
  unpublishOp: unpublishOp,
  archiveOp: archiveOp,
  restoreOp: restoreOp,
  deleteOp: deleteOp,
  duplicateOp: duplicateOp,
  reorderOp: reorderOp,
  photoOp: photoOp,
  setPhotoOp: setPhotoOp,
  previewChange: previewChange,
  guardChange: guardChange,
  previewPublish: previewPublish,
  previewUnpublish: previewUnpublish,
  guardPublish: guardPublish,
};
