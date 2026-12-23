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
    // GET /api/ops/files/list (agent_ops.pb.js)
    "files.list": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.list(app, p));
    },

    // GET /api/ops/files/read (agent_ops.pb.js)
    "files.read": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.read(app, p));
    },

    // POST /api/ops/files/write (agent_ops.pb.js)
    "files.write": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.write(app, p));
    },

    // POST /api/ops/files/create (agent_ops.pb.js)
    "files.create": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.create(app, p));
    },

    // POST /api/ops/files/upload (agent_ops.pb.js)
    "files.upload": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.upload(app, p, false));
    },

    // POST /api/ops/files/upload-overwrite (agent_ops.pb.js)
    "files.upload-overwrite": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.upload(app, p, true));
    },

    // POST /api/ops/files/rename (agent_ops.pb.js)
    "files.rename": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.rename(app, p));
    },

    // POST /api/ops/files/move (agent_ops.pb.js)
    "files.move": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.move(app, p));
    },

    // POST /api/ops/files/delete (agent_ops.pb.js)
    "files.delete": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.remove(app, p));
    },

    // GET /api/ops/editor/tabs (agent_ops.pb.js)
    "editor.tabs": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.tabs(app));
    },
  },
};
