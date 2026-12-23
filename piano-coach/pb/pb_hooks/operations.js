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

    // GET /api/ops/app/state (ops.pb.js)
    "app.state": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).state(app)),

    // GET /api/ops/app/context (ops.pb.js)
    "app.context": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).context(app)),

    // GET /api/ops/settings/get (ops.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).settingsGet(app)),

    // GET /api/ops/songs/list (ops.pb.js)
    "songs.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_songs.js`).list(app, p, e)),

    // GET /api/ops/songs/get (ops.pb.js)
    "songs.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_songs.js`).get(app, p, e)),

    // POST /api/ops/songs/check (ops.pb.js)
    "songs.check": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_songs.js`).check(app, p)),

    // POST /api/ops/songs/add (ops.pb.js)
    "songs.add": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_songs.js`).add(app, e, p)),

    // POST /api/ops/songs/update (ops.pb.js)
    "songs.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_songs.js`).update(app, e, p)),

    // GET /api/ops/runs/list (ops.pb.js)
    "runs.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).list(app, p)),

    // GET /api/ops/sessions/list (ops.pb.js)
    "sessions.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).sessionsList(app, p)),

    // GET /api/ops/sessions/get (ops.pb.js)
    "sessions.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).sessionGet(app, p)),

    // POST /api/ops/sessions/review (ops.pb.js)
    "sessions.review": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).review(app, e, p)),

    // GET /api/ops/review/pack (ops.pb.js)
    "review.pack": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).pack(app, p)),

    // GET /api/ops/coach/list (ops.pb.js)
    "coach.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_coach.js`).list(app, p, e)),

    // GET /api/ops/coach/get (ops.pb.js)
    "coach.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_coach.js`).get(app, p)),

    // POST /api/ops/coach/reply (ops.pb.js)
    "coach.reply": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_coach.js`).reply(app, e, p)),

    // GET /api/ops/plan/today (ops.pb.js)
    "plan.today": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_plan.js`).today(app, p)),

    // POST /api/ops/plan/set (ops.pb.js)
    "plan.set": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_plan.js`).set(app, e, p)),

    // GET /api/ops/stats/home (ops.pb.js)
    "stats.home": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stats.js`).home(app)),

    // GET /api/ops/learn/state (ops.pb.js)
    "learn.state": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_learn.js`).state(app, p, e)),

    // GET /api/ops/drills/list (ops.pb.js)
    "drills.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_learn.js`).drillList(app, p)),

    // POST /api/ops/abc/parse (ops.pb.js)
    "abc.parse": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_learn.js`).parse(app, p)),

    // GET /api/ops/stats/song (ops.pb.js)
    "stats.song": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stats.js`).song(app, p)),
  },
};
