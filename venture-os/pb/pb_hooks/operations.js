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
const answering = (e) => require(`${__hooks}/a2app_answer.js`).answering(e);

module.exports = {
  // Declared in events.json: what each may carry and how often it may be asked.
  events: require(`${HOOKS}/../../events.json`).events,
  onTask: (task, a2app) => require(`${__hooks}/agent_requests.js`).follow(task, a2app.app),
  readOnly: { agent_requests: ["status", "fired_by", "claimed_by", "result", "error"] },

  handlers: {
    // GET /api/ops/activity/list (routes.pb.js)
    "activity.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'activity.list'),

    // POST /api/ops/agent/cannot (routes.pb.js)
    "agent.cannot": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'agent.cannot'),

    // GET /api/ops/ai/inventory (routes.pb.js)
    "ai.inventory": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'ai.inventory'),

    // GET /api/ops/alerts/list (routes.pb.js)
    "alerts.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'alerts.list'),

    // POST /api/ops/alerts/run (routes.pb.js)
    "alerts.run": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'alerts.run'),

    // POST /api/ops/anchors/create (routes.pb.js)
    "anchors.create": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'anchors.create'),

    // GET /api/ops/anchors/resolve (routes.pb.js)
    "anchors.resolve": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'anchors.resolve'),

    // GET /api/ops/app/batch (routes.pb.js)
    "app.batch": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'app.batch'),

    // GET /api/ops/app/guide (routes.pb.js)
    "app.guide": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'app.guide'),

    // GET /api/ops/app/status (routes.pb.js)
    "app.status": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'app.status'),

    // GET /api/ops/app/today (routes.pb.js)
    "app.today": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'app.today'),

    // GET /api/ops/asks/list (routes.pb.js)
    "asks.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'asks.list'),

    // POST /api/ops/asks/save (routes.pb.js)
    "asks.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'asks.save'),

    // GET /api/ops/audit/list (routes.pb.js)
    "audit.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'audit.list'),

    // GET /api/ops/auth/me (routes.pb.js)
    "auth.me": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'auth.me'),

    // POST /api/ops/bearcase/save (routes.pb.js)
    "bearcase.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'bearcase.save'),

    // POST /api/ops/board/brief-save (routes.pb.js)
    "board.brief-save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'board.brief-save'),

    // GET /api/ops/board/list (routes.pb.js)
    "board.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'board.list'),

    // POST /api/ops/board/save (routes.pb.js)
    "board.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'board.save'),

    // GET /api/ops/briefs/get (routes.pb.js)
    "briefs.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'briefs.get'),

    // GET /api/ops/briefs/list (routes.pb.js)
    "briefs.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'briefs.list'),

    // POST /api/ops/briefs/request (routes.pb.js)
    "briefs.request": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'briefs.request'),

    // POST /api/ops/briefs/save (routes.pb.js)
    "briefs.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'briefs.save'),

    // GET /api/ops/calendar/list (routes.pb.js)
    "calendar.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'calendar.list'),

    // POST /api/ops/calls/draft (routes.pb.js)
    "calls.draft": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'calls.draft'),

    // GET /api/ops/calls/get (routes.pb.js)
    "calls.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'calls.get'),

    // GET /api/ops/calls/list (routes.pb.js)
    "calls.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'calls.list'),

    // POST /api/ops/calls/note (routes.pb.js)
    "calls.note": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'calls.note'),

    // POST /api/ops/calls/preview (routes.pb.js)
    "calls.preview": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'calls.preview'),

    // GET /api/ops/capture/status (routes.pb.js)
    "capture.status": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'capture.status'),

    // POST /api/ops/capture/sync (routes.pb.js)
    "capture.sync": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'capture.sync'),

    // POST /api/ops/chat/answer (routes.pb.js)
    "chat.answer": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'chat.answer'),

    // GET /api/ops/chat/get (routes.pb.js)
    "chat.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'chat.get'),

    // GET /api/ops/chat/list (routes.pb.js)
    "chat.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'chat.list'),

    // POST /api/ops/comments/add (routes.pb.js)
    "comments.add": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'comments.add'),

    // GET /api/ops/comments/list (routes.pb.js)
    "comments.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'comments.list'),

    // GET /api/ops/commitments/list (routes.pb.js)
    "commitments.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'commitments.list'),

    // GET /api/ops/committee/next-step (routes.pb.js)
    "committee.next-step": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'committee.next-step'),

    // GET /api/ops/companies/get (routes.pb.js)
    "companies.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'companies.get'),

    // GET /api/ops/companies/list (routes.pb.js)
    "companies.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'companies.list'),

    // GET /api/ops/companies/logo (routes.pb.js)
    "companies.logo": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'companies.logo'),

    // POST /api/ops/companies/logo-set (routes.pb.js)
    "companies.logo-set": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'companies.logo-set'),

    // POST /api/ops/companies/merge (routes.pb.js)
    "companies.merge": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'companies.merge'),

    // GET /api/ops/companies/timeline (routes.pb.js)
    "companies.timeline": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'companies.timeline'),

    // POST /api/ops/companies/update (routes.pb.js)
    "companies.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'companies.update'),

    // POST /api/ops/companies/upsert (routes.pb.js)
    "companies.upsert": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'companies.upsert'),

    // GET /api/ops/compare/get (routes.pb.js)
    "compare.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'compare.get'),

    // GET /api/ops/compare/list (routes.pb.js)
    "compare.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'compare.list'),

    // POST /api/ops/compare/save (routes.pb.js)
    "compare.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'compare.save'),

    // POST /api/ops/conditions/complete (routes.pb.js)
    "conditions.complete": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'conditions.complete'),

    // GET /api/ops/conditions/list (routes.pb.js)
    "conditions.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'conditions.list'),

    // POST /api/ops/dd/answer (routes.pb.js)
    "dd.answer": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'dd.answer'),

    // GET /api/ops/dd/get (routes.pb.js)
    "dd.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'dd.get'),

    // POST /api/ops/dd/questions-save (routes.pb.js)
    "dd.questions-save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'dd.questions-save'),

    // POST /api/ops/dd/template-apply (routes.pb.js)
    "dd.template-apply": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'dd.template-apply'),

    // POST /api/ops/dd/template-save (routes.pb.js)
    "dd.template-save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'dd.template-save'),

    // GET /api/ops/dd/templates (routes.pb.js)
    "dd.templates": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'dd.templates'),

    // POST /api/ops/deals/assign (routes.pb.js)
    "deals.assign": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.assign'),

    // GET /api/ops/deals/board (routes.pb.js)
    "deals.board": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.board'),

    // POST /api/ops/deals/create (routes.pb.js)
    "deals.create": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.create'),

    // GET /api/ops/deals/funnel (routes.pb.js)
    "deals.funnel": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.funnel'),

    // GET /api/ops/deals/get (routes.pb.js)
    "deals.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.get'),

    // GET /api/ops/deals/list (routes.pb.js)
    "deals.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.list'),

    // GET /api/ops/deals/members (routes.pb.js)
    "deals.members": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.members'),

    // POST /api/ops/deals/merge (routes.pb.js)
    "deals.merge": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.merge'),

    // POST /api/ops/deals/move (routes.pb.js)
    "deals.move": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.move'),

    // POST /api/ops/deals/people (routes.pb.js)
    "deals.people": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.people'),

    // GET /api/ops/deals/stalls (routes.pb.js)
    "deals.stalls": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.stalls'),

    // POST /api/ops/deals/team (routes.pb.js)
    "deals.team": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.team'),

    // POST /api/ops/deals/update (routes.pb.js)
    "deals.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'deals.update'),

    // GET /api/ops/decisions/anti-portfolio (routes.pb.js)
    "decisions.anti-portfolio": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'decisions.anti-portfolio'),

    // GET /api/ops/decisions/get (routes.pb.js)
    "decisions.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'decisions.get'),

    // GET /api/ops/decisions/list (routes.pb.js)
    "decisions.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'decisions.list'),

    // POST /api/ops/decisions/review-note (routes.pb.js)
    "decisions.review-note": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'decisions.review-note'),

    // POST /api/ops/distributions/draft (routes.pb.js)
    "distributions.draft": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'distributions.draft'),

    // POST /api/ops/distributions/preview (routes.pb.js)
    "distributions.preview": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'distributions.preview'),

    // GET /api/ops/entities/get (routes.pb.js)
    "entities.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'entities.get'),

    // GET /api/ops/entities/list (routes.pb.js)
    "entities.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'entities.list'),

    // POST /api/ops/files/delete (routes.pb.js)
    "files.delete": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'files.delete'),

    // GET /api/ops/files/download (routes.pb.js)
    "files.download": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'files.download'),

    // GET /api/ops/files/get (routes.pb.js)
    "files.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'files.get'),

    // GET /api/ops/files/list (routes.pb.js)
    "files.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'files.list'),

    // POST /api/ops/files/move (routes.pb.js)
    "files.move": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'files.move'),

    // GET /api/ops/files/text (routes.pb.js)
    "files.text": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'files.text'),

    // POST /api/ops/files/upload (routes.pb.js)
    "files.upload": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'files.upload'),

    // POST /api/ops/files/version (routes.pb.js)
    "files.version": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'files.version'),

    // GET /api/ops/funds/get (routes.pb.js)
    "funds.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'funds.get'),

    // GET /api/ops/funds/holdings (routes.pb.js)
    "funds.holdings": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'funds.holdings'),

    // GET /api/ops/funds/list (routes.pb.js)
    "funds.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'funds.list'),

    // GET /api/ops/fx/convert (routes.pb.js)
    "fx.convert": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'fx.convert'),

    // GET /api/ops/fx/list (routes.pb.js)
    "fx.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'fx.list'),

    // POST /api/ops/fx/refresh (routes.pb.js)
    "fx.refresh": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'fx.refresh'),

    // GET /api/ops/holdings/company (routes.pb.js)
    "holdings.company": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'holdings.company'),

    // GET /api/ops/holdings/get (routes.pb.js)
    "holdings.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'holdings.get'),

    // GET /api/ops/holdings/invest-check (routes.pb.js)
    "holdings.invest-check": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'holdings.invest-check'),

    // GET /api/ops/holdings/list (routes.pb.js)
    "holdings.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'holdings.list'),

    // POST /api/ops/holdings/update (routes.pb.js)
    "holdings.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'holdings.update'),

    // GET /api/ops/home/summary (routes.pb.js)
    "home.summary": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'home.summary'),

    // GET /api/ops/imports/list (routes.pb.js)
    "imports.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'imports.list'),

    // POST /api/ops/imports/preview (routes.pb.js)
    "imports.preview": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'imports.preview'),

    // POST /api/ops/imports/run (routes.pb.js)
    "imports.run": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'imports.run'),

    // GET /api/ops/imports/targets (routes.pb.js)
    "imports.targets": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'imports.targets'),

    // POST /api/ops/intake/add (routes.pb.js)
    "intake.add": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intake.add'),

    // GET /api/ops/intake/get (routes.pb.js)
    "intake.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intake.get'),

    // GET /api/ops/intake/list (routes.pb.js)
    "intake.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intake.list'),

    // POST /api/ops/intake/merge (routes.pb.js)
    "intake.merge": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intake.merge'),

    // GET /api/ops/intake/settings (routes.pb.js)
    "intake.settings": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intake.settings'),

    // POST /api/ops/intake/sweep (routes.pb.js)
    "intake.sweep": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intake.sweep'),

    // GET /api/ops/intake/verdict (routes.pb.js)
    "intake.verdict": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intake.verdict'),

    // GET /api/ops/interactions/list (routes.pb.js)
    "interactions.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'interactions.list'),

    // POST /api/ops/interactions/log (routes.pb.js)
    "interactions.log": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'interactions.log'),

    // POST /api/ops/intros/draft (routes.pb.js)
    "intros.draft": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intros.draft'),

    // GET /api/ops/intros/get (routes.pb.js)
    "intros.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intros.get'),

    // GET /api/ops/intros/list (routes.pb.js)
    "intros.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intros.list'),

    // POST /api/ops/intros/request (routes.pb.js)
    "intros.request": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'intros.request'),

    // GET /api/ops/kpi-defs/list (routes.pb.js)
    "kpi-defs.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'kpi-defs.list'),

    // GET /api/ops/kpis/fund (routes.pb.js)
    "kpis.fund": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'kpis.fund'),

    // GET /api/ops/kpis/list (routes.pb.js)
    "kpis.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'kpis.list'),

    // POST /api/ops/kpis/stage (routes.pb.js)
    "kpis.stage": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'kpis.stage'),

    // GET /api/ops/ledger/list (routes.pb.js)
    "ledger.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'ledger.list'),

    // GET /api/ops/lpq/list (routes.pb.js)
    "lpq.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'lpq.list'),

    // POST /api/ops/lpq/log (routes.pb.js)
    "lpq.log": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'lpq.log'),

    // GET /api/ops/lps/get (routes.pb.js)
    "lps.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'lps.get'),

    // GET /api/ops/lps/list (routes.pb.js)
    "lps.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'lps.list'),

    // POST /api/ops/lps/upsert (routes.pb.js)
    "lps.upsert": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'lps.upsert'),

    // GET /api/ops/maps/get (routes.pb.js)
    "maps.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'maps.get'),

    // GET /api/ops/maps/list (routes.pb.js)
    "maps.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'maps.list'),

    // POST /api/ops/maps/propose (routes.pb.js)
    "maps.propose": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'maps.propose'),

    // POST /api/ops/maps/save (routes.pb.js)
    "maps.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'maps.save'),

    // GET /api/ops/markets/pulse (routes.pb.js)
    "markets.pulse": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'markets.pulse'),

    // GET /api/ops/markets/sector (routes.pb.js)
    "markets.sector": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'markets.sector'),

    // POST /api/ops/marks/draft (routes.pb.js)
    "marks.draft": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'marks.draft'),

    // GET /api/ops/marks/list (routes.pb.js)
    "marks.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'marks.list'),

    // POST /api/ops/meetings/add-item (routes.pb.js)
    "meetings.add-item": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'meetings.add-item'),

    // POST /api/ops/meetings/agenda (routes.pb.js)
    "meetings.agenda": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'meetings.agenda'),

    // GET /api/ops/meetings/get (routes.pb.js)
    "meetings.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'meetings.get'),

    // GET /api/ops/meetings/list (routes.pb.js)
    "meetings.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'meetings.list'),

    // GET /api/ops/members/get (routes.pb.js)
    "members.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'members.get'),

    // GET /api/ops/members/list (routes.pb.js)
    "members.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'members.list'),

    // POST /api/ops/memos/draft-block (routes.pb.js)
    "memos.draft-block": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'memos.draft-block'),

    // GET /api/ops/memos/export (routes.pb.js)
    "memos.export": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'memos.export'),

    // GET /api/ops/memos/get (routes.pb.js)
    "memos.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'memos.get'),

    // GET /api/ops/memos/list (routes.pb.js)
    "memos.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'memos.list'),

    // GET /api/ops/memos/templates (routes.pb.js)
    "memos.templates": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'memos.templates'),

    // GET /api/ops/metrics/bridge (routes.pb.js)
    "metrics.bridge": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'metrics.bridge'),

    // GET /api/ops/metrics/fund (routes.pb.js)
    "metrics.fund": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'metrics.fund'),

    // GET /api/ops/metrics/holding (routes.pb.js)
    "metrics.holding": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'metrics.holding'),

    // GET /api/ops/metrics/lp (routes.pb.js)
    "metrics.lp": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'metrics.lp'),

    // GET /api/ops/metrics/sources (routes.pb.js)
    "metrics.sources": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'metrics.sources'),

    // GET /api/ops/network/companies (routes.pb.js)
    "network.companies": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'network.companies'),

    // GET /api/ops/network/coverage (routes.pb.js)
    "network.coverage": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'network.coverage'),

    // GET /api/ops/network/find (routes.pb.js)
    "network.find": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'network.find'),

    // GET /api/ops/network/paths (routes.pb.js)
    "network.paths": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'network.paths'),

    // GET /api/ops/network/people (routes.pb.js)
    "network.people": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'network.people'),

    // POST /api/ops/network/recompute (routes.pb.js)
    "network.recompute": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'network.recompute'),

    // GET /api/ops/network/record (routes.pb.js)
    "network.record": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'network.record'),

    // GET /api/ops/network/strength (routes.pb.js)
    "network.strength": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'network.strength'),

    // POST /api/ops/news/insight-save (routes.pb.js)
    "news.insight-save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'news.insight-save'),

    // GET /api/ops/news/insights (routes.pb.js)
    "news.insights": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'news.insights'),

    // GET /api/ops/news/list (routes.pb.js)
    "news.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'news.list'),

    // POST /api/ops/news/refresh (routes.pb.js)
    "news.refresh": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'news.refresh'),

    // POST /api/ops/news/set-image (routes.pb.js)
    "news.set-image": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'news.set-image'),

    // GET /api/ops/news/stats (routes.pb.js)
    "news.stats": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'news.stats'),

    // POST /api/ops/news/summarize (routes.pb.js)
    "news.summarize": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'news.summarize'),

    // GET /api/ops/next/count (routes.pb.js)
    "next.count": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'next.count'),

    // GET /api/ops/next/list (routes.pb.js)
    "next.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'next.list'),

    // POST /api/ops/notes/attach-transcript (routes.pb.js)
    "notes.attach-transcript": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'notes.attach-transcript'),

    // POST /api/ops/notes/create (routes.pb.js)
    "notes.create": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'notes.create'),

    // GET /api/ops/notes/get (routes.pb.js)
    "notes.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'notes.get'),

    // GET /api/ops/notes/list (routes.pb.js)
    "notes.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'notes.list'),

    // POST /api/ops/notes/summary-save (routes.pb.js)
    "notes.summary-save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'notes.summary-save'),

    // POST /api/ops/notes/template-save (routes.pb.js)
    "notes.template-save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'notes.template-save'),

    // GET /api/ops/notes/templates (routes.pb.js)
    "notes.templates": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'notes.templates'),

    // POST /api/ops/notes/update (routes.pb.js)
    "notes.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'notes.update'),

    // GET /api/ops/notifications/list (routes.pb.js)
    "notifications.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'notifications.list'),

    // POST /api/ops/outbound/cancel (routes.pb.js)
    "outbound.cancel": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outbound.cancel'),

    // POST /api/ops/outbound/draft (routes.pb.js)
    "outbound.draft": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outbound.draft'),

    // GET /api/ops/outbound/get (routes.pb.js)
    "outbound.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outbound.get'),

    // GET /api/ops/outbound/list (routes.pb.js)
    "outbound.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outbound.list'),

    // POST /api/ops/outbound/update (routes.pb.js)
    "outbound.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outbound.update'),

    // GET /api/ops/ownership/get (routes.pb.js)
    "ownership.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'ownership.get'),

    // GET /api/ops/pages/get (routes.pb.js)
    "pages.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'pages.get'),

    // POST /api/ops/pages/set-ocr (routes.pb.js)
    "pages.set-ocr": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'pages.set-ocr'),

    // POST /api/ops/passes/draft (routes.pb.js)
    "passes.draft": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'passes.draft'),

    // GET /api/ops/passes/list (routes.pb.js)
    "passes.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'passes.list'),

    // POST /api/ops/passes/request (routes.pb.js)
    "passes.request": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'passes.request'),

    // GET /api/ops/payments/list (routes.pb.js)
    "payments.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'payments.list'),

    // POST /api/ops/payments/record (routes.pb.js)
    "payments.record": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'payments.record'),

    // GET /api/ops/people/get (routes.pb.js)
    "people.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.get'),

    // POST /api/ops/people/link (routes.pb.js)
    "people.link": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.link'),

    // GET /api/ops/people/list (routes.pb.js)
    "people.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.list'),

    // POST /api/ops/people/merge (routes.pb.js)
    "people.merge": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.merge'),

    // GET /api/ops/people/timeline (routes.pb.js)
    "people.timeline": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.timeline'),

    // POST /api/ops/people/unlink (routes.pb.js)
    "people.unlink": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.unlink'),

    // POST /api/ops/people/update (routes.pb.js)
    "people.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.update'),

    // POST /api/ops/people/upsert (routes.pb.js)
    "people.upsert": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.upsert'),

    // GET /api/ops/pipelines/list (routes.pb.js)
    "pipelines.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'pipelines.list'),

    // GET /api/ops/portfolio/company (routes.pb.js)
    "portfolio.company": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'portfolio.company'),

    // POST /api/ops/proposals/create (routes.pb.js)
    "proposals.create": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'proposals.create'),

    // GET /api/ops/proposals/get (routes.pb.js)
    "proposals.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'proposals.get'),

    // GET /api/ops/proposals/list (routes.pb.js)
    "proposals.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'proposals.list'),

    // POST /api/ops/proposals/withdraw (routes.pb.js)
    "proposals.withdraw": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'proposals.withdraw'),

    // GET /api/ops/prorata/preview (routes.pb.js)
    "prorata.preview": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'prorata.preview'),

    // GET /api/ops/quarters/get (routes.pb.js)
    "quarters.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'quarters.get'),

    // GET /api/ops/quarters/list (routes.pb.js)
    "quarters.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'quarters.list'),

    // GET /api/ops/radars/get (routes.pb.js)
    "radars.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'radars.get'),

    // GET /api/ops/radars/list (routes.pb.js)
    "radars.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'radars.list'),

    // GET /api/ops/radars/options (routes.pb.js)
    "radars.options": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'radars.options'),

    // POST /api/ops/radars/run (routes.pb.js)
    "radars.run": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'radars.run'),

    // POST /api/ops/radars/save (routes.pb.js)
    "radars.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'radars.save'),

    // GET /api/ops/raise/board (routes.pb.js)
    "raise.board": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'raise.board'),

    // GET /api/ops/records/dupes (routes.pb.js)
    "records.dupes": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'records.dupes'),

    // POST /api/ops/records/enrich (routes.pb.js)
    "records.enrich": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'records.enrich'),

    // POST /api/ops/records/ignore-dupe (routes.pb.js)
    "records.ignore-dupe": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'records.ignore-dupe'),

    // GET /api/ops/records/timeline (routes.pb.js)
    "records.timeline": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'records.timeline'),

    // GET /api/ops/refs/candidates (routes.pb.js)
    "refs.candidates": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'refs.candidates'),

    // GET /api/ops/refs/list (routes.pb.js)
    "refs.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'refs.list'),

    // POST /api/ops/refs/log (routes.pb.js)
    "refs.log": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'refs.log'),

    // POST /api/ops/refs/suggest (routes.pb.js)
    "refs.suggest": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'refs.suggest'),

    // POST /api/ops/reports/letter-draft (routes.pb.js)
    "reports.letter-draft": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'reports.letter-draft'),

    // GET /api/ops/reports/statement-preview (routes.pb.js)
    "reports.statement-preview": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'reports.statement-preview'),

    // GET /api/ops/requests/list (routes.pb.js)
    "requests.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'requests.list'),

    // GET /api/ops/research/get (routes.pb.js)
    "research.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'research.get'),

    // GET /api/ops/research/list (routes.pb.js)
    "research.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'research.list'),

    // POST /api/ops/research/save (routes.pb.js)
    "research.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'research.save'),

    // GET /api/ops/reserves/get (routes.pb.js)
    "reserves.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'reserves.get'),

    // POST /api/ops/reserves/plan-save (routes.pb.js)
    "reserves.plan-save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'reserves.plan-save'),

    // GET /api/ops/reserves/preview (routes.pb.js)
    "reserves.preview": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'reserves.preview'),

    // GET /api/ops/roles/list (routes.pb.js)
    "roles.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'roles.list'),

    // POST /api/ops/rounds/save (routes.pb.js)
    "rounds.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'rounds.save'),

    // GET /api/ops/safe/preview (routes.pb.js)
    "safe.preview": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'safe.preview'),

    // GET /api/ops/scenarios/compare (routes.pb.js)
    "scenarios.compare": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'scenarios.compare'),

    // POST /api/ops/scenarios/save (routes.pb.js)
    "scenarios.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'scenarios.save'),

    // GET /api/ops/scouts/list (routes.pb.js)
    "scouts.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'scouts.list'),

    // GET /api/ops/search/query (routes.pb.js)
    "search.query": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'search.query'),

    // POST /api/ops/securities/save (routes.pb.js)
    "securities.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'securities.save'),

    // GET /api/ops/settings/get (routes.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'settings.get'),

    // GET /api/ops/settings/logo (routes.pb.js)
    "settings.logo": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'settings.logo'),

    // GET /api/ops/setup/status (routes.pb.js)
    "setup.status": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'setup.status'),

    // POST /api/ops/signals/add (routes.pb.js)
    "signals.add": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'signals.add'),

    // GET /api/ops/signals/list (routes.pb.js)
    "signals.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'signals.list'),

    // POST /api/ops/signals/screen (routes.pb.js)
    "signals.screen": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'signals.screen'),

    // POST /api/ops/statements/explain (routes.pb.js)
    "statements.explain": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'statements.explain'),

    // GET /api/ops/statements/get (routes.pb.js)
    "statements.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'statements.get'),

    // POST /api/ops/statements/import (routes.pb.js)
    "statements.import": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'statements.import'),

    // GET /api/ops/statements/list (routes.pb.js)
    "statements.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'statements.list'),

    // GET /api/ops/tasks/list (routes.pb.js)
    "tasks.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'tasks.list'),

    // POST /api/ops/tasks/save (routes.pb.js)
    "tasks.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'tasks.save'),

    // GET /api/ops/theses/fit (routes.pb.js)
    "theses.fit": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'theses.fit'),

    // GET /api/ops/theses/get (routes.pb.js)
    "theses.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'theses.get'),

    // GET /api/ops/theses/keys (routes.pb.js)
    "theses.keys": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'theses.keys'),

    // GET /api/ops/theses/list (routes.pb.js)
    "theses.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'theses.list'),

    // POST /api/ops/theses/save (routes.pb.js)
    "theses.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'theses.save'),

    // GET /api/ops/theses/summary (routes.pb.js)
    "theses.summary": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'theses.summary'),

    // POST /api/ops/triage/facts-save (routes.pb.js)
    "triage.facts-save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'triage.facts-save'),

    // GET /api/ops/triage/fit (routes.pb.js)
    "triage.fit": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'triage.fit'),

    // POST /api/ops/triage/start (routes.pb.js)
    "triage.start": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'triage.start'),

    // POST /api/ops/updates/add (routes.pb.js)
    "updates.add": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'updates.add'),

    // POST /api/ops/updates/assign (routes.pb.js)
    "updates.assign": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'updates.assign'),

    // GET /api/ops/updates/get (routes.pb.js)
    "updates.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'updates.get'),

    // GET /api/ops/updates/list (routes.pb.js)
    "updates.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'updates.list'),

    // GET /api/ops/views/list (routes.pb.js)
    "views.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'views.list'),

    // GET /api/ops/votes/status (routes.pb.js)
    "votes.status": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'votes.status'),

    // GET /api/ops/waterfall/preview (routes.pb.js)
    "waterfall.preview": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'waterfall.preview'),
  },
};
