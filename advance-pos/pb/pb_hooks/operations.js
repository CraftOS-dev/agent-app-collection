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
    "app.status": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_settings.js`).status(app)),

    // GET /api/ops/setup/status (ops.pb.js)
    "setup.status": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_settings.js`).setupStatus(app)),

    // POST /api/ops/setup/complete (ops.pb.js)
    "setup.complete": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_settings.js`).setupComplete(app, ev, p)),

    // POST /api/ops/auth/unlock (ops.pb.js)
    "auth.unlock": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_auth.js`).unlock(app, p)),

    // GET /api/ops/auth/session (ops.pb.js)
    "auth.session": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const A = require(`${__hooks}/lib_auth.js`);
        const c = A.context(app, ev, p);
        return { actor: c.actor, staff: c.staff === null ? null : A.staffJson(c.staff), register: c.register === null ? null : { id: c.register.id, name: c.register.getString('name') }, role: c.role, permissions: c.perms };
      }),

    // GET /api/ops/settings/get (ops.pb.js)
    "settings.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_settings.js`).get(app);
      }),

    // POST /api/ops/settings/update (ops.pb.js)
    "settings.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_settings.js`).update(app, ev, p)),

    // POST /api/ops/permissions/update (ops.pb.js)
    "permissions.update": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const A = require(`${__hooks}/lib_auth.js`);
        return A.saveMatrix(app, A.context(app, ev, p), p);
      }),

    // GET /api/ops/registers/list (ops.pb.js)
    "registers.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_people.js`).registersList(app);
      }),

    // POST /api/ops/registers/save (ops.pb.js)
    "registers.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_people.js`).registersSave(app, ev, p)),

    // POST /api/ops/registers/focus (ops.pb.js)
    "registers.focus": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_people.js`).registersFocus(app, ev, p)),

    // GET /api/ops/display/get (ops.pb.js)
    "display.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_people.js`).display(app, p)),

    // GET /api/ops/staff/list (ops.pb.js)
    "staff.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_people.js`).staffList(app, ev, p)),

    // POST /api/ops/staff/save (ops.pb.js)
    "staff.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_people.js`).staffSave(app, ev, p)),

    // POST /api/ops/staff/clock (ops.pb.js)
    "staff.clock": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_people.js`).clock(app, ev, p)),

    // GET /api/ops/timeclock/list (ops.pb.js)
    "timeclock.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_people.js`).timeclockList(app, ev, p)),

    // POST /api/ops/timeclock/save (ops.pb.js)
    "timeclock.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_people.js`).timeclockSave(app, ev, p)),

    // GET /api/ops/catalog/register (ops.pb.js)
    "catalog.register": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_catalog.js`).registerCatalog(app);
      }),

    // GET /api/ops/categories/list (ops.pb.js)
    "categories.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_catalog.js`).categoriesList(app);
      }),

    // POST /api/ops/categories/save (ops.pb.js)
    "categories.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_catalog.js`).categoriesSave(app, ev, p)),

    // GET /api/ops/taxes/list (ops.pb.js)
    "taxes.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_catalog.js`).taxesList(app);
      }),

    // POST /api/ops/taxes/save (ops.pb.js)
    "taxes.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_catalog.js`).taxesSave(app, ev, p)),

    // GET /api/ops/modifiers/list (ops.pb.js)
    "modifiers.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_catalog.js`).modifiersList(app);
      }),

    // POST /api/ops/modifiers/save (ops.pb.js)
    "modifiers.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_catalog.js`).modifiersSave(app, ev, p)),

    // GET /api/ops/products/list (ops.pb.js)
    "products.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_catalog.js`).productsList(app, ev, p);
      }),

    // GET /api/ops/products/get (ops.pb.js)
    "products.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_catalog.js`).productsGet(app, p);
      }),

    // GET /api/ops/products/lookup (ops.pb.js)
    "products.lookup": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_catalog.js`).lookup(app, p);
      }),

    // POST /api/ops/products/save (ops.pb.js)
    "products.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_catalog.js`).productsSave(app, ev, p)),

    // POST /api/ops/products/import (ops.pb.js)
    "products.import": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_csv.js`).importProducts(app, ev, p)),

    // GET /api/ops/products/export (ops.pb.js)
    "products.export": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_csv.js`).exportProducts(app, ev, p)),

    // GET /api/ops/stock/levels (ops.pb.js)
    "stock.levels": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_stock.js`).levels(app, p);
      }),

    // POST /api/ops/stock/change (ops.pb.js)
    "stock.change": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_stock.js`).change(app, ev, p)),

    // GET /api/ops/stock/moves (ops.pb.js)
    "stock.moves": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_stock.js`).moves(app, p);
      }),

    // GET /api/ops/customers/list (ops.pb.js)
    "customers.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_customers.js`).list(app, p);
      }),

    // GET /api/ops/customers/get (ops.pb.js)
    "customers.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_customers.js`).get(app, p);
      }),

    // POST /api/ops/customers/save (ops.pb.js)
    "customers.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_customers.js`).save(app, ev, p)),

    // POST /api/ops/customers/adjust (ops.pb.js)
    "customers.adjust": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_customers.js`).adjust(app, ev, p)),

    // POST /api/ops/customers/import (ops.pb.js)
    "customers.import": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_csv.js`).importCustomers(app, ev, p)),

    // GET /api/ops/customers/export (ops.pb.js)
    "customers.export": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_csv.js`).exportCustomers(app, ev, p)),

    // GET /api/ops/giftcards/list (ops.pb.js)
    "giftcards.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_customers.js`).cardsList(app, p);
      }),

    // GET /api/ops/giftcards/get (ops.pb.js)
    "giftcards.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_customers.js`).cardsGet(app, p);
      }),

    // POST /api/ops/giftcards/save (ops.pb.js)
    "giftcards.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_customers.js`).cardsSave(app, ev, p)),

    // POST /api/ops/giftcards/adjust (ops.pb.js)
    "giftcards.adjust": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_customers.js`).cardsAdjust(app, ev, p)),

    // GET /api/ops/discounts/list (ops.pb.js)
    "discounts.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_discounts.js`).list(app, p);
      }),

    // POST /api/ops/discounts/save (ops.pb.js)
    "discounts.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_discounts.js`).save(app, ev, p)),

    // GET /api/ops/orders/list (ops.pb.js)
    "orders.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_orders.js`).list(app, ev, p)),

    // GET /api/ops/orders/get (ops.pb.js)
    "orders.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_orders.js`).get(app, ev, p)),

    // POST /api/ops/orders/add (ops.pb.js)
    "orders.add": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_orders.js`).add(app, ev, p)),

    // POST /api/ops/orders/line (ops.pb.js)
    "orders.line": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_orders.js`).updateLine(app, ev, p)),

    // POST /api/ops/orders/remove (ops.pb.js)
    "orders.remove": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_orders.js`).removeLine(app, ev, p)),

    // POST /api/ops/orders/update (ops.pb.js)
    "orders.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_orders.js`).update(app, ev, p)),

    // POST /api/ops/orders/return (ops.pb.js)
    "orders.return": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_orders.js`).startReturn(app, ev, p)),

    // POST /api/ops/orders/void (ops.pb.js)
    "orders.void": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_orders.js`).voidOrder(app, ev, p)),

    // POST /api/ops/orders/complete (ops.pb.js)
    "orders.complete": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_orders.js`).complete(app, ev, p)),

    // GET /api/ops/orders/receipt (ops.pb.js)
    "orders.receipt": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        require(`${__hooks}/lib_auth.js`).context(app, ev, p);
        return require(`${__hooks}/lib_receipt.js`).build(app, p);
      }),

    // POST /api/ops/payments/add (ops.pb.js)
    "payments.add": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_payments.js`).add(app, ev, p)),

    // POST /api/ops/payments/void (ops.pb.js)
    "payments.void": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_payments.js`).voidPayment(app, ev, p)),

    // GET /api/ops/shifts/current (ops.pb.js)
    "shifts.current": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_shifts.js`).current(app, ev, p)),

    // POST /api/ops/shifts/open (ops.pb.js)
    "shifts.open": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_shifts.js`).open(app, ev, p)),

    // POST /api/ops/shifts/cash (ops.pb.js)
    "shifts.cash": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_shifts.js`).cash(app, ev, p)),

    // POST /api/ops/shifts/close (ops.pb.js)
    "shifts.close": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_shifts.js`).close(app, ev, p)),

    // GET /api/ops/shifts/list (ops.pb.js)
    "shifts.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_shifts.js`).list(app, ev, p)),

    // GET /api/ops/shifts/get (ops.pb.js)
    "shifts.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_shifts.js`).get(app, ev, p)),

    // GET /api/ops/reports/summary (ops.pb.js)
    "reports.summary": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_reports.js`).summary(app, ev, p)),

    // GET /api/ops/reports/breakdown (ops.pb.js)
    "reports.breakdown": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_reports.js`).breakdown(app, ev, p)),

    // GET /api/ops/reports/export (ops.pb.js)
    "reports.export": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_reports.js`).exportCsv(app, ev, p)),

    // GET /api/ops/events/list (ops.pb.js)
    "events.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const A = require(`${__hooks}/lib_auth.js`);
        const c = A.context(app, ev, p);
        A.need(app, c, 'view_reports', p, { what: 'The audit log' });
        return require(`${__hooks}/lib_audit.js`).list(app, p);
      }),

    // POST /api/ops/requests/create (ops.pb.js)
    "requests.create": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_requests.js`).create(app, ev, p)),

    // GET /api/ops/requests/list (ops.pb.js)
    "requests.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_requests.js`).list(app, ev, p)),

    // GET /api/ops/requests/get (ops.pb.js)
    "requests.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_requests.js`).get(app, ev, p)),

    // POST /api/ops/requests/update (ops.pb.js)
    "requests.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_requests.js`).update(app, ev, p)),

    // POST /api/ops/records/delete (ops.pb.js)
    "records.delete": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_delete.js`).del(app, ev, p)),
  },
};
