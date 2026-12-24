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
    // GET /api/ops/pdfs/list (agent_ops.pb.js)
    "pdfs.list": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.pdfsList(app, p));
    },

    // GET /api/ops/pdfs/get (agent_ops.pb.js)
    "pdfs.get": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.pdfsGet(app, p));
    },

    // POST /api/ops/pdfs/upload (agent_ops.pb.js)
    "pdfs.upload": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.pdfsUpload(app, p));
    },

    // POST /api/ops/pdfs/delete (agent_ops.pb.js)
    "pdfs.delete": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.pdfsDelete(app, p));
    },

    // GET /api/ops/splits/preview (agent_ops.pb.js)
    "splits.preview": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.splitsPreview(app, p));
    },

    // POST /api/ops/splits/create (agent_ops.pb.js)
    "splits.create": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.splitsCreate(app, p));
    },

    // GET /api/ops/splits/get (agent_ops.pb.js)
    "splits.get": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.splitsGet(app, p));
    },
  },
};
