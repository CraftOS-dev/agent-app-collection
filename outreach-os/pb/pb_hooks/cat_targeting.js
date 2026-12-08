/**
 * Catalog: targeting (who an outreach never spends on: the screen's threshold, competitors, exclusions, large companies).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const REF = S('The outreach: its id or exact name', { required: true });

module.exports = [
  { name: 'targeting.get', method: 'GET', fn: 'lib_qualify.get', effect: 'read', desc: "An outreach's targeting: the screen's threshold (keep people scoring it or more), competitors (each by you or your AI agent), the exclusion toggles and the large AI labs and big tech list. People on the lists are ruled out by code before any run.", params: { outreach: REF } },
  { name: 'targeting.update', method: 'POST', fn: 'lib_qualify.update', agent: 'deny', where: 'the outreach page, Target groups, Exclusions', effect: 'write', desc: 'Change the threshold (40 to 90), the competitor list (the whole list), the exclusion toggles or the large-company list. People not yet contacted who now match a list are ruled out at once.', params: { outreach: REF, threshold: N('Keep people scoring this or more (40 to 90)'), competitors: S('JSON list of companies, products or domains'), exclude: S('JSON object of toggles: competitors, big_tech, public_figures, investors, press (true or false)'), large_companies: S('JSON list of domains (or exact company names)') } },
  { name: 'targeting.add-competitor', method: 'POST', fn: 'lib_qualify.addCompetitor', effect: 'write', desc: 'Add one competitor of the user (a company, a product or a domain); your AI agent adds the ones it identifies, marked as its own. People not yet contacted who match are ruled out at once.', params: { outreach: REF, value: S('The company, product or domain', { required: true }) } },
];
