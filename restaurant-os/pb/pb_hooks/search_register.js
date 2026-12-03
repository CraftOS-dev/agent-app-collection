/**
 * Search providers of the register (lib_search.js reads every search_*.js):
 * open checks by number, name or table; sales by receipt number.
 */
module.exports = [
  { kind: 'check', collection: 'checks', fields: ['label', 'name', 'table_label'], label: 'label', sub: 'staff_name', to: '#/register?check={id}', perm: 'register:view|service:view', outlet: 'outlet', filter: "status = 'open'" },
  { kind: 'sale', collection: 'sales', fields: ['receipt_no', 'table_label'], label: 'receipt_no', sub: 'day', to: '#/money/sales/{id}', perm: 'money:view|register:view', outlet: 'outlet' },
];
