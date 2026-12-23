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

  // Delivery platforms, payment providers and QR pages call these; lib_channels_hook.js checks each.
  publicRoutes: ["/api/channels/hook/{channel}", "/api/channels/hook/{channel}/{action}"],

  handlers: {
    // POST /api/ops/agent/ask-end (routes.pb.js)
    "agent.ask-end": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'agent.ask-end'),

    // GET /api/ops/agent/triggers (routes.pb.js)
    "agent.triggers": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'agent.triggers'),

    // GET /api/ops/allergens/list (routes.pb.js)
    "allergens.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'allergens.list'),

    // GET /api/ops/allergens/matrix (routes.pb.js)
    "allergens.matrix": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'allergens.matrix'),

    // GET /api/ops/app/guide (routes.pb.js)
    "app.guide": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.guide'),

    // GET /api/ops/app/shell (routes.pb.js)
    "app.shell": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.shell'),

    // GET /api/ops/app/status (routes.pb.js)
    "app.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.status'),

    // GET /api/ops/approve/reasons (routes.pb.js)
    "approve.reasons": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'approve.reasons'),

    // GET /api/ops/approve/rules (routes.pb.js)
    "approve.rules": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'approve.rules'),

    // GET /api/ops/areas/list (routes.pb.js)
    "areas.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'areas.list'),

    // GET /api/ops/audit/list (routes.pb.js)
    "audit.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'audit.list'),

    // GET /api/ops/auth/me (routes.pb.js)
    "auth.me": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'auth.me'),

    // GET /api/ops/availability/get (routes.pb.js)
    "availability.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'availability.get'),

    // GET /api/ops/availability/list (routes.pb.js)
    "availability.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'availability.list'),

    // GET /api/ops/board/orders (routes.pb.js)
    "board.orders": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'board.orders'),

    // GET /api/ops/booking-settings/get (routes.pb.js)
    "booking-settings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'booking-settings.get'),

    // GET /api/ops/booking-shifts/blocks (routes.pb.js)
    "booking-shifts.blocks": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'booking-shifts.blocks'),

    // GET /api/ops/booking-shifts/list (routes.pb.js)
    "booking-shifts.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'booking-shifts.list'),

    // GET /api/ops/bookings/availability (routes.pb.js)
    "bookings.availability": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bookings.availability'),

    // POST /api/ops/bookings/confirm (routes.pb.js)
    "bookings.confirm": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bookings.confirm'),

    // POST /api/ops/bookings/create (routes.pb.js)
    "bookings.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bookings.create'),

    // GET /api/ops/bookings/day (routes.pb.js)
    "bookings.day": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bookings.day'),

    // GET /api/ops/bookings/get (routes.pb.js)
    "bookings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bookings.get'),

    // GET /api/ops/bookings/list (routes.pb.js)
    "bookings.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bookings.list'),

    // POST /api/ops/bookings/note (routes.pb.js)
    "bookings.note": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bookings.note'),

    // GET /api/ops/bookings/stats (routes.pb.js)
    "bookings.stats": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bookings.stats'),

    // POST /api/ops/bookings/update (routes.pb.js)
    "bookings.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bookings.update'),

    // GET /api/ops/bookings/week (routes.pb.js)
    "bookings.week": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bookings.week'),

    // GET /api/ops/campaigns/audience (routes.pb.js)
    "campaigns.audience": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'campaigns.audience'),

    // POST /api/ops/campaigns/cancel (routes.pb.js)
    "campaigns.cancel": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'campaigns.cancel'),

    // POST /api/ops/campaigns/delete (routes.pb.js)
    "campaigns.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'campaigns.delete'),

    // GET /api/ops/campaigns/get (routes.pb.js)
    "campaigns.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'campaigns.get'),

    // GET /api/ops/campaigns/list (routes.pb.js)
    "campaigns.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'campaigns.list'),

    // POST /api/ops/campaigns/save (routes.pb.js)
    "campaigns.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'campaigns.save'),

    // POST /api/ops/campaigns/send (routes.pb.js)
    "campaigns.send": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'campaigns.send'),

    // GET /api/ops/campaigns/slow-shifts (routes.pb.js)
    "campaigns.slow-shifts": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'campaigns.slow-shifts'),

    // POST /api/ops/categories/add (routes.pb.js)
    "categories.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'categories.add'),

    // GET /api/ops/categories/list (routes.pb.js)
    "categories.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'categories.list'),

    // POST /api/ops/categories/reorder (routes.pb.js)
    "categories.reorder": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'categories.reorder'),

    // POST /api/ops/categories/update (routes.pb.js)
    "categories.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'categories.update'),

    // POST /api/ops/catering/add (routes.pb.js)
    "catering.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'catering.add'),

    // GET /api/ops/catering/get (routes.pb.js)
    "catering.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'catering.get'),

    // GET /api/ops/catering/list (routes.pb.js)
    "catering.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'catering.list'),

    // POST /api/ops/catering/update (routes.pb.js)
    "catering.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'catering.update'),

    // GET /api/ops/certificates/file (routes.pb.js)
    "certificates.file": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'certificates.file'),

    // GET /api/ops/certificates/list (routes.pb.js)
    "certificates.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'certificates.list'),

    // POST /api/ops/certificates/save (routes.pb.js)
    "certificates.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'certificates.save'),

    // POST /api/ops/channel-orders/add (routes.pb.js)
    "channel-orders.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channel-orders.add'),

    // GET /api/ops/channel-orders/get (routes.pb.js)
    "channel-orders.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channel-orders.get'),

    // GET /api/ops/channel-orders/incoming (routes.pb.js)
    "channel-orders.incoming": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channel-orders.incoming'),

    // GET /api/ops/channel-orders/list (routes.pb.js)
    "channel-orders.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channel-orders.list'),

    // GET /api/ops/channels/get (routes.pb.js)
    "channels.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channels.get'),

    // GET /api/ops/channels/list (routes.pb.js)
    "channels.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channels.list'),

    // GET /api/ops/channels/menu (routes.pb.js)
    "channels.menu": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channels.menu'),

    // GET /api/ops/channels/providers (routes.pb.js)
    "channels.providers": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channels.providers'),

    // POST /api/ops/channels/publish (routes.pb.js)
    "channels.publish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channels.publish'),

    // POST /api/ops/channels/publish-done (routes.pb.js)
    "channels.publish-done": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channels.publish-done'),

    // GET /api/ops/channels/strip (routes.pb.js)
    "channels.strip": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channels.strip'),

    // POST /api/ops/channels/sync-now (routes.pb.js)
    "channels.sync-now": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channels.sync-now'),

    // POST /api/ops/channels/update (routes.pb.js)
    "channels.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'channels.update'),

    // GET /api/ops/checklists/get (routes.pb.js)
    "checklists.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklists.get'),

    // GET /api/ops/checklists/list (routes.pb.js)
    "checklists.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklists.list'),

    // POST /api/ops/checklists/save (routes.pb.js)
    "checklists.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklists.save'),

    // GET /api/ops/checklists/starters (routes.pb.js)
    "checklists.starters": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklists.starters'),

    // POST /api/ops/checks/add-lines (routes.pb.js)
    "checks.add-lines": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checks.add-lines'),

    // POST /api/ops/checks/allergy (routes.pb.js)
    "checks.allergy": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checks.allergy'),

    // GET /api/ops/checks/get (routes.pb.js)
    "checks.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checks.get'),

    // GET /api/ops/checks/list (routes.pb.js)
    "checks.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checks.list'),

    // POST /api/ops/checks/open (routes.pb.js)
    "checks.open": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checks.open'),

    // POST /api/ops/checks/remove-line (routes.pb.js)
    "checks.remove-line": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checks.remove-line'),

    // GET /api/ops/clock/board (routes.pb.js)
    "clock.board": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'clock.board'),

    // GET /api/ops/clock/punches (routes.pb.js)
    "clock.punches": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'clock.punches'),

    // GET /api/ops/clock/state (routes.pb.js)
    "clock.state": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'clock.state'),

    // POST /api/ops/consent/reply (routes.pb.js)
    "consent.reply": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'consent.reply'),

    // POST /api/ops/consent/revoke (routes.pb.js)
    "consent.revoke": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'consent.revoke'),

    // GET /api/ops/countries/get (routes.pb.js)
    "countries.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'countries.get'),

    // GET /api/ops/countries/list (routes.pb.js)
    "countries.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'countries.list'),

    // GET /api/ops/counts/get (routes.pb.js)
    "counts.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'counts.get'),

    // GET /api/ops/counts/list (routes.pb.js)
    "counts.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'counts.list'),

    // POST /api/ops/counts/start (routes.pb.js)
    "counts.start": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'counts.start'),

    // POST /api/ops/courses/add (routes.pb.js)
    "courses.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'courses.add'),

    // GET /api/ops/courses/list (routes.pb.js)
    "courses.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'courses.list'),

    // POST /api/ops/courses/update (routes.pb.js)
    "courses.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'courses.update'),

    // POST /api/ops/days/briefing-save (routes.pb.js)
    "days.briefing-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'days.briefing-save'),

    // GET /api/ops/days/current (routes.pb.js)
    "days.current": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'days.current'),

    // GET /api/ops/days/get (routes.pb.js)
    "days.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'days.get'),

    // GET /api/ops/days/list (routes.pb.js)
    "days.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'days.list'),

    // GET /api/ops/devices/list (routes.pb.js)
    "devices.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'devices.list'),

    // GET /api/ops/discounts/list (routes.pb.js)
    "discounts.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'discounts.list'),

    // POST /api/ops/eighty-six/clear (routes.pb.js)
    "eighty-six.clear": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'eighty-six.clear'),

    // GET /api/ops/eighty-six/list (routes.pb.js)
    "eighty-six.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'eighty-six.list'),

    // POST /api/ops/eighty-six/set (routes.pb.js)
    "eighty-six.set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'eighty-six.set'),

    // GET /api/ops/einvoices/get (routes.pb.js)
    "einvoices.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'einvoices.get'),

    // GET /api/ops/einvoices/list (routes.pb.js)
    "einvoices.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'einvoices.list'),

    // POST /api/ops/einvoices/prepare (routes.pb.js)
    "einvoices.prepare": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'einvoices.prepare'),

    // POST /api/ops/einvoices/refresh (routes.pb.js)
    "einvoices.refresh": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'einvoices.refresh'),

    // GET /api/ops/einvoices/request-get (routes.pb.js)
    "einvoices.request-get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'einvoices.request-get'),

    // POST /api/ops/engineering/note (routes.pb.js)
    "engineering.note": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'engineering.note'),

    // GET /api/ops/engineering/report (routes.pb.js)
    "engineering.report": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'engineering.report'),

    // GET /api/ops/exceptions/get (routes.pb.js)
    "exceptions.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exceptions.get'),

    // GET /api/ops/exceptions/list (routes.pb.js)
    "exceptions.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exceptions.list'),

    // POST /api/ops/exceptions/note (routes.pb.js)
    "exceptions.note": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exceptions.note'),

    // GET /api/ops/feedback/get (routes.pb.js)
    "feedback.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'feedback.get'),

    // GET /api/ops/feedback/list (routes.pb.js)
    "feedback.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'feedback.list'),

    // POST /api/ops/feedback/recovery-draft (routes.pb.js)
    "feedback.recovery-draft": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'feedback.recovery-draft'),

    // POST /api/ops/feedback/recovery-send (routes.pb.js)
    "feedback.recovery-send": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'feedback.recovery-send'),

    // POST /api/ops/feedback/resolve (routes.pb.js)
    "feedback.resolve": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'feedback.resolve'),

    // GET /api/ops/fiscal/journal (routes.pb.js)
    "fiscal.journal": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'fiscal.journal'),

    // GET /api/ops/fiscal/period (routes.pb.js)
    "fiscal.period": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'fiscal.period'),

    // POST /api/ops/fiscal/period-save (routes.pb.js)
    "fiscal.period-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'fiscal.period-save'),

    // GET /api/ops/fiscal/periods (routes.pb.js)
    "fiscal.periods": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'fiscal.periods'),

    // GET /api/ops/fiscal/status (routes.pb.js)
    "fiscal.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'fiscal.status'),

    // GET /api/ops/floor/items (routes.pb.js)
    "floor.items": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'floor.items'),

    // GET /api/ops/floor/live (routes.pb.js)
    "floor.live": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'floor.live'),

    // GET /api/ops/floor/prefs (routes.pb.js)
    "floor.prefs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'floor.prefs'),

    // POST /api/ops/guests/attach (routes.pb.js)
    "guests.attach": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'guests.attach'),

    // GET /api/ops/guests/find (routes.pb.js)
    "guests.find": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'guests.find'),

    // GET /api/ops/guests/get (routes.pb.js)
    "guests.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'guests.get'),

    // GET /api/ops/guests/list (routes.pb.js)
    "guests.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'guests.list'),

    // POST /api/ops/guests/merge (routes.pb.js)
    "guests.merge": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'guests.merge'),

    // POST /api/ops/guests/note (routes.pb.js)
    "guests.note": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'guests.note'),

    // POST /api/ops/guests/tag (routes.pb.js)
    "guests.tag": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'guests.tag'),

    // POST /api/ops/guests/update (routes.pb.js)
    "guests.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'guests.update'),

    // POST /api/ops/guests/upsert (routes.pb.js)
    "guests.upsert": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'guests.upsert'),

    // GET /api/ops/guests/visits (routes.pb.js)
    "guests.visits": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'guests.visits'),

    // GET /api/ops/haccp/context (routes.pb.js)
    "haccp.context": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'haccp.context'),

    // GET /api/ops/haccp/get (routes.pb.js)
    "haccp.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'haccp.get'),

    // GET /api/ops/haccp/history (routes.pb.js)
    "haccp.history": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'haccp.history'),

    // POST /api/ops/haccp/save (routes.pb.js)
    "haccp.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'haccp.save'),

    // GET /api/ops/holidays/list (routes.pb.js)
    "holidays.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'holidays.list'),

    // GET /api/ops/home/today (routes.pb.js)
    "home.today": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'home.today'),

    // GET /api/ops/imports/list (routes.pb.js)
    "imports.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'imports.list'),

    // GET /api/ops/inbox/list (routes.pb.js)
    "inbox.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.list'),

    // POST /api/ops/inbox/route (routes.pb.js)
    "inbox.route": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.route'),

    // POST /api/ops/invoices/fail (routes.pb.js)
    "invoices.fail": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'invoices.fail'),

    // GET /api/ops/invoices/file (routes.pb.js)
    "invoices.file": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'invoices.file'),

    // GET /api/ops/invoices/get (routes.pb.js)
    "invoices.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'invoices.get'),

    // GET /api/ops/invoices/list (routes.pb.js)
    "invoices.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'invoices.list'),

    // POST /api/ops/invoices/match (routes.pb.js)
    "invoices.match": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'invoices.match'),

    // POST /api/ops/invoices/post (routes.pb.js)
    "invoices.post": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'invoices.post'),

    // POST /api/ops/invoices/read (routes.pb.js)
    "invoices.read": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'invoices.read'),

    // POST /api/ops/invoices/upload (routes.pb.js)
    "invoices.upload": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'invoices.upload'),

    // POST /api/ops/items/add (routes.pb.js)
    "items.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.add'),

    // POST /api/ops/items/change (routes.pb.js)
    "items.change": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.change'),

    // POST /api/ops/items/duplicate (routes.pb.js)
    "items.duplicate": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.duplicate'),

    // GET /api/ops/items/get (routes.pb.js)
    "items.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.get'),

    // GET /api/ops/items/list (routes.pb.js)
    "items.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.list'),

    // GET /api/ops/items/photo (routes.pb.js)
    "items.photo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.photo'),

    // POST /api/ops/items/publish (routes.pb.js)
    "items.publish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.publish'),

    // POST /api/ops/items/reorder (routes.pb.js)
    "items.reorder": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.reorder'),

    // POST /api/ops/items/restore (routes.pb.js)
    "items.restore": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.restore'),

    // POST /api/ops/items/set-photo (routes.pb.js)
    "items.set-photo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.set-photo'),

    // POST /api/ops/items/unpublish (routes.pb.js)
    "items.unpublish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.unpublish'),

    // POST /api/ops/items/update (routes.pb.js)
    "items.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'items.update'),

    // GET /api/ops/journeys/list (routes.pb.js)
    "journeys.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journeys.list'),

    // GET /api/ops/kitchen/all-day (routes.pb.js)
    "kitchen.all-day": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'kitchen.all-day'),

    // GET /api/ops/kitchen/board (routes.pb.js)
    "kitchen.board": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'kitchen.board'),

    // GET /api/ops/kitchen/check (routes.pb.js)
    "kitchen.check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'kitchen.check'),

    // GET /api/ops/kitchen/overview (routes.pb.js)
    "kitchen.overview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'kitchen.overview'),

    // GET /api/ops/kitchen/recent (routes.pb.js)
    "kitchen.recent": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'kitchen.recent'),

    // GET /api/ops/kitchen/settings (routes.pb.js)
    "kitchen.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'kitchen.settings'),

    // GET /api/ops/kitchen/ticket (routes.pb.js)
    "kitchen.ticket": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'kitchen.ticket'),

    // GET /api/ops/kitchen/times (routes.pb.js)
    "kitchen.times": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'kitchen.times'),

    // GET /api/ops/labels/get (routes.pb.js)
    "labels.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'labels.get'),

    // GET /api/ops/labels/list (routes.pb.js)
    "labels.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'labels.list'),

    // GET /api/ops/labels/preview (routes.pb.js)
    "labels.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'labels.preview'),

    // POST /api/ops/labels/shelf-life-save (routes.pb.js)
    "labels.shelf-life-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'labels.shelf-life-save'),

    // GET /api/ops/labels/shelf-lives (routes.pb.js)
    "labels.shelf-lives": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'labels.shelf-lives'),

    // GET /api/ops/labour/cost (routes.pb.js)
    "labour.cost": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'labour.cost'),

    // GET /api/ops/labour/report (routes.pb.js)
    "labour.report": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'labour.report'),

    // GET /api/ops/labour/settings (routes.pb.js)
    "labour.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'labour.settings'),

    // GET /api/ops/labour/today (routes.pb.js)
    "labour.today": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'labour.today'),

    // GET /api/ops/loyalty/balance (routes.pb.js)
    "loyalty.balance": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'loyalty.balance'),

    // GET /api/ops/loyalty/moves (routes.pb.js)
    "loyalty.moves": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'loyalty.moves'),

    // GET /api/ops/loyalty/program (routes.pb.js)
    "loyalty.program": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'loyalty.program'),

    // POST /api/ops/loyalty/program-save (routes.pb.js)
    "loyalty.program-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'loyalty.program-save'),

    // GET /api/ops/members/get (routes.pb.js)
    "members.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'members.get'),

    // GET /api/ops/members/list (routes.pb.js)
    "members.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'members.list'),

    // POST /api/ops/menu-imports/add (routes.pb.js)
    "menu-imports.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu-imports.add'),

    // POST /api/ops/menu-imports/fail (routes.pb.js)
    "menu-imports.fail": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu-imports.fail'),

    // GET /api/ops/menu-imports/file (routes.pb.js)
    "menu-imports.file": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu-imports.file'),

    // POST /api/ops/menu-imports/finish (routes.pb.js)
    "menu-imports.finish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu-imports.finish'),

    // GET /api/ops/menu-imports/get (routes.pb.js)
    "menu-imports.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu-imports.get'),

    // GET /api/ops/menu-imports/list (routes.pb.js)
    "menu-imports.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu-imports.list'),

    // POST /api/ops/menu-imports/start (routes.pb.js)
    "menu-imports.start": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu-imports.start'),

    // GET /api/ops/menu/grid (routes.pb.js)
    "menu.grid": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu.grid'),

    // POST /api/ops/menu/import-check (routes.pb.js)
    "menu.import-check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu.import-check'),

    // POST /api/ops/menu/import-csv (routes.pb.js)
    "menu.import-csv": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu.import-csv'),

    // GET /api/ops/menu/line (routes.pb.js)
    "menu.line": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu.line'),

    // GET /api/ops/menu/state (routes.pb.js)
    "menu.state": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menu.state'),

    // POST /api/ops/menus/add (routes.pb.js)
    "menus.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menus.add'),

    // GET /api/ops/menus/list (routes.pb.js)
    "menus.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menus.list'),

    // POST /api/ops/menus/update (routes.pb.js)
    "menus.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'menus.update'),

    // GET /api/ops/messages/list (routes.pb.js)
    "messages.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'messages.list'),

    // GET /api/ops/messages/preview (routes.pb.js)
    "messages.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'messages.preview'),

    // GET /api/ops/messages/settings (routes.pb.js)
    "messages.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'messages.settings'),

    // POST /api/ops/modifiers/add-group (routes.pb.js)
    "modifiers.add-group": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'modifiers.add-group'),

    // POST /api/ops/modifiers/change (routes.pb.js)
    "modifiers.change": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'modifiers.change'),

    // GET /api/ops/modifiers/list (routes.pb.js)
    "modifiers.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'modifiers.list'),

    // POST /api/ops/modifiers/reorder (routes.pb.js)
    "modifiers.reorder": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'modifiers.reorder'),

    // POST /api/ops/modifiers/update-group (routes.pb.js)
    "modifiers.update-group": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'modifiers.update-group'),

    // GET /api/ops/notifications/list (routes.pb.js)
    "notifications.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notifications.list'),

    // POST /api/ops/online/save (routes.pb.js)
    "online.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'online.save'),

    // GET /api/ops/online/settings (routes.pb.js)
    "online.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'online.settings'),

    // POST /api/ops/orders/approve (routes.pb.js)
    "orders.approve": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.approve'),

    // POST /api/ops/orders/draft (routes.pb.js)
    "orders.draft": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.draft'),

    // GET /api/ops/orders/get (routes.pb.js)
    "orders.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.get'),

    // GET /api/ops/orders/list (routes.pb.js)
    "orders.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.list'),

    // POST /api/ops/orders/mark-sent (routes.pb.js)
    "orders.mark-sent": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.mark-sent'),

    // POST /api/ops/orders/send (routes.pb.js)
    "orders.send": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.send'),

    // POST /api/ops/orders/update (routes.pb.js)
    "orders.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'orders.update'),

    // GET /api/ops/outlet-packs/check (routes.pb.js)
    "outlet-packs.check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'outlet-packs.check'),

    // GET /api/ops/outlet-packs/get (routes.pb.js)
    "outlet-packs.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'outlet-packs.get'),

    // GET /api/ops/outlet-packs/preview (routes.pb.js)
    "outlet-packs.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'outlet-packs.preview'),

    // GET /api/ops/outlet-packs/resolve (routes.pb.js)
    "outlet-packs.resolve": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'outlet-packs.resolve'),

    // GET /api/ops/outlets/get (routes.pb.js)
    "outlets.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'outlets.get'),

    // GET /api/ops/outlets/list (routes.pb.js)
    "outlets.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'outlets.list'),

    // POST /api/ops/packs/checked (routes.pb.js)
    "packs.checked": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.checked'),

    // POST /api/ops/packs/draft (routes.pb.js)
    "packs.draft": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.draft'),

    // GET /api/ops/packs/get (routes.pb.js)
    "packs.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.get'),

    // GET /api/ops/packs/list (routes.pb.js)
    "packs.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.list'),

    // POST /api/ops/packs/test (routes.pb.js)
    "packs.test": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.test'),

    // POST /api/ops/payouts/adjust (routes.pb.js)
    "payouts.adjust": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payouts.adjust'),

    // POST /api/ops/payouts/dispute (routes.pb.js)
    "payouts.dispute": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payouts.dispute'),

    // GET /api/ops/payouts/file (routes.pb.js)
    "payouts.file": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payouts.file'),

    // POST /api/ops/payouts/finish (routes.pb.js)
    "payouts.finish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payouts.finish'),

    // GET /api/ops/payouts/get (routes.pb.js)
    "payouts.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payouts.get'),

    // POST /api/ops/payouts/import (routes.pb.js)
    "payouts.import": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payouts.import'),

    // GET /api/ops/payouts/list (routes.pb.js)
    "payouts.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payouts.list'),

    // POST /api/ops/payouts/match (routes.pb.js)
    "payouts.match": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payouts.match'),

    // POST /api/ops/payouts/preview (routes.pb.js)
    "payouts.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payouts.preview'),

    // GET /api/ops/payouts/summary (routes.pb.js)
    "payouts.summary": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payouts.summary'),

    // POST /api/ops/prep/make (routes.pb.js)
    "prep.make": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'prep.make'),

    // GET /api/ops/prep/today (routes.pb.js)
    "prep.today": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'prep.today'),

    // POST /api/ops/price-windows/add (routes.pb.js)
    "price-windows.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'price-windows.add'),

    // GET /api/ops/price-windows/list (routes.pb.js)
    "price-windows.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'price-windows.list'),

    // POST /api/ops/price-windows/update (routes.pb.js)
    "price-windows.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'price-windows.update'),

    // POST /api/ops/proposals/create (routes.pb.js)
    "proposals.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.create'),

    // GET /api/ops/proposals/get (routes.pb.js)
    "proposals.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.get'),

    // GET /api/ops/proposals/list (routes.pb.js)
    "proposals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.list'),

    // POST /api/ops/proposals/withdraw (routes.pb.js)
    "proposals.withdraw": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.withdraw'),

    // GET /api/ops/qr/calls (routes.pb.js)
    "qr.calls": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'qr.calls'),

    // GET /api/ops/qr/get (routes.pb.js)
    "qr.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'qr.get'),

    // GET /api/ops/qr/list (routes.pb.js)
    "qr.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'qr.list'),

    // POST /api/ops/qr/make (routes.pb.js)
    "qr.make": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'qr.make'),

    // POST /api/ops/questions/answer (routes.pb.js)
    "questions.answer": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'questions.answer'),

    // GET /api/ops/questions/get (routes.pb.js)
    "questions.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'questions.get'),

    // GET /api/ops/questions/list (routes.pb.js)
    "questions.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'questions.list'),

    // GET /api/ops/reach/summary (routes.pb.js)
    "reach.summary": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reach.summary'),

    // GET /api/ops/receiving/get (routes.pb.js)
    "receiving.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'receiving.get'),

    // GET /api/ops/receiving/list (routes.pb.js)
    "receiving.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'receiving.list'),

    // POST /api/ops/recipes/change (routes.pb.js)
    "recipes.change": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recipes.change'),

    // GET /api/ops/recipes/get (routes.pb.js)
    "recipes.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recipes.get'),

    // GET /api/ops/recipes/list (routes.pb.js)
    "recipes.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recipes.list'),

    // POST /api/ops/recipes/option-save (routes.pb.js)
    "recipes.option-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recipes.option-save'),

    // GET /api/ops/recipes/options (routes.pb.js)
    "recipes.options": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recipes.options'),

    // GET /api/ops/recipes/preview (routes.pb.js)
    "recipes.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recipes.preview'),

    // POST /api/ops/recipes/publish (routes.pb.js)
    "recipes.publish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recipes.publish'),

    // POST /api/ops/recipes/save (routes.pb.js)
    "recipes.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recipes.save'),

    // GET /api/ops/register/settings (routes.pb.js)
    "register.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'register.settings'),

    // GET /api/ops/register/state (routes.pb.js)
    "register.state": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'register.state'),

    // GET /api/ops/reports/day (routes.pb.js)
    "reports.day": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.day'),

    // GET /api/ops/reports/exceptions (routes.pb.js)
    "reports.exceptions": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.exceptions'),

    // GET /api/ops/reports/kitchen (routes.pb.js)
    "reports.kitchen": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.kitchen'),

    // GET /api/ops/reports/sales (routes.pb.js)
    "reports.sales": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.sales'),

    // GET /api/ops/reports/tax (routes.pb.js)
    "reports.tax": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.tax'),

    // GET /api/ops/reports/z-history (routes.pb.js)
    "reports.z-history": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.z-history'),

    // POST /api/ops/reviews/approve-reply (routes.pb.js)
    "reviews.approve-reply": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.approve-reply'),

    // GET /api/ops/reviews/get (routes.pb.js)
    "reviews.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.get'),

    // POST /api/ops/reviews/import (routes.pb.js)
    "reviews.import": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.import'),

    // GET /api/ops/reviews/list (routes.pb.js)
    "reviews.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.list'),

    // POST /api/ops/reviews/reply-draft (routes.pb.js)
    "reviews.reply-draft": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.reply-draft'),

    // POST /api/ops/reviews/reply-posted (routes.pb.js)
    "reviews.reply-posted": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.reply-posted'),

    // POST /api/ops/reviews/source-save (routes.pb.js)
    "reviews.source-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.source-save'),

    // GET /api/ops/reviews/sources (routes.pb.js)
    "reviews.sources": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.sources'),

    // GET /api/ops/roles/list (routes.pb.js)
    "roles.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'roles.list'),

    // POST /api/ops/roster/add (routes.pb.js)
    "roster.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'roster.add'),

    // GET /api/ops/roster/get (routes.pb.js)
    "roster.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'roster.get'),

    // POST /api/ops/roster/remove (routes.pb.js)
    "roster.remove": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'roster.remove'),

    // POST /api/ops/roster/update (routes.pb.js)
    "roster.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'roster.update'),

    // POST /api/ops/roster/update-many (routes.pb.js)
    "roster.update-many": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'roster.update-many'),

    // GET /api/ops/runs/get (routes.pb.js)
    "runs.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'runs.get'),

    // GET /api/ops/runs/list (routes.pb.js)
    "runs.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'runs.list'),

    // GET /api/ops/runs/photo (routes.pb.js)
    "runs.photo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'runs.photo'),

    // GET /api/ops/safety/records (routes.pb.js)
    "safety.records": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'safety.records'),

    // GET /api/ops/safety/rules (routes.pb.js)
    "safety.rules": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'safety.rules'),

    // GET /api/ops/safety/settings (routes.pb.js)
    "safety.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'safety.settings'),

    // GET /api/ops/safety/today (routes.pb.js)
    "safety.today": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'safety.today'),

    // GET /api/ops/sales/get (routes.pb.js)
    "sales.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sales.get'),

    // GET /api/ops/sales/list (routes.pb.js)
    "sales.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sales.list'),

    // GET /api/ops/sales/receipt (routes.pb.js)
    "sales.receipt": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sales.receipt'),

    // GET /api/ops/sales/verify (routes.pb.js)
    "sales.verify": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sales.verify'),

    // POST /api/ops/schedule/clear (routes.pb.js)
    "schedule.clear": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'schedule.clear'),

    // POST /api/ops/schedule/copy (routes.pb.js)
    "schedule.copy": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'schedule.copy'),

    // POST /api/ops/schedule/draft-done (routes.pb.js)
    "schedule.draft-done": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'schedule.draft-done'),

    // POST /api/ops/schedule/forecast-set (routes.pb.js)
    "schedule.forecast-set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'schedule.forecast-set'),

    // GET /api/ops/schedule/week (routes.pb.js)
    "schedule.week": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'schedule.week'),

    // GET /api/ops/search/query (routes.pb.js)
    "search.query": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'search.query'),

    // GET /api/ops/sections/list (routes.pb.js)
    "sections.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sections.list'),

    // GET /api/ops/settings/get (routes.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.get'),

    // GET /api/ops/shifts/current (routes.pb.js)
    "shifts.current": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.current'),

    // GET /api/ops/shifts/get (routes.pb.js)
    "shifts.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.get'),

    // GET /api/ops/shifts/list (routes.pb.js)
    "shifts.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.list'),

    // GET /api/ops/shifts/x (routes.pb.js)
    "shifts.x": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.x'),

    // GET /api/ops/staff/get (routes.pb.js)
    "staff.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'staff.get'),

    // GET /api/ops/staff/list (routes.pb.js)
    "staff.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'staff.list'),

    // GET /api/ops/staff/photo (routes.pb.js)
    "staff.photo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'staff.photo'),

    // POST /api/ops/stations/add (routes.pb.js)
    "stations.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stations.add'),

    // GET /api/ops/stations/list (routes.pb.js)
    "stations.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stations.list'),

    // POST /api/ops/stations/update (routes.pb.js)
    "stations.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stations.update'),

    // POST /api/ops/stock-edit/add (routes.pb.js)
    "stock-edit.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock-edit.add'),

    // POST /api/ops/stock-edit/adjust (routes.pb.js)
    "stock-edit.adjust": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock-edit.adjust'),

    // POST /api/ops/stock-edit/shelf-order (routes.pb.js)
    "stock-edit.shelf-order": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock-edit.shelf-order'),

    // POST /api/ops/stock-edit/update (routes.pb.js)
    "stock-edit.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock-edit.update'),

    // GET /api/ops/stock/home (routes.pb.js)
    "stock.home": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.home'),

    // GET /api/ops/stock/item (routes.pb.js)
    "stock.item": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.item'),

    // GET /api/ops/stock/items (routes.pb.js)
    "stock.items": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.items'),

    // GET /api/ops/stock/moves (routes.pb.js)
    "stock.moves": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.moves'),

    // GET /api/ops/stock/overview (routes.pb.js)
    "stock.overview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.overview'),

    // GET /api/ops/stock/refund-lines (routes.pb.js)
    "stock.refund-lines": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.refund-lines'),

    // GET /api/ops/stock/reorder (routes.pb.js)
    "stock.reorder": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.reorder'),

    // GET /api/ops/stock/settings (routes.pb.js)
    "stock.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'stock.settings'),

    // POST /api/ops/suppliers/add (routes.pb.js)
    "suppliers.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'suppliers.add'),

    // GET /api/ops/suppliers/get (routes.pb.js)
    "suppliers.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'suppliers.get'),

    // POST /api/ops/suppliers/item-save (routes.pb.js)
    "suppliers.item-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'suppliers.item-save'),

    // GET /api/ops/suppliers/list (routes.pb.js)
    "suppliers.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'suppliers.list'),

    // POST /api/ops/suppliers/update (routes.pb.js)
    "suppliers.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'suppliers.update'),

    // GET /api/ops/swaps/list (routes.pb.js)
    "swaps.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'swaps.list'),

    // GET /api/ops/tables/get (routes.pb.js)
    "tables.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tables.get'),

    // GET /api/ops/tables/list (routes.pb.js)
    "tables.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tables.list'),

    // GET /api/ops/tables/suggest (routes.pb.js)
    "tables.suggest": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tables.suggest'),

    // GET /api/ops/tax/classes (routes.pb.js)
    "tax.classes": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tax.classes'),

    // GET /api/ops/tax/list (routes.pb.js)
    "tax.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tax.list'),

    // GET /api/ops/team/me (routes.pb.js)
    "team.me": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'team.me'),

    // GET /api/ops/temps/logs (routes.pb.js)
    "temps.logs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'temps.logs'),

    // POST /api/ops/temps/point-save (routes.pb.js)
    "temps.point-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'temps.point-save'),

    // GET /api/ops/temps/points (routes.pb.js)
    "temps.points": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'temps.points'),

    // GET /api/ops/time-off/list (routes.pb.js)
    "time-off.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'time-off.list'),

    // GET /api/ops/timesheets/get (routes.pb.js)
    "timesheets.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.get'),

    // GET /api/ops/timesheets/period (routes.pb.js)
    "timesheets.period": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.period'),

    // POST /api/ops/tips/discard (routes.pb.js)
    "tips.discard": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tips.discard'),

    // GET /api/ops/tips/get (routes.pb.js)
    "tips.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tips.get'),

    // POST /api/ops/tips/pool-save (routes.pb.js)
    "tips.pool-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tips.pool-save'),

    // GET /api/ops/tips/pools (routes.pb.js)
    "tips.pools": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tips.pools'),

    // GET /api/ops/tips/preview (routes.pb.js)
    "tips.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tips.preview'),

    // POST /api/ops/tips/run (routes.pb.js)
    "tips.run": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tips.run'),

    // GET /api/ops/tips/runs (routes.pb.js)
    "tips.runs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tips.runs'),

    // GET /api/ops/transfers/list (routes.pb.js)
    "transfers.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'transfers.list'),

    // POST /api/ops/transfers/send (routes.pb.js)
    "transfers.send": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'transfers.send'),

    // GET /api/ops/variance/report (routes.pb.js)
    "variance.report": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'variance.report'),

    // POST /api/ops/waitlist/add (routes.pb.js)
    "waitlist.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'waitlist.add'),

    // GET /api/ops/waitlist/list (routes.pb.js)
    "waitlist.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'waitlist.list'),

    // GET /api/ops/waitlist/quote (routes.pb.js)
    "waitlist.quote": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'waitlist.quote'),

    // GET /api/ops/waste/list (routes.pb.js)
    "waste.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'waste.list'),

    // POST /api/ops/waste/log (routes.pb.js)
    "waste.log": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'waste.log'),
  },
};
