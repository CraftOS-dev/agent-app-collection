/**
 * Catalog: replies (labels, answers).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const REPLY = S('The reply id', { required: true });
const LABELS = ['interested', 'question', 'meeting', 'referral', 'not_now', 'not_interested', 'unsubscribe', 'other'];

module.exports = [
  { name: 'replies.list', method: 'GET', fn: 'lib_replies.list', effect: 'read', desc: 'Replies by bucket (needs_you, interested, meeting, question, later, not_interested, opted_out, auto, bounce, all), newest first, with the count of every bucket.', params: { bucket: S('The bucket (default all)', { enum: ['needs_you', 'interested', 'meeting', 'question', 'later', 'not_interested', 'opted_out', 'auto', 'bounce', 'all'] }), outreach: S('The outreach (id or name)'), since: S('Only replies received since: 7d, 24h or a day YYYY-MM-DD'), cursor: S('next_cursor of the previous page'), limit: N('Rows per page') } },
  { name: 'replies.get', method: 'GET', fn: 'lib_replies.get', effect: 'read', desc: 'One reply in full with the whole conversation (our emails and theirs, in order), the answers, the person, the research and the outreach goal.', params: { reply: REPLY } },
  { name: 'replies.label', method: 'POST', fn: 'lib_replies.label', effect: 'write', desc: 'Your AI agent: label a reply with a one-line summary; for interested, question, meeting and referral add --answer_body (it waits for the person in Review). The person moves as the label says.', params: { reply: REPLY, label: S('The label', { required: true, enum: LABELS }), summary: S('One line on what they said', { required: true }), answer_body: S('The answer, plain text under 120 words'), request: S('Your AI agent: the request id you work on (refused when that ask was replaced)') } },
  { name: 'replies.relabel', method: 'POST', fn: 'lib_replies.relabel', agent: 'deny', where: 'Replies, the label chips', effect: 'write', desc: "Change a reply's label.", params: { reply: REPLY, label: S('The label', { required: true, enum: LABELS }) } },
  { name: 'replies.answer', method: 'POST', fn: 'lib_replies.answer', agent: 'deny', where: 'Replies, Write my own answer', effect: 'write', desc: 'Answer a reply in your own words; it goes in the next free slot, in their thread.', params: { reply: REPLY, body: S('The answer, plain text', { required: true }) } },
  { name: 'replies.draft', method: 'POST', fn: 'lib_replies.draft', agent: 'deny', where: 'Replies, Draft answer', effect: 'write', desc: 'Ask your AI agent to read the reply and draft an answer (handle_replies), when it has none.', params: { reply: REPLY } },
  { name: 'replies.done', method: 'POST', fn: 'lib_replies.done', effect: 'write', desc: 'Nothing more to do with this reply.', params: { reply: REPLY } },
];
