/**
 * Catalog: settings and the do-not-contact list.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});

module.exports = [
  { name: 'settings.get', method: 'GET', fn: 'lib_settings.get', effect: 'read', desc: "Every setting: review before sending, follow-ups, wait days, daily limit, gap, send hours and days, time zone, stopping a company on a reply, sender name and signature, your AI agent's switches, demo, Gmail; with the time zones and the triggers." },
  {
    name: 'settings.update',
    method: 'POST',
    fn: 'lib_settings.update',
    agent: 'deny',
    where: 'Settings',
    effect: 'write',
    desc: 'Change settings. Demo can only be turned off.',
    params: {
      review_before_send: B('Review emails before sending'),
      followups: N('Follow-ups after the first email (0 to 3)'),
      wait_days: N('Business days between emails (1 to 14)'),
      daily_limit: N('Emails per day, all kinds (1 to 200)'),
      gap_minutes: N('Minutes between two sends (1 to 30)'),
      send_start: S('Send hours from, HH:MM'),
      send_end: S('Send hours to, HH:MM'),
      send_days: S('JSON list of days: mon, tue, wed, thu, fri, sat, sun'),
      timezone: S('IANA time zone'),
      stop_company_on_reply: B('Stop the company when someone replies'),
      sender_name: S('Sender name'),
      signature: S('Signature, plain text'),
      agent: S('JSON {"prepare_auto": true|false, "replies_auto": true|false}'),
      sweep_minutes: N('Minutes between mailbox checks (1 to 60)'),
      review_every_sends: N('Your AI agent reviews the results every this many emails sent (0 to 500; 0: daily while replies arrive)'),
      demo: B('false turns the demo off'),
    },
  },
  { name: 'dnc.list', method: 'GET', fn: 'lib_dnc.list', effect: 'read', desc: 'The do-not-contact list (emails and domains), newest first.', params: { q: S('Search') } },
  { name: 'dnc.add', method: 'POST', fn: 'lib_dnc.opAdd', effect: 'write', desc: 'Add an email or a domain to the do-not-contact list (nobody there is ever emailed).', params: { value: S('An email address or a domain', { required: true }), reason: S('Why') } },
  { name: 'dnc.remove', method: 'POST', fn: 'lib_dnc.opRemove', agent: 'deny', where: 'Settings, Do not contact', effect: 'write', desc: 'Remove an entry from the do-not-contact list.', params: { value: S('The email, domain or entry id', { required: true }) } },
];
