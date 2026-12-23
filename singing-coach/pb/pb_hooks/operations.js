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
    "app.guide": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_guide.js`).guide(app, p), 'app.guide', ['topic']),

    // GET /api/ops/app/state (ops.pb.js)
    "app.state": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).state(app), 'app.state', []),

    // GET /api/ops/app/context (ops.pb.js)
    "app.context": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).context(app), 'app.context', []),

    // GET /api/ops/settings/get (ops.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).settingsGet(app), 'settings.get', []),

    // GET /api/ops/voice/get (ops.pb.js)
    "voice.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_voice.js`).get(app), 'voice.get', []),

    // GET /api/ops/health/get (ops.pb.js)
    "health.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_health.js`).get(app), 'health.get', []),

    // GET /api/ops/songs/list (ops.pb.js)
    "songs.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_songs.js`).list(app, p, e), 'songs.list', ['q', 'level', 'kind', 'status', 'language', 'archived']),

    // GET /api/ops/songs/get (ops.pb.js)
    "songs.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_songs.js`).get(app, p, e), 'songs.get', ['song', 'abc']),

    // POST /api/ops/songs/check (ops.pb.js)
    "songs.check": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_songs.js`).check(app, p, e), 'songs.check', ['abc', 'level', 'sections', 'song']),

    // POST /api/ops/songs/add (ops.pb.js)
    "songs.add": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_songs.js`).add(app, e, p), 'songs.add', ['abc', 'level', 'kind', 'sections', 'message', 'note', 'gloss', 'tags', 'title', 'duplicate']),

    // POST /api/ops/songs/update (ops.pb.js)
    "songs.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_songs.js`).update(app, e, p), 'songs.update', ['song', 'note', 'abc', 'sections', 'title', 'level', 'gloss', 'tags', 'composer', 'kind']),

    // GET /api/ops/songs/words (ops.pb.js)
    "songs.words": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_words.js`).view(app, p), 'songs.words', ['song', 'bars', 'verse']),

    // POST /api/ops/songs/shift-words (ops.pb.js)
    "songs.shift-words": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_words.js`).shift(app, e, p), 'songs.shift-words', ['song', 'bar', 'note', 'by', 'verse', 'through']),

    // POST /api/ops/songs/set-words (ops.pb.js)
    "songs.set-words": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_words.js`).set(app, e, p), 'songs.set-words', ['song', 'bars', 'text', 'verse']),

    // GET /api/ops/runs/list (ops.pb.js)
    "runs.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).list(app, p), 'runs.list', ['days', 'song', 'limit']),

    // GET /api/ops/runs/get (ops.pb.js)
    "runs.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).get(app, p), 'runs.get', ['run', 'track']),

    // GET /api/ops/sessions/list (ops.pb.js)
    "sessions.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).sessionsList(app, p), 'sessions.list', ['limit']),

    // GET /api/ops/sessions/get (ops.pb.js)
    "sessions.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).sessionGet(app, p), 'sessions.get', ['session']),

    // POST /api/ops/sessions/review (ops.pb.js)
    "sessions.review": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).review(app, e, p), 'sessions.review', ['session', 'text']),

    // GET /api/ops/review/pack (ops.pb.js)
    "review.pack": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_runs.js`).pack(app, p), 'review.pack', ['session']),

    // GET /api/ops/coach/list (ops.pb.js)
    "coach.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_coach.js`).list(app, p, e), 'coach.list', []),

    // GET /api/ops/coach/get (ops.pb.js)
    "coach.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_coach.js`).get(app, p), 'coach.get', ['message']),

    // POST /api/ops/coach/reply (ops.pb.js)
    "coach.reply": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_coach.js`).reply(app, e, p), 'coach.reply', ['message', 'text', 'new', 'failed']),

    // POST /api/ops/coach/unsend (ops.pb.js)
    "coach.unsend": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_coach.js`).unsend(app, e, p), 'coach.unsend', ['message']),

    // GET /api/ops/plan/today (ops.pb.js)
    "plan.today": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_plan.js`).today(app, p), 'plan.today', ['day']),

    // POST /api/ops/plan/set (ops.pb.js)
    "plan.set": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_plan.js`).set(app, e, p), 'plan.set', ['blocks', 'note', 'day']),

    // GET /api/ops/stats/home (ops.pb.js)
    "stats.home": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stats.js`).home(app), 'stats.home', []),

    // GET /api/ops/stats/song (ops.pb.js)
    "stats.song": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stats.js`).song(app, p), 'stats.song', ['song']),

    // GET /api/ops/stats/voice (ops.pb.js)
    "stats.voice": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stats.js`).voice(app), 'stats.voice', []),

    // GET /api/ops/learn/state (ops.pb.js)
    "learn.state": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_learn.js`).state(app, p, e), 'learn.state', []),

    // GET /api/ops/drills/list (ops.pb.js)
    "drills.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_learn.js`).drillList(app, p), 'drills.list', ['days']),

    // POST /api/ops/abc/parse (ops.pb.js)
    "abc.parse": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_learn.js`).parse(app, p), 'abc.parse', ['abc']),

    // GET /api/models/part (models.pb.js)
    "models.part": (e) => require(`${__hooks}/lib_models.js`).part(e),
  },
};
