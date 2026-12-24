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

  // This app keeps its own people and sign-in page.
  accounts: {
    collection: "users",
    person: (r) => ({ role: r.getString("role") === "admin" ? "owner" : "member", active: (r.getString("status") || "active") === "active" }),
  },

  handlers: {
    // GET /api/ops/app/guide (ops.pb.js)
    "app.guide": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_guide.js`).guide(app, e)),

    // GET /api/ops/app/status (ops.pb.js)
    "app.status": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).status(app, e, p)),

    // GET /api/ops/app/state (ops.pb.js)
    "app.state": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).state(app, e, p)),

    // GET /api/ops/app/context (ops.pb.js)
    "app.context": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).context(app, e, p)),

    // POST /api/ops/app/ui (ops.pb.js)
    "app.ui": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).ui(app, e, p)),

    // GET /api/ops/settings/get (ops.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).settingsGet(app, e, p)),

    // GET /api/ops/me/get (ops.pb.js)
    "me.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_team.js`).me(app, e, p)),

    // GET /api/ops/people/list (ops.pb.js)
    "people.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_team.js`).peopleList(app, e, p)),

    // POST /api/ops/people/update (ops.pb.js)
    "people.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_team.js`).peopleUpdate(app, e, p)),

    // GET /api/ops/agents/list (ops.pb.js)
    "agents.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_team.js`).agentsList(app, e, p)),

    // POST /api/ops/agents/remove (ops.pb.js)
    "agents.remove": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_team.js`).agentsRemove(app, e, p)),

    // GET /api/ops/boards/list (ops.pb.js)
    "boards.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_boards.js`).list(app, p, e)),

    // GET /api/ops/boards/get (ops.pb.js)
    "boards.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_boards.js`).get(app, p, e)),

    // GET /api/ops/boards/templates (ops.pb.js)
    "boards.templates": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_boards.js`).templates(app, e, p)),

    // POST /api/ops/boards/delete (ops.pb.js)
    "boards.delete": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_boards.js`).remove(app, e, p)),

    // GET /api/ops/rules/list (ops.pb.js)
    "rules.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_auto.js`).list(app, p, e)),

    // GET /api/ops/cards/list (ops.pb.js)
    "cards.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).list(app, p, e)),

    // GET /api/ops/cards/get (ops.pb.js)
    "cards.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).get(app, p, e)),

    // POST /api/ops/cards/add (ops.pb.js)
    "cards.add": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).add(app, e, p)),

    // POST /api/ops/cards/update (ops.pb.js)
    "cards.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).update(app, e, p)),

    // POST /api/ops/cards/move (ops.pb.js)
    "cards.move": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).move(app, e, p)),

    // POST /api/ops/cards/comment (ops.pb.js)
    "cards.comment": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).comment(app, e, p)),

    // POST /api/ops/cards/check (ops.pb.js)
    "cards.check": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).check(app, e, p)),

    // POST /api/ops/cards/block (ops.pb.js)
    "cards.block": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).block(app, e, p, true)),

    // POST /api/ops/cards/unblock (ops.pb.js)
    "cards.unblock": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).block(app, e, p, false)),

    // GET /api/ops/review/list (ops.pb.js)
    "review.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).reviewList(app, p, e)),

    // POST /api/ops/review/approve (ops.pb.js)
    "review.approve": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).approve(app, e, p)),

    // POST /api/ops/review/changes (ops.pb.js)
    "review.changes": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).changes(app, e, p)),

    // POST /api/ops/review/reject (ops.pb.js)
    "review.reject": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_cards.js`).reject(app, e, p)),

    // GET /api/ops/work/queue (ops.pb.js)
    "work.queue": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).queue(app, e, p)),

    // POST /api/ops/work/next (ops.pb.js)
    "work.next": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).next(app, e, p)),

    // POST /api/ops/work/heartbeat (ops.pb.js)
    "work.heartbeat": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).heartbeat(app, e, p)),

    // POST /api/ops/work/log (ops.pb.js)
    "work.log": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).log(app, e, p)),

    // POST /api/ops/work/plan (ops.pb.js)
    "work.plan": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).plan(app, e, p)),

    // POST /api/ops/work/ask (ops.pb.js)
    "work.ask": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).ask(app, e, p)),

    // POST /api/ops/work/submit (ops.pb.js)
    "work.submit": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).submit(app, e, p)),

    // POST /api/ops/work/return (ops.pb.js)
    "work.return": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).giveBack(app, e, p)),

    // POST /api/ops/work/fail (ops.pb.js)
    "work.fail": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).fail(app, e, p)),

    // POST /api/ops/work/resume (ops.pb.js)
    "work.resume": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).resume(app, e, p)),

    // POST /api/ops/work/release (ops.pb.js)
    "work.release": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_work.js`).release(app, e, p)),

    // GET /api/ops/inbox/list (ops.pb.js)
    "inbox.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).inbox(app, e, p)),

    // POST /api/ops/inbox/seen (ops.pb.js)
    "inbox.seen": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).inboxSeen(app, e, p)),

    // GET /api/ops/insights/flow (ops.pb.js)
    "insights.flow": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).flow(app, e, p)),

    // GET /api/ops/activity/list (ops.pb.js)
    "activity.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).activity(app, e, p)),
  },
};
