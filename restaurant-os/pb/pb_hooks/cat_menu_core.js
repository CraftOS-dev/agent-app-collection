/**
 * Catalog: the menu as a whole (the register's grid, the Menu place's one
 * read, pricing one line, CSV in and out).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default the current one)');
const MODES = ['dine_in', 'takeaway', 'delivery', 'counter', 'tab', 'online', 'qr'];
const VIEW = 'menu:view|register:view|service:view|kitchen:view';

module.exports = [
  {
    name: 'menu.grid',
    method: 'GET',
    fn: 'lib_agent_views.menuGrid',
    perm: VIEW,
    device: true,
    effect: 'read',
    desc: 'What is on sale for an order of this mode or channel now: categories, items with the price at that level, modifier groups with their options, the 86 list. --q finds items by name (their groups and options come inside each item); --fields keeps parts. For your AI agent items are short.',
    params: { outlet: OUTLET, mode: S('Order mode (picks the price level)', { enum: MODES }), channel: S('Channel: dine_in, takeaway, delivery, online, qr or a delivery platform code'), at: S('A timestamp (default now)'), q: S('Words of an item name, kitchen name or PLU, e.g. nasi lemak: only matching items (with their modifier groups and options inside)'), fields: S('Comma list of the parts to answer, e.g. items,groups (parts: categories, items, groups, eighty_six, local, level)') },
  },
  {
    name: 'menu.state',
    method: 'GET',
    fn: 'lib_agent_views.menuState',
    perm: 'menu:view',
    effect: 'read',
    desc: 'The whole menu at an outlet: categories (with their station and usual tax class), every item (draft, live, archived), modifier groups with options, stations, courses, menus, price windows, the 86 board, menu files, allergen and diet lists, tax classes. --fields keeps parts; --q finds items.',
    params: { outlet: OUTLET, fields: S('Comma list of the parts to answer, e.g. categories,modifier_groups,tax_classes (also items, stations, courses, menus, windows, eighty_six, imports, allergens, diets, counts)'), q: S('Words of an item name, kitchen name or PLU: only matching items') },
  },
  {
    name: 'menu.line',
    method: 'GET',
    fn: 'lib_menu.lineOp',
    perm: VIEW,
    device: true,
    effect: 'read',
    desc: 'Price and route one order line: the unit price with its modifiers, the station and course, set-meal parts, allergens and the problems that stop it being sent (86, a required choice missing, too many, not on this channel).',
    params: { item: S('Item id', { required: true }), mods: S('JSON list [{"group": "id", "option": "id", "qty": 1}]'), outlet: OUTLET, mode: S('Order mode', { enum: MODES }), channel: S('Channel'), at: S('A timestamp (default now)') },
  },
  {
    name: 'menu.export',
    method: 'GET',
    fn: 'lib_menu_io.exportOp',
    perm: 'menu:view',
    agent: 'deny',
    effect: 'read',
    desc: 'Download every item as CSV (id, category, name, prices, tax class, station, course, allergens, modifier groups, status). Edit it and bring it back with menu.import-check and menu.import-csv.',
    params: { outlet: S('Outlet whose stations the file names (default the current one)') },
  },
  {
    name: 'menu.import-check',
    method: 'POST',
    fn: 'lib_menu_io.importCheckOp',
    perm: 'menu:edit',
    effect: 'write',
    files: ['file'],
    desc: 'Check a menu CSV without changing anything: each row says add, update, unchanged or skip, with its problems. Columns: id, category, name, kitchen_name, description, price, price_takeaway, price_delivery, price_online, tax_class, station, course, prep_min, allergens, diets, plu, barcode, channels, modifier_groups, status.',
    params: { csv: S('The CSV text (or upload it as file)'), path: S('Absolute path of a CSV file (your AI agent)'), outlet: OUTLET },
  },
  {
    name: 'menu.import-csv',
    method: 'POST',
    fn: 'lib_menu_io.importCsvOp',
    perm: 'menu:edit',
    effect: 'write',
    files: ['file'],
    desc: 'Import a menu CSV as menu.import-check showed it: rows with an id update that item (only the columns given), rows without add items, new category names make categories, rows with problems are skipped. Items your AI agent imports are drafts.',
    params: { csv: S('The CSV text (or upload it as file)'), path: S('Absolute path of a CSV file (your AI agent)'), outlet: OUTLET },
  },
];
