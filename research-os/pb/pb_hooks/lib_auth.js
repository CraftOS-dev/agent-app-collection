/// <reference path="../pb_data/types.d.ts" />
/**
 * Who is calling. This app has one researcher and no sign-in (it binds to
 * this machine): a caller is the person, unless it calls with a credential, which
 * pages never hold: then it is your AI agent.
 *
 * Your AI agent may read and capture; what it judges is stored as
 * agent_proposed (handlers do this); operations marked agent 'deny' are for
 * people only (settings, confirming, confidentiality); 'propose' turns its
 * call into a proposal a person approves (lib_agent.proposeOrRun).
 */

/** True when your AI agent makes the call, one that a person approved included. */
function isAgent(e) {
  const who = require(`${__hooks}/_a2app_impl.js`).caller(e);
  return who !== null && who.agent;
}

/** The context every handler receives. */
function context(e, spec) {
  const agent = isAgent(e);
  const ctx = { e: e, app: e.app, op: spec.name, isAgent: agent, actor: agent ? 'agent' : 'person', batch: '' };
  if (agent && spec.agent === 'deny') {
    throw require(`${__hooks}/lib_util.js`).fail(403, 'Your AI agent cannot run ' + spec.name + ': a person does this in the app. Tell them what to do instead.', 'agent_not_permitted');
  }
  return ctx;
}

/** A context for jobs and hooks (no request). */
function system(app) {
  return { e: null, app: app, op: '', isAgent: false, actor: 'system', batch: '' };
}

module.exports = { isAgent: isAgent, context: context, system: system };
