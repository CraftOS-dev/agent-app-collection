/**
 * Catalog: the HACCP plan. Your AI agent drafts it (haccp.save, after
 * haccp.context); a manager activates the draft with their approval PIN.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');

module.exports = [
  { name: 'haccp.get', method: 'GET', fn: 'lib_safety_haccp.getOp', perm: 'safety:view', device: true, effect: 'read', desc: "The outlet's active HACCP plan and its draft (steps with hazards, CCPs, limits, monitoring, corrective actions, verification, records; gaps that block activation) and your AI agent's ask; or one version with plan.", params: { outlet: OUTLET, plan: S('A plan id (any version)') } },
  { name: 'haccp.history', method: 'GET', fn: 'lib_safety_haccp.historyOp', perm: 'safety:view', effect: 'read', desc: 'Every version of the HACCP plan of an outlet: status, who made and activated it, when.', params: { outlet: OUTLET } },
  { name: 'haccp.context', method: 'GET', fn: 'lib_safety_haccp.contextOp', perm: 'safety:view', effect: 'read', desc: "What a plan is drafted from: the country's rules and sources, storage areas, temperature points, checklists, menu categories, recipes, the current plans and the standard steps with known limits.", params: { outlet: OUTLET } },
  {
    name: 'haccp.save',
    method: 'POST',
    fn: 'lib_safety_haccp.saveOp',
    perm: 'safety:full',
    agent: 'allow',
    effect: 'write',
    undo: 'lib_safety_undo.restore',
    desc: 'Save the draft plan of an outlet (replacing the draft, never the active plan): points as a JSON list of steps, or standard true for the standard steps. A limit no rule gives stays empty for the manager.',
    params: { outlet: OUTLET, points: S('JSON list: [{"step":"Cold storage","ccp":true,"hazards":[{"kind":"biological","text":"..."}],"limit":"...","monitoring":"...","corrective":"...","verification":"...","records":"..."}]'), standard: B('Start from the standard steps'), note: S('Note for the manager') },
  },
  { name: 'haccp.draft', method: 'POST', fn: 'lib_safety_haccp.draftOp', perm: 'safety:full', agent: 'deny', effect: 'write', desc: 'Ask your AI agent to draft the HACCP plan of an outlet (once while the ask is open; Retry after 24 hours).', params: { outlet: OUTLET, note: S('What to take into account') } },
  { name: 'haccp.activate', method: 'POST', fn: 'lib_safety_haccp.activateOp', perm: 'safety:full', agent: 'deny', effect: 'confirm', desc: 'Make the draft the outlet plan (the old one is kept as retired). Every critical control point needs a limit, monitoring and a corrective action.', params: { outlet: OUTLET } },
  { name: 'haccp.discard', method: 'POST', fn: 'lib_safety_haccp.discardOp', perm: 'safety:full', agent: 'deny', effect: 'write', desc: 'Throw the draft plan away (the active plan stays).', params: { outlet: OUTLET } },
];
