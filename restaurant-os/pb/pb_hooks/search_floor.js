/**
 * Search providers of the service module: tables and bar seats by label.
 */
module.exports = [{ kind: 'table', collection: 'floor_items', fields: ['label'], label: 'label', to: '#/service?table={id}', perm: 'service:view|register:view', outlet: 'outlet', filter: "kind IN ('table', 'bar_seat') AND hidden = FALSE", device: true }];
