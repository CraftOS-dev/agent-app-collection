/**
 * Catalog: the app itself (guide, status, Home, batched reads, first open).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});

module.exports = [
  { name: 'app.guide', method: 'GET', fn: 'lib_guide.guide', effect: 'read', desc: 'Read this first: the rules for your AI agent, the op index and the triggers. --topic <group> gives the ops of a group with their params; --topic <trigger> gives its recipe (with no topic the answer lists them all).', params: { topic: S('A group (e.g. people) or a trigger (e.g. prepare_people)') } },
  { name: 'app.status', method: 'GET', fn: 'lib_guide.status', effect: 'read', desc: "The state of the app: Gmail, the time zone and local time, sending settings and why sending holds (hold), counts (review, scheduled, failed, replies that need the person), your AI agent's asks per trigger, demo." },
  { name: 'app.home', method: 'GET', fn: 'lib_home.home', effect: 'read', desc: "The Home payload: totals, the pipeline flow (columns, bands, outcomes, moves in the last 24 hours), the status of every step, every outreach, 14 days of sends and replies, the latest 20 events, your AI agent's open asks, mail and settings; the funnel (added to meeting) with where the people who left went, the flow (Sankey: by lead source, flow_outreach by outreach), and outreach counts." },
  { name: 'app.batch', method: 'GET', fn: 'lib_ops.batch', effect: 'read', desc: 'Several reads in one request (a page first load): --calls \'[{"op":"app.home","params":{}}]\' (at most 12). Each answers { op, status, data } or its error; one failing call does not stop the others.', params: { calls: S('JSON list of {op, params}, reads only', { required: true }) } },
  { name: 'setup.init', method: 'POST', fn: 'lib_settings.setupInit', agent: 'deny', where: 'the app sets it from the browser on first open; Settings changes it', effect: 'write', desc: 'First open: the time zone from the browser, set once (Settings changes it later). Answers { timezone, set }.', params: { timezone: S('IANA time zone, e.g. Europe/London', { required: true }) } },
];
