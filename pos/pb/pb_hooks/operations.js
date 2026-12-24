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
    // GET /api/ops/app/guide (ops.pb.js)
    "app.guide": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_guide.js`).guide(app)),

    // GET /api/ops/app/status (ops.pb.js)
    "app.status": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const core = require(`${__hooks}/lib_core.js`);
        const st = core.settings(app);
        return {
          setup_done: st.getBool('setup_done'),
          business_name: st.getString('business_name'),
          currency: st.getString('currency'),
          today: u.businessDay(st.getInt('day_cutoff_hour')),
          registers: require(`${__hooks}/lib_settings.js`).listRegisters(app, false).registers,
          open_tickets: u.scalarSql(app, "SELECT COUNT(id) AS v FROM carts WHERE status IN ('parked', 'resumed')"),
          agent_tickets: u.scalarSql(app, "SELECT COUNT(id) AS v FROM carts WHERE status = 'parked' AND source = 'agent'"),
          drafts: u.scalarSql(app, "SELECT COUNT(id) AS v FROM products WHERE status = 'draft' AND archived = false"),
          imports_waiting: u.scalarSql(app, "SELECT COUNT(id) AS v FROM imports WHERE status IN ('waiting', 'reading')"),
          kitchen_open: u.scalarSql(app, "SELECT COUNT(id) AS v FROM tickets WHERE status IN ('new', 'ready')"),
          low_stock: require(`${__hooks}/lib_stock.js`).list(app, { only: 'low' }).items.length,
          products: u.scalarSql(app, "SELECT COUNT(id) AS v FROM products WHERE status = 'active' AND archived = false"),
        };
      }),

    // GET /api/ops/setup/regions (ops.pb.js)
    "setup.regions": (e) => require(`${__hooks}/lib_util.js`).handle(e, () => ({ regions: require(`${__hooks}/lib_regions.js`).list() })),

    // POST /api/ops/setup/complete (ops.pb.js)
    "setup.complete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        if (u.isAgent(e)) throw u.fail(403, 'The owner sets up the register at the counter (it creates their PIN).', 'agent_not_permitted');
        return require(`${__hooks}/lib_settings.js`).setup(e, app, p);
      }),

    // GET /api/ops/auth/me (ops.pb.js)
    "auth.me": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const auth = require(`${__hooks}/lib_auth.js`);
        const cur = auth.sessionOf(e, app);
        return { staff: cur === null ? null : auth.serializeStaff(cur.staff), expires: cur === null ? '' : cur.session.getString('expires') };
      }),

    // POST /api/ops/auth/login (ops.pb.js)
    "auth.login": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        if (u.isAgent(e)) throw u.fail(403, 'Signing in happens at the counter: PINs never pass through your AI agent.', 'agent_not_permitted');
        const core = require(`${__hooks}/lib_core.js`);
        const staff = core.staff(app, u.req(p, 'staff', '<staff id>'));
        const reg = u.str(p, 'register', '');
        return require(`${__hooks}/lib_auth.js`).login(app, staff, u.req(p, 'pin', '1234'), reg !== '' ? core.register(app, reg).id : '');
      }),

    // POST /api/ops/auth/logout (ops.pb.js)
    "auth.logout": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_auth.js`).logout(e, app)),

    // POST /api/ops/auth/first-pin (ops.pb.js)
    "auth.first-pin": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        if (u.isAgent(e)) throw u.fail(403, 'Choosing a PIN happens at the counter: PINs never pass through your AI agent.', 'agent_not_permitted');
        const core = require(`${__hooks}/lib_core.js`);
        const staff = core.staff(app, u.req(p, 'staff', '<staff id>'));
        const reg = u.str(p, 'register', '');
        return require(`${__hooks}/lib_staff.js`).firstPin(app, staff, u.req(p, 'pin', '1234'), reg !== '' ? core.register(app, reg).id : '');
      }),

    // POST /api/ops/auth/change-pin (ops.pb.js)
    "auth.change-pin": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        if (u.isAgent(e)) throw u.fail(403, 'Changing a PIN happens at the counter: PINs never pass through your AI agent.', 'agent_not_permitted');
        const cur = require(`${__hooks}/lib_auth.js`).sessionOf(e, app);
        if (cur === null) throw u.fail(401, 'Sign in with your PIN first.', 'session_required');
        return require(`${__hooks}/lib_staff.js`).changeOwnPin(app, cur.staff, u.req(p, 'current', '1234'), u.req(p, 'pin', '5678'));
      }),

    // POST /api/ops/auth/approve (ops.pb.js)
    "auth.approve": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        if (u.isAgent(e)) throw u.fail(403, 'A manager approves at the counter with their PIN.', 'agent_not_permitted');
        const auth = require(`${__hooks}/lib_auth.js`);
        const approver = require(`${__hooks}/lib_core.js`).staff(app, u.req(p, 'staff', '<manager id>'));
        return auth.approve(e, app, approver, u.req(p, 'pin', '1234'), u.oneOf(p, 'action', auth.APPROVABLE, ''), u.str(p, 'scope', ''));
      }),

    // GET /api/ops/staff/list (ops.pb.js)
    "staff.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_staff.js`).list(app, require(`${__hooks}/lib_util.js`).bool(p, 'include_inactive', false))),

    // POST /api/ops/staff/add (ops.pb.js)
    "staff.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'staff', p, null);
        return require(`${__hooks}/lib_staff.js`).add(app, p, ctx);
      }),

    // POST /api/ops/staff/update (ops.pb.js)
    "staff.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'staff', p, null);
        const rec = require(`${__hooks}/lib_core.js`).staff(app, u.req(p, 'staff', '<staff id>'));
        return require(`${__hooks}/lib_staff.js`).update(app, rec, p, ctx);
      }),

    // POST /api/ops/staff/set-pin (ops.pb.js)
    "staff.set-pin": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'staff', p, null);
        const rec = require(`${__hooks}/lib_core.js`).staff(app, u.req(p, 'staff', '<staff id>'));
        return require(`${__hooks}/lib_staff.js`).setPin(app, rec, u.req(p, 'pin', '1234'), ctx);
      }),

    // POST /api/ops/staff/reset-pin (ops.pb.js)
    "staff.reset-pin": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'staff', p, 'staff_reset');
        const rec = require(`${__hooks}/lib_core.js`).staff(app, u.req(p, 'staff', '<staff id or name>'));
        return require(`${__hooks}/lib_staff.js`).resetPin(app, rec, ctx);
      }),

    // GET /api/ops/settings/get (ops.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_settings.js`).get(app)),

    // POST /api/ops/settings/update (ops.pb.js)
    "settings.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'settings', p, 'settings_basic');
        return require(`${__hooks}/lib_settings.js`).update(e, app, p, ctx);
      }),

    // GET /api/ops/tax/list (ops.pb.js)
    "tax.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_settings.js`).listTax(app, require(`${__hooks}/lib_util.js`).bool(p, 'include_archived', false))),

    // POST /api/ops/tax/add (ops.pb.js)
    "tax.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'settings', p, null);
        return require(`${__hooks}/lib_settings.js`).saveTax(app, new Record(app.findCollectionByNameOrId('tax_classes')), p, true);
      }),

    // POST /api/ops/tax/update (ops.pb.js)
    "tax.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'settings', p, null);
        const rec = require(`${__hooks}/lib_core.js`).taxClass(app, u.req(p, 'tax_class', '<id or name>'));
        return require(`${__hooks}/lib_settings.js`).saveTax(app, rec, p, false);
      }),

    // POST /api/ops/tax/archive (ops.pb.js)
    "tax.archive": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'settings', p, null);
        const rec = require(`${__hooks}/lib_core.js`).taxClass(app, u.req(p, 'tax_class', '<id or name>'));
        return require(`${__hooks}/lib_settings.js`).archiveTax(app, rec, u.bool(p, 'archived', true));
      }),

    // GET /api/ops/tenders/list (ops.pb.js)
    "tenders.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_settings.js`).listTenders(app, require(`${__hooks}/lib_util.js`).bool(p, 'include_inactive', false))),

    // POST /api/ops/tenders/add (ops.pb.js)
    "tenders.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'settings', p, null);
        return require(`${__hooks}/lib_settings.js`).saveTender(e, app, new Record(app.findCollectionByNameOrId('tenders')), p, true);
      }),

    // POST /api/ops/tenders/update (ops.pb.js)
    "tenders.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'settings', p, null);
        const rec = require(`${__hooks}/lib_core.js`).tender(app, u.req(p, 'tender', '<id or name>'));
        return require(`${__hooks}/lib_settings.js`).saveTender(e, app, rec, p, false);
      }),

    // GET /api/ops/registers/list (ops.pb.js)
    "registers.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_settings.js`).listRegisters(app, require(`${__hooks}/lib_util.js`).bool(p, 'include_archived', false))),

    // POST /api/ops/registers/add (ops.pb.js)
    "registers.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'settings', p, null);
        return require(`${__hooks}/lib_settings.js`).saveRegister(app, new Record(app.findCollectionByNameOrId('registers')), p, true);
      }),

    // POST /api/ops/registers/update (ops.pb.js)
    "registers.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'settings', p, null);
        const rec = require(`${__hooks}/lib_core.js`).register(app, u.req(p, 'register', 'R1'));
        return require(`${__hooks}/lib_settings.js`).saveRegister(app, rec, p, false);
      }),

    // GET /api/ops/catalog/register (ops_catalog.pb.js)
    "catalog.register": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_catalog.js`).registerCatalog(app)),

    // GET /api/ops/categories/list (ops_catalog.pb.js)
    "categories.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_catalog.js`).listCategories(app)),

    // POST /api/ops/categories/add (ops_catalog.pb.js)
    "categories.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        return require(`${__hooks}/lib_catalog.js`).saveCategory(app, new Record(app.findCollectionByNameOrId('categories')), p, true, ctx);
      }),

    // POST /api/ops/categories/update (ops_catalog.pb.js)
    "categories.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const rec = require(`${__hooks}/lib_core.js`).category(app, u.req(p, 'category', '"Coffee"'));
        return require(`${__hooks}/lib_catalog.js`).saveCategory(app, rec, p, false, ctx);
      }),

    // POST /api/ops/categories/delete (ops_catalog.pb.js)
    "categories.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const rec = require(`${__hooks}/lib_core.js`).category(app, u.req(p, 'category', '"Coffee"'));
        return require(`${__hooks}/lib_catalog.js`).deleteCategory(app, rec, ctx);
      }),

    // POST /api/ops/categories/reorder (ops_catalog.pb.js)
    "categories.reorder": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const ids = (u.list(p, 'categories') || []).map((x) => require(`${__hooks}/lib_core.js`).category(app, String(x)).id);
        return require(`${__hooks}/lib_catalog.js`).reorderCategories(app, ids, ctx);
      }),

    // GET /api/ops/products/list (ops_catalog.pb.js)
    "products.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_catalog.js`).listProducts(app, p)),

    // GET /api/ops/products/get (ops_catalog.pb.js)
    "products.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        return require(`${__hooks}/lib_catalog.js`).getProduct(app, require(`${__hooks}/lib_core.js`).product(app, u.req(p, 'product', '"Latte"')));
      }),

    // POST /api/ops/products/add (ops_catalog.pb.js)
    "products.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        return require(`${__hooks}/lib_catalog.js`).saveProduct(e, app, new Record(app.findCollectionByNameOrId('products')), p, true, ctx);
      }),

    // POST /api/ops/products/update (ops_catalog.pb.js)
    "products.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const rec = require(`${__hooks}/lib_core.js`).product(app, u.req(p, 'product', '"Latte"'));
        return require(`${__hooks}/lib_catalog.js`).saveProduct(e, app, rec, p, false, ctx);
      }),

    // POST /api/ops/products/set-available (ops_catalog.pb.js)
    "products.set-available": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'sell', p, 'catalog');
        const rec = require(`${__hooks}/lib_core.js`).product(app, u.req(p, 'product', '"Latte"'));
        return require(`${__hooks}/lib_catalog.js`).setAvailable(app, rec, u.bool(p, 'available', true), ctx);
      }),

    // POST /api/ops/products/archive (ops_catalog.pb.js)
    "products.archive": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const rec = require(`${__hooks}/lib_core.js`).product(app, u.req(p, 'product', '"Latte"'));
        return require(`${__hooks}/lib_catalog.js`).setArchived(app, rec, true, ctx);
      }),

    // POST /api/ops/products/restore (ops_catalog.pb.js)
    "products.restore": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const rec = require(`${__hooks}/lib_core.js`).product(app, u.req(p, 'product', '<id>'));
        return require(`${__hooks}/lib_catalog.js`).setArchived(app, rec, false, ctx);
      }),

    // POST /api/ops/products/reorder (ops_catalog.pb.js)
    "products.reorder": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const ids = (u.list(p, 'products') || []).map((x) => require(`${__hooks}/lib_core.js`).product(app, String(x)).id);
        return require(`${__hooks}/lib_catalog.js`).reorderProducts(app, ids, u.bool(p, 'favorites', false));
      }),

    // POST /api/ops/products/approve (ops_catalog.pb.js)
    "products.approve": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        if (u.isAgent(e)) throw u.fail(403, 'Imported products are approved by a person on the Products page.', 'agent_not_permitted');
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, null);
        return require(`${__hooks}/lib_catalog.js`).reviewDrafts(app, (u.list(p, 'products') || []).map(String), true, ctx);
      }),

    // POST /api/ops/products/discard (ops_catalog.pb.js)
    "products.discard": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        return require(`${__hooks}/lib_catalog.js`).reviewDrafts(app, (u.list(p, 'products') || []).map(String), false, ctx);
      }),

    // POST /api/ops/products/import (ops_catalog.pb.js)
    "products.import": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        // What the AI agent imports waits for a person's review; a person's own import is sold at once.
        const status = ctx.actor === 'agent' ? 'draft' : u.oneOf(p, 'status', ['active', 'draft'], 'active');
        const importRef = u.str(p, 'import', '');
        if (importRef !== '') require(`${__hooks}/lib_imports.js`).mustGet(app, importRef);
        return require(`${__hooks}/lib_catalog.js`).importRows(e, app, u.list(p, 'rows'), status, importRef, ctx);
      }),

    // GET /api/ops/modifiers/list (ops_catalog.pb.js)
    "modifiers.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_catalog.js`).listGroups(app)),

    // POST /api/ops/modifiers/add-group (ops_catalog.pb.js)
    "modifiers.add-group": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        return require(`${__hooks}/lib_catalog.js`).saveGroup(app, new Record(app.findCollectionByNameOrId('modifier_groups')), p, true, ctx);
      }),

    // POST /api/ops/modifiers/update-group (ops_catalog.pb.js)
    "modifiers.update-group": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const rec = require(`${__hooks}/lib_core.js`).group(app, u.req(p, 'group', '"Milk"'));
        return require(`${__hooks}/lib_catalog.js`).saveGroup(app, rec, p, false, ctx);
      }),

    // POST /api/ops/modifiers/delete-group (ops_catalog.pb.js)
    "modifiers.delete-group": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const rec = require(`${__hooks}/lib_core.js`).group(app, u.req(p, 'group', '"Milk"'));
        return require(`${__hooks}/lib_catalog.js`).deleteGroup(app, rec, ctx);
      }),

    // POST /api/ops/modifiers/set-available (ops_catalog.pb.js)
    "modifiers.set-available": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'sell', p, 'catalog');
        const ref = u.req(p, 'option', '<option id>');
        let rec = u.byId(app, 'modifiers', ref);
        if (rec === null) {
          const groupRef = u.str(p, 'group', '');
          if (groupRef === '') throw u.fail(400, 'Give the option id, or its name with group=<group name>');
          const g = require(`${__hooks}/lib_core.js`).group(app, groupRef);
          rec = app.findRecordsByFilter('modifiers', 'modifier_group = {:g}', '', 0, 0, { g: g.id }).filter((m) => m.getString('name').toLowerCase() === ref.toLowerCase())[0] || null;
          if (rec === null) throw u.fail(404, 'No option "' + ref + '" in ' + g.getString('name'), 'not_found');
        }
        return require(`${__hooks}/lib_catalog.js`).setOptionAvailable(app, rec, u.bool(p, 'available', true), ctx);
      }),

    // GET /api/ops/discounts/list (ops_catalog.pb.js)
    "discounts.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_catalog.js`).listDiscounts(app)),

    // POST /api/ops/discounts/add (ops_catalog.pb.js)
    "discounts.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        return require(`${__hooks}/lib_catalog.js`).saveDiscount(app, new Record(app.findCollectionByNameOrId('discounts')), p, true, ctx);
      }),

    // POST /api/ops/discounts/update (ops_catalog.pb.js)
    "discounts.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const rec = require(`${__hooks}/lib_core.js`).discount(app, u.req(p, 'discount', '"Staff"'));
        return require(`${__hooks}/lib_catalog.js`).saveDiscount(app, rec, p, false, ctx);
      }),

    // POST /api/ops/discounts/delete (ops_catalog.pb.js)
    "discounts.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'catalog', p, 'catalog');
        const rec = require(`${__hooks}/lib_core.js`).discount(app, u.req(p, 'discount', '"Staff"'));
        return require(`${__hooks}/lib_catalog.js`).deleteDiscount(app, rec, ctx);
      }),

    // GET /api/ops/lookup/code (ops_catalog.pb.js)
    "lookup.code": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_catalog.js`).lookup(app, require(`${__hooks}/lib_util.js`).req(p, 'code', '9555001234567'))),

    // GET /api/ops/stock/list (ops_catalog.pb.js)
    "stock.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stock.js`).list(app, p)),

    // GET /api/ops/stock/history (ops_catalog.pb.js)
    "stock.history": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const rec = require(`${__hooks}/lib_core.js`).product(app, u.req(p, 'product', '"Latte"'));
        return require(`${__hooks}/lib_stock.js`).history(app, rec, u.int(p, 'limit', 50, 1, 500));
      }),

    // POST /api/ops/stock/receive (ops_catalog.pb.js)
    "stock.receive": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'stock', p, 'stock');
        const stock = require(`${__hooks}/lib_stock.js`);
        const rec = require(`${__hooks}/lib_core.js`).product(app, u.req(p, 'product', '"Latte"'));
        const qty = u.int(p, 'qty', null, 1, 1000000);
        if (qty === null) throw u.fail(400, 'qty is required: how many came in, e.g. qty=24');
        return stock.change(app, rec, stock.variantFor(app, rec, u.str(p, 'variant', '')), qty, 'receive', u.str(p, 'reason', 'Delivery').slice(0, 200), ctx);
      }),

    // POST /api/ops/stock/adjust (ops_catalog.pb.js)
    "stock.adjust": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'stock', p, 'stock');
        const stock = require(`${__hooks}/lib_stock.js`);
        const rec = require(`${__hooks}/lib_core.js`).product(app, u.req(p, 'product', '"Latte"'));
        const qty = u.int(p, 'qty', null, -1000000, 1000000);
        if (qty === null || qty === 0) throw u.fail(400, 'qty is required: the change, e.g. qty=-2 for two broken');
        const reason = u.squash(u.req(p, 'reason', '"Damaged"'));
        return stock.change(app, rec, stock.variantFor(app, rec, u.str(p, 'variant', '')), qty, 'adjust', reason, ctx);
      }),

    // POST /api/ops/stock/count (ops_catalog.pb.js)
    "stock.count": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'stock', p, 'stock');
        const stock = require(`${__hooks}/lib_stock.js`);
        const rec = require(`${__hooks}/lib_core.js`).product(app, u.req(p, 'product', '"Latte"'));
        const counted = u.int(p, 'counted', null, -1000000, 1000000);
        if (counted === null) throw u.fail(400, 'counted is required: how many are there, e.g. counted=18');
        return stock.count(app, rec, stock.variantFor(app, rec, u.str(p, 'variant', '')), counted, u.str(p, 'reason', '').slice(0, 200), ctx);
      }),

    // GET /api/ops/imports/list (ops_catalog.pb.js)
    "imports.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_imports.js`).list(app, p)),

    // POST /api/ops/imports/add (ops_catalog.pb.js)
    "imports.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'imports', p, 'imports');
        return require(`${__hooks}/lib_imports.js`).add(e, app, p, ctx);
      }),

    // POST /api/ops/imports/start (ops_catalog.pb.js)
    "imports.start": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'imports', p, 'imports');
        const imp = require(`${__hooks}/lib_imports.js`);
        return imp.start(app, imp.mustGet(app, u.req(p, 'import', '<import id>')));
      }),

    // POST /api/ops/imports/complete (ops_catalog.pb.js)
    "imports.complete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'imports', p, 'imports');
        const imp = require(`${__hooks}/lib_imports.js`);
        return imp.complete(app, imp.mustGet(app, u.req(p, 'import', '<import id>')), u.str(p, 'summary', ''));
      }),

    // POST /api/ops/imports/fail (ops_catalog.pb.js)
    "imports.fail": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'imports', p, 'imports');
        const imp = require(`${__hooks}/lib_imports.js`);
        return imp.failImport(app, imp.mustGet(app, u.req(p, 'import', '<import id>')), u.str(p, 'reason', ''));
      }),

    // POST /api/ops/imports/retry (ops_catalog.pb.js)
    "imports.retry": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'imports', p, 'imports');
        const imp = require(`${__hooks}/lib_imports.js`);
        return imp.retry(app, imp.mustGet(app, u.req(p, 'import', '<import id>')));
      }),

    // POST /api/ops/imports/delete (ops_catalog.pb.js)
    "imports.delete": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'imports', p, 'imports');
        const imp = require(`${__hooks}/lib_imports.js`);
        return imp.remove(app, imp.mustGet(app, u.req(p, 'import', '<import id>')));
      }),

    // GET /api/ops/tickets/list (ops_sales.pb.js)
    "tickets.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_carts.js`).list(app, p)),

    // GET /api/ops/tickets/get (ops_sales.pb.js)
    "tickets.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const carts = require(`${__hooks}/lib_carts.js`);
        return carts.serialize(app, carts.mustGet(app, require(`${__hooks}/lib_util.js`).req(p, 'ticket', '<ticket id or ref>')));
      }),

    // POST /api/ops/tickets/park (ops_sales.pb.js)
    "tickets.park": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'park', p, null);
        return require(`${__hooks}/lib_carts.js`).park(e, app, p, ctx);
      }),

    // POST /api/ops/tickets/resume (ops_sales.pb.js)
    "tickets.resume": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'park', p, null);
        const carts = require(`${__hooks}/lib_carts.js`);
        return carts.resume(app, carts.mustGet(app, u.req(p, 'ticket', '<ticket id or ref>')), u.str(p, 'register', ''), ctx);
      }),

    // POST /api/ops/tickets/release (ops_sales.pb.js)
    "tickets.release": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'park', p, null);
        const carts = require(`${__hooks}/lib_carts.js`);
        return carts.release(app, carts.mustGet(app, u.req(p, 'ticket', '<ticket id or ref>')));
      }),

    // POST /api/ops/tickets/void (ops_sales.pb.js)
    "tickets.void": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'void_ticket', p, null);
        const carts = require(`${__hooks}/lib_carts.js`);
        return carts.voidTicket(app, carts.mustGet(app, u.req(p, 'ticket', '<ticket id or ref>')), u.str(p, 'reason', ''), ctx);
      }),

    // POST /api/ops/tickets/draft (ops_sales.pb.js)
    "tickets.draft": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'park', p, 'draft');
        return require(`${__hooks}/lib_carts.js`).draft(app, p);
      }),

    // POST /api/ops/sales/finalize (ops_sales.pb.js)
    "sales.finalize": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_sales.js`).finalize(e, app, p)),

    // POST /api/ops/sales/preview (ops_sales.pb.js)
    "sales.preview": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_sales.js`).preview(app, p)),

    // GET /api/ops/sales/list (ops_sales.pb.js)
    "sales.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_sales.js`).list(app, p)),

    // GET /api/ops/sales/get (ops_sales.pb.js)
    "sales.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const sales = require(`${__hooks}/lib_sales.js`);
        return sales.get(app, sales.find(app, require(`${__hooks}/lib_util.js`).req(p, 'sale', 'R1-000123')));
      }),

    // GET /api/ops/sales/refundable (ops_sales.pb.js)
    "sales.refundable": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const sales = require(`${__hooks}/lib_sales.js`);
        return sales.refundable(app, sales.find(app, require(`${__hooks}/lib_util.js`).req(p, 'sale', 'R1-000123')));
      }),

    // GET /api/ops/sales/receipt-text (ops_sales.pb.js)
    "sales.receipt-text": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const sales = require(`${__hooks}/lib_sales.js`);
        const sale = sales.get(app, sales.find(app, require(`${__hooks}/lib_util.js`).req(p, 'sale', 'R1-000123')));
        const h = sale.header || {};
        return {
          number: sale.number,
          subject: (sale.kind === 'refund' ? 'Refund ' : 'Receipt ') + sale.number + (h.business_name ? ' from ' + h.business_name : ''),
          text: require(`${__hooks}/lib_receipt.js`).text(sale),
        };
      }),

    // POST /api/ops/receipts/email (ops_sales.pb.js)
    "receipts.email": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'reprint', p, 'receipts');
        const sales = require(`${__hooks}/lib_sales.js`);
        const sale = sales.find(app, u.req(p, 'sale', 'R1-000123'));
        const email = u.req(p, 'email', 'sam@example.com');
        if (!require(`${__hooks}/lib_customers.js`).EMAIL.test(email) || email.length > 120) throw u.fail(400, 'email must be an email address');
        if (sale.getBool('training')) throw u.fail(409, 'A training sale has no receipt to send.', 'training');
        const fired = require(`${__hooks}/agent_requests.js`).fire(app, 'receipt_email_requested', { sale_id: sale.id, email: email }, ctx.actor === 'agent' ? 'cli' : 'ui');
        require(`${__hooks}/lib_core.js`).audit(app, {
          kind: 'receipt_email',
          actor: ctx.actor,
          staff: ctx.staff ? ctx.staff.id : '',
          register: sale.getString('register'),
          ref: sale.getString('number'),
          summary: 'Receipt ' + sale.getString('number') + ' to ' + email + (fired && fired.ok ? '' : ' (not sent: ' + (fired ? fired.message : 'no answer') + ')'),
        });
        if (!fired || !fired.ok) throw u.fail(409, 'Your AI agent could not be asked to send it: ' + (fired ? fired.message : 'no answer'), (fired && fired.code) || 'trigger_refused');
        return { request: fired.id, sale: sale.getString('number'), email: email };
      }),

    // POST /api/ops/receipts/reprint (ops_sales.pb.js)
    "receipts.reprint": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'reprint', p, null);
        const sales = require(`${__hooks}/lib_sales.js`);
        const sale = sales.find(app, u.req(p, 'sale', 'R1-000123'));
        require(`${__hooks}/lib_core.js`).audit(app, { kind: 'reprint', actor: 'staff', staff: ctx.staff.id, register: sale.getString('register'), ref: sale.getString('number'), summary: 'Reprinted ' + sale.getString('number') });
        return sales.get(app, sale);
      }),

    // GET /api/ops/shifts/current (ops_sales.pb.js)
    "shifts.current": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const reg = require(`${__hooks}/lib_core.js`).register(app, require(`${__hooks}/lib_util.js`).req(p, 'register', 'R1'));
        return require(`${__hooks}/lib_shifts.js`).current(app, reg);
      }),

    // GET /api/ops/shifts/list (ops_sales.pb.js)
    "shifts.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_shifts.js`).list(app, p)),

    // GET /api/ops/shifts/report (ops_sales.pb.js)
    "shifts.report": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ref = u.req(p, 'shift', '<shift id>');
        const rec = u.byId(app, 'shifts', ref);
        if (rec === null) throw u.fail(404, 'No shift "' + ref + '". List them with shifts.list.', 'not_found');
        return require(`${__hooks}/lib_shifts.js`).report(app, rec);
      }),

    // POST /api/ops/shifts/open (ops_sales.pb.js)
    "shifts.open": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'shift', p, null);
        const reg = require(`${__hooks}/lib_core.js`).register(app, require(`${__hooks}/lib_util.js`).req(p, 'register', 'R1'));
        return require(`${__hooks}/lib_shifts.js`).open(app, reg, p, ctx);
      }),

    // POST /api/ops/shifts/close (ops_sales.pb.js)
    "shifts.close": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'shift', p, null);
        const reg = require(`${__hooks}/lib_core.js`).register(app, require(`${__hooks}/lib_util.js`).req(p, 'register', 'R1'));
        return require(`${__hooks}/lib_shifts.js`).close(app, reg, p, ctx);
      }),

    // POST /api/ops/cash/move (ops_sales.pb.js)
    "cash.move": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'cash_move', p, null);
        const reg = require(`${__hooks}/lib_core.js`).register(app, require(`${__hooks}/lib_util.js`).req(p, 'register', 'R1'));
        return require(`${__hooks}/lib_shifts.js`).cashMove(app, reg, p, ctx);
      }),

    // GET /api/ops/kitchen/list (ops_sales.pb.js)
    "kitchen.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_kitchen.js`).list(app, p)),

    // GET /api/ops/kitchen/board (ops_sales.pb.js)
    "kitchen.board": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_kitchen.js`).board(app)),

    // POST /api/ops/kitchen/bump (ops_sales.pb.js)
    "kitchen.bump": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'kitchen', p, null);
        const k = require(`${__hooks}/lib_kitchen.js`);
        return k.bump(app, k.mustGet(app, require(`${__hooks}/lib_util.js`).req(p, 'ticket', '<ticket id>')));
      }),

    // POST /api/ops/kitchen/recall (ops_sales.pb.js)
    "kitchen.recall": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'kitchen', p, null);
        const k = require(`${__hooks}/lib_kitchen.js`);
        return k.recall(app, k.mustGet(app, require(`${__hooks}/lib_util.js`).req(p, 'ticket', '<ticket id>')));
      }),

    // GET /api/ops/customers/list (ops_sales.pb.js)
    "customers.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_customers.js`).list(app, p)),

    // GET /api/ops/customers/get (ops_sales.pb.js)
    "customers.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) =>
        require(`${__hooks}/lib_customers.js`).get(app, require(`${__hooks}/lib_core.js`).customer(app, require(`${__hooks}/lib_util.js`).req(p, 'customer', '"Sam Lee"'))),
      ),

    // POST /api/ops/customers/add (ops_sales.pb.js)
    "customers.add": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'customers', p, 'customers');
        return require(`${__hooks}/lib_customers.js`).save(app, new Record(app.findCollectionByNameOrId('customers')), p, true, ctx);
      }),

    // POST /api/ops/customers/update (ops_sales.pb.js)
    "customers.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'customers', p, 'customers');
        const rec = require(`${__hooks}/lib_core.js`).customer(app, require(`${__hooks}/lib_util.js`).req(p, 'customer', '<customer id>'));
        return require(`${__hooks}/lib_customers.js`).save(app, rec, p, false, ctx);
      }),

    // POST /api/ops/customers/archive (ops_sales.pb.js)
    "customers.archive": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const ctx = require(`${__hooks}/lib_auth.js`).gate(e, app, 'customers_admin', p, 'customers_admin');
        const rec = require(`${__hooks}/lib_core.js`).customer(app, u.req(p, 'customer', '<customer id>'));
        return require(`${__hooks}/lib_customers.js`).setArchived(app, rec, u.bool(p, 'archived', true), ctx);
      }),

    // GET /api/ops/reports/summary (ops_sales.pb.js)
    "reports.summary": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'reports', p, 'reports');
        return require(`${__hooks}/lib_reports.js`).summary(app, p);
      }),

    // GET /api/ops/reports/export (ops_sales.pb.js)
    "reports.export": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'reports', p, 'reports');
        return require(`${__hooks}/lib_reports.js`).exportCsv(app, p);
      }),

    // GET /api/ops/audit/list (ops_sales.pb.js)
    "audit.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        require(`${__hooks}/lib_auth.js`).gate(e, app, 'reports', p, 'reports');
        return require(`${__hooks}/lib_audit.js`).list(app, p);
      }),
  },
};
