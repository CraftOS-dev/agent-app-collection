/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS guests (phase 2, phase2-contract 1): guest profiles, the
 * consent ledger per channel and purpose, visits written from closed checks,
 * the loyalty program and its ledger of points. The register's `checks.guest`
 * becomes a relation to guests.
 *
 * Every collection is closed to the raw API (all rules null): people,
 * devices and your AI agent reach the data only through the operations
 * (cat_guests_*.js).
 *
 * Money: integers of a currency's minor unit. Days: 'YYYY-MM-DD'. Birthdays
 * and anniversaries: 'MM-DD' or 'YYYY-MM-DD'. Timestamps: PocketBase dates (UTC).
 */
migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const DAY = '^(\\d{4}-\\d{2}-\\d{2})?$';
    const MMDD = '^((\\d{4}-)?\\d{2}-\\d{2})?$';
    const stamps = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const id = (name) => app.findCollectionByNameOrId(name).id;
    const txt = (name, max) => ({ name: name, type: 'text', max: max || 200 });
    const int = (name, extra) => Object.assign({ name: name, type: 'number', onlyInt: true }, extra || {});
    const num = (name) => ({ name: name, type: 'number' });
    const minor = (name) => ({ name: name, type: 'number', onlyInt: true });
    const bool = (name) => ({ name: name, type: 'bool' });
    const date = (name) => ({ name: name, type: 'date' });
    const sel = (name, values, required) => ({ name: name, type: 'select', maxSelect: 1, values: values, required: required === true });
    const day = (name) => ({ name: name, type: 'text', max: 10, pattern: DAY });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields.concat(stamps), indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };

    make(
      'guests',
      [
        txt('name', 160),
        txt('name_key', 160),
        txt('phone', 32),
        txt('email', 160),
        { name: 'birthday', type: 'text', max: 10, pattern: MMDD },
        { name: 'anniversary', type: 'text', max: 10, pattern: MMDD },
        txt('language', 12),
        json('allergies', 4000),
        json('diets', 2000),
        json('tags', 4000),
        json('auto_tags', 2000),
        txt('notes', 4000),
        bool('vip'),
        int('visits', { min: 0 }),
        minor('spend_minor'),
        txt('currency', 3),
        day('first_visit'),
        day('last_visit'),
        txt('last_outlet', 30),
        int('no_shows', { min: 0 }),
        json('outlets', 4000),
        json('aliases', 8000),
        txt('source', 40),
        bool('deleted'),
        date('deleted_at'),
        int('points'),
        txt('tier', 60),
        json('consent', 2000),
        json('offers', 8000),
        txt('unsub_token', 40),
        json('agent_asks', 8000),
      ],
      [
        "CREATE INDEX idx_guests_phone ON guests (phone) WHERE phone != ''",
        "CREATE INDEX idx_guests_email ON guests (email) WHERE email != ''",
        'CREATE INDEX idx_guests_name ON guests (deleted, name_key)',
        'CREATE INDEX idx_guests_last ON guests (deleted, last_visit)',
        "CREATE UNIQUE INDEX idx_guests_unsub ON guests (unsub_token) WHERE unsub_token != ''",
      ],
    );
    const guests = app.findCollectionByNameOrId('guests');
    guests.fields.add(new RelationField({ name: 'merged_into', maxSelect: 1, collectionId: guests.id, cascadeDelete: false }));
    app.save(guests);

    make(
      'guest_consents',
      [
        rel('guest', 'guests', { required: true }),
        sel('channel', ['sms', 'whatsapp', 'email'], true),
        sel('purpose', ['marketing', 'feedback'], true),
        sel('status', ['granted', 'revoked'], true),
        date('at'),
        txt('source', 200),
        txt('proof', 200),
        txt('wording', 400),
        txt('by_name', 120),
        rel('outlet', 'outlets'),
      ],
      ['CREATE INDEX idx_guest_consents ON guest_consents (guest, channel, purpose, at)'],
    );

    make(
      'guest_visits',
      [
        rel('guest', 'guests', { required: true }),
        rel('outlet', 'outlets', { required: true }),
        rel('check', 'checks'),
        rel('sale', 'sales'),
        day('day'),
        int('covers', { min: 0 }),
        minor('spend_minor'),
        minor('refund_minor'),
        txt('currency', 3),
        json('items', 8000),
        txt('mode', 20),
        txt('table_label', 40),
        txt('staff_name', 120),
        txt('booking', 30),
      ],
      ['CREATE INDEX idx_guest_visits_guest ON guest_visits (guest, day)', "CREATE UNIQUE INDEX idx_guest_visits_check ON guest_visits (`check`) WHERE `check` != ''", 'CREATE INDEX idx_guest_visits_outlet ON guest_visits (outlet, day)'],
    );

    make('loyalty_programs', [txt('name', 120), bool('active'), sel('earn', ['visit', 'spend'], true), num('earn_rate'), json('tiers', 4000), json('rewards', 8000), json('birthday_reward', 2000), json('outlets', 4000), int('sort')]);

    make(
      'loyalty_moves',
      [
        rel('guest', 'guests', { required: true }),
        rel('program', 'loyalty_programs'),
        sel('kind', ['earn', 'redeem', 'adjust', 'expire'], true),
        int('points'),
        rel('check', 'checks'),
        rel('sale', 'sales'),
        rel('staff', 'staff'),
        rel('outlet', 'outlets'),
        txt('by_name', 120),
        txt('reason', 300),
        txt('reward', 60),
        minor('value_minor'),
        txt('currency', 3),
        date('at'),
      ],
      ['CREATE INDEX idx_loyalty_moves_guest ON loyalty_moves (guest, at)', 'CREATE INDEX idx_loyalty_moves_check ON loyalty_moves (`check`, kind)'],
    );

    // checks.guest: the register made it a text field; it becomes a relation to guests.
    const checks = app.findCollectionByNameOrId('checks');
    checks.fields.removeByName('guest');
    app.save(checks);
    const checks2 = app.findCollectionByNameOrId('checks');
    checks2.fields.add(new RelationField({ name: 'guest', maxSelect: 1, collectionId: guests.id, cascadeDelete: false }));
    app.save(checks2);
  },
  (app) => {
    try {
      const checks = app.findCollectionByNameOrId('checks');
      checks.fields.removeByName('guest');
      app.save(checks);
      const checks2 = app.findCollectionByNameOrId('checks');
      checks2.fields.add(new TextField({ name: 'guest', max: 30 }));
      app.save(checks2);
    } catch {
      /* already back */
    }
    for (const n of ['loyalty_moves', 'loyalty_programs', 'guest_visits', 'guest_consents', 'guests']) {
      try {
        app.delete(app.findCollectionByNameOrId(n));
      } catch {
        /* already gone */
      }
    }
  },
);
