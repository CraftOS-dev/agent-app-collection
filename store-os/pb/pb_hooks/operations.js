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
    // GET /api/ops/app/guide (routes.pb.js)
    "app.guide": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.guide'),

    // GET /api/ops/app/status (routes.pb.js)
    "app.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.status'),

    // GET /api/ops/app/convert (routes.pb.js)
    "app.convert": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.convert'),

    // GET /api/ops/app/home (routes.pb.js)
    "app.home": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.home'),

    // GET /api/ops/app/search (routes.pb.js)
    "app.search": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.search'),

    // GET /api/ops/app/export (routes.pb.js)
    "app.export": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.export'),

    // GET /api/ops/platforms/list (routes.pb.js)
    "platforms.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'platforms.list'),

    // GET /api/ops/settings/get (routes.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.get'),

    // POST /api/ops/settings/update (routes.pb.js)
    "settings.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.update'),

    // POST /api/ops/settings/fx-refresh (routes.pb.js)
    "settings.fx-refresh": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.fx-refresh'),

    // GET /api/ops/activity/list (routes.pb.js)
    "activity.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'activity.list'),

    // GET /api/ops/shops/list (routes.pb.js)
    "shops.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shops.list'),

    // GET /api/ops/shops/get (routes.pb.js)
    "shops.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shops.get'),

    // POST /api/ops/shops/add (routes.pb.js)
    "shops.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shops.add'),

    // POST /api/ops/shops/update (routes.pb.js)
    "shops.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shops.update'),

    // POST /api/ops/shops/policies (routes.pb.js)
    "shops.policies": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shops.policies'),

    // POST /api/ops/shops/step (routes.pb.js)
    "shops.step": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shops.step'),

    // POST /api/ops/shops/sync (routes.pb.js)
    "shops.sync": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shops.sync'),

    // POST /api/ops/shops/help (routes.pb.js)
    "shops.help": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shops.help'),

    // POST /api/ops/shops/sync-finish (routes.pb.js)
    "shops.sync-finish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shops.sync-finish'),

    // GET /api/ops/products/list (routes.pb.js)
    "products.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.list'),

    // GET /api/ops/products/get (routes.pb.js)
    "products.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.get'),

    // POST /api/ops/products/add (routes.pb.js)
    "products.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.add'),

    // POST /api/ops/products/create (routes.pb.js)
    "products.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.create'),

    // POST /api/ops/products/update (routes.pb.js)
    "products.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.update'),

    // POST /api/ops/products/facts (routes.pb.js)
    "products.facts": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.facts'),

    // POST /api/ops/products/add-images (routes.pb.js)
    "products.add-images": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.add-images'),

    // POST /api/ops/products/remove-image (routes.pb.js)
    "products.remove-image": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.remove-image'),

    // POST /api/ops/products/cover (routes.pb.js)
    "products.cover": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.cover'),

    // POST /api/ops/products/remove (routes.pb.js)
    "products.remove": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.remove'),

    // POST /api/ops/products/upsert-many (routes.pb.js)
    "products.upsert-many": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.upsert-many'),

    // POST /api/ops/products/prepare (routes.pb.js)
    "products.prepare": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'products.prepare'),

    // POST /api/ops/variants/add (routes.pb.js)
    "variants.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'variants.add'),

    // POST /api/ops/variants/update (routes.pb.js)
    "variants.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'variants.update'),

    // POST /api/ops/variants/set-price (routes.pb.js)
    "variants.set-price": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'variants.set-price'),

    // POST /api/ops/variants/remove (routes.pb.js)
    "variants.remove": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'variants.remove'),

    // POST /api/ops/listings/draft (routes.pb.js)
    "listings.draft": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'listings.draft'),

    // POST /api/ops/listings/link (routes.pb.js)
    "listings.link": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'listings.link'),

    // POST /api/ops/listings/status (routes.pb.js)
    "listings.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'listings.status'),

    // POST /api/ops/listings/remove (routes.pb.js)
    "listings.remove": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'listings.remove'),

    // POST /api/ops/listings/publish (routes.pb.js)
    "listings.publish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'listings.publish'),

    // GET /api/ops/stock/overview (routes.pb.js)
    "stock.overview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.overview'),

    // GET /api/ops/stock/moves (routes.pb.js)
    "stock.moves": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.moves'),

    // POST /api/ops/stock/adjust (routes.pb.js)
    "stock.adjust": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.adjust'),

    // POST /api/ops/stock/count (routes.pb.js)
    "stock.count": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.count'),

    // GET /api/ops/stock/plan (routes.pb.js)
    "stock.plan": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.plan'),

    // POST /api/ops/stock/mark-pushed (routes.pb.js)
    "stock.mark-pushed": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.mark-pushed'),

    // POST /api/ops/stock/push (routes.pb.js)
    "stock.push": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.push'),

    // GET /api/ops/orders/list (routes.pb.js)
    "orders.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.list'),

    // GET /api/ops/orders/get (routes.pb.js)
    "orders.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.get'),

    // POST /api/ops/orders/add (routes.pb.js)
    "orders.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.add'),

    // POST /api/ops/orders/upsert-many (routes.pb.js)
    "orders.upsert-many": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.upsert-many'),

    // POST /api/ops/orders/ship (routes.pb.js)
    "orders.ship": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.ship'),

    // POST /api/ops/orders/ship-many (routes.pb.js)
    "orders.ship-many": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.ship-many'),

    // POST /api/ops/orders/deliver (routes.pb.js)
    "orders.deliver": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.deliver'),

    // POST /api/ops/orders/cancel (routes.pb.js)
    "orders.cancel": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.cancel'),

    // POST /api/ops/orders/refund (routes.pb.js)
    "orders.refund": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.refund'),

    // POST /api/ops/orders/return (routes.pb.js)
    "orders.return": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.return'),

    // POST /api/ops/orders/update (routes.pb.js)
    "orders.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.update'),

    // POST /api/ops/orders/link-line (routes.pb.js)
    "orders.link-line": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.link-line'),

    // POST /api/ops/orders/line-extra (routes.pb.js)
    "orders.line-extra": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.line-extra'),

    // POST /api/ops/orders/help (routes.pb.js)
    "orders.help": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.help'),

    // POST /api/ops/orders/track-all (routes.pb.js)
    "orders.track-all": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.track-all'),

    // POST /api/ops/shipments/update (routes.pb.js)
    "shipments.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shipments.update'),

    // GET /api/ops/inbox/list (routes.pb.js)
    "inbox.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.list'),

    // GET /api/ops/inbox/get (routes.pb.js)
    "inbox.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.get'),

    // POST /api/ops/inbox/add (routes.pb.js)
    "inbox.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.add'),

    // POST /api/ops/inbox/add-many (routes.pb.js)
    "inbox.add-many": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.add-many'),

    // POST /api/ops/inbox/draft (routes.pb.js)
    "inbox.draft": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.draft'),

    // POST /api/ops/inbox/sent (routes.pb.js)
    "inbox.sent": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.sent'),

    // POST /api/ops/inbox/send-failed (routes.pb.js)
    "inbox.send-failed": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.send-failed'),

    // POST /api/ops/inbox/note (routes.pb.js)
    "inbox.note": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.note'),

    // POST /api/ops/inbox/update (routes.pb.js)
    "inbox.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.update'),

    // POST /api/ops/inbox/ask-draft (routes.pb.js)
    "inbox.ask-draft": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.ask-draft'),

    // POST /api/ops/inbox/ask-draft-all (routes.pb.js)
    "inbox.ask-draft-all": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.ask-draft-all'),

    // GET /api/ops/customers/list (routes.pb.js)
    "customers.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'customers.list'),

    // GET /api/ops/customers/get (routes.pb.js)
    "customers.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'customers.get'),

    // POST /api/ops/customers/update (routes.pb.js)
    "customers.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'customers.update'),

    // GET /api/ops/proposals/list (routes.pb.js)
    "proposals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.list'),

    // GET /api/ops/proposals/get (routes.pb.js)
    "proposals.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.get'),

    // POST /api/ops/proposals/create (routes.pb.js)
    "proposals.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.create'),

    // POST /api/ops/proposals/withdraw (routes.pb.js)
    "proposals.withdraw": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.withdraw'),

    // GET /api/ops/tasks/list (routes.pb.js)
    "tasks.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.list'),

    // GET /api/ops/tasks/recent (routes.pb.js)
    "tasks.recent": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.recent'),

    // GET /api/ops/tasks/get (routes.pb.js)
    "tasks.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.get'),

    // POST /api/ops/tasks/start (routes.pb.js)
    "tasks.start": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.start'),

    // POST /api/ops/tasks/finish (routes.pb.js)
    "tasks.finish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.finish'),

    // POST /api/ops/tasks/cancel (routes.pb.js)
    "tasks.cancel": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.cancel'),

    // GET /api/ops/chats/list (routes.pb.js)
    "chats.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'chats.list'),

    // POST /api/ops/chats/reply (routes.pb.js)
    "chats.reply": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'chats.reply'),

    // GET /api/ops/reports/overview (routes.pb.js)
    "reports.overview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.overview'),

    // GET /api/ops/reports/attention (routes.pb.js)
    "reports.attention": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.attention'),

    // GET /api/ops/reports/profit (routes.pb.js)
    "reports.profit": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.profit'),

    // POST /api/ops/imports/orders (routes.pb.js)
    "imports.orders": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'imports.orders'),

    // POST /api/ops/imports/products (routes.pb.js)
    "imports.products": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'imports.products'),

    // GET /api/ops/imports/list (routes.pb.js)
    "imports.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'imports.list'),
  },
};
