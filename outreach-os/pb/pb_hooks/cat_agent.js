/**
 * Catalog: your AI agent's asks, and the feed.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const TRIGGERS = ['prepare_people', 'find_people', 'redraft_email', 'handle_replies'];
const ALL = ['qualify_people', 'prepare_people', 'find_people', 'redraft_email', 'handle_replies', 'plan_outreach', 'review_results'];
const REQUEST = S('The request id you work on (refused when that ask was replaced)');

module.exports = [
  { name: 'agent.cannot', method: 'POST', fn: 'lib_agent.opCannot', effect: 'write', desc: 'Your AI agent: say you could not do an item a trigger asked, and why. --record: qualify_people the person id (not a fit); prepare_people the person id (skipped); find_people the group_id of the ask (that group stops), else the outreach id; redraft_email the person id; handle_replies the reply id (it goes to the user); plan_outreach, review_results the outreach id.', params: { trigger: S('The trigger', { required: true, enum: ALL }), record: S('The item: see the description', { required: true }), reason: S('What you saw and what the person can do', { required: true }), request: REQUEST } },
  { name: 'agent.retry', method: 'POST', fn: 'lib_agent.opRetry', agent: 'deny', where: 'the outreach page or the reply, Ask your AI agent or Retry', effect: 'write', desc: 'Ask your AI agent again (Retry, or Ask your AI agent when the switch is off): any time 10 seconds after the last ask; the new request replaces the old one. prepare_people and find_people: the outreach; redraft_email: the person; handle_replies: the reply.', params: { trigger: S('The trigger', { required: true, enum: TRIGGERS }), record: S('The outreach, person or reply id', { required: true }) } },
  { name: 'activity.list', method: 'GET', fn: 'lib_activity.list', effect: 'read', desc: 'The feed, newest first: what you, your AI agent and the app did, with the stage moves. By outreach or person; scroll with --cursor.', params: { outreach: S('The outreach (id or name)'), person: S('The person (id or email)'), cursor: S('next_cursor of the previous page'), limit: N('Rows per page') } },
];
