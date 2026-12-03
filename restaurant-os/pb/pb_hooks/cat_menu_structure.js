/**
 * Catalog: categories and modifier groups. Your AI agent adds and edits
 * them directly while no live item depends on the change; a group used by
 * a live item changes through modifiers.change (a proposal).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const UNDO = 'lib_menu_undo.restore';

const CATEGORY = {
  name: S('Name'),
  icon: S('Icon name, e.g. coffee, pizza, salad, beer (menu.state lists them)'),
  station: S('Default kitchen station id or name at the outlet'),
  course: S('Default course code, e.g. starters'),
  outlet: OUTLET,
};

const OPTIONS = S('JSON list [{"id": "keep to update", "name": "Large", "price": "2.00", "kitchen_label": "LG", "item": "item id of a set-meal part", "allergens": ["milk"], "default": false}]; price may be negative');
const GROUP = {
  name: S('Name, e.g. Size or Add-ons'),
  kitchen_name: S('Short name on kitchen tickets'),
  min: N('Least choices (1 or more makes it required)'),
  max: N('Most choices (0 means no limit)'),
  free: N('Choices free before prices apply'),
  options: OPTIONS,
  outlet: S('Outlet whose allergen list the options use (default the current one)'),
};

module.exports = [
  { name: 'categories.list', method: 'GET', fn: 'lib_menu_setup.categoriesList', perm: 'menu:view', effect: 'read', desc: 'Categories in order with icon, default station at the outlet, default course and item counts by status.', params: { outlet: OUTLET } },
  { name: 'categories.add', method: 'POST', fn: 'lib_menu_setup.categoryAdd', perm: 'menu:edit', effect: 'write', undo: UNDO, desc: 'Add a category at the end of the list.', params: Object.assign({}, CATEGORY, { name: S('Name', { required: true }) }) },
  { name: 'categories.update', method: 'POST', fn: 'lib_menu_setup.categoryUpdate', perm: 'menu:edit', effect: 'write', undo: UNDO, desc: 'Change a category: name, icon, default station or course; active false takes its items off sale (people only).', params: Object.assign({ category: S('Category id or name', { required: true }), active: B('false switches the category off (people only)') }, CATEGORY) },
  { name: 'categories.reorder', method: 'POST', fn: 'lib_menu_setup.categoryReorder', perm: 'menu:edit', effect: 'write', undo: UNDO, desc: 'Set the order of the categories.', params: { categories: S('JSON list of category ids in the new order, e.g. ["<category id>","<category id>"]', { required: true }) } },
  { name: 'categories.delete', method: 'POST', fn: 'lib_menu_setup.categoryDelete', perm: 'menu:full', agent: 'deny', effect: 'write', destructive: true, desc: 'Delete an empty category.', params: { category: S('Category id or name', { required: true }) } },
  { name: 'modifiers.list', method: 'GET', fn: 'lib_menu_setup.modifiersList', perm: 'menu:view', effect: 'read', desc: 'Modifier groups in order with their options (price change, kitchen label, set-meal item, allergens), and how many items and live items use each.' },
  { name: 'modifiers.add-group', method: 'POST', fn: 'lib_menu_setup.groupAdd', perm: 'menu:edit', effect: 'write', undo: UNDO, desc: 'Add a modifier group with its options. Attach it to items with items.update --modifier_groups.', params: Object.assign({}, GROUP, { name: S('Name, e.g. Size', { required: true }) }) },
  { name: 'modifiers.update-group', method: 'POST', fn: 'lib_menu_setup.groupUpdate', perm: 'menu:edit', effect: 'write', undo: UNDO, desc: 'Change a modifier group; options replaces the whole list (keep ids). Your AI agent changes groups no live item uses; otherwise modifiers.change.', params: Object.assign({ group: S('Group id or name', { required: true }) }, GROUP) },
  {
    name: 'modifiers.change',
    method: 'POST',
    fn: 'lib_menu_setup.groupChangeOp',
    perm: 'menu:edit',
    agent: 'propose',
    kind: 'menu',
    effect: 'write',
    preview: 'lib_menu_setup.previewGroupChange',
    guard: 'lib_menu_setup.guardGroupChange',
    undo: UNDO,
    desc: 'Change a modifier group that live items use (as modifiers.update-group). From your AI agent it is a proposal; automatic only when no option price changes.',
    params: Object.assign({ group: S('Group id or name', { required: true }) }, GROUP),
  },
  { name: 'modifiers.delete-group', method: 'POST', fn: 'lib_menu_setup.groupDelete', perm: 'menu:full', agent: 'deny', effect: 'write', destructive: true, desc: 'Delete a modifier group and take it off every item.', params: { group: S('Group id or name', { required: true }) } },
  { name: 'modifiers.reorder', method: 'POST', fn: 'lib_menu_setup.groupReorder', perm: 'menu:edit', effect: 'write', undo: UNDO, desc: 'Set the order of the modifier groups in the library.', params: { groups: S('JSON list of group ids in the new order, e.g. ["<group id>","<group id>"]', { required: true }) } },
];
