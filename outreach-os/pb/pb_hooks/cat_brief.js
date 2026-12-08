/**
 * Catalog: an outreach's brief (what your AI agent works from when it researches and writes).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const REF = S('The outreach: its id or exact name', { required: true });
const LIST = (what) => S('JSON list of ' + what);

module.exports = [
  { name: 'brief.get', method: 'GET', fn: 'lib_brief.get', effect: 'read', desc: "An outreach's brief: goal, website, offer, proof points, call to action, tone, language, length (with its word limits), must mention, never say, sample email, and this outreach's sender name and signature (empty: the global ones, given in global).", params: { outreach: REF } },
  { name: 'brief.update', method: 'POST', fn: 'lib_brief.update', effect: 'write', desc: 'Change brief fields; drafts written after the change follow them. A list replaces the whole list.', params: { outreach: REF, goal: S('What the outreach is about'), website: S('A website for your AI agent to read (empty clears it)'), offer: S('The offer in a line or two'), proof_points: LIST('short proof points'), call_to_action: S('The one ask'), tone: S('warm, direct, formal or casual (empty: none set)'), language: S("auto (the person's language) or a fixed language, e.g. English"), length: S('short (first email under 120 words) or medium (under 180)', { enum: ['short', 'medium'] }), must_mention: LIST('things every first email mentions'), never_say: LIST('words or claims never to use'), sample_subject: S('The subject of the sample email'), sample_email: S('The sample email every first email follows, with placeholders {first_name} {company} {hook}'), sender_name: S("This outreach's sender name (empty: the global one)"), signature: S("This outreach's signature (empty: the global one)"), request: S('Your AI agent: the request id you work on (refused when that ask was replaced)') } },
];
