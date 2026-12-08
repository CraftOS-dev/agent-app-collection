/**
 * Catalog: rule packs (dated, sourced, tested bundles of tax, fee, labour,
 * consent, food, payment, document and fiscal rules per country, state and
 * city). Your AI agent reads them, tests them and drafts new versions;
 * completing a draft's unknowns, activating, retiring and discarding are
 * people only (activate and retire with the PIN).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const PACK = S('Pack record id, or a code (my, us-ny-nyc) for its active version', { required: true, example: 'my' });

module.exports = [
  {
    name: 'packs.list',
    method: 'GET',
    fn: 'lib_packs_ops.listOp',
    perm: 'admin:view',
    effect: 'read',
    desc: 'Rule packs: code, level, version, status, dates, vectors passed, unknowns, sources, open checks.',
    params: { country: S('Two-letter country', { example: 'MY' }), status: S('active, draft or retired', { enum: ['active', 'draft', 'retired'] }), level: S('country, state or city', { enum: ['country', 'state', 'city'] }) },
  },
  {
    name: 'packs.get',
    method: 'GET',
    fn: 'lib_packs_ops.getOp',
    perm: 'admin:view',
    effect: 'read',
    desc: 'One pack: data, sources, unknowns, gaps, every vector run now, readiness, versions, outlets using it; a draft also gets its diff against the active version.',
    params: { pack: PACK },
  },
  {
    name: 'packs.test',
    method: 'POST',
    fn: 'lib_packs_ops.testOp',
    perm: 'admin:edit',
    effect: 'write',
    desc: 'Validate a pack and run its vectors now; keeps the result.',
    params: { pack: PACK },
  },
  {
    name: 'packs.draft',
    method: 'POST',
    fn: 'lib_packs_ops.draftOp',
    perm: 'admin:edit',
    effect: 'write',
    desc: 'Add a draft version: the whole pack as JSON with a new version, dated rows, src on every value, unknowns for what you could not verify (null) and vectors worked out by hand. Never active until a person activates it.',
    params: { body: S('The pack object as JSON (start from packs.get and change only what differs): {code, version, country, level, data: {tax, payments, documents, labour, ...}, sources}, e.g. {"code":"my","version":"2026.2","data":{"tax":{...}}}', { required: true }), pack: S('The version this updates (record id)'), note: S('What changed and where it comes from') },
  },
  {
    name: 'packs.complete',
    method: 'POST',
    fn: 'lib_packs_ops.completeOp',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Fill a draft\'s unknowns from one source (a built-in draft gets a new version).',
    params: { pack: PACK, values: S('JSON object of the unknowns you fill, by their key (packs.get lists them), e.g. {"tax.service.rate_bp":600}', { required: true }), source_title: S('Where the values come from', { required: true }), source_url: S('https:// link to it') },
  },
  {
    name: 'packs.activate',
    method: 'POST',
    fn: 'lib_packs_ops.activateOp',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'confirm',
    desc: 'Activate a version (PIN): only when nothing is unknown and every vector passes; retires an active version of the same code whose dates overlap.',
    params: { pack: PACK },
  },
  {
    name: 'packs.retire',
    method: 'POST',
    fn: 'lib_packs_ops.retireOp',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'confirm',
    desc: 'Retire an active version (PIN).',
    params: { pack: PACK },
  },
  {
    name: 'packs.discard',
    method: 'POST',
    fn: 'lib_packs_ops.discardOp',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'write',
    destructive: true,
    desc: 'Delete a draft a person or your AI agent made.',
    params: { pack: S('Pack record id', { required: true }) },
  },
  {
    name: 'packs.ask-check',
    method: 'POST',
    fn: 'lib_packs_ops.askCheckOp',
    perm: 'admin:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'Check for changes: asks your AI agent to read a pack\'s sources and draft an update (pack_update_check), once while that ask is open.',
    params: { pack: PACK, note: S('What to look at') },
  },
  {
    name: 'packs.checked',
    method: 'POST',
    fn: 'lib_packs_ops.checkedOp',
    perm: 'admin:view',
    effect: 'write',
    desc: 'Your AI agent: you read a pack\'s sources and draft nothing. Closes the check; the person who asked is told.',
    params: { pack: PACK, changed: S('no (nothing changed) or unverified (a source could not be read or confirmed)', { enum: ['no', 'unverified'] }), note: S('The sources you read and what you found', { required: true }) },
  },
];
