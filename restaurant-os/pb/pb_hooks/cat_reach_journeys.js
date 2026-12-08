/**
 * Catalog: journeys (phase2-contract 1): messages plain code sends once the
 * owner switches them on; all start off.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});

module.exports = [
  {
    name: 'journeys.list',
    method: 'GET',
    fn: 'lib_journeys.listOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'The journeys (post_visit, first_visit, fourth_visit, birthday, lapsed, rebook, slow_shift): on or off, channel, message, timing, what they sent in 30 days.',
    params: {},
  },
  {
    name: 'journeys.save',
    method: 'POST',
    fn: 'lib_journeys.saveOp',
    perm: 'reach:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Switch a journey on or off, or change its channel, message, subject, timing settings and outlets.',
    params: { key: S('post_visit, first_visit, fourth_visit, birthday, lapsed, rebook or slow_shift', { required: true }), active: B('On or off'), channel: S('sms, whatsapp or email'), subject: S('Email subject'), template: S('The message ({first_name}, {outlet}, {feedback_link}, {day})'), settings: S('JSON, e.g. {"delay_min":120} or {"days":60}'), outlets: S('JSON list of outlet ids (empty: every outlet), e.g. ["<outlet id>"]') },
  },
];
