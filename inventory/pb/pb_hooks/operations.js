/// <reference path="../pb_data/types.d.ts" />
/**
 * What runs each operation in operations.json, and what this app asks its
 * agent for.
 *
 * Each handler is one the app's screens call too, at the route named above it, so
 * a person and an agent run the same code. The adapter has checked the caller and
 * the arguments, and had a person approve a destructive call, before one runs. See
 * "An operation run by a route handler" in reference/blueprint.md.
 */
const HOOKS = typeof __hooks === "undefined" ? __dirname : __hooks; // plain Node reads this file too

module.exports = {
  // Declared in events.json: what each may carry and how often it may be asked.
  events: require(`${HOOKS}/../../events.json`).events,
  onTask: (task, a2app) => require(`${__hooks}/agent_requests.js`).follow(task, a2app.app),
  readOnly: { agent_requests: ["status", "fired_by", "claimed_by", "result", "error"] },

  handlers: {
    // POST /api/ops/app/guide (ops.pb.js)
    "app.guide": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_guide.js`).guide(app)),

    // GET /api/ops/settings/get (ops.pb.js)
    "settings.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_settings.js`).get(app)),

    // POST /api/ops/settings/update (ops.pb.js)
    "settings.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_settings.js`).update(app, p)),

    // GET /api/ops/dashboard/summary (ops.pb.js)
    "dashboard.summary": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_dashboard.js`).summary(app)),

    // GET /api/ops/lookup/code (ops.pb.js)
    "lookup.code": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const code = u.req(p, 'code', '0123456789012');
        const hit = core.lookupCode(app, code);
        if (hit === null) {
          return {
            type: 'none',
            code: code,
            message: 'Nothing has the code "' + code + '" yet. Give it to an item with items.add-barcode --item <sku> --code "' + code + '", or create the item with items.add --barcode "' + code + '".',
          };
        }
        if (hit.type === 'location') {
          const ix = require(`${__hooks}/lib_locations.js`).index(app);
          const l = ix.byId[hit.record.id];
          return { type: 'location', via: hit.via, location: { id: l.id, name: l.name, code: l.code, kind: l.kind, path: ix.path(l.id) } };
        }
        return { type: 'item', via: hit.via, item: require(`${__hooks}/lib_items.js`).get(app, hit.record) };
      }),

    // GET /api/ops/categories/list (ops.pb.js)
    "categories.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const counts = {};
        for (const r of u.rows(app, "SELECT category, COUNT(id) AS n FROM items WHERE archived = false AND category != '' GROUP BY category", { category: '', n: 0 })) counts[r.category] = r.n;
        return {
          categories: app.findRecordsByFilter('categories', '', 'sort,name', 0, 0).map((c) => ({
            id: c.id,
            name: c.getString('name'),
            icon: c.getString('icon') || 'package',
            sort: c.getInt('sort'),
            items: counts[c.id] || 0,
          })),
          icons: require(`${__hooks}/lib_icons.js`).ICONS,
        };
      }),

    // POST /api/ops/categories/add (ops.pb.js)
    "categories.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const name = u.squash(u.req(p, 'name', '"Packaging"'));
        if (u.idsNocase(app, 'categories', 'name', name, 1).length > 0) throw u.fail(400, 'There is already a category called "' + name + '"');
        const max = u.rows(app, 'SELECT IFNULL(MAX(sort), 0) AS m FROM categories', { m: 0 });
        const rec = new Record(app.findCollectionByNameOrId('categories'));
        rec.set('name', name);
        rec.set('icon', u.str(p, 'icon', ''));
        rec.set('sort', (max.length > 0 ? max[0].m : 0) + 1);
        app.save(rec);
        return { category: { id: rec.id, name: rec.getString('name'), icon: rec.getString('icon'), sort: rec.getInt('sort'), items: 0 } };
      }),

    // POST /api/ops/categories/update (ops.pb.js)
    "categories.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const rec = core.category(app, u.req(p, 'category', '"Packaging"'));
        if (u.has(p, 'name')) {
          const name = u.squash(u.str(p, 'name', ''));
          const clash = u.idsNocase(app, 'categories', 'name', name, 2).filter((id) => id !== rec.id);
          if (clash.length > 0) throw u.fail(400, 'There is already a category called "' + name + '"');
          rec.set('name', name);
        }
        if (u.has(p, 'icon')) rec.set('icon', u.str(p, 'icon', ''));
        if (u.has(p, 'sort')) rec.set('sort', u.int(p, 'sort', rec.getInt('sort'), 0, 100000));
        app.save(rec);
        return { category: { id: rec.id, name: rec.getString('name'), icon: rec.getString('icon'), sort: rec.getInt('sort') } };
      }),

    // POST /api/ops/categories/delete (ops.pb.js)
    "categories.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const rec = core.category(app, u.req(p, 'category', '"Packaging"'));
        const n = u.rows(app, 'SELECT COUNT(id) AS n FROM items WHERE category = {:c}', { n: 0 }, { c: rec.id });
        const affected = n.length > 0 ? n[0].n : 0;
        const out = { category: { id: rec.id, name: rec.getString('name') }, items_uncategorized: affected };
        if (u.bool(p, 'preview', false)) return out;
        app.runInTransaction((tx) => {
          for (const it of tx.findRecordsByFilter('items', 'category = {:c}', '', 0, 0, { c: rec.id })) {
            it.set('category', '');
            tx.save(it);
          }
          tx.delete(tx.findRecordById('categories', rec.id));
        });
        out.deleted = true;
        return out;
      }),

    // GET /api/ops/map/get (ops.pb.js)
    "map.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_map.js`).get(app)),

    // GET /api/ops/locations/list (ops.pb.js)
    "locations.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_locations.js`).tree(app)),

    // GET /api/ops/locations/get (ops.pb.js)
    "locations.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_locations.js`).get(app, core.location(app, u.req(p, 'location', 'LOC-001')));
      }),

    // POST /api/ops/locations/add (ops.pb.js)
    "locations.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const locs = require(`${__hooks}/lib_locations.js`);
        const rec = new Record(app.findCollectionByNameOrId('locations'));
        rec.set('name', u.req(p, 'name', '"Shelf A"'));
        const parent = u.str(p, 'parent', '');
        const parentRec = parent === '' ? null : core.location(app, parent, 'parent');
        rec.set('parent', parentRec === null ? '' : parentRec.id);
        const fallback = locs.defaultChildKind(parentRec === null ? '' : parentRec.getString('kind'));
        if (fallback === null && !u.has(p, 'kind')) throw u.fail(400, locs.holdsText(parentRec.getString('kind')));
        rec.set('kind', u.oneOf(p, 'kind', locs.KINDS, fallback === null ? 'other' : fallback));
        rec.set('code', u.str(p, 'code', ''));
        rec.set('notes', u.str(p, 'notes', '').slice(0, 500));
        const max = u.rows(app, 'SELECT IFNULL(MAX(sort), 0) AS m FROM locations', { m: 0 });
        rec.set('sort', (max.length > 0 ? max[0].m : 0) + 1);
        app.save(rec);
        return locs.get(app, rec);
      }),

    // POST /api/ops/locations/update (ops.pb.js)
    "locations.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const locs = require(`${__hooks}/lib_locations.js`);
        const rec = core.location(app, u.req(p, 'location', 'LOC-001'));
        if (u.has(p, 'name')) rec.set('name', u.str(p, 'name', ''));
        if (u.has(p, 'parent')) {
          const parent = u.str(p, 'parent', '');
          rec.set('parent', parent === '' ? '' : core.location(app, parent, 'parent').id);
        }
        if (u.has(p, 'kind')) rec.set('kind', u.oneOf(p, 'kind', locs.KINDS, rec.getString('kind')));
        if (u.has(p, 'code')) rec.set('code', u.str(p, 'code', ''));
        if (u.has(p, 'notes')) rec.set('notes', u.str(p, 'notes', '').slice(0, 500));
        app.save(rec);
        return locs.get(app, rec);
      }),

    // POST /api/ops/locations/place (ops.pb.js)
    "locations.place": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const map = require(`${__hooks}/lib_map.js`);
        if (u.bool(p, 'all', false)) {
          if (!u.bool(p, 'reset', false)) throw u.fail(400, 'all=true only goes with reset=true (every place back to the automatic layout)');
          return map.resetAll(app);
        }
        return map.place(app, core.location(app, u.req(p, 'location', 'LOC-001')), p);
      }),

    // POST /api/ops/locations/arrange (ops.pb.js)
    "locations.arrange": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const list = u.list(p, 'positions');
        if (list === undefined) throw u.fail(400, 'positions is required: [{"location": "LOC-001", "x": 4, "z": 2, "w": 6, "d": 4}]');
        return require(`${__hooks}/lib_map.js`).arrange(app, list);
      }),

    // POST /api/ops/locations/delete (ops.pb.js)
    "locations.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const locs = require(`${__hooks}/lib_locations.js`);
        const rec = core.location(app, u.req(p, 'location', 'LOC-001'));
        if (u.bool(p, 'preview', false)) return locs.deletePreview(app, rec);
        const out = locs.remove(app, rec);
        out.deleted = true;
        return out;
      }),

    // GET /api/ops/suppliers/list (ops.pb.js)
    "suppliers.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_suppliers.js`).list(app)),

    // GET /api/ops/suppliers/get (ops.pb.js)
    "suppliers.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_suppliers.js`).get(app, core.supplier(app, u.req(p, 'supplier', '"Acme Supply"')));
      }),

    // POST /api/ops/suppliers/add (ops.pb.js)
    "suppliers.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const sup = require(`${__hooks}/lib_suppliers.js`);
        const name = u.squash(u.req(p, 'name', '"Acme Supply"'));
        if (u.idsNocase(app, 'suppliers', 'name', name, 1).length > 0) throw u.fail(400, 'There is already a supplier called "' + name + '"');
        const rec = new Record(app.findCollectionByNameOrId('suppliers'));
        rec.set('lead_time_days', 0);
        sup.apply(rec, p);
        rec.set('name', name);
        app.save(rec);
        return sup.get(app, rec);
      }),

    // POST /api/ops/suppliers/update (ops.pb.js)
    "suppliers.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const sup = require(`${__hooks}/lib_suppliers.js`);
        const rec = core.supplier(app, u.req(p, 'supplier', '"Acme Supply"'));
        if (u.has(p, 'name')) {
          const name = u.squash(u.str(p, 'name', ''));
          const clash = u.idsNocase(app, 'suppliers', 'name', name, 2).filter((id) => id !== rec.id);
          if (clash.length > 0) throw u.fail(400, 'There is already a supplier called "' + name + '"');
        }
        sup.apply(rec, p);
        app.save(rec);
        return sup.get(app, rec);
      }),

    // POST /api/ops/suppliers/delete (ops.pb.js)
    "suppliers.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const sup = require(`${__hooks}/lib_suppliers.js`);
        const rec = core.supplier(app, u.req(p, 'supplier', '"Acme Supply"'));
        if (u.bool(p, 'preview', false)) return sup.deletePreview(app, rec);
        return sup.remove(app, rec);
      }),

    // GET /api/ops/items/list (ops_stock.pb.js)
    "items.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const f = {
          q: u.str(p, 'q', ''),
          status: u.oneOf(p, 'status', ['ok', 'low', 'out', 'over', 'reorder'], ''),
          archived: u.oneOf(p, 'archived', ['active', 'archived', 'all'], 'active'),
          sort: u.oneOf(p, 'sort', ['name', 'qty', 'value', 'updated', 'status', 'days_left'], 'name'),
          desc: u.bool(p, 'desc', false),
          limit: u.int(p, 'limit', 100, 1, 1000),
          offset: u.int(p, 'offset', 0, 0, 1000000),
        };
        const cat = u.str(p, 'category', '');
        if (cat !== '') f.category = cat === 'none' ? 'none' : core.category(app, cat).id;
        const sup = u.str(p, 'supplier', '');
        if (sup !== '') f.supplier = sup === 'none' ? 'none' : core.supplier(app, sup).id;
        const loc = u.str(p, 'location', '');
        if (loc !== '') {
          const rec = core.location(app, loc);
          const ix = require(`${__hooks}/lib_locations.js`).index(app);
          f.locations = [rec.id].concat(u.bool(p, 'include_sub', true) ? ix.descendants(rec.id) : []);
        }
        return require(`${__hooks}/lib_items.js`).list(app, f);
      }),

    // GET /api/ops/items/get (ops_stock.pb.js)
    "items.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_items.js`).get(app, core.item(app, u.req(p, 'item', 'SKU-0001')));
      }),

    // POST /api/ops/items/add (ops_stock.pb.js)
    "items.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        return { item: require(`${__hooks}/lib_items.js`).create(app, p, ev, u.actor(ev)) };
      }),

    // POST /api/ops/items/update (ops_stock.pb.js)
    "items.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const rec = core.item(app, u.req(p, 'item', 'SKU-0001'));
        return { item: require(`${__hooks}/lib_items.js`).update(app, rec, p, ev) };
      }),

    // POST /api/ops/items/delete (ops_stock.pb.js)
    "items.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const items = require(`${__hooks}/lib_items.js`);
        const rec = core.item(app, u.req(p, 'item', 'SKU-0001'));
        const out = items.deletePreview(app, rec);
        if (u.bool(p, 'preview', false)) return out;
        app.delete(rec);
        out.deleted = true;
        return out;
      }),

    // POST /api/ops/items/delete-many (ops_stock.pb.js)
    "items.delete-many": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const ids = u.list(p, 'ids') || [];
        if (ids.length === 0) throw u.fail(400, 'ids is required: a JSON list of item ids or SKUs');
        const recs = ids.map((id, i) => core.item(app, id, 'ids[' + i + ']'));
        app.runInTransaction((tx) => {
          for (const r of recs) tx.delete(tx.findRecordById('items', r.id));
        });
        return { deleted: recs.length };
      }),

    // POST /api/ops/items/set-category (ops_stock.pb.js)
    "items.set-category": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const ids = u.list(p, 'ids') || [];
        if (ids.length === 0) throw u.fail(400, 'ids is required: a JSON list of item ids or SKUs');
        const recs = ids.map((id, i) => core.item(app, id, 'ids[' + i + ']'));
        const c = u.str(p, 'category', '');
        const cat = c === '' ? '' : core.category(app, c).id;
        app.runInTransaction((tx) => {
          for (const r of recs) {
            const it = tx.findRecordById('items', r.id);
            it.set('category', cat);
            tx.save(it);
          }
        });
        return { updated: recs.length };
      }),

    // POST /api/ops/items/set-archived (ops_stock.pb.js)
    "items.set-archived": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const ids = u.list(p, 'ids') || [];
        if (ids.length === 0) throw u.fail(400, 'ids is required: a JSON list of item ids or SKUs');
        const recs = ids.map((id, i) => core.item(app, id, 'ids[' + i + ']'));
        const archived = u.bool(p, 'archived', true);
        app.runInTransaction((tx) => {
          for (const r of recs) {
            const it = tx.findRecordById('items', r.id);
            it.set('archived', archived);
            tx.save(it);
          }
        });
        return { updated: recs.length, archived: archived };
      }),

    // POST /api/ops/items/add-barcode (ops_stock.pb.js)
    "items.add-barcode": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const items = require(`${__hooks}/lib_items.js`);
        const rec = core.item(app, u.req(p, 'item', 'SKU-0001'));
        const code = u.req(p, 'code', '0123456789012');
        if (u.findOne(app, 'codes', 'code = {:c} && item = {:i}', { c: code, i: rec.id }) === null) {
          app.runInTransaction((tx) => items.addCodes(tx, rec.id, [code]));
        }
        return { item: items.get(app, rec) };
      }),

    // POST /api/ops/items/remove-barcode (ops_stock.pb.js)
    "items.remove-barcode": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const rec = core.item(app, u.req(p, 'item', 'SKU-0001'));
        const code = u.req(p, 'code', '0123456789012');
        const c = u.findOne(app, 'codes', 'code = {:c} && item = {:i}', { c: code, i: rec.id });
        if (c === null) throw u.fail(404, '"' + rec.getString('name') + '" has no barcode "' + code + '"');
        app.delete(c);
        return { item: require(`${__hooks}/lib_items.js`).get(app, rec) };
      }),

    // POST /api/ops/stock/in (ops_stock.pb.js)
    "stock.in": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_stockops.js`).single(app, p, 'in', require(`${__hooks}/lib_util.js`).actor(ev))),

    // POST /api/ops/stock/out (ops_stock.pb.js)
    "stock.out": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_stockops.js`).single(app, p, 'out', require(`${__hooks}/lib_util.js`).actor(ev))),

    // POST /api/ops/stock/move (ops_stock.pb.js)
    "stock.move": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_stockops.js`).single(app, p, 'move', require(`${__hooks}/lib_util.js`).actor(ev))),

    // POST /api/ops/stock/set (ops_stock.pb.js)
    "stock.set": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_stockops.js`).single(app, p, 'set', require(`${__hooks}/lib_util.js`).actor(ev))),

    // POST /api/ops/stock/batch (ops_stock.pb.js)
    "stock.batch": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_stockops.js`).batch(app, p, require(`${__hooks}/lib_util.js`).actor(ev))),

    // GET /api/ops/movements/list (ops_stock.pb.js)
    "movements.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const ledger = require(`${__hooks}/lib_ledger.js`);
        const f = {
          kind: u.oneOf(p, 'kind', ledger.KINDS, ''),
          reason: u.oneOf(p, 'reason', Object.keys(ledger.REASON_LABELS), ''),
          actor: u.oneOf(p, 'actor', ['you', 'agent', 'system'], ''),
          batch: u.str(p, 'batch', ''),
          ref_type: u.oneOf(p, 'ref_type', ['order', 'count', 'import'], ''),
          ref: u.str(p, 'ref', ''),
          from: u.day(p, 'from', ''),
          to: u.day(p, 'to', ''),
          q: u.str(p, 'q', ''),
          limit: u.int(p, 'limit', 25, 1, 500),
          offset: u.int(p, 'offset', 0, 0, 10000000),
        };
        const it = u.str(p, 'item', '');
        if (it !== '') f.item = core.item(app, it).id;
        const loc = u.str(p, 'location', '');
        if (loc !== '') {
          const rec = core.location(app, loc);
          const ix = require(`${__hooks}/lib_locations.js`).index(app);
          f.locations = [rec.id].concat(u.bool(p, 'include_sub', true) ? ix.descendants(rec.id) : []);
        }
        return ledger.list(app, f);
      }),

    // POST /api/ops/movements/undo (ops_stock.pb.js)
    "movements.undo": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        return require(`${__hooks}/lib_ledger.js`).undo(app, u.req(p, 'batch', '<batch id from movements.list>'), u.actor(ev));
      }),

    // POST /api/ops/movements/delete (ops_stock.pb.js)
    "movements.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const out = require(`${__hooks}/lib_ledger.js`).removeBatch(app, u.req(p, 'batch', '<batch id from movements.list>'), u.bool(p, 'preview', false));
        if (!u.bool(p, 'preview', false)) out.deleted = true;
        return out;
      }),

    // GET /api/ops/reorder/list (ops_buy.pb.js)
    "reorder.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_reorder.js`).list(app)),

    // POST /api/ops/reorder/create-orders (ops_buy.pb.js)
    "reorder.create-orders": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        return require(`${__hooks}/lib_reorder.js`).createOrders(app, u.list(p, 'items'), u.actor(ev), u.str(p, 'note', ''));
      }),

    // GET /api/ops/orders/list (ops_buy.pb.js)
    "orders.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const orders = require(`${__hooks}/lib_orders.js`);
        const f = {
          status: u.oneOf(p, 'status', ['open', 'all'].concat(orders.STATUSES), 'open'),
          q: u.str(p, 'q', ''),
          limit: u.int(p, 'limit', 100, 1, 500),
          offset: u.int(p, 'offset', 0, 0, 1000000),
        };
        const sup = u.str(p, 'supplier', '');
        if (sup !== '') f.supplier = core.supplier(app, sup).id;
        const it = u.str(p, 'item', '');
        if (it !== '') f.item = core.item(app, it).id;
        return orders.list(app, f);
      }),

    // GET /api/ops/orders/get (ops_buy.pb.js)
    "orders.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const orders = require(`${__hooks}/lib_orders.js`);
        const rec = core.order(app, u.req(p, 'order', 'PO-0001'));
        const out = orders.serialize(app, rec);
        out.documents = app.findRecordsByFilter('documents', 'po = {:o}', '-created', 20, 0, { o: rec.id }).map((d) => require(`${__hooks}/lib_docs.js`).serialize(app, d));
        out.receipts = require(`${__hooks}/lib_ledger.js`).list(app, { ref_type: 'order', ref: rec.id, limit: 200, offset: 0 }).movements;
        return out;
      }),

    // GET /api/ops/orders/text (ops_buy.pb.js)
    "orders.text": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const orders = require(`${__hooks}/lib_orders.js`);
        const rec = core.order(app, u.req(p, 'order', 'PO-0001'));
        const sup = rec.getString('supplier') !== '' ? u.byId(app, 'suppliers', rec.getString('supplier')) : null;
        return {
          number: rec.getString('number'),
          to: sup !== null ? sup.getString('email') : '',
          subject: 'Purchase order ' + rec.getString('number'),
          text: orders.text(app, rec),
        };
      }),

    // POST /api/ops/orders/create (ops_buy.pb.js)
    "orders.create": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        return require(`${__hooks}/lib_orders.js`).create(app, p, u.actor(ev));
      }),

    // POST /api/ops/orders/update (ops_buy.pb.js)
    "orders.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_orders.js`).update(app, core.order(app, u.req(p, 'order', 'PO-0001')), p);
      }),

    // POST /api/ops/orders/add-line (ops_buy.pb.js)
    "orders.add-line": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_orders.js`).addLine(app, core.order(app, u.req(p, 'order', 'PO-0001')), p);
      }),

    // POST /api/ops/orders/update-line (ops_buy.pb.js)
    "orders.update-line": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const orders = require(`${__hooks}/lib_orders.js`);
        return orders.updateLine(app, orders.lineOf(app, u.req(p, 'line', '<line id from orders.get>')), p);
      }),

    // POST /api/ops/orders/remove-line (ops_buy.pb.js)
    "orders.remove-line": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const orders = require(`${__hooks}/lib_orders.js`);
        return orders.removeLine(app, orders.lineOf(app, u.req(p, 'line', '<line id from orders.get>')));
      }),

    // POST /api/ops/orders/mark-ordered (ops_buy.pb.js)
    "orders.mark-ordered": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_orders.js`).markOrdered(app, core.order(app, u.req(p, 'order', 'PO-0001')), p);
      }),

    // POST /api/ops/orders/back-to-draft (ops_buy.pb.js)
    "orders.back-to-draft": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_orders.js`).backToDraft(app, core.order(app, u.req(p, 'order', 'PO-0001')));
      }),

    // POST /api/ops/orders/receive (ops_buy.pb.js)
    "orders.receive": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_orders.js`).receive(app, core.order(app, u.req(p, 'order', 'PO-0001')), p, u.actor(ev), { note: u.str(p, 'note', '') });
      }),

    // POST /api/ops/orders/close (ops_buy.pb.js)
    "orders.close": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_orders.js`).close(app, core.order(app, u.req(p, 'order', 'PO-0001')));
      }),

    // POST /api/ops/orders/cancel (ops_buy.pb.js)
    "orders.cancel": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_orders.js`).cancel(app, core.order(app, u.req(p, 'order', 'PO-0001')));
      }),

    // POST /api/ops/orders/reopen (ops_buy.pb.js)
    "orders.reopen": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_orders.js`).reopen(app, core.order(app, u.req(p, 'order', 'PO-0001')));
      }),

    // POST /api/ops/orders/delete (ops_buy.pb.js)
    "orders.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const orders = require(`${__hooks}/lib_orders.js`);
        const rec = core.order(app, u.req(p, 'order', 'PO-0001'));
        const out = orders.deletePreview(app, rec);
        if (u.bool(p, 'preview', false)) return out;
        app.runInTransaction((tx) => {
          for (const d of tx.findRecordsByFilter('documents', 'po = {:o}', '', 0, 0, { o: rec.id })) {
            d.set('po', '');
            tx.save(d);
          }
          tx.delete(tx.findRecordById('orders', rec.id));
        });
        out.deleted = true;
        return out;
      }),

    // GET /api/ops/counts/list (ops_counts.pb.js)
    "counts.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        return require(`${__hooks}/lib_counts.js`).list(app, {
          status: u.oneOf(p, 'status', ['counting', 'completed', 'cancelled'], ''),
          limit: u.int(p, 'limit', 50, 1, 500),
          offset: u.int(p, 'offset', 0, 0, 1000000),
        });
      }),

    // GET /api/ops/counts/get (ops_counts.pb.js)
    "counts.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_counts.js`).serialize(app, core.count(app, u.req(p, 'count', 'C-0001')), u.bool(p, 'reveal', false));
      }),

    // POST /api/ops/counts/start (ops_counts.pb.js)
    "counts.start": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_counts.js`).start(app, p)),

    // POST /api/ops/counts/set-line (ops_counts.pb.js)
    "counts.set-line": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const counts = require(`${__hooks}/lib_counts.js`);
        return counts.setLine(app, counts.lineOf(app, u.req(p, 'line', '<line id from counts.get>')), p);
      }),

    // POST /api/ops/counts/scan (ops_counts.pb.js)
    "counts.scan": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_counts.js`).scan(app, core.count(app, u.req(p, 'count', 'C-0001')), p);
      }),

    // POST /api/ops/counts/add-item (ops_counts.pb.js)
    "counts.add-item": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_counts.js`).addItem(app, core.count(app, u.req(p, 'count', 'C-0001')), p);
      }),

    // POST /api/ops/counts/remove-line (ops_counts.pb.js)
    "counts.remove-line": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const counts = require(`${__hooks}/lib_counts.js`);
        return counts.removeLine(app, counts.lineOf(app, u.req(p, 'line', '<line id from counts.get>')));
      }),

    // POST /api/ops/counts/complete (ops_counts.pb.js)
    "counts.complete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_counts.js`).complete(app, core.count(app, u.req(p, 'count', 'C-0001')), p, u.actor(ev));
      }),

    // POST /api/ops/counts/cancel (ops_counts.pb.js)
    "counts.cancel": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_counts.js`).cancel(app, core.count(app, u.req(p, 'count', 'C-0001')));
      }),

    // POST /api/ops/counts/reopen (ops_counts.pb.js)
    "counts.reopen": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        return require(`${__hooks}/lib_counts.js`).reopen(app, core.count(app, u.req(p, 'count', 'C-0001')), u.actor(ev));
      }),

    // POST /api/ops/counts/delete (ops_counts.pb.js)
    "counts.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const rec = core.count(app, u.req(p, 'count', 'C-0001'));
        const lines = require(`${__hooks}/lib_counts.js`).lines(app, rec.id).length;
        const out = { count: { id: rec.id, number: rec.getString('number'), status: rec.getString('status') }, lines: lines, adjustments_kept_in_history: rec.getString('batch') !== '' };
        if (u.bool(p, 'preview', false)) return out;
        app.delete(rec);
        out.deleted = true;
        return out;
      }),

    // GET /api/ops/documents/list (ops_buy.pb.js)
    "documents.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        return require(`${__hooks}/lib_docs.js`).list(app, u.oneOf(p, 'status', ['waiting', 'reading', 'done', 'failed'], ''), u.int(p, 'limit', 50, 1, 500));
      }),

    // POST /api/ops/documents/add (ops_buy.pb.js)
    "documents.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        const docs = require(`${__hooks}/lib_docs.js`);
        const files = u.uploadedAll(ev, 'file');
        const path = u.str(p, 'path', '');
        if (path !== '') files.push(u.localFile(path, 'path'));
        if (files.length === 0) throw u.fail(400, 'Give path (the absolute path of a photo or PDF) or upload a file');
        if (files.length > 20) throw u.fail(400, 'At most 20 documents at a time');
        const by = u.actor(ev) === 'agent' ? 'agent' : 'you';
        const made = [];
        app.runInTransaction((tx) => {
          for (const f of files) made.push(docs.store(tx, f, by).id);
        });
        return { documents: made.map((id) => docs.serialize(app, app.findRecordById('documents', id))) };
      }),

    // POST /api/ops/documents/start (ops_buy.pb.js)
    "documents.start": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const docs = require(`${__hooks}/lib_docs.js`);
        const rec = docs.mustGet(app, u.req(p, 'document', '<document id>'));
        if (rec.getString('status') === 'done') throw u.fail(400, 'This document was already recorded');
        rec.set('status', 'reading');
        rec.set('error', '');
        app.save(rec);
        return docs.serialize(app, rec);
      }),

    // POST /api/ops/documents/complete (ops_buy.pb.js)
    "documents.complete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const docs = require(`${__hooks}/lib_docs.js`);
        const rec = docs.mustGet(app, u.req(p, 'document', '<document id>'));
        rec.set('summary', u.req(p, 'summary', '"Received 3 lines on PO-0004"').slice(0, 2000));
        const o = u.str(p, 'order', '');
        rec.set('po', o === '' ? '' : core.order(app, o).id);
        const batch = u.str(p, 'batch', '');
        if (batch !== '' && require(`${__hooks}/lib_ledger.js`).batchRows(app, batch).length === 0) throw u.fail(400, 'No history entry with batch "' + batch + '"');
        rec.set('batch', batch);
        rec.set('status', 'done');
        rec.set('error', '');
        app.save(rec);
        return docs.serialize(app, rec);
      }),

    // POST /api/ops/documents/fail (ops_buy.pb.js)
    "documents.fail": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const docs = require(`${__hooks}/lib_docs.js`);
        const rec = docs.mustGet(app, u.req(p, 'document', '<document id>'));
        rec.set('status', 'failed');
        rec.set('error', u.req(p, 'reason', '"The quantities are not readable"').slice(0, 500));
        app.save(rec);
        return docs.serialize(app, rec);
      }),

    // POST /api/ops/documents/retry (ops_buy.pb.js)
    "documents.retry": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const docs = require(`${__hooks}/lib_docs.js`);
        const rec = docs.mustGet(app, u.req(p, 'document', '<document id>'));
        if (rec.getString('status') === 'done') throw u.fail(400, 'This document was already recorded');
        rec.set('status', 'waiting');
        rec.set('error', '');
        app.save(rec);
        docs.markDirty(app);
        const asked = docs.fireIfNeeded(app);
        const out = docs.serialize(app, rec);
        out.asked_agent = asked.fired === true;
        return out;
      }),

    // POST /api/ops/documents/delete (ops_buy.pb.js)
    "documents.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const docs = require(`${__hooks}/lib_docs.js`);
        const rec = docs.mustGet(app, u.req(p, 'document', '<document id>'));
        app.delete(rec);
        return { deleted: true, id: rec.id, stock_kept: rec.getString('batch') !== '' };
      }),

    // POST /api/ops/import/preview (ops_counts.pb.js)
    "import.preview": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        const im = require(`${__hooks}/lib_import.js`);
        const imp = im.source(app, p, ev);
        const opts = im.options(app, imp, p);
        const pl = im.plan(app, opts);
        imp.set('rows', pl.counts.rows);
        if (imp.getString('status') === 'previewed') imp.set('mapping', im.savedMapping(pl));
        app.save(imp);
        return im.previewOut(imp, pl, u.int(p, 'show', 50, 1, 500));
      }),

    // POST /api/ops/import/run (ops_counts.pb.js)
    "import.run": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        const im = require(`${__hooks}/lib_import.js`);
        const imp = im.source(app, p, ev);
        return im.run(app, imp, im.options(app, imp, p), u.actor(ev));
      }),

    // GET /api/ops/import/list (ops_counts.pb.js)
    "import.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        return require(`${__hooks}/lib_import.js`).list(app, u.int(p, 'limit', 50, 1, 500));
      }),

    // POST /api/ops/import/undo (ops_counts.pb.js)
    "import.undo": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        const imp = u.byId(app, 'imports', u.req(p, 'import_id', '<id from import.list>'));
        if (imp === null) throw u.fail(404, 'No import with that id.', 'List them with import.list.');
        return require(`${__hooks}/lib_import.js`).undo(app, imp, u.actor(ev));
      }),

    // POST /api/ops/import/delete (ops_counts.pb.js)
    "import.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const imp = u.byId(app, 'imports', u.req(p, 'import_id', '<id from import.list>'));
        if (imp === null) throw u.fail(404, 'No import with that id.', 'List them with import.list.');
        if (imp.getString('status') === 'imported') throw u.fail(400, 'Undo this import first (import.undo); deleting its record would leave nothing to undo it with.');
        app.delete(imp);
        return { deleted: true };
      }),

    // GET /api/ops/export/items (ops_counts.pb.js)
    "export.items": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_export.js`).items(app)),

    // GET /api/ops/export/stock (ops_counts.pb.js)
    "export.stock": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_export.js`).stock(app)),

    // GET /api/ops/export/movements (ops_counts.pb.js)
    "export.movements": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const to = u.day(p, 'to', u.today());
        const from = u.day(p, 'from', u.addDays(to, -29));
        if (from > to) throw u.fail(400, 'from must be on or before to');
        return require(`${__hooks}/lib_export.js`).movements(app, from, to);
      }),

    // GET /api/ops/export/template (ops_counts.pb.js)
    "export.template": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, () => require(`${__hooks}/lib_export.js`).template()),
  },
};
