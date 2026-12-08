/**
 * Catalog: shelf lives and use-by labels. Use-by dates are worked out in the
 * outlet's time zone (hours: exact; days: the day made is day 1, used by the
 * end of the last day). People print labels; your AI agent may set shelf lives.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const TARGET = { stock_item: S('Stock item id'), recipe: S('Recipe id (a base or a dish made ahead)') };

module.exports = [
  { name: 'labels.shelf-lives', method: 'GET', fn: 'lib_safety_labels.shelfLivesOp', perm: 'safety:view', device: true, effect: 'read', desc: "What can be labelled (stock items, and recipes that are not stocked) with their shelf lives per storage and allergens, and the country's date marking rule.", params: { outlet: OUTLET, q: S('Search a name'), with_life: B('Only those with a shelf life') } },
  {
    name: 'labels.shelf-life-save',
    method: 'POST',
    fn: 'lib_safety_labels.shelfLifeSaveOp',
    perm: 'safety:full',
    agent: 'allow',
    effect: 'write',
    undo: 'lib_safety_undo.restore',
    desc: 'Set how long a stock item or recipe keeps in a storage: hours (exact) or days (calendar days, the day made counts as day 1). Change one with shelf_life.',
    params: Object.assign({ shelf_life: S('Shelf life id (to change one)') }, TARGET, { hours: N('Hours'), days: N('Days (sets basis days)'), basis: S('How the use-by is worked out', { enum: ['hours', 'days'] }), storage: S('Storage, e.g. Walk-in fridge'), note: S('Note') }),
  },
  { name: 'labels.shelf-life-remove', method: 'POST', fn: 'lib_safety_labels.shelfLifeRemoveOp', perm: 'safety:full', agent: 'deny', effect: 'write', desc: 'Remove a shelf life (labels already printed keep their dates).', params: { shelf_life: S('Shelf life id', { required: true }) } },
  { name: 'labels.preview', method: 'GET', fn: 'lib_safety_labels.previewOp', perm: 'safety:view', device: true, effect: 'read', desc: 'The label a print would make, without saving: made and use-by in local time, storage and allergens.', params: Object.assign({ outlet: OUTLET }, TARGET, { shelf_life: S('Shelf life id (default the first)'), hours: N('Hours instead of a saved shelf life'), basis: S('Basis with hours', { enum: ['hours', 'days'] }), storage: S('Storage'), made_at: S('Made at (default now), e.g. 2026-11-19 14:30:00Z') }) },
  { name: 'labels.print', method: 'POST', fn: 'lib_safety_labels.printOp', perm: 'safety:edit', device: true, agent: 'deny', effect: 'write', desc: 'Make a label to print (copies for several containers): it is kept with who made it; the answer names the batch for the print view.', params: Object.assign({ outlet: OUTLET }, TARGET, { shelf_life: S('Shelf life id (default the first)'), hours: N('Hours instead of a saved shelf life'), basis: S('Basis with hours', { enum: ['hours', 'days'] }), storage: S('Storage'), qty: S('Quantity, e.g. 2 kg'), copies: N('Copies (1 to 50)'), made_at: S('Made at (default now)') }) },
  { name: 'labels.list', method: 'GET', fn: 'lib_safety_labels.listOp', perm: 'safety:view', device: true, effect: 'read', desc: 'Labels printed at an outlet, newest first, with their use-by in local time and whether it has passed.', params: { outlet: OUTLET, limit: N('At most') } },
  { name: 'labels.get', method: 'GET', fn: 'lib_safety_labels.getOp', perm: 'safety:view', device: true, effect: 'read', desc: 'Labels for the print view: a batch or a JSON list of ids, with the outlet name and the label size.', params: { batch: S('Batch from labels.print'), ids: S('JSON list of label ids, e.g. ["<label id>"]') } },
];
