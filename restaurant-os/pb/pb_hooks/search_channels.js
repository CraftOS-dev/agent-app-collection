/**
 * Search providers of the channels (lib_search.js reads every search_*.js):
 * channels by name, channel orders by their number at the platform.
 */
module.exports = [
  { kind: 'channel', collection: 'channels', fields: ['name'], label: 'name', sub: 'provider', to: '#/channels/c/{id}', perm: 'channels:view', outlet: 'outlet', filter: 'archived = false' },
  { kind: 'channel_order', collection: 'channel_orders', fields: ['display_id', 'external_id'], label: 'display_id', sub: 'status', to: '#/channels/orders?order={id}', perm: 'channels:view|register:view', outlet: 'outlet' },
];
