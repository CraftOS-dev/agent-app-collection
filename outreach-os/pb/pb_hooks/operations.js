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
const answering = (e) => require(`${__hooks}/a2app_answer.js`).answering(e);

module.exports = {
  // Declared in events.json: what each may carry and how often it may be asked.
  events: require(`${HOOKS}/../../events.json`).events,
  onTask: (task, a2app) => require(`${__hooks}/agent_requests.js`).follow(task, a2app.app),
  readOnly: { agent_requests: ["status", "fired_by", "claimed_by", "result", "error"] },

  handlers: {
    // GET /api/ops/activity/list (routes.pb.js)
    "activity.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'activity.list'),

    // POST /api/ops/agent/cannot (routes.pb.js)
    "agent.cannot": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'agent.cannot'),

    // GET /api/ops/app/batch (routes.pb.js)
    "app.batch": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'app.batch'),

    // GET /api/ops/app/guide (routes.pb.js)
    "app.guide": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'app.guide'),

    // GET /api/ops/app/home (routes.pb.js)
    "app.home": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'app.home'),

    // GET /api/ops/app/status (routes.pb.js)
    "app.status": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'app.status'),

    // POST /api/ops/attachments/add (routes.pb.js)
    "attachments.add": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'attachments.add'),

    // GET /api/ops/attachments/list (routes.pb.js)
    "attachments.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'attachments.list'),

    // POST /api/ops/attachments/remove (routes.pb.js)
    "attachments.remove": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'attachments.remove'),

    // POST /api/ops/attachments/update (routes.pb.js)
    "attachments.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'attachments.update'),

    // GET /api/ops/brief/get (routes.pb.js)
    "brief.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'brief.get'),

    // POST /api/ops/brief/update (routes.pb.js)
    "brief.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'brief.update'),

    // GET /api/ops/changes/list (routes.pb.js)
    "changes.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'changes.list'),

    // POST /api/ops/changes/undo (routes.pb.js)
    "changes.undo": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'changes.undo'),

    // POST /api/ops/dnc/add (routes.pb.js)
    "dnc.add": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'dnc.add'),

    // GET /api/ops/dnc/list (routes.pb.js)
    "dnc.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'dnc.list'),

    // POST /api/ops/emails/draft-save (routes.pb.js)
    "emails.draft-save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'emails.draft-save'),

    // GET /api/ops/emails/get (routes.pb.js)
    "emails.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'emails.get'),

    // GET /api/ops/emails/list (routes.pb.js)
    "emails.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'emails.list'),

    // POST /api/ops/groups/create (routes.pb.js)
    "groups.create": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'groups.create'),

    // POST /api/ops/groups/duplicate (routes.pb.js)
    "groups.duplicate": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'groups.duplicate'),

    // GET /api/ops/groups/get (routes.pb.js)
    "groups.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'groups.get'),

    // GET /api/ops/groups/list (routes.pb.js)
    "groups.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'groups.list'),

    // POST /api/ops/groups/pause (routes.pb.js)
    "groups.pause": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'groups.pause'),

    // POST /api/ops/groups/resume (routes.pb.js)
    "groups.resume": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'groups.resume'),

    // POST /api/ops/groups/update (routes.pb.js)
    "groups.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'groups.update'),

    // GET /api/ops/mail/status (routes.pb.js)
    "mail.status": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'mail.status'),

    // POST /api/ops/mail/sweep (routes.pb.js)
    "mail.sweep": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'mail.sweep'),

    // POST /api/ops/outreach/create (routes.pb.js)
    "outreach.create": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outreach.create'),

    // GET /api/ops/outreach/get (routes.pb.js)
    "outreach.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outreach.get'),

    // GET /api/ops/outreach/list (routes.pb.js)
    "outreach.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outreach.list'),

    // POST /api/ops/outreach/pause (routes.pb.js)
    "outreach.pause": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outreach.pause'),

    // GET /api/ops/outreach/settings-get (routes.pb.js)
    "outreach.settings-get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outreach.settings-get'),

    // GET /api/ops/outreach/summary (routes.pb.js)
    "outreach.summary": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outreach.summary'),

    // POST /api/ops/outreach/update (routes.pb.js)
    "outreach.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'outreach.update'),

    // POST /api/ops/people/add (routes.pb.js)
    "people.add": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.add'),

    // POST /api/ops/people/find-done (routes.pb.js)
    "people.find-done": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.find-done'),

    // GET /api/ops/people/get (routes.pb.js)
    "people.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.get'),

    // POST /api/ops/people/import (routes.pb.js)
    "people.import": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.import'),

    // GET /api/ops/people/list (routes.pb.js)
    "people.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.list'),

    // POST /api/ops/people/mark (routes.pb.js)
    "people.mark": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.mark'),

    // GET /api/ops/people/preview (routes.pb.js)
    "people.preview": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.preview'),

    // POST /api/ops/people/qualify (routes.pb.js)
    "people.qualify": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.qualify'),

    // POST /api/ops/people/research-save (routes.pb.js)
    "people.research-save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.research-save'),

    // POST /api/ops/people/set-group (routes.pb.js)
    "people.set-group": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.set-group'),

    // POST /api/ops/people/stop (routes.pb.js)
    "people.stop": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.stop'),

    // POST /api/ops/people/update (routes.pb.js)
    "people.update": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'people.update'),

    // GET /api/ops/pipeline/export (routes.pb.js)
    "pipeline.export": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'pipeline.export'),

    // GET /api/ops/plans/get (routes.pb.js)
    "plans.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'plans.get'),

    // GET /api/ops/plans/list (routes.pb.js)
    "plans.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'plans.list'),

    // POST /api/ops/plans/save (routes.pb.js)
    "plans.save": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'plans.save'),

    // POST /api/ops/replies/done (routes.pb.js)
    "replies.done": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'replies.done'),

    // GET /api/ops/replies/get (routes.pb.js)
    "replies.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'replies.get'),

    // POST /api/ops/replies/label (routes.pb.js)
    "replies.label": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'replies.label'),

    // GET /api/ops/replies/list (routes.pb.js)
    "replies.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'replies.list'),

    // POST /api/ops/results/export (routes.pb.js)
    "results.export": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'results.export'),

    // GET /api/ops/results/get (routes.pb.js)
    "results.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'results.get'),

    // GET /api/ops/settings/get (routes.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'settings.get'),

    // GET /api/ops/suggestions/list (routes.pb.js)
    "suggestions.list": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'suggestions.list'),

    // POST /api/ops/targeting/add-competitor (routes.pb.js)
    "targeting.add-competitor": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'targeting.add-competitor'),

    // GET /api/ops/targeting/get (routes.pb.js)
    "targeting.get": (e) => require(`${__hooks}/lib_ops.js`).run(answering(e), 'targeting.get'),
  },
};
