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
    // GET /api/ops/app/guide (agent_ops.pb.js)
    "app.guide": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, () => A.guide());
    },

    // GET /api/ops/sheets/list (agent_ops.pb.js)
    "sheets.list": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.sheetsList(app, p));
    },

    // GET /api/ops/sheets/get (agent_ops.pb.js)
    "sheets.get": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.sheetsGet(app, p));
    },

    // POST /api/ops/sheets/create (agent_ops.pb.js)
    "sheets.create": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.sheetsCreate(app, p));
    },

    // POST /api/ops/sheets/rename (agent_ops.pb.js)
    "sheets.rename": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.sheetsRename(app, p));
    },

    // POST /api/ops/sheets/delete (agent_ops.pb.js)
    "sheets.delete": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.sheetsDelete(app, p));
    },

    // POST /api/ops/sheets/freeze (agent_ops.pb.js)
    "sheets.freeze": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.sheetsFreeze(app, p));
    },

    // POST /api/ops/sheets/import-csv (agent_ops.pb.js)
    "sheets.import-csv": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.sheetsImportCsv(app, p));
    },

    // GET /api/ops/sheets/export-csv (agent_ops.pb.js)
    "sheets.export-csv": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.sheetsExportCsv(app, p));
    },

    // GET /api/ops/cells/read (agent_ops.pb.js)
    "cells.read": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.cellsRead(app, p));
    },

    // GET /api/ops/cells/find (agent_ops.pb.js)
    "cells.find": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.cellsFind(app, p));
    },

    // POST /api/ops/cells/set (agent_ops.pb.js)
    "cells.set": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.cellsSet(app, p));
    },

    // POST /api/ops/cells/paste (agent_ops.pb.js)
    "cells.paste": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.cellsPaste(app, p));
    },

    // POST /api/ops/cells/clear (agent_ops.pb.js)
    "cells.clear": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.cellsClear(app, p));
    },

    // POST /api/ops/cells/format (agent_ops.pb.js)
    "cells.format": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.cellsFormat(app, p));
    },

    // POST /api/ops/cells/fill (agent_ops.pb.js)
    "cells.fill": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.cellsFill(app, p));
    },

    // POST /api/ops/cells/copy (agent_ops.pb.js)
    "cells.copy": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.cellsCopy(app, p));
    },

    // POST /api/ops/cells/replace (agent_ops.pb.js)
    "cells.replace": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.cellsReplace(app, p));
    },

    // POST /api/ops/rows/add (agent_ops.pb.js)
    "rows.add": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.rowsAdd(app, p));
    },

    // POST /api/ops/rows/insert (agent_ops.pb.js)
    "rows.insert": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.rowsInsert(app, p));
    },

    // POST /api/ops/rows/delete (agent_ops.pb.js)
    "rows.delete": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.rowsDelete(app, p));
    },

    // POST /api/ops/rows/resize (agent_ops.pb.js)
    "rows.resize": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.rowsResize(app, p));
    },

    // POST /api/ops/columns/add (agent_ops.pb.js)
    "columns.add": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.columnsAdd(app, p));
    },

    // POST /api/ops/columns/insert (agent_ops.pb.js)
    "columns.insert": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.columnsInsert(app, p));
    },

    // POST /api/ops/columns/delete (agent_ops.pb.js)
    "columns.delete": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.columnsDelete(app, p));
    },

    // POST /api/ops/columns/update (agent_ops.pb.js)
    "columns.update": (e) => {
      const A = require(`${__hooks}/lib_agent.js`);
      return A.handle(e, (p, app) => A.columnsUpdate(app, p));
    },
  },
};
