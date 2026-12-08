/**
 * Catalog: results (the data of one outreach, counted by the app).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const REF = S('The outreach: its id or exact name', { required: true });

module.exports = [
  { name: 'results.get', method: 'GET', fn: 'lib_results.get', effect: 'read', desc: "An outreach's results, counted by the app: figures (reply, positive, bounce and opt out rates, median hours to the first reply), the funnel, daily sends and replies with the cumulative reply rate, replies by step, group and label, a weekday and hour heatmap, outcomes, the screen, and the flow (Sankey: by lead source, flow_group by target group).", params: { outreach: REF, range: S('Days of the daily series: 14, 30 (default), 90 or all', { enum: ['14', '30', '90', 'all'] }) } },
  { name: 'results.request', method: 'POST', fn: 'lib_plans.resultsRequest', agent: 'deny', where: 'the outreach page, Plan and analysis, Analyse the results', effect: 'write', desc: 'Ask your AI agent to analyse the results (review_results). Refused until 10 emails were sent.', params: { outreach: REF } },
  { name: 'results.export', method: 'POST', fn: 'lib_results.exportCsv', effect: 'write', desc: "Export an outreach's people (group, stage, emails sent, replied, label) or its emails as a CSV file; answers the file path and the CSV text.", params: { outreach: REF, kind: S('people or emails', { required: true, enum: ['people', 'emails'] }) } },
];
