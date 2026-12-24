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

    // GET /api/ops/app/founder-todo (routes.pb.js)
    "app.founder-todo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.founder-todo'),

    // GET /api/ops/pipeline/get (routes.pb.js)
    "pipeline.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pipeline.get'),

    // GET /api/ops/settings/get (routes.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.get'),

    // POST /api/ops/settings/update (routes.pb.js)
    "settings.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.update'),

    // GET /api/ops/activity/list (routes.pb.js)
    "activity.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'activity.list'),

    // POST /api/ops/app/reset (routes.pb.js)
    "app.reset": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.reset'),

    // GET /api/ops/questions/list (routes.pb.js)
    "questions.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'questions.list'),

    // GET /api/ops/answers/list (routes.pb.js)
    "answers.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'answers.list'),

    // GET /api/ops/answers/get (routes.pb.js)
    "answers.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'answers.get'),

    // POST /api/ops/answers/set (routes.pb.js)
    "answers.set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'answers.set'),

    // POST /api/ops/answers/dismiss (routes.pb.js)
    "answers.dismiss": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'answers.dismiss'),

    // POST /api/ops/answers/set-many (routes.pb.js)
    "answers.set-many": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'answers.set-many'),

    // GET /api/ops/answers/find (routes.pb.js)
    "answers.find": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'answers.find'),

    // POST /api/ops/answers/need (routes.pb.js)
    "answers.need": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'answers.need'),

    // POST /api/ops/answers/recheck (routes.pb.js)
    "answers.recheck": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'answers.recheck'),

    // GET /api/ops/founders/list (routes.pb.js)
    "founders.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'founders.list'),

    // GET /api/ops/founders/get (routes.pb.js)
    "founders.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'founders.get'),

    // POST /api/ops/founders/add (routes.pb.js)
    "founders.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'founders.add'),

    // POST /api/ops/founders/update (routes.pb.js)
    "founders.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'founders.update'),

    // POST /api/ops/founders/reorder (routes.pb.js)
    "founders.reorder": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'founders.reorder'),

    // POST /api/ops/founders/remove (routes.pb.js)
    "founders.remove": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'founders.remove'),

    // GET /api/ops/sources/list (routes.pb.js)
    "sources.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sources.list'),

    // GET /api/ops/sources/get (routes.pb.js)
    "sources.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sources.get'),

    // POST /api/ops/sources/add (routes.pb.js)
    "sources.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sources.add'),

    // POST /api/ops/sources/upload (routes.pb.js)
    "sources.upload": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sources.upload'),

    // POST /api/ops/sources/update (routes.pb.js)
    "sources.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sources.update'),

    // POST /api/ops/sources/remove (routes.pb.js)
    "sources.remove": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'sources.remove'),

    // GET /api/ops/review/checks (routes.pb.js)
    "review.checks": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'review.checks'),

    // GET /api/ops/review/odds (routes.pb.js)
    "review.odds": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'review.odds'),

    // POST /api/ops/gather/begin (routes.pb.js)
    "gather.begin": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'gather.begin'),

    // POST /api/ops/gather/finish (routes.pb.js)
    "gather.finish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'gather.finish'),

    // GET /api/ops/messages/list (routes.pb.js)
    "messages.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'messages.list'),

    // POST /api/ops/messages/remove (routes.pb.js)
    "messages.remove": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'messages.remove'),

    // POST /api/ops/messages/reply (routes.pb.js)
    "messages.reply": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'messages.reply'),

    // GET /api/ops/submit/ready (routes.pb.js)
    "submit.ready": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'submit.ready'),

    // GET /api/ops/submit/packet (routes.pb.js)
    "submit.packet": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'submit.packet'),

    // POST /api/ops/submit/progress (routes.pb.js)
    "submit.progress": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'submit.progress'),

    // POST /api/ops/submit/status (routes.pb.js)
    "submit.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'submit.status'),

    // GET /api/ops/export/markdown (routes.pb.js)
    "export.markdown": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'export.markdown'),
  },
};
