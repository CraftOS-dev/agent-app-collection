/**
 * Catalog: checklists (templates your AI agent may draft; a person makes
 * them live) and their daily runs (done and signed by people on a phone or
 * a kitchen device; signed runs take annotations only).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const UNDO = 'lib_safety_undo.restore';
const CL = S('Checklist id', { required: true });
const RUN = S('Run id', { required: true });

module.exports = [
  { name: 'checklists.list', method: 'GET', fn: 'lib_safety_checklists.listOp', perm: 'safety:view', device: true, effect: 'read', desc: 'Checklists of an outlet with schedule, item count, status and runs and misses of the last 30 days.', params: { outlet: OUTLET, status: S('Which (default current: not archived)', { enum: ['draft', 'active', 'archived', 'current', 'all'] }) } },
  { name: 'checklists.get', method: 'GET', fn: 'lib_safety_checklists.getOp', perm: 'safety:view', device: true, effect: 'read', desc: 'One checklist with its items and its last 14 runs.', params: { checklist: CL } },
  {
    name: 'checklists.save',
    method: 'POST',
    fn: 'lib_safety_checklists.saveOp',
    perm: 'safety:full',
    agent: 'allow',
    effect: 'write',
    undo: UNDO,
    desc: 'Make a checklist or change one (only the fields given). Items: check (yes, no, na), temp (a point, or min and max), number, photo or note. Your AI agent saves drafts only and changes drafts only; a person makes them live.',
    params: {
      checklist: S('Checklist id (to change one)'),
      outlet: OUTLET,
      name: S('Name, e.g. Opening checks'),
      kind: S('Kind', { enum: ['opening', 'closing', 'cleaning', 'custom'] }),
      due: S('Due time HH:MM (before the trading cutoff means after midnight)'),
      days: S('JSON list of weekdays 0 (Sunday) to 6; empty for every day, e.g. [1,2,3,4,5]'),
      items: S('JSON list: [{"text":"Fridges at temperature","kind":"temp","point":"<id>"},{"text":"Floors clean","kind":"check"}]'),
      note: S('Note'),
      status: S('draft or active (people)', { enum: ['draft', 'active'] }),
    },
  },
  { name: 'checklists.activate', method: 'POST', fn: 'lib_safety_checklists.activateOp', perm: 'safety:full', agent: 'deny', effect: 'write', desc: 'Make a draft (or archived) checklist live: due from today when its time is still ahead, else from tomorrow.', params: { checklist: CL } },
  { name: 'checklists.archive', method: 'POST', fn: 'lib_safety_checklists.archiveOp', perm: 'safety:full', agent: 'deny', effect: 'write', desc: 'Archive a checklist (its runs stay in the records).', params: { checklist: CL } },
  { name: 'checklists.starters', method: 'GET', fn: 'lib_safety_checklists.startersOp', perm: 'safety:view', effect: 'read', desc: "Starter checklists (opening, closing, daily cleaning, weekly deep clean) with this outlet's temperature points filled in, to save with checklists.save.", params: { outlet: OUTLET } },
  { name: 'runs.list', method: 'GET', fn: 'lib_safety_checklists.listRunsOp', perm: 'safety:view', device: true, effect: 'read', desc: 'Checklist runs of a period (default the last 14 days), newest first, with state, answers counted, problems and who signed.', params: { outlet: OUTLET, from: S('From day YYYY-MM-DD'), to: S('To day YYYY-MM-DD'), status: S('Status', { enum: ['open', 'done', 'missed'] }), checklist: S('Checklist id'), limit: N('At most') } },
  { name: 'runs.get', method: 'GET', fn: 'lib_safety_checklists.getRunOp', perm: 'safety:view', device: true, effect: 'read', desc: 'One run in full: items as they were that day, every answer with who and when, corrective actions, annotations and whether it can still be answered.', params: { run: RUN } },
  { name: 'runs.start', method: 'POST', fn: 'lib_safety_checklists.startOp', perm: 'safety:edit', device: true, agent: 'deny', effect: 'write', desc: "Open today's run of a live checklist (the existing one when it was opened already).", params: { checklist: CL } },
  {
    name: 'runs.answer',
    method: 'POST',
    fn: 'lib_safety_checklists.answerOp',
    perm: 'safety:edit',
    device: true,
    agent: 'deny',
    effect: 'write',
    files: ['photo'],
    desc: "Answer one item of today's open run. A check that says no, or a reading out of range, needs a corrective action (409 action_needed lists the presets). A reading of a point is also logged on the point.",
    params: { run: RUN, item: S('Item id', { required: true }), value: S('yes, no or na for a check; the number for a reading; the text of a note'), action_code: S('A preset corrective action'), action: S('The corrective action in words'), note: S('Note'), skip: B('Skip an optional photo') },
  },
  { name: 'runs.sign', method: 'POST', fn: 'lib_safety_checklists.signOp', perm: 'safety:edit', device: true, agent: 'deny', effect: 'write', desc: 'Sign a run when every required item is answered: it is done, late when past its due time, and locked (annotations only).', params: { run: RUN } },
  { name: 'runs.annotate', method: 'POST', fn: 'lib_safety_checklists.annotateOp', perm: 'safety:edit', device: true, agent: 'deny', effect: 'write', desc: 'Add an annotation to a run (why it was missed or late, what was found later). Annotations are never changed.', params: { run: RUN, text: S('The annotation', { required: true }) } },
  { name: 'runs.photo', method: 'GET', fn: 'lib_safety_checklists.photoOp', perm: 'safety:view', device: true, effect: 'read', desc: 'A photo of a run (your AI agent gets its path to read it).', params: { run: RUN, name: S('The stored file name (from the answer value)', { required: true }) } },
];
