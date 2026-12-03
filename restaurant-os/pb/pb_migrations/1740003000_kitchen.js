/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS kitchen schema (phase1-contract.md section 4): the tickets a
 * fire sends to each station, their items, the orders the expo and the order
 * board follow, and the kitchen settings of each outlet.
 *
 *   kitchen_tickets   one per station per fire of a check (number, table or
 *                     name, server, order type, course, fired, done, rush,
 *                     recalled, printed, the seconds from fire to done)
 *   kitchen_items     one per sent line at its station, plus one per set-meal
 *                     part at the part's own station (state open, done,
 *                     void; paced_until: fire by prep time, grey until then)
 *   kitchen_orders    one per check: preparing, ready (on the order board),
 *                     collected; a new fire after ready starts a new round
 *   kitchen_settings  one per outlet: when an order is ready (every station
 *                     bumped, or the expo says so), bump marks food served,
 *                     how long ready numbers stay on the board, which order
 *                     types the board shows, the new-ticket chime
 *
 * Every collection is closed to the raw API (all rules null): screens,
 * devices and your AI agent reach the data through the kitchen operations
 * (pb_hooks/cat_kitchen_*.js). Timestamps are UTC; `day` is the check's
 * trading day (YYYY-MM-DD).
 *
 * Additions to the contract: kitchen_tickets.day, name, note, fire, round,
 * secs, done_by, printed_at; kitchen_items.part, item, course, prep_min,
 * sort, done_by_bump, voided_at; the kitchen_orders and kitchen_settings
 * collections.
 */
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
    const int = (name, extra) => Object.assign({ name: name, type: 'number', onlyInt: true }, extra || {});
    const bool = (name) => ({ name: name, type: 'bool' });
    const date = (name) => ({ name: name, type: 'date' });
    const day = (name) => ({ name: name, type: 'text', max: 10, pattern: DAY });
    const sel = (name, values, required) => ({ name: name, type: 'select', maxSelect: 1, values: values, required: required === true });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields.concat(stamps), indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };

    make(
      'kitchen_tickets',
      [
        rel('outlet', 'outlets', { required: true }),
        rel('check', 'checks'),
        rel('station', 'stations'),
        day('day'),
        int('number', { min: 0 }),
        txt('table_label', 40),
        txt('name', 120),
        txt('mode', 20),
        txt('staff_name', 120),
        txt('course', 40),
        txt('note', 300),
        txt('fire', 20),
        int('round', { min: 0 }),
        date('fired_at'),
        date('done_at'),
        sel('status', ['open', 'done'], true),
        bool('rush'),
        date('recalled_at'),
        int('secs', { min: 0 }),
        txt('done_by', 120),
        date('printed_at'),
      ],
      [
        'CREATE INDEX idx_kitchen_tickets_open ON kitchen_tickets (outlet, status, fired_at)',
        'CREATE INDEX idx_kitchen_tickets_station ON kitchen_tickets (station, status, done_at)',
        'CREATE INDEX idx_kitchen_tickets_check ON kitchen_tickets (`check`, round)',
        'CREATE INDEX idx_kitchen_tickets_day ON kitchen_tickets (outlet, day)',
      ],
    );

    make(
      'kitchen_items',
      [
        rel('ticket', 'kitchen_tickets', { required: true, cascadeDelete: true }),
        rel('line', 'check_lines'),
        txt('part', 40),
        txt('item', 30),
        txt('name', 160),
        int('qty', { min: 0 }),
        json('mods', 8000),
        txt('note', 300),
        json('allergens', 2000),
        int('seat', { min: 0 }),
        txt('course', 40),
        int('prep_min', { min: 0 }),
        int('sort'),
        sel('state', ['open', 'done', 'void'], true),
        date('done_at'),
        bool('done_by_bump'),
        date('paced_until'),
        date('voided_at'),
      ],
      ['CREATE INDEX idx_kitchen_items_ticket ON kitchen_items (ticket, sort)', 'CREATE UNIQUE INDEX idx_kitchen_items_line ON kitchen_items (line, part)'],
    );

    make(
      'kitchen_orders',
      [
        rel('outlet', 'outlets', { required: true }),
        rel('check', 'checks', { required: true }),
        day('day'),
        int('number', { min: 0 }),
        txt('mode', 20),
        sel('status', ['preparing', 'ready', 'collected'], true),
        int('round', { min: 0 }),
        date('first_fired_at'),
        date('fired_at'),
        date('ready_at'),
        txt('ready_by', 20),
        date('served_at'),
        date('collected_at'),
      ],
      ['CREATE UNIQUE INDEX idx_kitchen_orders_check ON kitchen_orders (`check`)', 'CREATE INDEX idx_kitchen_orders_board ON kitchen_orders (outlet, status, ready_at)'],
    );

    make(
      'kitchen_settings',
      [rel('outlet', 'outlets', { required: true }), sel('ready_by', ['stations', 'expo'], true), bool('serve_on_bump'), int('board_dwell_min', { min: 1, max: 60 }), json('board_modes', 400), bool('chime')],
      ['CREATE UNIQUE INDEX idx_kitchen_settings_outlet ON kitchen_settings (outlet)'],
    );
  },
  (app) => {
    for (const n of ['kitchen_settings', 'kitchen_orders', 'kitchen_items', 'kitchen_tickets']) {
      try {
        app.delete(app.findCollectionByNameOrId(n));
      } catch {
        /* already gone */
      }
    }
  },
);
