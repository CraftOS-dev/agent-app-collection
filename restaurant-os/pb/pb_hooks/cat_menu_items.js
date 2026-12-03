/**
 * Catalog: menu items. Your AI agent adds and edits drafts directly; a live
 * item changes through items.change (a proposal); publishing and taking off
 * sale are proposals; archiving and deleting are for people.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const UNDO = 'lib_menu_undo.restore';

const FIELDS = {
  name: S('Name on the menu and the register'),
  category: S('Category id or name'),
  price: S('Default price in major units of the business currency, e.g. 12.50', { money: true }),
  prices: S('JSON {"default": "12.50", "takeaway": "11.00", "delivery": "13.50", "online": "12.50"}; null removes a level'),
  description: S('Online description (at most 1,000 characters)'),
  kitchen_name: S('Short name on kitchen tickets'),
  tax_class: S('Tax class code (tax.classes), e.g. food'),
  station: S('Kitchen station id or name at the outlet; empty uses the category station'),
  course: S('Course code (courses.list); empty uses the category course'),
  prep_min: N('Minutes to prepare (fire by prep time)'),
  allergens: S('JSON list of allergen codes of the outlet list (allergens.list), e.g. ["peanuts","milk"]'),
  diets: S('JSON list: vegetarian, vegan, gluten_free, dairy_free, nut_free, halal, kosher, spicy, e.g. ["vegetarian","halal"]'),
  plu: S('PLU code'),
  barcode: S('Barcode'),
  channels: S('JSON list of dine_in, takeaway, delivery, online, qr (empty means all), e.g. ["dine_in","takeaway"]'),
  modifier_groups: S('JSON list of modifier group ids or names, in order, e.g. ["Spice level","<group id>"]'),
  outlets: S('JSON list of outlet ids where it is sold (empty means all), e.g. ["<outlet id>"]'),
  outlet_prices: S('JSON {"<outlet id>": {"default": "12.00"}} prices at one outlet (null uses the base prices)'),
  favourite: B('Show it among the register favourites'),
  outlet: OUTLET,
};

const ITEMS = S('JSON list of item ids, e.g. ["<item id>","<item id>"]');

module.exports = [
  {
    name: 'items.list',
    method: 'GET',
    fn: 'lib_menu_items.listOp',
    perm: 'menu:view',
    effect: 'read',
    desc: 'Menu items with price at the outlet, status, category, allergens and 86 state. Filter by category, status, search text, menu file or your own drafts.',
    params: { status: S('Status (default current: not archived)', { enum: ['draft', 'live', 'archived', 'current', 'all'] }), category: S('Category id or name'), q: S('Search name, kitchen name, PLU or barcode'), import: S('Menu file id (its drafts)'), agent_made: B('Only items your AI agent made'), outlet: OUTLET, limit: N('At most (default 100)'), offset: N('Skip') },
  },
  {
    name: 'items.get',
    method: 'GET',
    fn: 'lib_menu_items.getOp',
    perm: 'menu:view',
    effect: 'read',
    desc: 'One item in full: prices by level and per outlet, station and course resolved at the outlet, modifier groups with options, allergens, diets, codes, channels, 86 state and recent history.',
    params: { item: S('Item id or exact name', { required: true }), outlet: OUTLET },
  },
  {
    name: 'items.add',
    method: 'POST',
    fn: 'lib_menu_items.addOp',
    perm: 'menu:edit',
    effect: 'write',
    undo: UNDO,
    desc: 'Add an item. A category name that does not exist yet is created. People add it on sale (status live, needs a price); your AI agent always adds drafts for a person to publish. From a menu file, give import.',
    params: Object.assign({}, FIELDS, { name: S('Name', { required: true }), category: S('Category id or name', { required: true }), status: S('draft or live (people; default live)', { enum: ['draft', 'live'] }), import: S('The menu file it came from') }),
  },
  {
    name: 'items.update',
    method: 'POST',
    fn: 'lib_menu_items.updateOp',
    perm: 'menu:edit',
    effect: 'write',
    undo: UNDO,
    desc: 'Change an item (only the fields given). Your AI agent changes drafts here; a live item changes through items.change.',
    params: Object.assign({ item: S('Item id', { required: true }) }, FIELDS),
  },
  {
    name: 'items.change',
    method: 'POST',
    fn: 'lib_menu_items.changeOp',
    perm: 'menu:edit',
    agent: 'propose',
    kind: 'menu',
    effect: 'write',
    preview: 'lib_menu_items.previewChange',
    guard: 'lib_menu_items.guardChange',
    undo: UNDO,
    desc: 'Change a live item: price, description, name or any field. From your AI agent it is a proposal with before and after; automatic only within the price guard.',
    params: Object.assign({ item: S('Item id', { required: true }) }, FIELDS),
  },
  {
    name: 'items.publish',
    method: 'POST',
    fn: 'lib_menu_items.publishOp',
    perm: 'menu:edit',
    agent: 'propose',
    kind: 'menu',
    effect: 'write',
    preview: 'lib_menu_items.previewPublish',
    guard: 'lib_menu_items.guardPublish',
    undo: UNDO,
    desc: 'Put draft or archived items on sale (each needs a price). From your AI agent it is a proposal.',
    params: { items: ITEMS, item: S('One item id') },
  },
  {
    name: 'items.unpublish',
    method: 'POST',
    fn: 'lib_menu_items.unpublishOp',
    perm: 'menu:edit',
    agent: 'propose',
    kind: 'menu',
    effect: 'write',
    preview: 'lib_menu_items.previewUnpublish',
    undo: UNDO,
    desc: 'Take live items off sale back to draft (for a few hours use eighty-six.set instead). From your AI agent it is a proposal.',
    params: { items: ITEMS, item: S('One item id') },
  },
  { name: 'items.archive', method: 'POST', fn: 'lib_menu_items.archiveOp', perm: 'menu:edit', agent: 'deny', effect: 'write', desc: 'Archive items: off the menu for good, kept for sales history (items.restore brings one back as a draft).', params: { items: ITEMS, item: S('One item id') } },
  { name: 'items.restore', method: 'POST', fn: 'lib_menu_items.restoreOp', perm: 'menu:edit', effect: 'write', undo: UNDO, desc: 'Bring archived items back as drafts.', params: { items: ITEMS, item: S('One item id') } },
  { name: 'items.delete', method: 'POST', fn: 'lib_menu_items.deleteOp', perm: 'menu:edit', agent: 'deny', effect: 'write', destructive: true, desc: 'Delete drafts that were never on sale (an item that was on sale is archived instead).', params: { items: ITEMS, item: S('One item id') } },
  { name: 'items.duplicate', method: 'POST', fn: 'lib_menu_items.duplicateOp', perm: 'menu:edit', effect: 'write', undo: UNDO, desc: 'Copy an item as a new draft (prices, modifiers, routing, allergens; not the photo).', params: { item: S('Item id', { required: true }), name: S('Name of the copy (default the same name)') } },
  { name: 'items.reorder', method: 'POST', fn: 'lib_menu_items.reorderOp', perm: 'menu:edit', effect: 'write', undo: UNDO, desc: 'Set the order of items in a category (the register shows them in this order).', params: { category: S('Category id or name', { required: true }), items: S('JSON list of the item ids in the new order, e.g. ["<item id>","<item id>"]', { required: true }) } },
  { name: 'items.photo', method: 'GET', fn: 'lib_menu_items.photoOp', perm: 'menu:view|register:view|service:view|kitchen:view', device: true, effect: 'read', desc: 'The photo of an item (your AI agent gets its file path).', params: { item: S('Item id', { required: true }) } },
  { name: 'items.set-photo', method: 'POST', fn: 'lib_menu_items.setPhotoOp', perm: 'menu:edit', effect: 'write', files: ['photo'], desc: 'Set or remove the photo of an item (JPEG, PNG or WebP up to 5 MB). Your AI agent sets photos of drafts only.', params: { item: S('Item id', { required: true }), path: S('Absolute path of the image (your AI agent)'), remove: B('true removes the photo') } },
];
