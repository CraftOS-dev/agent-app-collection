/// <reference path="../pb_data/types.d.ts" />
/**
 * What runs each operation in operations.json.
 *
 * Each handler is one the app's screens call too, at the route named above it, so
 * a person and an agent run the same code. The adapter has checked the caller and
 * the arguments, and had a person approve a destructive call, before one runs. See
 * "An operation run by a route handler" in reference/blueprint.md.
 */

module.exports = {
  handlers: {
    // POST /api/ops/habits/clear-entries (ops.pb.js)
    "habits.clear-entries": (e) => {
      const habitId = String((e.requestInfo().body || {}).habit_id || '');
      if (habitId === '') {
        return e.json(400, { error: 'habit_id is required' });
      }
      const records = e.app.findRecordsByFilter('entries', `habit = "${habitId}"`, '', 0, 0);
      for (const record of records) {
        e.app.delete(record);
      }
      return e.json(200, { cleared: records.length });
    },

    // GET /api/ops/app/guide (agent_ops.pb.js)
    "app.guide": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.guide(app, p));
    },

    // GET /api/ops/app/state (agent_ops.pb.js)
    "app.state": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.state(app, p));
    },

    // GET /api/ops/habits/get (agent_ops.pb.js)
    "habits.get": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.habitGet(app, p));
    },

    // GET /api/ops/habits/history (agent_ops.pb.js)
    "habits.history": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.habitHistory(app, p));
    },

    // POST /api/ops/habits/create (agent_ops.pb.js)
    "habits.create": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.habitCreate(app, p));
    },

    // POST /api/ops/habits/update (agent_ops.pb.js)
    "habits.update": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.habitUpdate(app, p));
    },

    // POST /api/ops/habits/archive (agent_ops.pb.js)
    "habits.archive": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.habitArchive(app, p));
    },

    // POST /api/ops/habits/reorder (agent_ops.pb.js)
    "habits.reorder": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.habitReorder(app, p));
    },

    // POST /api/ops/habits/delete (agent_ops.pb.js)
    "habits.delete": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.habitDelete(app, p));
    },

    // POST /api/ops/entries/set (agent_ops.pb.js)
    "entries.set": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.entrySet(app, p));
    },

    // POST /api/ops/entries/mark (agent_ops.pb.js)
    "entries.mark": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.entryMark(app, p));
    },

    // POST /api/ops/entries/add (agent_ops.pb.js)
    "entries.add": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.entryAdd(app, p));
    },

    // POST /api/ops/categories/create (agent_ops.pb.js)
    "categories.create": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.categoryCreate(app, p));
    },

    // POST /api/ops/categories/delete (agent_ops.pb.js)
    "categories.delete": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.categoryDelete(app, p));
    },
  },
};
