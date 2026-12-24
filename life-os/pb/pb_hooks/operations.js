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

    // GET /api/ops/home/summary (routes.pb.js)
    "home.summary": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'home.summary'),

    // GET /api/ops/find/all (routes.pb.js)
    "find.all": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'find.all'),

    // GET /api/ops/settings/get (routes.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.get'),

    // POST /api/ops/settings/update (routes.pb.js)
    "settings.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.update'),

    // GET /api/ops/activity/list (routes.pb.js)
    "activity.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'activity.list'),

    // POST /api/ops/activity/undo (routes.pb.js)
    "activity.undo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'activity.undo'),

    // GET /api/ops/activity/last (routes.pb.js)
    "activity.last": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'activity.last'),

    // GET /api/ops/calendar/status (routes.pb.js)
    "calendar.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'calendar.status'),

    // GET /api/ops/calendar/events (routes.pb.js)
    "calendar.events": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'calendar.events'),

    // POST /api/ops/calendar/sync (routes.pb.js)
    "calendar.sync": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'calendar.sync'),

    // GET /api/ops/routines/list (routes.pb.js)
    "routines.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'routines.list'),

    // GET /api/ops/world/place (routes.pb.js)
    "world.place": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'world.place'),

    // GET /api/ops/world/places (routes.pb.js)
    "world.places": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'world.places'),

    // GET /api/ops/world/weather (routes.pb.js)
    "world.weather": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'world.weather'),

    // GET /api/ops/world/news (routes.pb.js)
    "world.news": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'world.news'),

    // GET /api/ops/agent/brief (routes.pb.js)
    "agent.brief": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'agent.brief'),

    // GET /api/ops/agent/status (routes.pb.js)
    "agent.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'agent.status'),

    // GET /api/ops/asks/list (routes.pb.js)
    "asks.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.list'),

    // GET /api/ops/asks/get (routes.pb.js)
    "asks.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.get'),

    // POST /api/ops/asks/working (routes.pb.js)
    "asks.working": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.working'),

    // POST /api/ops/asks/answer (routes.pb.js)
    "asks.answer": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.answer'),

    // POST /api/ops/asks/fail (routes.pb.js)
    "asks.fail": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.fail'),

    // GET /api/ops/proposals/list (routes.pb.js)
    "proposals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.list'),

    // POST /api/ops/proposals/withdraw (routes.pb.js)
    "proposals.withdraw": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.withdraw'),

    // GET /api/ops/suggestions/list (routes.pb.js)
    "suggestions.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'suggestions.list'),

    // POST /api/ops/suggestions/create (routes.pb.js)
    "suggestions.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'suggestions.create'),

    // GET /api/ops/life/overview (routes.pb.js)
    "life.overview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'life.overview'),

    // GET /api/ops/life/area (routes.pb.js)
    "life.area": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'life.area'),

    // POST /api/ops/areas/set (routes.pb.js)
    "areas.set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'areas.set'),

    // POST /api/ops/areas/reorder (routes.pb.js)
    "areas.reorder": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'areas.reorder'),

    // GET /api/ops/goals/list (routes.pb.js)
    "goals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.list'),

    // GET /api/ops/goals/get (routes.pb.js)
    "goals.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.get'),

    // POST /api/ops/goals/create (routes.pb.js)
    "goals.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.create'),

    // POST /api/ops/goals/update (routes.pb.js)
    "goals.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.update'),

    // POST /api/ops/goals/set-state (routes.pb.js)
    "goals.set-state": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.set-state'),

    // POST /api/ops/goals/checkin (routes.pb.js)
    "goals.checkin": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.checkin'),

    // POST /api/ops/goals/uncheckin (routes.pb.js)
    "goals.uncheckin": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.uncheckin'),

    // POST /api/ops/goals/milestone (routes.pb.js)
    "goals.milestone": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.milestone'),

    // POST /api/ops/goals/delete (routes.pb.js)
    "goals.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.delete'),

    // POST /api/ops/goals/breakdown (routes.pb.js)
    "goals.breakdown": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.breakdown'),

    // GET /api/ops/board/get (routes.pb.js)
    "board.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'board.get'),

    // GET /api/ops/board/week (routes.pb.js)
    "board.week": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'board.week'),

    // POST /api/ops/board/plan (routes.pb.js)
    "board.plan": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'board.plan'),

    // GET /api/ops/tasks/list (routes.pb.js)
    "tasks.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.list'),

    // GET /api/ops/tasks/get (routes.pb.js)
    "tasks.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.get'),

    // POST /api/ops/tasks/create (routes.pb.js)
    "tasks.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.create'),

    // POST /api/ops/tasks/add-many (routes.pb.js)
    "tasks.add-many": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.add-many'),

    // POST /api/ops/tasks/update (routes.pb.js)
    "tasks.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.update'),

    // POST /api/ops/tasks/move (routes.pb.js)
    "tasks.move": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.move'),

    // POST /api/ops/tasks/complete (routes.pb.js)
    "tasks.complete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.complete'),

    // POST /api/ops/tasks/top (routes.pb.js)
    "tasks.top": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.top'),

    // POST /api/ops/tasks/check (routes.pb.js)
    "tasks.check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.check'),

    // POST /api/ops/tasks/reorder (routes.pb.js)
    "tasks.reorder": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.reorder'),

    // POST /api/ops/tasks/delete (routes.pb.js)
    "tasks.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.delete'),

    // GET /api/ops/projects/list (routes.pb.js)
    "projects.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.list'),

    // GET /api/ops/projects/get (routes.pb.js)
    "projects.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.get'),

    // POST /api/ops/projects/create (routes.pb.js)
    "projects.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.create'),

    // POST /api/ops/projects/update (routes.pb.js)
    "projects.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.update'),

    // POST /api/ops/projects/set-state (routes.pb.js)
    "projects.set-state": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.set-state'),

    // POST /api/ops/projects/reorder (routes.pb.js)
    "projects.reorder": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.reorder'),

    // POST /api/ops/projects/delete (routes.pb.js)
    "projects.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.delete'),

    // GET /api/ops/habits/list (routes.pb.js)
    "habits.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'habits.list'),

    // GET /api/ops/habits/get (routes.pb.js)
    "habits.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'habits.get'),

    // POST /api/ops/habits/create (routes.pb.js)
    "habits.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'habits.create'),

    // POST /api/ops/habits/update (routes.pb.js)
    "habits.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'habits.update'),

    // POST /api/ops/habits/reorder (routes.pb.js)
    "habits.reorder": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'habits.reorder'),

    // POST /api/ops/habits/tap (routes.pb.js)
    "habits.tap": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'habits.tap'),

    // POST /api/ops/habits/log (routes.pb.js)
    "habits.log": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'habits.log'),

    // POST /api/ops/habits/unlog (routes.pb.js)
    "habits.unlog": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'habits.unlog'),

    // POST /api/ops/habits/delete (routes.pb.js)
    "habits.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'habits.delete'),

    // GET /api/ops/days/get (routes.pb.js)
    "days.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'days.get'),

    // GET /api/ops/days/month (routes.pb.js)
    "days.month": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'days.month'),

    // POST /api/ops/days/note (routes.pb.js)
    "days.note": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'days.note'),

    // GET /api/ops/journal/list (routes.pb.js)
    "journal.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journal.list'),

    // GET /api/ops/journal/get (routes.pb.js)
    "journal.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journal.get'),

    // GET /api/ops/journal/photo (routes.pb.js)
    "journal.photo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journal.photo'),

    // GET /api/ops/journal/memories (routes.pb.js)
    "journal.memories": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journal.memories'),

    // GET /api/ops/journal/heat (routes.pb.js)
    "journal.heat": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journal.heat'),

    // GET /api/ops/recap/week (routes.pb.js)
    "recap.week": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recap.week'),

    // POST /api/ops/recap/write (routes.pb.js)
    "recap.write": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recap.write'),

    // GET /api/ops/people/list (routes.pb.js)
    "people.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.list'),

    // GET /api/ops/people/get (routes.pb.js)
    "people.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.get'),

    // GET /api/ops/people/reach (routes.pb.js)
    "people.reach": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.reach'),

    // POST /api/ops/people/create (routes.pb.js)
    "people.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.create'),

    // POST /api/ops/people/update (routes.pb.js)
    "people.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.update'),

    // POST /api/ops/people/link (routes.pb.js)
    "people.link": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.link'),

    // POST /api/ops/people/touch (routes.pb.js)
    "people.touch": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.touch'),

    // POST /api/ops/people/untouch (routes.pb.js)
    "people.untouch": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.untouch'),

    // POST /api/ops/people/delete (routes.pb.js)
    "people.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.delete'),

    // GET /api/ops/events/list (routes.pb.js)
    "events.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'events.list'),

    // POST /api/ops/events/create (routes.pb.js)
    "events.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'events.create'),

    // POST /api/ops/events/update (routes.pb.js)
    "events.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'events.update'),

    // POST /api/ops/events/delete (routes.pb.js)
    "events.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'events.delete'),

    // GET /api/ops/health/day (routes.pb.js)
    "health.day": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'health.day'),

    // POST /api/ops/health/log (routes.pb.js)
    "health.log": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'health.log'),

    // GET /api/ops/health/trend (routes.pb.js)
    "health.trend": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'health.trend'),

    // GET /api/ops/workouts/list (routes.pb.js)
    "workouts.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'workouts.list'),

    // POST /api/ops/workouts/add (routes.pb.js)
    "workouts.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'workouts.add'),

    // POST /api/ops/workouts/update (routes.pb.js)
    "workouts.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'workouts.update'),

    // POST /api/ops/workouts/delete (routes.pb.js)
    "workouts.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'workouts.delete'),

    // GET /api/ops/money/month (routes.pb.js)
    "money.month": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'money.month'),

    // GET /api/ops/money/entries (routes.pb.js)
    "money.entries": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'money.entries'),

    // POST /api/ops/money/add (routes.pb.js)
    "money.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'money.add'),

    // POST /api/ops/money/update (routes.pb.js)
    "money.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'money.update'),

    // POST /api/ops/money/delete (routes.pb.js)
    "money.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'money.delete'),

    // GET /api/ops/pots/list (routes.pb.js)
    "pots.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pots.list'),

    // POST /api/ops/pots/create (routes.pb.js)
    "pots.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pots.create'),

    // POST /api/ops/pots/update (routes.pb.js)
    "pots.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pots.update'),

    // POST /api/ops/pots/add (routes.pb.js)
    "pots.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pots.add'),

    // POST /api/ops/pots/delete (routes.pb.js)
    "pots.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pots.delete'),

    // GET /api/ops/bills/list (routes.pb.js)
    "bills.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bills.list'),

    // POST /api/ops/bills/create (routes.pb.js)
    "bills.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bills.create'),

    // POST /api/ops/bills/update (routes.pb.js)
    "bills.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bills.update'),

    // POST /api/ops/bills/pay (routes.pb.js)
    "bills.pay": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bills.pay'),

    // POST /api/ops/bills/delete (routes.pb.js)
    "bills.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bills.delete'),

    // GET /api/ops/books/shelf (routes.pb.js)
    "books.shelf": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'books.shelf'),

    // GET /api/ops/books/list (routes.pb.js)
    "books.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'books.list'),

    // POST /api/ops/books/add (routes.pb.js)
    "books.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'books.add'),

    // POST /api/ops/books/update (routes.pb.js)
    "books.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'books.update'),

    // POST /api/ops/books/delete (routes.pb.js)
    "books.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'books.delete'),

    // GET /api/ops/learning/list (routes.pb.js)
    "learning.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'learning.list'),

    // POST /api/ops/learning/add (routes.pb.js)
    "learning.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'learning.add'),

    // POST /api/ops/learning/update (routes.pb.js)
    "learning.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'learning.update'),

    // POST /api/ops/learning/practice (routes.pb.js)
    "learning.practice": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'learning.practice'),

    // POST /api/ops/learning/delete (routes.pb.js)
    "learning.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'learning.delete'),

    // GET /api/ops/bucket/list (routes.pb.js)
    "bucket.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bucket.list'),

    // POST /api/ops/bucket/add (routes.pb.js)
    "bucket.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bucket.add'),

    // POST /api/ops/bucket/update (routes.pb.js)
    "bucket.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bucket.update'),

    // POST /api/ops/bucket/delete (routes.pb.js)
    "bucket.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bucket.delete'),

    // GET /api/ops/trips/list (routes.pb.js)
    "trips.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trips.list'),

    // POST /api/ops/trips/add (routes.pb.js)
    "trips.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trips.add'),

    // POST /api/ops/trips/update (routes.pb.js)
    "trips.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trips.update'),

    // POST /api/ops/trips/pack (routes.pb.js)
    "trips.pack": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trips.pack'),

    // POST /api/ops/trips/delete (routes.pb.js)
    "trips.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trips.delete'),

    // GET /api/ops/chores/list (routes.pb.js)
    "chores.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'chores.list'),

    // POST /api/ops/chores/add (routes.pb.js)
    "chores.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'chores.add'),

    // POST /api/ops/chores/update (routes.pb.js)
    "chores.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'chores.update'),

    // POST /api/ops/chores/done (routes.pb.js)
    "chores.done": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'chores.done'),

    // POST /api/ops/chores/delete (routes.pb.js)
    "chores.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'chores.delete'),

    // GET /api/ops/shopping/list (routes.pb.js)
    "shopping.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shopping.list'),

    // POST /api/ops/shopping/add (routes.pb.js)
    "shopping.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shopping.add'),

    // POST /api/ops/shopping/check (routes.pb.js)
    "shopping.check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shopping.check'),

    // POST /api/ops/shopping/update (routes.pb.js)
    "shopping.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shopping.update'),

    // POST /api/ops/shopping/clear (routes.pb.js)
    "shopping.clear": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shopping.clear'),

    // POST /api/ops/shopping/delete (routes.pb.js)
    "shopping.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shopping.delete'),

    // GET /api/ops/focus/week (routes.pb.js)
    "focus.week": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'focus.week'),

    // GET /api/ops/focus/list (routes.pb.js)
    "focus.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'focus.list'),

    // POST /api/ops/focus/log (routes.pb.js)
    "focus.log": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'focus.log'),

    // POST /api/ops/focus/delete (routes.pb.js)
    "focus.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'focus.delete'),

    // GET /api/ops/wins/list (routes.pb.js)
    "wins.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'wins.list'),

    // POST /api/ops/wins/add (routes.pb.js)
    "wins.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'wins.add'),

    // POST /api/ops/wins/update (routes.pb.js)
    "wins.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'wins.update'),

    // POST /api/ops/wins/delete (routes.pb.js)
    "wins.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'wins.delete'),
  },
};
