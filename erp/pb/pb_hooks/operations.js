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
    // POST /api/ops/app/guide (routes.pb.js)
    "app.guide": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.guide'),

    // GET /api/ops/setup/status (routes.pb.js)
    "setup.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'setup.status'),

    // GET /api/ops/setup/presets (routes.pb.js)
    "setup.presets": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'setup.presets'),

    // POST /api/ops/auth/logout (routes.pb.js)
    "auth.logout": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'auth.logout'),

    // GET /api/ops/auth/me (routes.pb.js)
    "auth.me": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'auth.me'),

    // GET /api/ops/members/list (routes.pb.js)
    "members.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'members.list'),

    // GET /api/ops/members/get (routes.pb.js)
    "members.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'members.get'),

    // GET /api/ops/roles/list (routes.pb.js)
    "roles.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'roles.list'),

    // GET /api/ops/settings/get (routes.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.get'),

    // GET /api/ops/activity/list (routes.pb.js)
    "activity.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'activity.list'),

    // POST /api/ops/notes/add (routes.pb.js)
    "notes.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.add'),

    // POST /api/ops/notes/delete (routes.pb.js)
    "notes.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.delete'),

    // GET /api/ops/attachments/list (routes.pb.js)
    "attachments.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attachments.list'),

    // POST /api/ops/attachments/add (routes.pb.js)
    "attachments.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attachments.add'),

    // GET /api/ops/attachments/get (routes.pb.js)
    "attachments.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attachments.get'),

    // POST /api/ops/attachments/delete (routes.pb.js)
    "attachments.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attachments.delete'),

    // GET /api/ops/audit/list (routes.pb.js)
    "audit.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'audit.list'),

    // GET /api/ops/parties/list (routes.pb.js)
    "parties.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'parties.list'),

    // GET /api/ops/parties/get (routes.pb.js)
    "parties.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'parties.get'),

    // POST /api/ops/parties/add (routes.pb.js)
    "parties.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'parties.add'),

    // POST /api/ops/parties/update (routes.pb.js)
    "parties.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'parties.update'),

    // POST /api/ops/parties/delete (routes.pb.js)
    "parties.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'parties.delete'),

    // GET /api/ops/parties/statement (routes.pb.js)
    "parties.statement": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'parties.statement'),

    // POST /api/ops/contacts/add (routes.pb.js)
    "contacts.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'contacts.add'),

    // POST /api/ops/contacts/update (routes.pb.js)
    "contacts.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'contacts.update'),

    // POST /api/ops/contacts/delete (routes.pb.js)
    "contacts.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'contacts.delete'),

    // GET /api/ops/docs/list (routes.pb.js)
    "docs.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.list'),

    // GET /api/ops/docs/get (routes.pb.js)
    "docs.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.get'),

    // POST /api/ops/docs/create (routes.pb.js)
    "docs.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.create'),

    // POST /api/ops/docs/update (routes.pb.js)
    "docs.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.update'),

    // POST /api/ops/docs/set-lines (routes.pb.js)
    "docs.set-lines": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.set-lines'),

    // POST /api/ops/docs/add-line (routes.pb.js)
    "docs.add-line": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.add-line'),

    // POST /api/ops/docs/update-line (routes.pb.js)
    "docs.update-line": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.update-line'),

    // POST /api/ops/docs/remove-line (routes.pb.js)
    "docs.remove-line": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.remove-line'),

    // POST /api/ops/docs/post (routes.pb.js)
    "docs.post": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.post'),

    // GET /api/ops/docs/preview (routes.pb.js)
    "docs.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.preview'),

    // POST /api/ops/docs/confirm (routes.pb.js)
    "docs.confirm": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.confirm'),

    // POST /api/ops/docs/mark-sent (routes.pb.js)
    "docs.mark-sent": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.mark-sent'),

    // POST /api/ops/docs/accept (routes.pb.js)
    "docs.accept": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.accept'),

    // POST /api/ops/docs/decline (routes.pb.js)
    "docs.decline": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.decline'),

    // POST /api/ops/docs/cancel (routes.pb.js)
    "docs.cancel": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.cancel'),

    // POST /api/ops/docs/close (routes.pb.js)
    "docs.close": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.close'),

    // POST /api/ops/docs/reopen (routes.pb.js)
    "docs.reopen": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.reopen'),

    // POST /api/ops/docs/void (routes.pb.js)
    "docs.void": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.void'),

    // GET /api/ops/docs/preview-void (routes.pb.js)
    "docs.preview-void": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.preview-void'),

    // POST /api/ops/docs/convert (routes.pb.js)
    "docs.convert": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.convert'),

    // POST /api/ops/docs/duplicate (routes.pb.js)
    "docs.duplicate": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.duplicate'),

    // POST /api/ops/docs/delete (routes.pb.js)
    "docs.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.delete'),

    // GET /api/ops/docs/text (routes.pb.js)
    "docs.text": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'docs.text'),

    // GET /api/ops/items/list (routes.pb.js)
    "items.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.list'),

    // GET /api/ops/items/get (routes.pb.js)
    "items.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.get'),

    // POST /api/ops/items/add (routes.pb.js)
    "items.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.add'),

    // POST /api/ops/items/update (routes.pb.js)
    "items.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.update'),

    // POST /api/ops/items/archive (routes.pb.js)
    "items.archive": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.archive'),

    // POST /api/ops/items/delete (routes.pb.js)
    "items.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.delete'),

    // GET /api/ops/items/photo (routes.pb.js)
    "items.photo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.photo'),

    // GET /api/ops/categories/list (routes.pb.js)
    "categories.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'categories.list'),

    // POST /api/ops/categories/add (routes.pb.js)
    "categories.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'categories.add'),

    // POST /api/ops/categories/update (routes.pb.js)
    "categories.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'categories.update'),

    // POST /api/ops/categories/delete (routes.pb.js)
    "categories.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'categories.delete'),

    // GET /api/ops/warehouses/list (routes.pb.js)
    "warehouses.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'warehouses.list'),

    // POST /api/ops/warehouses/add (routes.pb.js)
    "warehouses.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'warehouses.add'),

    // POST /api/ops/warehouses/update (routes.pb.js)
    "warehouses.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'warehouses.update'),

    // POST /api/ops/warehouses/delete (routes.pb.js)
    "warehouses.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'warehouses.delete'),

    // GET /api/ops/stock/levels (routes.pb.js)
    "stock.levels": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.levels'),

    // GET /api/ops/stock/moves (routes.pb.js)
    "stock.moves": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.moves'),

    // POST /api/ops/stock/change (routes.pb.js)
    "stock.change": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.change'),

    // POST /api/ops/stock/preview-change (routes.pb.js)
    "stock.preview-change": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.preview-change'),

    // GET /api/ops/stock/changes (routes.pb.js)
    "stock.changes": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.changes'),

    // GET /api/ops/stock/change-get (routes.pb.js)
    "stock.change-get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.change-get'),

    // POST /api/ops/stock/void-change (routes.pb.js)
    "stock.void-change": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.void-change'),

    // GET /api/ops/stock/preview-void (routes.pb.js)
    "stock.preview-void": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.preview-void'),

    // GET /api/ops/reorder/list (routes.pb.js)
    "reorder.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reorder.list'),

    // POST /api/ops/reorder/create-orders (routes.pb.js)
    "reorder.create-orders": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reorder.create-orders'),

    // GET /api/ops/boms/list (routes.pb.js)
    "boms.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boms.list'),

    // GET /api/ops/boms/get (routes.pb.js)
    "boms.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boms.get'),

    // POST /api/ops/boms/add (routes.pb.js)
    "boms.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boms.add'),

    // POST /api/ops/boms/update (routes.pb.js)
    "boms.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boms.update'),

    // POST /api/ops/boms/delete (routes.pb.js)
    "boms.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boms.delete'),

    // GET /api/ops/builds/list (routes.pb.js)
    "builds.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'builds.list'),

    // GET /api/ops/builds/get (routes.pb.js)
    "builds.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'builds.get'),

    // POST /api/ops/builds/create (routes.pb.js)
    "builds.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'builds.create'),

    // POST /api/ops/builds/update (routes.pb.js)
    "builds.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'builds.update'),

    // POST /api/ops/builds/complete (routes.pb.js)
    "builds.complete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'builds.complete'),

    // GET /api/ops/builds/preview-complete (routes.pb.js)
    "builds.preview-complete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'builds.preview-complete'),

    // POST /api/ops/builds/void (routes.pb.js)
    "builds.void": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'builds.void'),

    // GET /api/ops/builds/preview-void (routes.pb.js)
    "builds.preview-void": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'builds.preview-void'),

    // POST /api/ops/builds/delete (routes.pb.js)
    "builds.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'builds.delete'),

    // GET /api/ops/payments/list (routes.pb.js)
    "payments.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.list'),

    // GET /api/ops/payments/get (routes.pb.js)
    "payments.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.get'),

    // POST /api/ops/payments/create (routes.pb.js)
    "payments.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.create'),

    // POST /api/ops/payments/update (routes.pb.js)
    "payments.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.update'),

    // POST /api/ops/payments/post (routes.pb.js)
    "payments.post": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.post'),

    // POST /api/ops/payments/record (routes.pb.js)
    "payments.record": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.record'),

    // POST /api/ops/payments/void (routes.pb.js)
    "payments.void": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.void'),

    // POST /api/ops/payments/preview-record (routes.pb.js)
    "payments.preview-record": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.preview-record'),

    // GET /api/ops/payments/preview-post (routes.pb.js)
    "payments.preview-post": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.preview-post'),

    // GET /api/ops/payments/preview-void (routes.pb.js)
    "payments.preview-void": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.preview-void'),

    // POST /api/ops/payments/delete (routes.pb.js)
    "payments.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.delete'),

    // POST /api/ops/payments/apply (routes.pb.js)
    "payments.apply": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.apply'),

    // POST /api/ops/payments/unallocate (routes.pb.js)
    "payments.unallocate": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payments.unallocate'),

    // GET /api/ops/banks/list (routes.pb.js)
    "banks.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'banks.list'),

    // GET /api/ops/banks/get (routes.pb.js)
    "banks.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'banks.get'),

    // GET /api/ops/bank/lines (routes.pb.js)
    "bank.lines": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.lines'),

    // POST /api/ops/bank/add-line (routes.pb.js)
    "bank.add-line": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.add-line'),

    // POST /api/ops/bank/delete-line (routes.pb.js)
    "bank.delete-line": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.delete-line'),

    // POST /api/ops/bank/import-preview (routes.pb.js)
    "bank.import-preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.import-preview'),

    // POST /api/ops/bank/import-run (routes.pb.js)
    "bank.import-run": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.import-run'),

    // POST /api/ops/bank/import-undo (routes.pb.js)
    "bank.import-undo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.import-undo'),

    // GET /api/ops/bank/imports (routes.pb.js)
    "bank.imports": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.imports'),

    // GET /api/ops/bank/suggest (routes.pb.js)
    "bank.suggest": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.suggest'),

    // POST /api/ops/bank/match (routes.pb.js)
    "bank.match": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.match'),

    // POST /api/ops/bank/unmatch (routes.pb.js)
    "bank.unmatch": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.unmatch'),

    // POST /api/ops/bank/create-payment (routes.pb.js)
    "bank.create-payment": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.create-payment'),

    // POST /api/ops/bank/create-entry (routes.pb.js)
    "bank.create-entry": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.create-entry'),

    // POST /api/ops/bank/transfer (routes.pb.js)
    "bank.transfer": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.transfer'),

    // GET /api/ops/bank/preview-create-payment (routes.pb.js)
    "bank.preview-create-payment": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.preview-create-payment'),

    // GET /api/ops/bank/preview-create-entry (routes.pb.js)
    "bank.preview-create-entry": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.preview-create-entry'),

    // GET /api/ops/bank/preview-transfer (routes.pb.js)
    "bank.preview-transfer": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.preview-transfer'),

    // POST /api/ops/bank/ignore (routes.pb.js)
    "bank.ignore": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.ignore'),

    // GET /api/ops/bank/reconcile-summary (routes.pb.js)
    "bank.reconcile-summary": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.reconcile-summary'),

    // GET /api/ops/accounts/list (routes.pb.js)
    "accounts.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'accounts.list'),

    // GET /api/ops/accounts/get (routes.pb.js)
    "accounts.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'accounts.get'),

    // POST /api/ops/accounts/add (routes.pb.js)
    "accounts.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'accounts.add'),

    // POST /api/ops/accounts/update (routes.pb.js)
    "accounts.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'accounts.update'),

    // POST /api/ops/accounts/delete (routes.pb.js)
    "accounts.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'accounts.delete'),

    // GET /api/ops/journals/list (routes.pb.js)
    "journals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journals.list'),

    // GET /api/ops/journals/get (routes.pb.js)
    "journals.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journals.get'),

    // POST /api/ops/journals/preview (routes.pb.js)
    "journals.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journals.preview'),

    // POST /api/ops/journals/post (routes.pb.js)
    "journals.post": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journals.post'),

    // POST /api/ops/journals/reverse (routes.pb.js)
    "journals.reverse": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journals.reverse'),

    // GET /api/ops/journals/preview-reverse (routes.pb.js)
    "journals.preview-reverse": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journals.preview-reverse'),

    // GET /api/ops/taxes/list (routes.pb.js)
    "taxes.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'taxes.list'),

    // GET /api/ops/terms/list (routes.pb.js)
    "terms.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'terms.list'),

    // GET /api/ops/currencies/list (routes.pb.js)
    "currencies.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'currencies.list'),

    // POST /api/ops/currencies/set (routes.pb.js)
    "currencies.set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'currencies.set'),

    // POST /api/ops/currencies/refresh (routes.pb.js)
    "currencies.refresh": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'currencies.refresh'),

    // GET /api/ops/reports/pnl (routes.pb.js)
    "reports.pnl": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.pnl'),

    // GET /api/ops/reports/balance-sheet (routes.pb.js)
    "reports.balance-sheet": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.balance-sheet'),

    // GET /api/ops/reports/cash-flow (routes.pb.js)
    "reports.cash-flow": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.cash-flow'),

    // GET /api/ops/reports/trial-balance (routes.pb.js)
    "reports.trial-balance": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.trial-balance'),

    // GET /api/ops/reports/ledger (routes.pb.js)
    "reports.ledger": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.ledger'),

    // GET /api/ops/reports/aging (routes.pb.js)
    "reports.aging": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.aging'),

    // GET /api/ops/reports/sales (routes.pb.js)
    "reports.sales": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.sales'),

    // GET /api/ops/reports/purchases (routes.pb.js)
    "reports.purchases": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.purchases'),

    // GET /api/ops/reports/stock (routes.pb.js)
    "reports.stock": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.stock'),

    // GET /api/ops/reports/tax (routes.pb.js)
    "reports.tax": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.tax'),

    // GET /api/ops/reports/budget (routes.pb.js)
    "reports.budget": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.budget'),

    // GET /api/ops/reports/export (routes.pb.js)
    "reports.export": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.export'),

    // GET /api/ops/close/status (routes.pb.js)
    "close.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'close.status'),

    // GET /api/ops/budgets/get (routes.pb.js)
    "budgets.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'budgets.get'),

    // POST /api/ops/budgets/set (routes.pb.js)
    "budgets.set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'budgets.set'),

    // GET /api/ops/assets/list (routes.pb.js)
    "assets.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.list'),

    // GET /api/ops/assets/get (routes.pb.js)
    "assets.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.get'),

    // POST /api/ops/assets/add (routes.pb.js)
    "assets.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.add'),

    // POST /api/ops/assets/update (routes.pb.js)
    "assets.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.update'),

    // POST /api/ops/assets/depreciate (routes.pb.js)
    "assets.depreciate": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.depreciate'),

    // GET /api/ops/assets/preview-depreciate (routes.pb.js)
    "assets.preview-depreciate": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.preview-depreciate'),

    // POST /api/ops/assets/delete (routes.pb.js)
    "assets.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.delete'),

    // GET /api/ops/departments/list (routes.pb.js)
    "departments.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'departments.list'),

    // POST /api/ops/departments/add (routes.pb.js)
    "departments.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'departments.add'),

    // POST /api/ops/departments/update (routes.pb.js)
    "departments.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'departments.update'),

    // POST /api/ops/departments/delete (routes.pb.js)
    "departments.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'departments.delete'),

    // GET /api/ops/employees/list (routes.pb.js)
    "employees.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employees.list'),

    // GET /api/ops/employees/get (routes.pb.js)
    "employees.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employees.get'),

    // POST /api/ops/employees/add (routes.pb.js)
    "employees.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employees.add'),

    // POST /api/ops/employees/update (routes.pb.js)
    "employees.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employees.update'),

    // POST /api/ops/employees/delete (routes.pb.js)
    "employees.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employees.delete'),

    // GET /api/ops/employees/org (routes.pb.js)
    "employees.org": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employees.org'),

    // GET /api/ops/leave/types (routes.pb.js)
    "leave.types": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.types'),

    // POST /api/ops/leave/type-add (routes.pb.js)
    "leave.type-add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.type-add'),

    // POST /api/ops/leave/type-update (routes.pb.js)
    "leave.type-update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.type-update'),

    // POST /api/ops/leave/type-archive (routes.pb.js)
    "leave.type-archive": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.type-archive'),

    // GET /api/ops/leave/holidays (routes.pb.js)
    "leave.holidays": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.holidays'),

    // POST /api/ops/leave/holiday-add (routes.pb.js)
    "leave.holiday-add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.holiday-add'),

    // POST /api/ops/leave/holiday-delete (routes.pb.js)
    "leave.holiday-delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.holiday-delete'),

    // GET /api/ops/leave/list (routes.pb.js)
    "leave.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.list'),

    // GET /api/ops/leave/get (routes.pb.js)
    "leave.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.get'),

    // GET /api/ops/leave/calendar (routes.pb.js)
    "leave.calendar": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.calendar'),

    // GET /api/ops/leave/balances (routes.pb.js)
    "leave.balances": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.balances'),

    // POST /api/ops/leave/adjust (routes.pb.js)
    "leave.adjust": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.adjust'),

    // GET /api/ops/claims/list (routes.pb.js)
    "claims.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.list'),

    // GET /api/ops/claims/expense-types (routes.pb.js)
    "claims.expense-types": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.expense-types'),

    // GET /api/ops/claims/get (routes.pb.js)
    "claims.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.get'),

    // GET /api/ops/claims/receipt (routes.pb.js)
    "claims.receipt": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.receipt'),

    // POST /api/ops/claims/create (routes.pb.js)
    "claims.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.create'),

    // POST /api/ops/claims/update (routes.pb.js)
    "claims.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.update'),

    // POST /api/ops/claims/add-receipt (routes.pb.js)
    "claims.add-receipt": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.add-receipt'),

    // POST /api/ops/claims/post (routes.pb.js)
    "claims.post": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.post'),

    // POST /api/ops/claims/pay (routes.pb.js)
    "claims.pay": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.pay'),

    // GET /api/ops/claims/preview-post (routes.pb.js)
    "claims.preview-post": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.preview-post'),

    // GET /api/ops/claims/preview-pay (routes.pb.js)
    "claims.preview-pay": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.preview-pay'),

    // POST /api/ops/claims/delete (routes.pb.js)
    "claims.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.delete'),

    // GET /api/ops/payroll/components (routes.pb.js)
    "payroll.components": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.components'),

    // POST /api/ops/payroll/component-add (routes.pb.js)
    "payroll.component-add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.component-add'),

    // POST /api/ops/payroll/component-update (routes.pb.js)
    "payroll.component-update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.component-update'),

    // POST /api/ops/payroll/component-delete (routes.pb.js)
    "payroll.component-delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.component-delete'),

    // POST /api/ops/payroll/assign (routes.pb.js)
    "payroll.assign": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.assign'),

    // POST /api/ops/payroll/run-create (routes.pb.js)
    "payroll.run-create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.run-create'),

    // GET /api/ops/payroll/runs (routes.pb.js)
    "payroll.runs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.runs'),

    // GET /api/ops/payroll/run-get (routes.pb.js)
    "payroll.run-get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.run-get'),

    // POST /api/ops/payroll/payslip-update (routes.pb.js)
    "payroll.payslip-update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.payslip-update'),

    // POST /api/ops/payroll/run-recompute (routes.pb.js)
    "payroll.run-recompute": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.run-recompute'),

    // POST /api/ops/payroll/run-approve (routes.pb.js)
    "payroll.run-approve": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.run-approve'),

    // POST /api/ops/payroll/run-post (routes.pb.js)
    "payroll.run-post": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.run-post'),

    // POST /api/ops/payroll/run-pay (routes.pb.js)
    "payroll.run-pay": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.run-pay'),

    // GET /api/ops/payroll/preview-post (routes.pb.js)
    "payroll.preview-post": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.preview-post'),

    // GET /api/ops/payroll/preview-pay (routes.pb.js)
    "payroll.preview-pay": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.preview-pay'),

    // POST /api/ops/payroll/run-delete (routes.pb.js)
    "payroll.run-delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.run-delete'),

    // GET /api/ops/payroll/my-payslips (routes.pb.js)
    "payroll.my-payslips": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.my-payslips'),

    // GET /api/ops/payroll/payslip-get (routes.pb.js)
    "payroll.payslip-get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.payslip-get'),

    // GET /api/ops/projects/list (routes.pb.js)
    "projects.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.list'),

    // GET /api/ops/projects/get (routes.pb.js)
    "projects.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.get'),

    // POST /api/ops/projects/add (routes.pb.js)
    "projects.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.add'),

    // POST /api/ops/projects/update (routes.pb.js)
    "projects.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.update'),

    // POST /api/ops/projects/delete (routes.pb.js)
    "projects.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.delete'),

    // GET /api/ops/projects/profit (routes.pb.js)
    "projects.profit": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.profit'),

    // GET /api/ops/projects/summary (routes.pb.js)
    "projects.summary": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.summary'),

    // GET /api/ops/tasks/list (routes.pb.js)
    "tasks.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.list'),

    // POST /api/ops/tasks/add (routes.pb.js)
    "tasks.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.add'),

    // POST /api/ops/tasks/update (routes.pb.js)
    "tasks.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.update'),

    // POST /api/ops/tasks/move (routes.pb.js)
    "tasks.move": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.move'),

    // POST /api/ops/tasks/delete (routes.pb.js)
    "tasks.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.delete'),

    // GET /api/ops/timesheets/week (routes.pb.js)
    "timesheets.week": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.week'),

    // POST /api/ops/timesheets/save-week (routes.pb.js)
    "timesheets.save-week": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.save-week'),

    // POST /api/ops/timesheets/submit (routes.pb.js)
    "timesheets.submit": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.submit'),

    // GET /api/ops/timesheets/list (routes.pb.js)
    "timesheets.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.list'),

    // POST /api/ops/timesheets/bill (routes.pb.js)
    "timesheets.bill": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.bill'),

    // GET /api/ops/home/summary (routes.pb.js)
    "home.summary": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'home.summary'),

    // GET /api/ops/home/needs (routes.pb.js)
    "home.needs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'home.needs'),

    // GET /api/ops/search/global (routes.pb.js)
    "search.global": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'search.global'),

    // GET /api/ops/proposals/list (routes.pb.js)
    "proposals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.list'),

    // GET /api/ops/proposals/get (routes.pb.js)
    "proposals.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.get'),

    // POST /api/ops/proposals/withdraw (routes.pb.js)
    "proposals.withdraw": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.withdraw'),

    // GET /api/ops/inbox/list (routes.pb.js)
    "inbox.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.list'),

    // POST /api/ops/inbox/add (routes.pb.js)
    "inbox.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.add'),

    // GET /api/ops/inbox/get (routes.pb.js)
    "inbox.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.get'),

    // POST /api/ops/inbox/start (routes.pb.js)
    "inbox.start": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.start'),

    // POST /api/ops/inbox/complete (routes.pb.js)
    "inbox.complete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.complete'),

    // POST /api/ops/inbox/fail (routes.pb.js)
    "inbox.fail": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.fail'),

    // POST /api/ops/inbox/retry (routes.pb.js)
    "inbox.retry": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.retry'),

    // POST /api/ops/inbox/delete (routes.pb.js)
    "inbox.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.delete'),

    // GET /api/ops/asks/list (routes.pb.js)
    "asks.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.list'),

    // POST /api/ops/asks/working (routes.pb.js)
    "asks.working": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.working'),

    // POST /api/ops/asks/answer (routes.pb.js)
    "asks.answer": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.answer'),

    // POST /api/ops/asks/fail (routes.pb.js)
    "asks.fail": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.fail'),

    // POST /api/ops/asks/delete (routes.pb.js)
    "asks.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.delete'),

    // POST /api/ops/marks/set (routes.pb.js)
    "marks.set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'marks.set'),

    // POST /api/ops/marks/clear (routes.pb.js)
    "marks.clear": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'marks.clear'),

    // GET /api/ops/agent/activity (routes.pb.js)
    "agent.activity": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'agent.activity'),

    // POST /api/ops/import/preview (routes.pb.js)
    "import.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'import.preview'),

    // POST /api/ops/import/run (routes.pb.js)
    "import.run": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'import.run'),

    // GET /api/ops/import/list (routes.pb.js)
    "import.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'import.list'),

    // POST /api/ops/import/undo (routes.pb.js)
    "import.undo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'import.undo'),

    // GET /api/ops/import/template (routes.pb.js)
    "import.template": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'import.template'),

    // GET /api/ops/export/csv (routes.pb.js)
    "export.csv": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'export.csv'),
  },
};
