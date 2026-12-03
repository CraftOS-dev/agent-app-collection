/**
 * Search providers of the menu (lib_search.js reads every search_*.js).
 */
module.exports = [
  { kind: 'item', collection: 'menu_items', fields: ['name', 'kitchen_name', 'plu', 'barcode'], label: 'name', sub: 'plu', to: '#/menu/items/{id}', perm: 'menu:view', filter: "status != 'archived'" },
  { kind: 'category', collection: 'menu_categories', fields: ['name'], label: 'name', to: '#/menu?category={id}', perm: 'menu:view' },
];
