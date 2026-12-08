/// <reference path="../pb_data/types.d.ts" />
/**
 * Bookings (phase 2): booking shifts with pacing per slot and turn times by
 * party size, blocks (a private event, a closed afternoon, some tables held),
 * the bookings themselves, the waitlist, and the booking settings of each
 * outlet (policies and the public page).
 *
 * Every collection is closed to the raw API (all rules null); people, devices,
 * guests on the public pages and your AI agent reach them through the booking
 * operations (cat_bookings_*.js -> lib_bookings*.js).
 *
 * Days are YYYY-MM-DD and times HH:MM on the outlet's clock; starts_at and
 * ends_at are the same instants in UTC (reminders and the floor read them).
 *
 * Also: checks.booking (the register's text field) becomes a relation to
 * bookings, and the public booking and waitlist operations get their own
 * rate limits per address.
 */
const RULES = [
  { label: 'POST /api/ops/book/create', maxRequests: 12, duration: 60 },
  { label: 'POST /api/ops/book/change', maxRequests: 20, duration: 60 },
  { label: 'POST /api/ops/book/cancel', maxRequests: 20, duration: 60 },
  { label: 'POST /api/ops/wait/join', maxRequests: 12, duration: 60 },
  { label: '/api/ops/book/', maxRequests: 120, duration: 60 },
  { label: '/api/ops/wait/', maxRequests: 240, duration: 60 },
  { label: 'GET /api/ops/bookings/availability', maxRequests: 300, duration: 60 },
];

migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const DAY = '^(\\d{4}-\\d{2}-\\d{2})?$';
    const HHMM = '^(([01]\\d|2[0-3]):[0-5]\\d)?$';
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
    const hhmm = (name) => ({ name: name, type: 'text', max: 5, pattern: HHMM });
    const sel = (name, values, required) => ({ name: name, type: 'select', maxSelect: 1, values: values, required: required === true });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields.concat(stamps), indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };

    make(
      'booking_shifts',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        req('name', 60),
        json('days', 200),
        hhmm('from'),
        hhmm('to'),
        int('slot_min', { min: 5, max: 60 }),
        json('pacing', 8000),
        json('turn', 1000),
        int('max_party', { min: 0, max: 200 }),
        bool('online'),
        bool('active'),
        int('sort'),
      ],
      ['CREATE INDEX idx_booking_shifts_outlet ON booking_shifts (outlet, sort)'],
    );

    make(
      'booking_blocks',
      [rel('outlet', 'outlets', { required: true, cascadeDelete: true }), day('day'), hhmm('from'), hhmm('to'), json('tables', 20000), txt('reason', 160), txt('by_name', 120)],
      ['CREATE INDEX idx_booking_blocks_day ON booking_blocks (outlet, day)'],
    );

    make(
      'bookings',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        rel('guest', 'guests'),
        req('name', 120),
        txt('phone', 40),
        txt('email', 160),
        int('party', { min: 1, max: 500 }),
        day('day'),
        hhmm('time'),
        hhmm('end'),
        rel('shift', 'booking_shifts'),
        json('tables', 4000),
        sel('status', ['booked', 'confirmed', 'late', 'seated', 'finished', 'cancelled', 'no_show'], true),
        sel('source', ['phone', 'walk_in', 'online', 'agent', 'google', 'other'], true),
        txt('note', 1000),
        txt('occasion', 40),
        json('allergies', 4000),
        json('deposit', 2000),
        rel('check', 'checks'),
        date('seated_at'),
        date('finished_at'),
        json('reminders', 8000),
        int('quote_min', { min: 0, max: 1440 }),
        date('quoted_at'),
        date('ready_at'),
        json('agent_asks', 20000),
        txt('token', 40),
        date('starts_at'),
        date('ends_at'),
        int('turn_min', { min: 0 }),
        txt('by_name', 120),
        date('status_at'),
        json('offer', 2000),
        json('consent', 2000),
      ],
      [
        'CREATE INDEX idx_bookings_day ON bookings (outlet, day, time)',
        'CREATE INDEX idx_bookings_starts ON bookings (outlet, status, starts_at)',
        'CREATE INDEX idx_bookings_when ON bookings (starts_at)',
        "CREATE UNIQUE INDEX idx_bookings_token ON bookings (token) WHERE token != ''",
        "CREATE INDEX idx_bookings_check ON bookings ([[check]]) WHERE [[check]] != ''",
        'CREATE INDEX idx_bookings_phone ON bookings (outlet, phone)',
      ],
    );

    make(
      'waitlist',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        rel('guest', 'guests'),
        req('name', 120),
        txt('phone', 40),
        int('party', { min: 1, max: 500 }),
        int('quote_min', { min: 0, max: 1440 }),
        int('first_quote_min', { min: 0, max: 1440 }),
        date('quoted_at'),
        sel('status', ['waiting', 'notified', 'seated', 'left', 'cancelled'], true),
        date('notified_at'),
        date('seated_at'),
        date('left_at'),
        rel('table', 'floor_items'),
        sel('source', ['walk_in', 'remote'], true),
        txt('note', 500),
        day('day'),
        txt('token', 40),
        int('actual_min', { min: 0 }),
        rel('booking', 'bookings'),
        json('reminders', 4000),
        txt('by_name', 120),
      ],
      ['CREATE INDEX idx_waitlist_day ON waitlist (outlet, day, status)', "CREATE UNIQUE INDEX idx_waitlist_token ON waitlist (token) WHERE token != ''"],
    );

    make('booking_settings', [rel('outlet', 'outlets', { required: true, cascadeDelete: true }), json('policies', 20000), json('public', 8000), json('checked', 40000)], ['CREATE UNIQUE INDEX idx_booking_settings_outlet ON booking_settings (outlet)']);

    // checks.booking: the register's text field becomes a relation to bookings (phase2-contract 2).
    const checks = app.findCollectionByNameOrId('checks');
    const old = checks.fields.getByName('booking');
    if (old !== null && old !== undefined) checks.fields.removeByName('booking');
    app.save(checks);
    const again = app.findCollectionByNameOrId('checks');
    again.fields.add(new RelationField({ name: 'booking', maxSelect: 1, collectionId: id('bookings'), cascadeDelete: false }));
    app.save(again);

    // Public pages: their own limits per address, ahead of the general one for /api/ops/.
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
    try {
      const checks = app.findCollectionByNameOrId('checks');
      checks.fields.removeByName('booking');
      app.save(checks);
      const again = app.findCollectionByNameOrId('checks');
      again.fields.add(new TextField({ name: 'booking', max: 30 }));
      app.save(again);
    } catch {
      /* the register is gone too */
    }
    for (const name of ['booking_settings', 'waitlist', 'bookings', 'booking_blocks', 'booking_shifts']) {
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
