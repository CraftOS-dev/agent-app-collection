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
    // POST /api/ops/invoices/simulate-bill (ops.pb.js)
    "invoices.simulate-bill": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.simulateBill(app, p));
    },

    // GET /api/ops/dashboard/overview (agent_ops.pb.js)
    "dashboard.overview": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.dashboardOverview(app, p));
    },

    // GET /api/ops/subscriptions/list (agent_ops.pb.js)
    "subscriptions.list": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.subscriptionsList(app, p));
    },

    // GET /api/ops/invoices/list (agent_ops.pb.js)
    "invoices.list": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.invoicesList(app, p));
    },

    // GET /api/ops/invoices/get (agent_ops.pb.js)
    "invoices.get": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.invoicesGet(app, p));
    },

    // GET /api/ops/reports/monthly (agent_ops.pb.js)
    "reports.monthly": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.reportsMonthly(app, p));
    },

    // GET /api/ops/reports/monthly-csv (agent_ops.pb.js)
    "reports.monthly-csv": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.reportsMonthlyCsv(app, p));
    },

    // GET /api/ops/reports/yearly (agent_ops.pb.js)
    "reports.yearly": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.reportsYearly(app, p));
    },

    // POST /api/ops/invoices/add (agent_ops.pb.js)
    "invoices.add": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.invoicesAdd(app, p));
    },

    // POST /api/ops/invoices/delete (agent_ops.pb.js)
    "invoices.delete": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.invoicesDelete(app, p));
    },

    // POST /api/ops/subscriptions/add (agent_ops.pb.js)
    "subscriptions.add": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.subscriptionsAdd(app, p));
    },

    // POST /api/ops/subscriptions/set-status (agent_ops.pb.js)
    "subscriptions.set-status": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.subscriptionsSetStatus(app, p));
    },

    // POST /api/ops/subscriptions/delete (agent_ops.pb.js)
    "subscriptions.delete": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.subscriptionsDelete(app, p));
    },

    // POST /api/ops/groups/add (agent_ops.pb.js)
    "groups.add": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.groupsAdd(app, p));
    },

    // POST /api/ops/groups/update (agent_ops.pb.js)
    "groups.update": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.groupsUpdate(app, p));
    },

    // POST /api/ops/groups/delete (agent_ops.pb.js)
    "groups.delete": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.groupsDelete(app, p));
    },
  },
};
