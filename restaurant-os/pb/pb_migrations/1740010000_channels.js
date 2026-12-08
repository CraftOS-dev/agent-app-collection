/// <reference path="../pb_data/types.d.ts" />
/**
 * Channels (phase 5, phase5-contract): the restaurant's own online ordering,
 * QR ordering at the table and delivery platforms reached through adapters,
 * all landing in one order model.
 *
 *   channels         one row per connected channel of an outlet: kind, provider,
 *                    open, paused or closed, quote minutes, throttle, auto accept
 *                    and auto fire, price level, commission, hours, the sealed
 *                    webhook secret and credentials, menu and 86 sync state
 *   channel_orders   every order a channel sent, unique by its id at the channel,
 *                    with its check, status history and what the platform sent
 *   channel_pushes   what is still to be told to a platform (status, menu, 86,
 *                    pause): sent by plain code, retried with backoff
 *   channel_payouts  payout statements imported from CSV and their reconciliation
 *   table_qr         the QR token of each table (rotatable)
 *   qr_calls         a guest at a table calls the server or asks for the bill
 *   online_settings  the own online ordering page of an outlet: pickup, delivery
 *                    zones, slots, payment at pickup or on delivery
 *
 * Every collection is closed to the raw API (all rules null): people, devices,
 * guests on the public pages, platforms through the hook route and your AI
 * agent reach them through the channel operations (cat_channels_*.js).
 * Secrets are sealed with lib_seal and never returned by any operation.
 *
 * Also: rate limits per address for the public ordering pages and the
 * inbound hook route.
 */
const RULES = [
  { label: 'POST /api/ops/order/place', maxRequests: 15, duration: 60 },
  { label: 'POST /api/ops/order/quote', maxRequests: 120, duration: 60 },
  { label: 'POST /api/ops/order/cancel', maxRequests: 10, duration: 60 },
  { label: '/api/ops/order/', maxRequests: 300, duration: 60 },
  { label: 'POST /api/ops/table/add', maxRequests: 20, duration: 60 },
  { label: 'POST /api/ops/table/call', maxRequests: 10, duration: 60 },
  { label: '/api/ops/table/', maxRequests: 300, duration: 60 },
  { label: '/api/channels/hook/', maxRequests: 1200, duration: 60 },
];

migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const DAY = '^(\\d{4}-\\d{2}-\\d{2})?$';
    const stamps = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const id = (name) => app.findCollectionByNameOrId(name).id;
    const txt = (name, max) => ({ name: name, type: 'text', max: max || 200 });
    const req = (name, max) => ({ name: name, type: 'text', required: true, max: max || 200 });
    const int = (name, extra) => Object.assign({ name: name, type: 'number', onlyInt: true }, extra || {});
    const bool = (name) => ({ name: name, type: 'bool' });
    const date = (name) => ({ name: name, type: 'date' });
    const day = (name) => ({ name: name, type: 'text', max: 10, pattern: DAY });
    const sel = (name, values, required) => ({ name: name, type: 'select', maxSelect: 1, values: values, required: required === true });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const file = (name, maxSize, mimeTypes) => ({ name: name, type: 'file', maxSelect: 1, maxSize: maxSize, mimeTypes: mimeTypes, protected: true });
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields.concat(stamps), indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };

    make(
      'channels',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        sel('kind', ['online', 'qr', 'delivery'], true),
        sel('provider', ['own', 'deliverect', 'otter', 'urbanpiper', 'grabfood', 'webhook', 'manual'], true),
        req('name', 60),
        bool('active'),
        bool('archived'),
        sel('status', ['open', 'paused', 'closed'], true),
        date('paused_until'),
        txt('pause_kind', 10),
        int('delay_min', { min: 0, max: 240 }),
        int('prep_min', { min: 0, max: 600 }),
        json('throttle', 500),
        bool('auto_accept'),
        bool('auto_fire'),
        txt('price_level', 20),
        json('menus', 4000),
        { name: 'commission_bp', type: 'number', min: 0, max: 10000 },
        int('order_fee_minor', { min: 0 }),
        json('hours', 4000),
        txt('webhook_secret', 600),
        txt('secret_hint', 10),
        txt('credentials', 6000),
        json('external', 4000),
        txt('tender', 40),
        json('options', 4000),
        json('sync', 20000),
        json('agent_asks', 20000),
        int('sort'),
        int('version', { min: 0 }),
      ],
      ['CREATE INDEX idx_channels_outlet ON channels (outlet, archived, sort)'],
    );

    make(
      'channel_orders',
      [
        rel('channel', 'channels', { required: true }),
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        req('external_id', 120),
        txt('display_id', 40),
        rel('check', 'checks'),
        sel('status', ['new', 'accepted', 'rejected', 'preparing', 'ready', 'picked_up', 'delivered', 'cancelled'], true),
        txt('mode', 20),
        json('customer', 4000),
        json('items', 60000),
        json('totals', 4000),
        date('placed_at'),
        date('due_at'),
        bool('asap'),
        int('prep_min', { min: 0, max: 1440 }),
        date('ready_at'),
        json('raw', 200000),
        json('events', 40000),
        json('errors', 20000),
        txt('token', 40),
        txt('note', 600),
        txt('payment', 30),
        json('delivery', 4000),
        txt('reject_reason', 200),
        date('printed_at'),
        date('done_at'),
        int('minor_total'),
        txt('currency', 3),
        day('day'),
      ],
      [
        'CREATE UNIQUE INDEX idx_channel_orders_ext ON channel_orders (channel, external_id)',
        'CREATE INDEX idx_channel_orders_outlet ON channel_orders (outlet, status, placed_at)',
        'CREATE INDEX idx_channel_orders_day ON channel_orders (outlet, day)',
        'CREATE INDEX idx_channel_orders_check ON channel_orders (`check`)',
        "CREATE UNIQUE INDEX idx_channel_orders_token ON channel_orders (token) WHERE token != ''",
      ],
    );

    make(
      'channel_pushes',
      [
        rel('channel', 'channels', { required: true, cascadeDelete: true }),
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        rel('order', 'channel_orders'),
        sel('kind', ['status', 'menu', 'eighty_six', 'pause'], true),
        txt('dedupe', 120),
        json('payload', 200000),
        sel('state', ['queued', 'sent', 'failed', 'gave_up', 'manual', 'done'], true),
        int('attempts', { min: 0 }),
        date('next_at'),
        txt('last_error', 300),
        date('sent_at'),
        txt('label', 200),
        txt('done_by', 120),
      ],
      ['CREATE INDEX idx_channel_pushes_due ON channel_pushes (state, next_at)', 'CREATE INDEX idx_channel_pushes_channel ON channel_pushes (channel, state, created)', 'CREATE INDEX idx_channel_pushes_dedupe ON channel_pushes (channel, dedupe, state)'],
    );

    make(
      'channel_payouts',
      [
        rel('channel', 'channels', { required: true }),
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        day('period_from'),
        day('period_to'),
        file('file', 20000000, ['text/csv', 'text/plain', 'application/vnd.ms-excel']),
        txt('filename', 200),
        txt('currency', 3),
        json('lines', 2000000),
        int('gross_minor'),
        int('commission_minor'),
        int('fees_minor'),
        int('net_minor'),
        json('matched', 400000),
        json('disputes', 100000),
        json('adjustments', 100000),
        json('mapping', 4000),
        sel('status', ['imported', 'reconciled', 'disputed'], true),
        txt('note', 2000),
        txt('by_name', 120),
        json('agent_asks', 20000),
      ],
      ['CREATE INDEX idx_channel_payouts_outlet ON channel_payouts (outlet, period_to)', 'CREATE INDEX idx_channel_payouts_channel ON channel_payouts (channel, period_to)'],
    );

    make(
      'table_qr',
      [rel('outlet', 'outlets', { required: true, cascadeDelete: true }), rel('table', 'floor_items', { required: true, cascadeDelete: true }), req('token', 40), bool('active'), date('rotated_at')],
      ['CREATE UNIQUE INDEX idx_table_qr_token ON table_qr (token)', 'CREATE UNIQUE INDEX idx_table_qr_table ON table_qr (`table`)'],
    );

    make(
      'qr_calls',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        rel('table', 'floor_items', { cascadeDelete: true }),
        rel('check', 'checks'),
        txt('table_label', 40),
        sel('kind', ['server', 'bill'], true),
        sel('status', ['open', 'done'], true),
        date('at'),
        date('done_at'),
        txt('done_by', 120),
      ],
      ['CREATE INDEX idx_qr_calls_outlet ON qr_calls (outlet, status, at)'],
    );

    make('online_settings', [rel('outlet', 'outlets', { required: true, cascadeDelete: true }), json('public', 40000), json('payment', 2000)], ['CREATE UNIQUE INDEX idx_online_settings_outlet ON online_settings (outlet)']);

    // Public pages and the inbound hook route: their own limits per address, ahead of the general one for /api/ops/.
    const ps = app.settings();
    const kept = [];
    for (let i = 0; i < ps.rateLimits.rules.length; i++) {
      const r = ps.rateLimits.rules[i];
      if (!RULES.some((x) => x.label === r.label)) kept.push({ label: r.label, audience: r.audience, maxRequests: r.maxRequests, duration: r.duration });
    }
    ps.rateLimits.rules = RULES.concat(kept);
    app.save(ps);
  },
  (app) => {
    for (const name of ['online_settings', 'qr_calls', 'table_qr', 'channel_payouts', 'channel_pushes', 'channel_orders', 'channels']) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch {
        /* already gone */
      }
    }
    try {
      const ps = app.settings();
      const kept = [];
      for (let i = 0; i < ps.rateLimits.rules.length; i++) {
        const r = ps.rateLimits.rules[i];
        if (!RULES.some((x) => x.label === r.label)) kept.push({ label: r.label, audience: r.audience, maxRequests: r.maxRequests, duration: r.duration });
      }
      ps.rateLimits.rules = kept;
      app.save(ps);
    } catch {
      /* settings unchanged */
    }
  },
);
