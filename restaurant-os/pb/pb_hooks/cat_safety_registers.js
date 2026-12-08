/**
 * Catalog: the certificate register (staff and premises, with expiry
 * reminders by plain code) and the allergen matrix (from recipes and the
 * menu, signed off by a manager).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const CERT = S('Certificate id', { required: true });

module.exports = [
  { name: 'certificates.list', method: 'GET', fn: 'lib_safety_certs.listOp', perm: 'safety:view', device: true, effect: 'read', desc: "The certificate register of an outlet with state (valid, soon, expired, none) and days left, the kinds of the outlet's country, and staff missing a required certificate.", params: { outlet: OUTLET, staff: S('Staff id'), state: S('State', { enum: ['valid', 'soon', 'expired', 'none'] }), archived: B('Archived ones instead') } },
  {
    name: 'certificates.save',
    method: 'POST',
    fn: 'lib_safety_certs.saveOp',
    perm: 'safety:full',
    agent: 'allow',
    effect: 'write',
    files: ['file'],
    undo: 'lib_safety_undo.restore',
    desc: 'Add a certificate or change one (a new expiry restarts its reminders). Staff kinds need staff. Where the rules give a renewal period the expiry follows from issued. Attach the scan as file, or path for your AI agent.',
    params: { certificate: S('Certificate id (to change one)'), outlet: OUTLET, staff: S('Staff id'), kind: S('Kind (certificates.list kinds)'), name: S('Name (needed for other)'), number: S('Number'), issuer: S('Issued by'), issued: S('Issued day YYYY-MM-DD'), expires: S('Expiry day YYYY-MM-DD'), note: S('Note'), path: S('Your AI agent: absolute path of the scan') },
  },
  { name: 'certificates.file', method: 'GET', fn: 'lib_safety_certs.fileOp', perm: 'safety:view', device: true, effect: 'read', desc: 'The scan of a certificate (your AI agent gets its path).', params: { certificate: CERT, download: B('As a download') } },
  { name: 'certificates.archive', method: 'POST', fn: 'lib_safety_certs.archiveOp', perm: 'safety:full', agent: 'deny', effect: 'write', desc: 'Archive a certificate (someone left, a licence replaced), or bring it back with restore.', params: { certificate: CERT, restore: B('Bring it back') } },
  { name: 'allergens.matrix', method: 'GET', fn: 'lib_safety_allergens.matrixOp', perm: 'safety:view|menu:view', device: true, effect: 'read', desc: "The allergen matrix of an outlet: each menu item against the country's allergen list, from the recipe, from the menu item or both, allergens in options, may contain, and the manager's sign-off (changed since checked).", params: { outlet: OUTLET, drafts: B('Include draft items') } },
  { name: 'allergens.check', method: 'POST', fn: 'lib_safety_allergens.checkOp', perm: 'safety:full', agent: 'deny', effect: 'write', desc: "Sign off a menu item's allergens as they are now, with what it may contain through cross contact.", params: { outlet: OUTLET, item: S('Menu item id', { required: true }), may_contain: S('JSON list of allergen codes it may contain, e.g. ["tree_nuts"]'), note: S('Note') } },
  { name: 'allergens.export', method: 'GET', fn: 'lib_safety_allergens.exportOp', perm: 'safety:view|menu:view', agent: 'deny', effect: 'read', desc: 'Download the allergen matrix as CSV (Y contains, M may contain, O in an option).', params: { outlet: OUTLET } },
];
