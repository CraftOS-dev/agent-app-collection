/**
 * Search providers of guests (lib_search.js reads every search_*.js):
 * guests by name, phone or email (deleted and merged guests left out).
 */
module.exports = [{ kind: 'guest', collection: 'guests', fields: ['name', 'phone', 'email'], label: 'name', sub: 'phone', to: '#/guests/{id}', perm: 'guests:view', filter: "deleted = FALSE AND merged_into = ''" }];
