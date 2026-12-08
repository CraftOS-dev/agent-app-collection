/**
 * Catalog: the Inbox (what waits for people), your AI agent's proposals,
 * questions to your AI agent and asking it again, notifications.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const PAGE = { limit: N('Rows (default 50)'), offset: N('Rows to skip') };
const QUESTION = S('Question id', { required: true });
const PROPOSAL = S('Proposal id', { required: true });

module.exports = [
  { name: 'inbox.list', method: 'GET', fn: 'lib_inbox.list', perm: 'signed', effect: 'read', desc: 'What waits, in sections: for_you (sign-ups to let in, proposals to decide, work not picked up, hand-overs), agent (work in flight, proposals, answers), alerts (unread notifications) or done.', params: { view: S('for_you (default), agent, alerts or done', { enum: ['for_you', 'agent', 'alerts', 'done'] }) } },
  {
    name: 'inbox.route',
    method: 'POST',
    fn: 'lib_notify.route',
    perm: 'signed',
    effect: 'write',
    desc: 'Your AI agent only: hand a request you may not do (a people-only op, an approval, a refused change) to the people who can, as an Inbox item for the role of --op (or --role, --member).',
    params: {
      request: S('What was asked, with the record, dates and amounts (shown quoted)', { required: true }),
      op: S('The op that needs a person, e.g. checks.void-line'),
      role: S('Role code, e.g. manager'),
      member: S('A member (id or email) instead of a role'),
      record: S('The id of the record it is about, of any module (a campaign, check, booking, supplier, recipe, proposal, staff...): the Inbox item links to it'),
      asked_by: S('Who asked you (a member email or a name), shown with the request'),
      link: S('An in-app route starting with #/ (default: the record)'),
    },
  },

  { name: 'proposals.list', method: 'GET', fn: 'lib_agent_views.proposalsList', perm: 'signed', effect: 'read', desc: "Your AI agent's proposals the caller can act on: pending (default, oldest first) or decided, each with its changes (before and after), stale marks and the undo window. Your AI agent gets one row per proposal (proposals.get for one in full).", params: Object.assign({ status: S('pending, decided or all', { enum: ['pending', 'decided', 'all'] }), kind: S('menu, stock, purchasing, team, guests, reach, channels, bookings, packs or mixed') }, PAGE) },
  { name: 'proposals.get', method: 'GET', fn: 'lib_proposals.get', perm: 'signed', effect: 'read', desc: 'One proposal with its changes and their states (pending, applied, stale, failed, dismissed, superseded, undone).', params: { proposal: PROPOSAL } },
  { name: 'proposals.create', method: 'POST', fn: 'lib_proposals.create', perm: 'signed', effect: 'write', desc: 'Your AI agent: propose several related changes as one set a person accepts together: items [{op, params}] (each op one you may call, with its own params; each is checked first). The proposal\'s kind follows the ops.', params: { title: S('What the set does'), why: S('One or two lines on why'), outlet: S('The outlet it is about'), items: S('JSON list of changes, each {"op":"<an op you may call>","params":{<that op\'s own params>}}, e.g. [{"op":"items.change","params":{"item":"<id>","price":"39.90"}},{"op":"eighty-six.set","params":{"item":"<id>","back":"end_of_day"}}]', { required: true }) } },
  { name: 'proposals.accept', method: 'POST', fn: 'lib_proposals.accept', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Accept a proposal (all changes, or the chosen ones; the rest are dismissed). Each runs as you, checked again first; a change that moved since is skipped as stale.', params: { proposal: PROPOSAL, items: S('JSON list of the indexes of the changes to apply, from 0 (default all), e.g. [0,2]') } },
  { name: 'proposals.dismiss', method: 'POST', fn: 'lib_proposals.dismiss', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Dismiss a proposal, with a note for your AI agent.', params: { proposal: PROPOSAL, note: S('Why, so your AI agent does better next time') } },
  { name: 'proposals.withdraw', method: 'POST', fn: 'lib_proposals.withdraw', perm: 'signed', effect: 'write', desc: 'Withdraw a pending proposal that no longer applies.', params: { proposal: PROPOSAL } },
  { name: 'proposals.undo', method: 'POST', fn: 'lib_proposals.undo', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Put back what an accepted proposal changed (within the undo window; a value changed since is left as it is).', params: { proposal: PROPOSAL } },

  { name: 'questions.ask', method: 'POST', fn: 'lib_agent.questionAsk', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Ask your AI agent a question about the restaurant (one question asks it once; the answer comes back here and in the Inbox).', params: { question: S('The question', { required: true }), context: S('Where you were, e.g. outlets:Bangsar'), outlet: S('The outlet it is about') } },
  { name: 'questions.list', method: 'GET', fn: 'lib_agent.questionList', perm: 'signed', effect: 'read', desc: 'Questions to your AI agent: the ones the caller asked (administrators add --everyone true; your AI agent sees all), newest first, with the answer and the ask.', params: Object.assign({ status: S('asked, answered, cancelled or all (default)', { enum: ['asked', 'answered', 'cancelled', 'all'] }), everyone: B('Administrators: the questions of everyone') }, PAGE) },
  { name: 'questions.get', method: 'GET', fn: 'lib_agent.questionGet', perm: 'signed', effect: 'read', desc: 'One question with who asked it, from where, and the answer.', params: { question: QUESTION } },
  { name: 'questions.answer', method: 'POST', fn: 'lib_agent.questionAnswer', perm: 'signed', effect: 'write', desc: 'Your AI agent: answer the question named by the question_asked job. The person who asked is notified.', params: { question: QUESTION, answer: S('The plain answer, short, with the numbers and dates you used', { required: true }) } },
  { name: 'questions.cancel', method: 'POST', fn: 'lib_agent.questionCancel', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Cancel a question you asked that is not answered yet.', params: { question: QUESTION } },
  { name: 'agent.retry', method: 'POST', fn: 'lib_agent.retryOp', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Ask your AI agent again about one record, once: after its ask ended or went 24 hours without being picked up.', params: { job: S('The job, e.g. question_asked', { required: true }), record: S('The record id the job names', { required: true }), collection: S('The collection of the record (checked against the job)') } },
  { name: 'agent.triggers', method: 'GET', fn: 'lib_agent_views.agentTriggers', perm: 'signed', effect: 'read', desc: 'What wakes your AI agent: each job in plain words (the record it names, its cooldown) and the automatic switches with their state.' },
  {
    name: 'agent.ask-end',
    method: 'POST',
    fn: 'lib_agent.askEndOp',
    perm: 'signed',
    effect: 'write',
    desc: 'Your AI agent: close the ask of a job that needs a person instead (a blocked send, a missing setting, their decision), with the reason they read. The person who asked is notified. Then complete the task.',
    params: {
      job: S('The job (the task capability), e.g. campaign_draft', { required: true }),
      record: S('The record id from the task payload, e.g. the campaign_id', { required: true }),
      reason: S('What blocks it and who can do it, in a line or two, e.g. "SMS is not set up: an owner adds the provider in Settings > Messaging."', { required: true }),
    },
  },

  { name: 'notifications.list', method: 'GET', fn: 'lib_notify.list', perm: 'signed', effect: 'read', desc: 'Your notifications, newest first, with the unread count.', params: Object.assign({ unread: B('Only unread ones') }, PAGE) },
  { name: 'notifications.read', method: 'POST', fn: 'lib_notify.read', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Mark a notification read (or unread with --read false).', params: { notification: S('Notification id', { required: true }), read: B('Read (default true)') } },
  { name: 'notifications.read-all', method: 'POST', fn: 'lib_notify.readAll', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Mark all your notifications read.' },
];
