/**
 * Search providers of stock (lib_search.js reads every search_*.js).
 */
module.exports = [
  { kind: 'stock_item', collection: 'stock_items', fields: ['name', 'category'], label: 'name', sub: 'category', to: '#/stock/items?item={id}', perm: 'stock:view', filter: 'active = TRUE' },
  { kind: 'supplier', collection: 'suppliers', fields: ['name', 'contact'], label: 'name', sub: 'contact', to: '#/stock/suppliers?supplier={id}', perm: 'stock:view', filter: 'active = TRUE' },
];
