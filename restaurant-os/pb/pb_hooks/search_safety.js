/**
 * Search providers of food safety (lib_search.js reads every search_*.js).
 */
module.exports = [
  { kind: 'checklist', collection: 'checklists', fields: ['name'], label: 'name', sub: 'kind', to: '#/safety/checklists?checklist={id}', perm: 'safety:view', outlet: 'outlet', filter: "status != 'archived'", device: true },
  { kind: 'temp_point', collection: 'temp_points', fields: ['name'], label: 'name', sub: 'kind', to: '#/safety/temps?point={id}', perm: 'safety:view', outlet: 'outlet', filter: 'active = TRUE', device: true },
  { kind: 'certificate', collection: 'certificates', fields: ['name', 'number', 'issuer'], label: 'name', sub: 'number', to: '#/safety/certificates?certificate={id}', perm: 'safety:view', filter: 'active = TRUE', device: true },
];
