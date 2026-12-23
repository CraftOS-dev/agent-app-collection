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
    // POST /api/ops/sessions/summarize (ops.pb.js)
    "sessions.summarize": (e) => {
      const bridge = require(`${__hooks}/craftbot.js`);
      const sessionId = String((e.requestInfo().body || {}).session_id || '');
      if (sessionId === '') return e.json(400, { error: 'session_id is required' });
      let session;
      try {
        session = e.app.findRecordById('sessions', sessionId);
      } catch (_) {
        return e.json(404, { error: 'session not found: ' + sessionId });
      }
      const records = e.app.findRecordsByFilter('nodes', `session = "${sessionId}"`, 'created', 0, 0);
      const lines = records.map(
        (r) => '- [' + (r.get('kind') || 'idea') + '] ' + r.get('content'),
      );
      const summary = bridge.callLLM(
        'Summarize this brainstorm session titled "' +
          session.get('title') +
          '" (topic: ' +
          session.get('topic') +
          ') in 3-5 crisp bullet points, ending with one suggested next step.\n\nNodes:\n' +
          lines.join('\n'),
        'You are a concise brainstorming facilitator.',
      );
      if (!summary) {
        return e.json(503, { error: 'AI is unavailable (app not running inside CraftBot)' });
      }
      return e.json(200, { summary: summary });
    },

    // GET /api/ops/sessions/outline (ops.pb.js)
    "sessions.outline": (e) => {
      const sessionId = String(e.requestInfo().query.session_id || '');
      if (sessionId === '') {
        return e.json(400, { error: 'session_id query param required' });
      }
      let session;
      try {
        session = e.app.findRecordById('sessions', sessionId);
      } catch (_) {
        return e.json(404, { error: 'session not found: ' + sessionId });
      }
      const records = e.app.findRecordsByFilter('nodes', `session = "${sessionId}"`, 'created', 0, 0);
      const children = {};
      const roots = [];
      for (const record of records) {
        const parent = record.get('parent');
        if (parent) {
          (children[parent] = children[parent] || []).push(record);
        } else {
          roots.push(record);
        }
      }
      const lines = [];
      const walk = (record, depth) => {
        lines.push('  '.repeat(depth) + '- [' + (record.get('kind') || 'idea') + '] ' + record.get('content'));
        for (const child of children[record.id] || []) walk(child, depth + 1);
      };
      for (const root of roots) walk(root, 0);
      return e.json(200, {
        title: session.get('title'),
        topic: session.get('topic'),
        nodes: records.length,
        outline: lines.join('\n'),
      });
    },

    // GET /api/ops/sessions/get (agent_ops.pb.js)
    "sessions.get": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      const out = lib.run(e, lib.getSession);
      return e.json(out.status, out.body);
    },

    // POST /api/ops/sessions/create (agent_ops.pb.js)
    "sessions.create": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      const out = lib.run(e, lib.createSession);
      return e.json(out.status, out.body);
    },

    // POST /api/ops/sessions/ai-explore (agent_ops.pb.js)
    "sessions.ai-explore": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      const out = lib.run(e, lib.aiExplore);
      return e.json(out.status, out.body);
    },

    // POST /api/ops/nodes/add (agent_ops.pb.js)
    "nodes.add": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      const out = lib.run(e, lib.addNode);
      return e.json(out.status, out.body);
    },

    // POST /api/ops/nodes/edit (agent_ops.pb.js)
    "nodes.edit": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      const out = lib.run(e, lib.editNode);
      return e.json(out.status, out.body);
    },

    // POST /api/ops/nodes/expand (agent_ops.pb.js)
    "nodes.expand": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      const out = lib.run(e, lib.expandNode);
      return e.json(out.status, out.body);
    },

    // POST /api/ops/nodes/ai-answer (agent_ops.pb.js)
    "nodes.ai-answer": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      const out = lib.run(e, lib.aiAnswer);
      return e.json(out.status, out.body);
    },

    // POST /api/ops/nodes/delete (agent_ops.pb.js)
    "nodes.delete": (e) => {
      const lib = require(`${__hooks}/lib_agent.js`);
      const out = lib.run(e, lib.deleteNode);
      return e.json(out.status, out.body);
    },
  },
};
