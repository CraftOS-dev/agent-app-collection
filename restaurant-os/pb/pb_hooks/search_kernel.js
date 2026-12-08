/**
 * Search providers of the kernel (lib_search.js reads every search_*.js).
 */
module.exports = [
  { kind: 'staff', collection: 'staff', fields: ['name', 'display_name', 'email', 'phone'], label: 'name', sub: 'display_name', to: '#/settings/staff/{id}', perm: 'admin:view|team:view', filter: 'active = TRUE' },
  { kind: 'outlet', collection: 'outlets', fields: ['name', 'code', 'city'], label: 'name', sub: 'city', to: '#/settings/outlets/{id}', perm: 'signed' },
  { kind: 'member', collection: 'members', fields: ['name', 'email'], label: 'name', sub: 'email', to: '#/settings/members/{id}', perm: 'admin:view', filter: "status != 'disabled'" },
  { kind: 'device', collection: 'devices', fields: ['name'], label: 'name', sub: 'kind', to: '#/settings/devices/{id}', perm: 'admin:view', outlet: 'outlet', filter: "status != 'removed'" },
];
