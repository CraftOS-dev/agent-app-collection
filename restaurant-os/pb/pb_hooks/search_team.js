/**
 * Search providers of the team module: tip pools by name.
 */
module.exports = [{ kind: 'tip_pool', collection: 'tip_pools', fields: ['name'], label: 'name', sub: 'method', to: '#/team?tab=tips&pool={id}', perm: 'team:view', outlet: 'outlet' }];
