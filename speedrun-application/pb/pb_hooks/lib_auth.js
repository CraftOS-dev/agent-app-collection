/// <reference path="../pb_data/types.d.ts" />
/**
 * Who is calling. The app binds to this machine and has no sign-in: a caller
 * is the founder, unless it calls with a credential, which pages never hold:
 * then it is your AI agent. Operations marked agent 'deny' are for the founders only (pressing
 * Submit, confirming an answer, starting your AI agent's work).
 */

/** True when your AI agent makes the call, one that a person approved included. */
function isAgent(e) {
  const who = require(`${__hooks}/_a2app_impl.js`).caller(e);
  return who !== null && who.agent;
}

function context(e, spec) {
  const agent = isAgent(e);
  if (agent && spec.agent === 'deny') {
    throw require(`${__hooks}/lib_util.js`).fail(403, 'Your AI agent cannot run ' + spec.name + ': a founder does this in the app' + (spec.press ? ', with ' + spec.press : '') + '. Tell them.', 'agent_not_permitted', { press: spec.press || '' });
  }
  return { e: e, app: e.app, op: spec.name, isAgent: agent, actor: agent ? 'agent' : 'person' };
}

/** A context for background jobs (no request). */
function system(app) {
  return { e: null, app: app, op: '', isAgent: false, actor: 'system' };
}

module.exports = { isAgent: isAgent, context: context, system: system };
