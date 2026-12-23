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
    // POST /api/ops/ai/generate (ops.pb.js)
    "ai.generate": (e) => {
      const bridge = require(`${__hooks}/craftbot.js`);
      const body = e.requestInfo().body || {};
      const prompt = String(body.prompt || '');
      const system = String(body.system || '');
      if (prompt === '') {
        return e.json(400, { error: 'prompt is required' });
      }
      const raw = bridge.callLLM(prompt, system);
      return e.json(200, { text: raw || '' });
    },

    // GET /api/ops/integrations/status (ops.pb.js)
    "integrations.status": (e) => {
      // The language model CraftBot lends, when it runs the app.
      const configured = require(`${__hooks}/craftbot.js`).llmAvailable();
      return e.json(200, { llmAvailable: configured });
    },

    // POST /api/ops/sessions/list (agent_ops.pb.js)
    "sessions.list": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.listSessions(app));
    },

    // POST /api/ops/sessions/get (agent_ops.pb.js)
    "sessions.get": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.getSession(app, p));
    },

    // POST /api/ops/sessions/result (agent_ops.pb.js)
    "sessions.result": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.sessionResult(app, p));
    },

    // POST /api/ops/sessions/create (agent_ops.pb.js)
    "sessions.create": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.createSession(app, p));
    },

    // POST /api/ops/sessions/regenerate (agent_ops.pb.js)
    "sessions.regenerate": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.regenerateSession(app, p));
    },

    // POST /api/ops/sessions/pick (agent_ops.pb.js)
    "sessions.pick": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.pickSegments(app, p));
    },

    // POST /api/ops/sessions/delete (agent_ops.pb.js)
    "sessions.delete": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      return lib.handle(e, (p, app) => lib.deleteSession(app, p));
    },
  },
};
