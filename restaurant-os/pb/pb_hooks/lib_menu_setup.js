/// <reference path="../pb_data/types.d.ts" />
/**
 * The menu's structure: categories, modifier groups and options, menus with
 * their hours and channels, kitchen stations, courses and price windows
 * (cat_menu_setup.js, cat_menu_modifiers.js, cat_menu_routing.js).
 *
 * Your AI agent adds categories and modifier groups directly (they sell
 * nothing until an item on sale uses them) and edits them while no live item
 * uses them; a change to a group a live item uses (modifiers.change), and
 * every change to menus, stations, courses and price windows, is a proposal.
 * Deletions are for people. Writes answer `undo` for Activity and the Inbox.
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
function I() {
  return L('lib_menu_items');
}

function listOf(p, name) {
  const v = u().list(p, name);
  if (v === undefined) return undefined;
  return v.map((x) => (typeof x === 'string' ? x.trim() : x)).filter((x) => x !== '' && x !== null && x !== undefined);
}

function nextSort(app, collection, where, bind) {
  return 10 + u().count(app, 'SELECT COALESCE(MAX(sort), 0) AS n FROM ' + collection + (where ? ' WHERE ' + where : ''), bind || {});
}

function rec(app, collection, ref, what, listOp) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') throw util.fail(400, what + ' is required (an id; ' + listOp + ').', 'missing_param', { param: what });
  const byId = util.byId(app, collection, r);
  if (byId !== null) return byId;
  const rows = util.rows(app, 'SELECT id FROM ' + collection + ' WHERE LOWER(name) = LOWER({:n})', { id: '' }, { n: r });
  if (rows.length === 1) return app.findRecordById(collection, rows[0].id);
  if (rows.length > 1) throw util.fail(409, 'More than one ' + what + ' is called "' + r + '". Use the id.', 'ambiguous', { param: what });
  throw util.fail(404, 'No ' + what + ' "' + r + '". Run ' + listOp + '.', 'not_found', { param: what });
}

/** Raw values of fields before a change (json fields as values). */
function rawOf(r, fields) {
  const out = {};
  for (const f of fields) {
    const v = r.get(f);
    out[f] = v === null || v === undefined ? '' : typeof v === 'object' ? M().parse(r.getString(f), null) : v;
  }
  return out;
}

function same(a, b) {
  return M().canon(a) === M().canon(b);
}

/** Before and after in words for a proposal of a record change. */
function diffFields(before, after, shown) {
  const out = [];
  for (const k of Object.keys(after)) {
    if (same(before[k], after[k])) continue;
    const f = shown || ((x) => (Array.isArray(x) ? x.join(', ') : x !== null && typeof x === 'object' ? JSON.stringify(x) : x === undefined || x === null ? '' : String(x)));
    out.push({ name: k, before: f(before[k], k), after: f(after[k], k) });
  }
  return out;
}

function changedKeys(before, after) {
  return Object.keys(after).filter((k) => !same(before[k], after[k]));
}

/* ------------------------------------------------------------ categories */

function readCategory(ctx, p, cur, outletId) {
  const util = u();
  const app = ctx.app;
  const set = {};
  if (util.has(p, 'name')) {
    const v = util.squash(util.text(p, 'name', 80, ''));
    if (v === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
    set.name = v;
  }
  if (util.has(p, 'icon')) {
    const v = util.str(p, 'icon', '');
    if (v !== '' && M().ICONS.indexOf(v) < 0) throw util.fail(400, 'icon is one of: ' + M().ICONS.join(', ') + '.', 'invalid_param', { param: 'icon' });
    set.icon = v;
  }
  if (util.has(p, 'station')) {
    const sid = I().stationRef(app, util.str(p, 'station', ''), outletId);
    const r = I().setRoute(app, cur || { station: '', routes: {} }, outletId, sid);
    set.station = r.station;
    set.routes = r.routes;
  }
  if (util.has(p, 'course')) set.course = I().courseRef(app, util.str(p, 'course', ''));
  if (util.has(p, 'active') && p.active !== '') set.active = util.bool(p, 'active', true);
  return set;
}

function categoryView(app, r, outletId) {
  const stations = M().stationsAll(app);
  const c = { id: r.id, name: r.getString('name'), icon: r.getString('icon'), sort: r.getInt('sort'), station: r.getString('station'), routes: M().parse(r.getString('routes'), {}), course: r.getString('course'), active: r.getBool('active') };
  return Object.assign(c, { station_here: outletId ? M().routeOf(c, outletId, stations) : '' });
}

function categoriesList(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const stations = M().stationsAll(app);
  const counts = {};
  for (const r of util.rows(app, 'SELECT category, status, COUNT(*) AS n FROM menu_items GROUP BY category, status', { category: '', status: '', n: 0 })) {
    if (counts[r.category] === undefined) counts[r.category] = { live: 0, draft: 0, archived: 0 };
    counts[r.category][r.status] = r.n;
  }
  return {
    categories: M()
      .categoriesAll(app)
      .map((c) => Object.assign({}, c, { station_here: M().routeOf(c, o.id, stations), counts: counts[c.id] || { live: 0, draft: 0, archived: 0 } })),
  };
}

function categoryAdd(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  if (util.squash(util.str(p, 'name', '')) === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
  const dup = util.one(app, 'SELECT id FROM menu_categories WHERE LOWER(name) = LOWER({:n})', { id: '' }, { n: util.squash(util.str(p, 'name', '')) });
  if (dup !== null) throw util.fail(409, 'There is already a category called "' + util.squash(util.str(p, 'name', '')) + '".', 'duplicate', { category: dup.id });
  const set = readCategory(ctx, p, null, o.id);
  const r = util.newRecord(app, 'menu_categories');
  r.set('icon', 'utensils');
  r.set('routes', {});
  r.set('active', true);
  r.set('sort', nextSort(app, 'menu_categories'));
  for (const k of Object.keys(set)) r.set(k, set[k]);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'menu_categories', record: r.id, summary: 'Added the category ' + r.getString('name') });
  return { id: r.id, name: r.getString('name'), category: categoryView(app, r, o.id), undo: { collection: 'menu_categories', id: r.id, created: true } };
}

function categoryUpdate(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const r = rec(app, 'menu_categories', util.req(p, 'category'), 'category', 'categories.list');
  const cur = categoryView(app, r, o.id);
  const set = readCategory(ctx, p, cur, o.id);
  if (ctx.isAgent && set.active === false && cur.active) throw util.fail(409, 'Switching a category off takes its items off sale: a person does that (or propose items.unpublish).', 'not_permitted', { param: 'active' });
  if (set.name !== undefined && set.name.toLowerCase() !== cur.name.toLowerCase()) {
    const dup = util.one(app, 'SELECT id FROM menu_categories WHERE LOWER(name) = LOWER({:n}) AND id != {:id}', { id: '' }, { n: set.name, id: r.id });
    if (dup !== null) throw util.fail(409, 'There is already a category called "' + set.name + '".', 'duplicate', { category: dup.id });
  }
  const keys = changedKeys(cur, set);
  if (keys.length === 0) return { id: r.id, name: cur.name, changed: [], category: cur, undo: null };
  const before = rawOf(r, keys);
  for (const k of keys) r.set(k, set[k]);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'menu_categories', record: r.id, summary: 'Changed the category ' + r.getString('name') + ' (' + keys.join(', ') + ')', before: before });
  return { id: r.id, name: r.getString('name'), changed: keys, category: categoryView(app, r, o.id), undo: { collection: 'menu_categories', id: r.id, before: before } };
}

function categoryReorder(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ids = listOf(p, 'categories') || [];
  if (ids.length === 0) throw util.fail(400, 'Give --categories \'["id", ...]\' in the new order.', 'missing_param', { param: 'categories' });
  const items = [];
  app.runInTransaction((tx) => {
    ids.forEach((id, i) => {
      const r = util.byId(tx, 'menu_categories', String(id));
      if (r === null) throw util.fail(404, 'No category ' + id + '.', 'not_found', { param: 'categories' });
      items.push({ id: r.id, before: { sort: r.getInt('sort') } });
      r.set('sort', (i + 1) * 10);
      tx.save(r);
    });
  });
  L('lib_audit').note(ctx, { collection: 'menu_categories', summary: 'Reordered the categories' });
  return { count: ids.length, undo: { collection: 'menu_categories', items: items } };
}

function categoryDelete(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = rec(app, 'menu_categories', util.req(p, 'category'), 'category', 'categories.list');
  const n = util.count(app, 'SELECT COUNT(*) AS n FROM menu_items WHERE category = {:c}', { c: r.id });
  if (n > 0) throw util.fail(409, r.getString('name') + ' still has ' + n + ' item' + (n === 1 ? '' : 's') + ': move them first (archived ones too).', 'not_empty', { items: n });
  const name = r.getString('name');
  app.runInTransaction((tx) => {
    for (const m of util.findMany(tx, 'menus', '1=1', '', 0)) {
      const cats = M().parse(m.getString('categories'), []) || [];
      if (cats.indexOf(r.id) < 0) continue;
      m.set('categories', cats.filter((x) => x !== r.id));
      tx.save(m);
    }
    for (const w of util.findMany(tx, 'price_windows', '1=1', '', 0)) {
      const sc = M().parse(w.getString('scope'), {}) || {};
      if (!Array.isArray(sc.categories) || sc.categories.indexOf(r.id) < 0) continue;
      sc.categories = sc.categories.filter((x) => x !== r.id);
      w.set('scope', sc);
      tx.save(w);
    }
    tx.delete(tx.findRecordById('menu_categories', r.id));
  });
  L('lib_audit').note(ctx, { collection: 'menu_categories', record: r.id, summary: 'Deleted the category ' + name });
  return { deleted: r.id, name: name };
}

/* ------------------------------------------------------------- modifiers */

function groupUsage(app, groupId) {
  let used = 0;
  let live = 0;
  for (const r of u().rows(app, "SELECT status FROM menu_items WHERE EXISTS (SELECT 1 FROM json_each(menu_items.modifier_groups) WHERE value = {:g}) AND status != 'archived'", { status: '' }, { g: groupId })) {
    used++;
    if (r.status === 'live') live++;
  }
  return { used: used, live: live };
}

/** Options of a group payload: [{ id?, name, price (major, may be negative), kitchen_label, item, allergens, default }]. */
function readOptions(ctx, raw, outletId) {
  const util = u();
  const app = ctx.app;
  if (!Array.isArray(raw)) throw util.fail(400, 'options must be a JSON list of { name, price, kitchen_label, item, allergens, default }.', 'invalid_param', { param: 'options' });
  if (raw.length > 100) throw util.fail(400, 'At most 100 options in a group.', 'invalid_param', { param: 'options' });
  const ccy = M().currency(app);
  const known = L('lib_countries')
    .allergens(M().outletInfo(app, outletId).allergen_list || 'eu14')
    .map((a) => a.code);
  return raw.map((o, i) => {
    const where = 'options item ' + (i + 1);
    util.keysOnly(o, ['id', 'name', 'price', 'delta_minor', 'kitchen_label', 'item', 'allergens', 'default'], where);
    const name = util.squash(String((o && o.name) || ''));
    if (name === '') throw util.fail(400, where + ': name is required.', 'missing_param', { param: 'options' });
    let delta = 0;
    if (o.delta_minor !== undefined && o.delta_minor !== null && o.delta_minor !== '') {
      if (!Number.isInteger(Number(o.delta_minor))) throw util.fail(400, where + ': delta_minor is a whole number.', 'invalid_param', { param: 'options' });
      delta = Number(o.delta_minor);
    } else if (o.price !== undefined && o.price !== null && o.price !== '') {
      const v = L('lib_money').toMinor(String(o.price), ccy, true);
      if (v === null) throw util.fail(400, where + ': price must be an amount in ' + ccy + ', e.g. 2.00 or -1.00.', 'invalid_amount', { param: 'options' });
      delta = v;
    }
    let item = '';
    if (o.item) {
      const it = M().itemById(app, String(o.item));
      if (it === null) throw util.fail(404, where + ': no menu item ' + o.item + '.', 'not_found', { param: 'options' });
      item = it.id;
    }
    const allergens = Array.isArray(o.allergens) ? o.allergens.map(String) : [];
    for (const a of allergens) if (known.indexOf(a) < 0) throw util.fail(400, where + ': unknown allergen "' + a + '". Codes: ' + known.join(', ') + '.', 'invalid_param', { param: 'options' });
    return { id: o.id ? String(o.id) : '', name: util.clip(name, 80), kitchen_label: util.clip(util.squash(String(o.kitchen_label || '')), 80), delta_minor: delta, item: item, allergens: allergens, default: o.default === true || o.default === 'true', sort: (i + 1) * 10 };
  });
}

function readGroup(ctx, p, cur) {
  const util = u();
  const set = {};
  if (util.has(p, 'name')) {
    const v = util.squash(util.text(p, 'name', 80, ''));
    if (v === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
    set.name = v;
  }
  if (util.has(p, 'kitchen_name')) set.kitchen_name = util.squash(util.text(p, 'kitchen_name', 80, ''));
  for (const k of ['min', 'max', 'free']) if (util.has(p, k) && p[k] !== '') set[k] = util.int(p, k, 0, 0, 99);
  const min = set.min !== undefined ? set.min : cur ? cur.min : 0;
  const max = set.max !== undefined ? set.max : cur ? cur.max : 0;
  if (max > 0 && min > max) throw util.fail(400, 'min (' + min + ') cannot be more than max (' + max + ').', 'invalid_param', { param: 'min' });
  return set;
}

function groupView(app, g) {
  const all = M().groupsByIds(app, [g.id]);
  const x = all.groups[0];
  const use = groupUsage(app, g.id);
  return Object.assign({}, x, { options: all.options, used_by: use.used, live: use.live > 0 });
}

function optionsOf(app, groupId) {
  return u()
    .findMany(app, 'modifier_options', 'group = {:g}', 'sort', 0, { g: groupId })
    .map((o) => ({ id: o.id, name: o.getString('name'), kitchen_label: o.getString('kitchen_label'), delta_minor: o.getInt('delta_minor'), item: o.getString('item'), allergens: M().parse(o.getString('allergens'), []), default: o.getBool('default'), sort: o.getInt('sort') }));
}

/** Replace a group's options with a list (ids kept, new ones added, missing ones removed). */
function writeOptions(app, groupId, list) {
  const util = u();
  const old = util.findMany(app, 'modifier_options', 'group = {:g}', '', 0, { g: groupId });
  const keep = {};
  for (const o of list) if (o.id) keep[o.id] = true;
  for (const r of old) if (!keep[r.id]) app.delete(r);
  for (const o of list) {
    let r = o.id ? util.byId(app, 'modifier_options', o.id) : null;
    if (r !== null && r.getString('group') !== groupId) throw util.fail(400, 'The option ' + o.id + ' belongs to another group.', 'invalid_param', { param: 'options' });
    if (r === null) {
      r = util.newRecord(app, 'modifier_options');
      if (o.id && /^[a-z0-9]{15}$/.test(o.id)) r.set('id', o.id);
    }
    r.set('group', groupId);
    r.set('name', o.name);
    r.set('kitchen_label', o.kitchen_label || '');
    r.set('delta_minor', o.delta_minor || 0);
    r.set('item', o.item || '');
    r.set('allergens', o.allergens || []);
    r.set('default', o.default === true);
    r.set('sort', o.sort || 0);
    app.save(r);
  }
}

function modifiersList(ctx) {
  const app = ctx.app;
  const all = M().groupsAll(app);
  const used = {};
  const live = {};
  for (const it of M().itemsWhere(app, "status != 'archived'", {})) for (const g of it.groups) {
    used[g] = (used[g] || 0) + 1;
    if (it.status === 'live') live[g] = true;
  }
  const byGroup = {};
  for (const o of all.options) (byGroup[o.group] = byGroup[o.group] || []).push(o);
  return { groups: all.groups.map((g) => Object.assign({}, g, { options: byGroup[g.id] || [], used_by: used[g.id] || 0, live: live[g.id] === true })) };
}

function groupAdd(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  if (util.squash(util.str(p, 'name', '')) === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
  const set = readGroup(ctx, p, null);
  const opts = util.has(p, 'options') && p.options !== '' ? readOptions(ctx, util.list(p, 'options'), o.id) : [];
  let id = '';
  app.runInTransaction((tx) => {
    const r = util.newRecord(tx, 'modifier_groups');
    r.set('min', 0);
    r.set('max', 0);
    r.set('free', 0);
    r.set('sort', nextSort(tx, 'modifier_groups'));
    for (const k of Object.keys(set)) r.set(k, set[k]);
    tx.save(r);
    writeOptions(tx, r.id, opts.map((x) => Object.assign({}, x, { id: '' })));
    id = r.id;
  });
  L('lib_audit').note(ctx, { collection: 'modifier_groups', record: id, summary: 'Added the modifier group ' + set.name + ' (' + opts.length + ' options)' });
  return { id: id, name: set.name, group: groupView(app, app.findRecordById('modifier_groups', id)), undo: { collection: 'modifier_groups', id: id, created: true } };
}

function groupChange(ctx, p, how) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const r = rec(app, 'modifier_groups', util.req(p, 'group'), 'group', 'modifiers.list');
  const use = groupUsage(app, r.id);
  if (ctx.isAgent && how === 'update' && use.live > 0) throw util.fail(409, r.getString('name') + ' is used by ' + use.live + ' item(s) on sale: change it with modifiers.change (a proposal).', 'live_group', { group: r.id });
  const cur = { name: r.getString('name'), kitchen_name: r.getString('kitchen_name'), min: r.getInt('min'), max: r.getInt('max'), free: r.getInt('free') };
  const set = readGroup(ctx, p, cur);
  const opts = util.has(p, 'options') && p.options !== '' ? readOptions(ctx, util.list(p, 'options'), o.id) : undefined;
  const keys = changedKeys(cur, set);
  const oldOpts = optionsOf(app, r.id);
  const optsChanged = opts !== undefined && !same(oldOpts.map((x) => [x.id, x.name, x.kitchen_label, x.delta_minor, x.item, x.allergens, x.default]), opts.map((x) => [x.id, x.name, x.kitchen_label, x.delta_minor, x.item, x.allergens, x.default]));
  if (keys.length === 0 && !optsChanged) return { id: r.id, name: cur.name, changed: [], group: groupView(app, r), undo: null };
  const before = rawOf(r, keys);
  app.runInTransaction((tx) => {
    const g = tx.findRecordById('modifier_groups', r.id);
    for (const k of keys) g.set(k, set[k]);
    tx.save(g);
    if (optsChanged) writeOptions(tx, r.id, opts);
  });
  const changed = keys.concat(optsChanged ? ['options'] : []);
  L('lib_audit').note(ctx, { collection: 'modifier_groups', record: r.id, summary: 'Changed the modifier group ' + (set.name || cur.name) + ' (' + changed.join(', ') + ')', before: Object.assign({}, before, optsChanged ? { options: oldOpts } : {}) });
  const undo = { collection: 'modifier_groups', id: r.id, before: before };
  if (optsChanged) undo.options = oldOpts;
  return { id: r.id, name: set.name || cur.name, changed: changed, group: groupView(app, app.findRecordById('modifier_groups', r.id)), undo: undo };
}

function groupUpdate(ctx, p) {
  return groupChange(ctx, p, 'update');
}
function groupChangeOp(ctx, p) {
  return groupChange(ctx, p, 'change');
}

function groupDelete(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = rec(app, 'modifier_groups', util.req(p, 'group'), 'group', 'modifiers.list');
  const name = r.getString('name');
  let n = 0;
  app.runInTransaction((tx) => {
    for (const it of util.findMany(tx, 'menu_items', 'modifier_groups ~ {:g}', '', 0, { g: r.id })) {
      const ids = M().parse(it.getString('modifier_groups'), []) || [];
      if (ids.indexOf(r.id) < 0) continue;
      it.set('modifier_groups', ids.filter((x) => x !== r.id));
      tx.save(it);
      n++;
    }
    tx.delete(tx.findRecordById('modifier_groups', r.id));
  });
  L('lib_audit').note(ctx, { collection: 'modifier_groups', record: r.id, summary: 'Deleted the modifier group ' + name + (n > 0 ? ' (taken off ' + n + ' items)' : '') });
  return { deleted: r.id, name: name, items: n };
}

function groupReorder(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ids = listOf(p, 'groups') || [];
  if (ids.length === 0) throw util.fail(400, 'Give --groups \'["id", ...]\' in the new order.', 'missing_param', { param: 'groups' });
  const items = [];
  app.runInTransaction((tx) => {
    ids.forEach((id, i) => {
      const r = util.byId(tx, 'modifier_groups', String(id));
      if (r === null) throw util.fail(404, 'No modifier group ' + id + '.', 'not_found', { param: 'groups' });
      items.push({ id: r.id, before: { sort: r.getInt('sort') } });
      r.set('sort', (i + 1) * 10);
      tx.save(r);
    });
  });
  L('lib_audit').note(ctx, { collection: 'modifier_groups', summary: 'Reordered the modifier groups' });
  return { count: ids.length, undo: { collection: 'modifier_groups', items: items } };
}

function previewGroupChange(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const r = rec(app, 'modifier_groups', util.req(p, 'group'), 'group', 'modifiers.list');
  const cur = { name: r.getString('name'), kitchen_name: r.getString('kitchen_name'), min: r.getInt('min'), max: r.getInt('max'), free: r.getInt('free') };
  const set = readGroup(ctx, p, cur);
  const fields = diffFields(cur, set);
  if (util.has(p, 'options') && p.options !== '') {
    const ccy = M().currency(app);
    const show = (list) => list.map((x) => x.name + (x.delta_minor !== 0 ? ' ' + L('lib_money').format(x.delta_minor, ccy) : '')).join(', ');
    const next = readOptions(ctx, util.list(p, 'options'), o.id);
    const old = optionsOf(app, r.id);
    if (show(old) !== show(next)) fields.push({ name: 'options', before: show(old), after: show(next) });
  }
  return { label: 'Change the modifier group ' + cur.name, target: 'modifier_groups:' + r.id, fields: fields, notes: [], risk: 'medium' };
}

/** Automatic only when no option price moves and no priced option is added. */
function guardGroupChange(ctx, p) {
  const util = u();
  if (!util.has(p, 'options') || p.options === '') return { ok: true, reasons: [] };
  const o = L('lib_outlets').outletOf(ctx, p);
  const r = rec(ctx.app, 'modifier_groups', util.req(p, 'group'), 'group', 'modifiers.list');
  const old = {};
  for (const x of optionsOf(ctx.app, r.id)) old[x.id] = x.delta_minor;
  const reasons = [];
  for (const x of readOptions(ctx, util.list(p, 'options'), o.id)) {
    if (x.id && old[x.id] !== undefined && old[x.id] !== x.delta_minor) reasons.push('The price of ' + x.name + ' changes.');
    if ((!x.id || old[x.id] === undefined) && x.delta_minor !== 0) reasons.push(x.name + ' is a new priced option.');
  }
  return { ok: reasons.length === 0, reasons: reasons };
}

/* ----------------------------------------------------------------- menus */

function readWindows(raw, name) {
  const util = u();
  if (!Array.isArray(raw)) throw util.fail(400, name + ' must be a JSON list of { days: [1..7], from: "HH:MM", to: "HH:MM" } (1 is Monday).', 'invalid_param', { param: name });
  return raw.map((w, i) => {
    util.keysOnly(w, ['days', 'from', 'to'], name + ' item ' + (i + 1));
    const days = Array.isArray(w.days) ? w.days.map(Number) : [];
    for (const d of days) if (!Number.isInteger(d) || d < 1 || d > 7) throw util.fail(400, name + ' item ' + (i + 1) + ': days are 1 (Monday) to 7 (Sunday).', 'invalid_param', { param: name });
    const from = String(w.from || '');
    const to = String(w.to || '');
    if ((from !== '' && !util.isTime(from)) || (to !== '' && !util.isTime(to))) throw util.fail(400, name + ' item ' + (i + 1) + ': from and to are HH:MM.', 'invalid_param', { param: name });
    return { days: days.filter((x, j) => days.indexOf(x) === j).sort(), from: from, to: to };
  });
}

function readChannels(p) {
  const util = u();
  const list = listOf(p, 'channels') || [];
  for (const c of list) if (M().CHANNELS.indexOf(c) < 0) throw util.fail(400, 'channels are ' + M().CHANNELS.join(', ') + ' (empty means every channel).', 'invalid_param', { param: 'channels' });
  return list.length === M().CHANNELS.length ? [] : list.filter((x, i) => list.indexOf(x) === i);
}

function readMenu(ctx, p) {
  const util = u();
  const app = ctx.app;
  const set = {};
  if (util.has(p, 'name')) {
    const v = util.squash(util.text(p, 'name', 80, ''));
    if (v === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
    set.name = v;
  }
  if (util.has(p, 'channels')) set.channels = readChannels(p);
  if (util.has(p, 'windows')) set.windows = readWindows(util.list(p, 'windows'), 'windows');
  if (util.has(p, 'categories')) {
    const ids = (listOf(p, 'categories') || []).map((x) => I().categoryRef(ctx, String(x), false).id);
    set.categories = ids.filter((x, i) => ids.indexOf(x) === i);
  }
  if (util.has(p, 'active') && p.active !== '') set.active = util.bool(p, 'active', true);
  if (util.has(p, 'sort') && p.sort !== '') set.sort = util.int(p, 'sort', 0, 0, 100000);
  return set;
}

function menuView(r) {
  const P = M().parse;
  return { id: r.id, outlet: r.getString('outlet'), name: r.getString('name'), channels: P(r.getString('channels'), []), windows: P(r.getString('windows'), []), categories: P(r.getString('categories'), []), sort: r.getInt('sort'), active: r.getBool('active') };
}

function menusList(ctx, p) {
  const o = L('lib_outlets').outletOf(ctx, p);
  const lt = M().localAt(ctx.app, o.id);
  return { menus: M().menusOf(ctx.app, o.id).map((m) => Object.assign({}, m, { open: M().menuOpen(m, lt) })), local: { day: lt.day, time: lt.time, weekday: lt.weekday } };
}

function menuAdd(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  if (util.squash(util.str(p, 'name', '')) === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
  const set = readMenu(ctx, p);
  const r = util.newRecord(app, 'menus');
  r.set('outlet', o.id);
  r.set('channels', []);
  r.set('windows', []);
  r.set('categories', []);
  r.set('active', true);
  r.set('sort', nextSort(app, 'menus', 'outlet = {:o}', { o: o.id }));
  for (const k of Object.keys(set)) r.set(k, set[k]);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'menus', record: r.id, summary: 'Added the menu ' + r.getString('name'), outlet: o.id });
  return { id: r.id, name: r.getString('name'), menu: menuView(r), undo: { collection: 'menus', id: r.id, created: true } };
}

function menuUpdate(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = rec(app, 'menus', util.req(p, 'menu'), 'menu', 'menus.list');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  const cur = menuView(r);
  const set = readMenu(ctx, p);
  const keys = changedKeys(cur, set);
  if (keys.length === 0) return { id: r.id, name: cur.name, changed: [], menu: cur, undo: null };
  const before = rawOf(r, keys);
  for (const k of keys) r.set(k, set[k]);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'menus', record: r.id, summary: 'Changed the menu ' + r.getString('name') + ' (' + keys.join(', ') + ')', before: before, outlet: r.getString('outlet') });
  return { id: r.id, name: r.getString('name'), changed: keys, menu: menuView(r), undo: { collection: 'menus', id: r.id, before: before } };
}

function menuDelete(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = rec(app, 'menus', util.req(p, 'menu'), 'menu', 'menus.list');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  const name = r.getString('name');
  app.delete(r);
  L('lib_audit').note(ctx, { collection: 'menus', record: r.id, summary: 'Deleted the menu ' + name, outlet: r.getString('outlet') });
  return { deleted: r.id, name: name };
}

function catNames(app) {
  const out = {};
  for (const c of M().categoriesAll(app)) out[c.id] = c.name;
  return out;
}

const DAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function showMenuValue(app) {
  const names = catNames(app);
  return (v, k) => {
    if (k === 'windows') return (v || []).map((w) => (w.days && w.days.length > 0 ? w.days.map((d) => DAY_NAMES[d]).join(' ') : 'Every day') + ' ' + (w.from || '00:00') + '-' + (w.to || '24:00')).join('; ') || 'Always';
    if (k === 'categories') return (v || []).length === 0 ? 'Every category' : v.map((x) => names[x] || x).join(', ');
    if (k === 'channels') return (v || []).length === 0 ? 'Every channel' : v.join(', ');
    if (typeof v === 'boolean') return v ? 'yes' : 'no';
    return v === undefined || v === null ? '' : String(v);
  };
}

function previewMenuAdd(ctx, p) {
  const set = readMenu(ctx, p);
  return { label: 'Add the menu ' + (set.name || ''), target: '', fields: diffFields({}, set, showMenuValue(ctx.app)), notes: [], risk: 'medium' };
}

function previewMenuUpdate(ctx, p) {
  const r = rec(ctx.app, 'menus', u().req(p, 'menu'), 'menu', 'menus.list');
  const cur = menuView(r);
  return { label: 'Change the menu ' + cur.name, target: 'menus:' + r.id, fields: diffFields(cur, readMenu(ctx, p), showMenuValue(ctx.app)), notes: [], risk: 'medium' };
}

/* -------------------------------------------------------------- stations */

function readStation(ctx, p) {
  const util = u();
  const set = {};
  if (util.has(p, 'name')) {
    const v = util.squash(util.text(p, 'name', 60, ''));
    if (v === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
    set.name = v;
  }
  if (util.has(p, 'kind') && p.kind !== '') set.kind = util.oneOf(p, 'kind', M().STATION_KINDS, 'prep');
  if (util.has(p, 'print') && p.print !== '') set.print = util.bool(p, 'print', false);
  if (util.has(p, 'active') && p.active !== '') set.active = util.bool(p, 'active', true);
  if (util.has(p, 'sort') && p.sort !== '') set.sort = util.int(p, 'sort', 0, 0, 100000);
  return set;
}

function stationView(r) {
  return { id: r.id, outlet: r.getString('outlet'), name: r.getString('name'), kind: r.getString('kind'), sort: r.getInt('sort'), print: r.getBool('print'), active: r.getBool('active') };
}

function stationsListOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const stations = M().stationsAll(app);
  const cats = M().categoriesAll(app);
  const catCount = {};
  for (const c of cats) {
    const s = M().routeOf(c, o.id, stations);
    if (s !== '') catCount[s] = (catCount[s] || 0) + 1;
  }
  const all = util.bool(p, 'all', false);
  return { stations: M().stationList(app, o.id).filter((s) => all || s.active).map((s) => Object.assign({}, s, { categories: catCount[s.id] || 0 })), default_station: M().defaultStation(o.id, stations) };
}

function stationAdd(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  if (util.squash(util.str(p, 'name', '')) === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
  const set = readStation(ctx, p);
  const dup = util.one(app, 'SELECT id FROM stations WHERE outlet = {:o} AND LOWER(name) = LOWER({:n}) AND active = TRUE', { id: '' }, { o: o.id, n: set.name });
  if (dup !== null) throw util.fail(409, 'There is already a station called "' + set.name + '" here.', 'duplicate', { station: dup.id });
  const r = util.newRecord(app, 'stations');
  r.set('outlet', o.id);
  r.set('kind', 'prep');
  r.set('print', false);
  r.set('active', true);
  r.set('sort', nextSort(app, 'stations', 'outlet = {:o}', { o: o.id }));
  for (const k of Object.keys(set)) r.set(k, set[k]);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'stations', record: r.id, summary: 'Added the station ' + r.getString('name'), outlet: o.id });
  return { id: r.id, name: r.getString('name'), station: stationView(r), undo: { collection: 'stations', id: r.id, created: true } };
}

function stationUpdate(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = rec(app, 'stations', util.req(p, 'station'), 'station', 'stations.list');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  const cur = stationView(r);
  const set = readStation(ctx, p);
  const keys = changedKeys(cur, set);
  if (keys.length === 0) return { id: r.id, name: cur.name, changed: [], station: cur, undo: null };
  const before = rawOf(r, keys);
  for (const k of keys) r.set(k, set[k]);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'stations', record: r.id, summary: 'Changed the station ' + r.getString('name') + ' (' + keys.join(', ') + ')', before: before, outlet: r.getString('outlet') });
  return { id: r.id, name: r.getString('name'), changed: keys, station: stationView(r), undo: { collection: 'stations', id: r.id, before: before } };
}

/** Stations are never deleted (kitchen tickets keep pointing to them): removing switches one off, and what routed there goes to the outlet's default. */
function stationRemove(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = rec(app, 'stations', util.req(p, 'station'), 'station', 'stations.list');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  if (!r.getBool('active')) return { id: r.id, name: r.getString('name'), removed: false };
  const left = util.count(app, 'SELECT COUNT(*) AS n FROM stations WHERE outlet = {:o} AND active = TRUE AND id != {:id}', { o: r.getString('outlet'), id: r.id });
  if (left === 0) throw util.fail(409, 'An outlet keeps at least one station: add another first.', 'last_station');
  r.set('active', false);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'stations', record: r.id, summary: 'Removed the station ' + r.getString('name'), outlet: r.getString('outlet') });
  return { id: r.id, name: r.getString('name'), removed: true };
}

function previewStationAdd(ctx, p) {
  const set = readStation(ctx, p);
  return { label: 'Add the station ' + (set.name || ''), target: '', fields: diffFields({}, set), notes: [], risk: 'low' };
}
function previewStationUpdate(ctx, p) {
  const r = rec(ctx.app, 'stations', u().req(p, 'station'), 'station', 'stations.list');
  return { label: 'Change the station ' + r.getString('name'), target: 'stations:' + r.id, fields: diffFields(stationView(r), readStation(ctx, p)), notes: [], risk: 'medium' };
}

/** Every new outlet starts with a Kitchen and a Bar station (renamed or removed in Routing). */
function onOutlet(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const outletId = payload && payload.outlet;
  if (!outletId || util.count(app, 'SELECT COUNT(*) AS n FROM stations WHERE outlet = {:o}', { o: outletId }) > 0) return null;
  const made = [];
  for (const s of [
    ['Kitchen', 'prep', 10],
    ['Bar', 'bar', 20],
  ]) {
    const r = util.newRecord(app, 'stations');
    r.set('outlet', outletId);
    r.set('name', s[0]);
    r.set('kind', s[1]);
    r.set('sort', s[2]);
    r.set('print', false);
    r.set('active', true);
    app.save(r);
    made.push(r.id);
  }
  return { stations: made };
}

/* --------------------------------------------------------------- courses */

function readCourse(ctx, p) {
  const util = u();
  const set = {};
  if (util.has(p, 'name')) {
    const v = util.squash(util.text(p, 'name', 60, ''));
    if (v === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
    set.name = v;
  }
  if (util.has(p, 'sort') && p.sort !== '') set.sort = util.int(p, 'sort', 0, 0, 100000);
  return set;
}

function coursesListOp(ctx) {
  const app = ctx.app;
  const used = {};
  for (const r of u().rows(app, "SELECT course, COUNT(*) AS n FROM menu_categories WHERE course != '' GROUP BY course", { course: '', n: 0 })) used[r.course] = (used[r.course] || 0) + r.n;
  for (const r of u().rows(app, "SELECT course, COUNT(*) AS n FROM menu_items WHERE course != '' GROUP BY course", { course: '', n: 0 })) used[r.course] = (used[r.course] || 0) + r.n;
  return { courses: M().coursesList(app).map((c) => Object.assign({}, c, { used: used[c.code] || 0 })) };
}

function courseAdd(ctx, p) {
  const util = u();
  const app = ctx.app;
  const set = readCourse(ctx, p);
  if (set.name === undefined) throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
  let code = util.str(p, 'code', '');
  if (code === '') code = util.slug(set.name).replace(/-/g, '_').slice(0, 30);
  if (!/^[a-z][a-z0-9_]{0,29}$/.test(code)) throw util.fail(400, 'code is lower case letters, digits and _ starting with a letter, e.g. sharing.', 'invalid_param', { param: 'code' });
  if (util.one(app, 'SELECT id FROM courses WHERE code = {:c}', { id: '' }, { c: code }) !== null) throw util.fail(409, 'There is already a course with the code ' + code + '.', 'duplicate', { param: 'code' });
  const r = util.newRecord(app, 'courses');
  r.set('code', code);
  r.set('name', set.name);
  r.set('sort', set.sort !== undefined ? set.sort : nextSort(app, 'courses'));
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'courses', record: r.id, summary: 'Added the course ' + set.name });
  return { id: r.id, code: code, name: set.name, undo: { collection: 'courses', id: r.id, created: true } };
}

function courseRec(app, ref) {
  const util = u();
  const r = String(ref || '').trim();
  const row = util.one(app, 'SELECT id FROM courses WHERE id = {:r} OR code = {:r} OR LOWER(name) = LOWER({:r})', { id: '' }, { r: r });
  if (row === null) throw util.fail(404, 'No course "' + r + '". Run courses.list.', 'not_found', { param: 'course' });
  return app.findRecordById('courses', row.id);
}

function courseUpdate(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = courseRec(app, util.req(p, 'course'));
  const cur = { name: r.getString('name'), sort: r.getInt('sort') };
  const set = readCourse(ctx, p);
  const keys = changedKeys(cur, set);
  if (keys.length === 0) return { id: r.id, code: r.getString('code'), changed: [], undo: null };
  const before = rawOf(r, keys);
  for (const k of keys) r.set(k, set[k]);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'courses', record: r.id, summary: 'Changed the course ' + r.getString('name'), before: before });
  return { id: r.id, code: r.getString('code'), name: r.getString('name'), changed: keys, undo: { collection: 'courses', id: r.id, before: before } };
}

function courseDelete(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = courseRec(app, util.req(p, 'course'));
  const code = r.getString('code');
  const n = util.count(app, 'SELECT COUNT(*) AS n FROM menu_categories WHERE course = {:c}', { c: code }) + util.count(app, "SELECT COUNT(*) AS n FROM menu_items WHERE course = {:c} AND status != 'archived'", { c: code });
  if (n > 0) throw util.fail(409, r.getString('name') + ' is the course of ' + n + ' categories or items: change them first.', 'in_use', { used: n });
  app.delete(r);
  L('lib_audit').note(ctx, { collection: 'courses', record: r.id, summary: 'Deleted the course ' + r.getString('name') });
  return { deleted: r.id, code: code };
}

function previewCourseAdd(ctx, p) {
  return { label: 'Add the course ' + u().str(p, 'name', ''), target: '', fields: diffFields({}, readCourse(ctx, p)), notes: [], risk: 'low' };
}
function previewCourseUpdate(ctx, p) {
  const r = courseRec(ctx.app, u().req(p, 'course'));
  return { label: 'Change the course ' + r.getString('name'), target: 'courses:' + r.id, fields: diffFields({ name: r.getString('name'), sort: r.getInt('sort') }, readCourse(ctx, p)), notes: [], risk: 'low' };
}

/* --------------------------------------------------------- price windows */

/** Price window params: pct (a discount in percent, e.g. 20 or 12.5) or amount (major units off each item). */
function readWindow(ctx, p) {
  const util = u();
  const app = ctx.app;
  const set = {};
  if (util.has(p, 'name')) {
    const v = util.squash(util.text(p, 'name', 80, ''));
    if (v === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
    set.name = v;
  }
  if (util.has(p, 'days')) {
    const days = (listOf(p, 'days') || []).map(Number);
    for (const d of days) if (!Number.isInteger(d) || d < 1 || d > 7) throw util.fail(400, 'days are 1 (Monday) to 7 (Sunday); empty means every day.', 'invalid_param', { param: 'days' });
    set.days = days.filter((x, i) => days.indexOf(x) === i).sort();
  }
  for (const k of ['from', 'to']) {
    if (!util.has(p, k)) continue;
    const v = util.str(p, k, '');
    if (v !== '' && !util.isTime(v)) throw util.fail(400, k + ' is HH:MM, e.g. 17:00.', 'invalid_param', { param: k });
    set[k] = v;
  }
  const hasPct = util.has(p, 'pct') && p.pct !== '';
  const hasAmt = util.has(p, 'amount') && p.amount !== '';
  if (hasPct && hasAmt) throw util.fail(400, 'Give pct or amount, not both.', 'invalid_param', { param: 'pct' });
  if (hasPct) {
    const v = util.num(p, 'pct', { min: 0, max: 100 });
    set.kind = 'pct';
    set.value = Math.round(v * 100);
  }
  if (hasAmt) {
    set.kind = 'amount';
    set.value = util.money(p, 'amount', M().currency(app), { positive: true });
  }
  const scope = {};
  if (util.has(p, 'categories')) scope.categories = (listOf(p, 'categories') || []).map((x) => I().categoryRef(ctx, String(x), false).id);
  if (util.has(p, 'items')) scope.items = (listOf(p, 'items') || []).map((x) => I().itemRef(ctx, String(x)).id);
  if (scope.categories !== undefined || scope.items !== undefined) set.scope = scope;
  if (util.has(p, 'levels')) {
    const lv = listOf(p, 'levels') || [];
    for (const l of lv) if (M().LEVELS.indexOf(l) < 0) throw util.fail(400, 'levels are ' + M().LEVELS.join(', ') + ' (empty means every price level).', 'invalid_param', { param: 'levels' });
    set.levels = lv.length === M().LEVELS.length ? [] : lv;
  }
  if (util.has(p, 'active') && p.active !== '') set.active = util.bool(p, 'active', true);
  return set;
}

function windowView(r) {
  const P = M().parse;
  const sc = P(r.getString('scope'), {}) || {};
  return { id: r.id, outlet: r.getString('outlet'), name: r.getString('name'), days: P(r.getString('days'), []), from: r.getString('from'), to: r.getString('to'), kind: r.getString('kind'), value: r.getInt('value'), scope: { categories: sc.categories || [], items: sc.items || [] }, levels: P(r.getString('levels'), []), active: r.getBool('active') };
}

function windowsListOp(ctx, p) {
  const o = L('lib_outlets').outletOf(ctx, p);
  const lt = M().localAt(ctx.app, o.id);
  return { windows: M().windowsOf(ctx.app, o.id, false).map((w) => Object.assign({}, w, { open: w.active && M().windowOpen(w, lt) })), currency: M().currency(ctx.app) };
}

function windowAdd(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const set = readWindow(ctx, p);
  if (set.name === undefined) throw util.fail(400, 'name is required, e.g. Happy hour.', 'missing_param', { param: 'name' });
  if (set.kind === undefined) throw util.fail(400, 'Give the discount: --pct 20 (percent) or --amount 2.00.', 'missing_param', { param: 'pct' });
  const r = util.newRecord(app, 'price_windows');
  r.set('outlet', o.id);
  r.set('days', []);
  r.set('scope', { categories: [], items: [] });
  r.set('levels', ['default']);
  r.set('active', true);
  for (const k of Object.keys(set)) r.set(k, set[k]);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'price_windows', record: r.id, summary: 'Added the price window ' + set.name, outlet: o.id });
  return { id: r.id, name: set.name, window: windowView(r), undo: { collection: 'price_windows', id: r.id, created: true } };
}

function windowRec(ctx, ref) {
  const r = rec(ctx.app, 'price_windows', ref, 'window', 'price-windows.list');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

function windowUpdate(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = windowRec(ctx, util.req(p, 'window'));
  const cur = windowView(r);
  const set = readWindow(ctx, p);
  if (set.scope !== undefined) set.scope = { categories: set.scope.categories !== undefined ? set.scope.categories : cur.scope.categories, items: set.scope.items !== undefined ? set.scope.items : cur.scope.items };
  const keys = changedKeys(cur, set);
  if (keys.length === 0) return { id: r.id, name: cur.name, changed: [], window: cur, undo: null };
  const before = rawOf(r, keys);
  for (const k of keys) r.set(k, set[k]);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'price_windows', record: r.id, summary: 'Changed the price window ' + r.getString('name') + ' (' + keys.join(', ') + ')', before: before, outlet: r.getString('outlet') });
  return { id: r.id, name: r.getString('name'), changed: keys, window: windowView(r), undo: { collection: 'price_windows', id: r.id, before: before } };
}

function windowDelete(ctx, p) {
  const r = windowRec(ctx, u().req(p, 'window'));
  const name = r.getString('name');
  ctx.app.delete(r);
  L('lib_audit').note(ctx, { collection: 'price_windows', record: r.id, summary: 'Deleted the price window ' + name, outlet: r.getString('outlet') });
  return { deleted: r.id, name: name };
}

function showWindowValue(app) {
  const names = catNames(app);
  const ccy = M().currency(app);
  return (v, k) => {
    if (k === 'days') return (v || []).length === 0 ? 'Every day' : v.map((d) => DAY_NAMES[d]).join(' ');
    if (k === 'scope') return (v.categories || []).length === 0 && (v.items || []).length === 0 ? 'Everything' : (v.categories || []).map((x) => names[x] || x).concat((v.items || []).map((x) => 'item ' + x)).join(', ');
    if (k === 'value') return String(v);
    if (k === 'levels') return (v || []).length === 0 ? 'Every price level' : v.join(', ');
    if (typeof v === 'boolean') return v ? 'yes' : 'no';
    return v === undefined || v === null ? '' : String(v);
  };
}

function windowWords(app, set) {
  const out = Object.assign({}, set);
  if (set.kind !== undefined) {
    out.discount = set.kind === 'pct' ? set.value / 100 + '%' : L('lib_money').format(set.value, M().currency(app));
    delete out.kind;
    delete out.value;
  }
  return out;
}

function previewWindowAdd(ctx, p) {
  const set = readWindow(ctx, p);
  return { label: 'Add the price window ' + (set.name || ''), target: '', fields: diffFields({}, windowWords(ctx.app, set), showWindowValue(ctx.app)), notes: [], risk: 'medium' };
}
function previewWindowUpdate(ctx, p) {
  const r = windowRec(ctx, u().req(p, 'window'));
  const cur = windowView(r);
  return { label: 'Change the price window ' + cur.name, target: 'price_windows:' + r.id, fields: diffFields(windowWords(ctx.app, cur), windowWords(ctx.app, readWindow(ctx, p)), showWindowValue(ctx.app)), notes: [], risk: 'medium' };
}
/** A percentage discount within the price guard may run automatically; an amount off needs a person. */
function guardWindow(ctx, p, guards) {
  const set = readWindow(ctx, p);
  const max = typeof guards.max_price_change_pct === 'number' ? guards.max_price_change_pct : 10;
  if (set.kind === 'amount') return { ok: false, reasons: ['An amount off each item needs a person.'] };
  if (set.kind === 'pct' && set.value / 100 > max) return { ok: false, reasons: ['A ' + set.value / 100 + '% discount is more than the ' + max + '% guard.'] };
  return { ok: true, reasons: [] };
}

module.exports = {
  categoriesList: categoriesList,
  categoryAdd: categoryAdd,
  categoryUpdate: categoryUpdate,
  categoryReorder: categoryReorder,
  categoryDelete: categoryDelete,
  modifiersList: modifiersList,
  groupAdd: groupAdd,
  groupUpdate: groupUpdate,
  groupChangeOp: groupChangeOp,
  groupDelete: groupDelete,
  groupReorder: groupReorder,
  previewGroupChange: previewGroupChange,
  guardGroupChange: guardGroupChange,
  writeOptions: writeOptions,
  readOptions: readOptions,
  menusList: menusList,
  menuAdd: menuAdd,
  menuUpdate: menuUpdate,
  menuDelete: menuDelete,
  previewMenuAdd: previewMenuAdd,
  previewMenuUpdate: previewMenuUpdate,
  stationsListOp: stationsListOp,
  stationAdd: stationAdd,
  stationUpdate: stationUpdate,
  stationRemove: stationRemove,
  previewStationAdd: previewStationAdd,
  previewStationUpdate: previewStationUpdate,
  onOutlet: onOutlet,
  coursesListOp: coursesListOp,
  courseAdd: courseAdd,
  courseUpdate: courseUpdate,
  courseDelete: courseDelete,
  previewCourseAdd: previewCourseAdd,
  previewCourseUpdate: previewCourseUpdate,
  windowsListOp: windowsListOp,
  windowAdd: windowAdd,
  windowUpdate: windowUpdate,
  windowDelete: windowDelete,
  previewWindowAdd: previewWindowAdd,
  previewWindowUpdate: previewWindowUpdate,
  guardWindow: guardWindow,
};
