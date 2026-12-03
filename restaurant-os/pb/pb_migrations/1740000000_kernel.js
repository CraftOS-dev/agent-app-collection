/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS kernel schema (fresh installs): settings, sign-in (members,
 * roles, the member PIN vault), outlets with their tax classes and dated tax
 * rates, staff with device PINs, paired devices and staff sessions, one-time
 * manager approvals and their reason codes, and the shared machinery (audit,
 * proposals, asks of your AI agent, questions, notifications, counters,
 * holiday calendars, imports).
 *
 * Every collection is closed to the raw API (all rules null). People, devices
 * and your AI agent reach the data only through the app's operations
 * (pb_hooks/routes.pb.js -> lib_ops.js), which check rights and write the
 * audit trail. Screens learn about changes from the realtime topic "ro",
 * which carries collection names only (lib_bus.js).
 *
 * Money: integers of the currency's minor unit. Rates: basis points
 * (rate_bp 600 = 6.00%). Days: 'YYYY-MM-DD' text. Times of day: 'HH:MM'
 * text. Timestamps: ISO text in UTC (or PocketBase autodates).
 *
 * Request limits (per client address, per minute): registers, handhelds and
 * kitchen screens share the restaurant's network, so operations get 1,800 a
 * minute (POS); sign-in, sign-up, recovery and pairing stay tight against
 * guessing.
 */
migrate(
  (app) => {
    // PocketBase's default `users` collection is open for self-registration;
    // people sign in through the app's own `members` collection instead.
    const users = app.findCollectionByNameOrId('users');
    users.listRule = null;
    users.viewRule = null;
    users.createRule = null;
    users.updateRule = null;
    users.deleteRule = null;
    users.passwordAuth.enabled = false;
    app.save(users);

    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const DAY = '^(\\d{4}-\\d{2}-\\d{2})?$';
    const HHMM = '^(([01]\\d|2[0-3]):[0-5]\\d)?$';
    const CUR = '^([A-Z]{3})?$';
    const CC = '^([A-Z]{2})?$';
    const stamps = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const id = (name) => app.findCollectionByNameOrId(name).id;
    const txt = (name, max, extra) => Object.assign({ name: name, type: 'text', max: max || 200 }, extra || {});
    const req = (name, max) => ({ name: name, type: 'text', required: true, max: max || 200 });
    const int = (name, extra) => Object.assign({ name: name, type: 'number', onlyInt: true }, extra || {});
    const bool = (name) => ({ name: name, type: 'bool' });
    const sel = (name, values, required) => ({ name: name, type: 'select', maxSelect: 1, values: values, required: required === true });
    const day = (name) => ({ name: name, type: 'text', max: 10, pattern: DAY });
    const hhmm = (name) => ({ name: name, type: 'text', max: 5, pattern: HHMM });
    const cur = (name) => ({ name: name, type: 'text', max: 3, pattern: CUR });
    const cc = (name) => ({ name: name, type: 'text', max: 2, pattern: CC });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields, indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };
    const addFields = (collection, fields) => {
      const c = app.findCollectionByNameOrId(collection);
      for (const f of fields) c.fields.add(f.type === 'relation' ? new RelationField(f) : new TextField(f));
      app.save(c);
    };

    /* ------------------------------------------------------------ system */

    make('settings', [
      txt('business_name', 160),
      cur('reporting_currency'),
      txt('default_locale', 20),
      sel('service_style', ['counter', 'tables', 'both']),
      json('autonomy', 2000),
      json('automation', 4000),
      json('guards', 8000),
      sel('signup', ['open', 'approval_shared']),
      bool('agent_sees_pay'),
      json('setup', 4000),
      bool('setup_done'),
      txt('public_base_url', 300),
      json('rate_limits', 2000),
      txt('agent_last_seen', 40),
    ].concat(stamps));

    make('counters', [req('key', 80), int('num', { min: 0 }), txt('text', 200)].concat(stamps), ['CREATE UNIQUE INDEX idx_counters_key ON counters (key)']);

    make(
      'roles',
      [
        req('code', 40),
        req('name', 80),
        json('levels', 2000),
        json('devices', 1000),
        json('limits', 2000),
        txt('lands_on', 80),
        int('rank', { min: 0, max: 100 }),
        bool('system'),
        txt('description', 400),
        int('sort'),
      ].concat(stamps),
      ['CREATE UNIQUE INDEX idx_roles_code ON roles (code)', 'CREATE UNIQUE INDEX idx_roles_name ON roles (name COLLATE NOCASE)'],
    );

    /* ----------------------------------------------------------- outlets */

    make(
      'holiday_calendars',
      [req('code', 40), req('name', 120), cc('country'), txt('region', 10), json('seeded_years', 400), bool('builtin'), bool('archived')].concat(stamps),
      ['CREATE UNIQUE INDEX idx_calendars_code ON holiday_calendars (code COLLATE NOCASE)'],
    );

    make(
      'holidays',
      [
        rel('calendar', 'holiday_calendars', { required: true, cascadeDelete: true }),
        day('day'),
        req('name', 160),
        sel('kind', ['public', 'company', 'optional', 'observed'], true),
        bool('half'),
        sel('source', ['builtin', 'person', 'import', 'agent']),
      ].concat(stamps),
      ['CREATE UNIQUE INDEX idx_holidays_day ON holidays (calendar, day, name)', 'CREATE INDEX idx_holidays_range ON holidays (calendar, day)'],
    );

    make(
      'outlets',
      [
        req('name', 120),
        txt('code', 20),
        cc('country'),
        txt('region', 10),
        txt('city', 120),
        txt('address', 600),
        txt('phone', 40),
        txt('email', 160),
        cur('currency'),
        txt('timezone', 60),
        txt('locale', 20),
        sel('tax_mode', ['inclusive', 'exclusive'], true),
        txt('tax_id_label', 60),
        txt('tax_id', 60),
        json('service_charge', 2000),
        json('rounding', 1000),
        json('tenders', 8000),
        json('tips', 2000),
        json('receipt', 8000),
        json('kitchen', 2000),
        json('fiscal', 2000),
        hhmm('trading_cutoff'),
        json('hours', 4000),
        txt('public_slug', 60),
        txt('allergen_list', 10),
        rel('calendar', 'holiday_calendars'),
        bool('active'),
        int('sort'),
      ].concat(stamps),
      [
        'CREATE UNIQUE INDEX idx_outlets_name ON outlets (name COLLATE NOCASE)',
        "CREATE UNIQUE INDEX idx_outlets_code ON outlets (code COLLATE NOCASE) WHERE code != ''",
        "CREATE UNIQUE INDEX idx_outlets_slug ON outlets (public_slug) WHERE public_slug != ''",
      ],
    );

    make(
      'tax_classes',
      [req('code', 40), req('name', 80), bool('system'), int('sort')].concat(stamps),
      ['CREATE UNIQUE INDEX idx_tax_classes_code ON tax_classes (code)'],
    );

    make(
      'tax_rates',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        rel('class', 'tax_classes', { required: true }),
        req('name', 80),
        txt('label', 40),
        { name: 'rate_bp', type: 'number', min: 0, max: 100000 },
        sel('mode', ['all', 'dine_in', 'takeaway', 'delivery'], true),
        int('stack_order', { min: 0, max: 99 }),
        bool('compound'),
        sel('inclusive', ['default', 'inclusive', 'exclusive']),
        day('effective_from'),
        day('effective_to'),
        txt('source', 40),
      ].concat(stamps),
      ['CREATE INDEX idx_tax_rates_outlet ON tax_rates (outlet, class, effective_from)'],
    );

    /* ---------------------------------------------------- people, devices */

    const members = new Collection({
      type: 'auth',
      name: 'members',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      authRule: null,
      manageRule: null,
      passwordAuth: { enabled: false, identityFields: ['email'] },
      authToken: { duration: 2592000 },
      fields: [
        req('name', 120),
        rel('role', 'roles'),
        json('outlets', 4000),
        sel('status', ['invited', 'waiting', 'active', 'disabled'], true),
        sel('joined_via', ['setup', 'invite', 'local', 'shared']),
        txt('invite_hash', 100),
        txt('invite_expires', 40),
        int('fails', { min: 0 }),
        txt('locked_until', 40),
        txt('last_seen', 40),
        txt('last_outlet', 30),
        txt('pin_set_at', 40),
        int('pin_fails', { min: 0 }),
        txt('pin_locked_until', 40),
        txt('recovery_hash', 100),
        txt('recovery_set_at', 40),
        json('prefs', 4000),
      ].concat(stamps),
      indexes: ['CREATE INDEX idx_members_status ON members (status)'],
    });
    app.save(members);

    // The members' six-digit approval PINs, hashed with bcrypt by PocketBase's
    // own password hashing: one hidden auth record per member, never signed in to.
    const vault = new Collection({
      type: 'auth',
      name: 'pin_vault',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      authRule: null,
      manageRule: null,
      passwordAuth: { enabled: false, identityFields: ['email'] },
      fields: [rel('member', 'members', { required: true, cascadeDelete: true })].concat(stamps),
      indexes: ['CREATE UNIQUE INDEX idx_pin_vault_member ON pin_vault (member)'],
    });
    app.save(vault);

    make(
      'staff',
      [
        req('name', 120),
        txt('display_name', 40),
        rel('role', 'roles', { required: true }),
        json('outlets', 4000),
        txt('pin_hash', 100),
        bool('pin_set'),
        int('pin_fails', { min: 0 }),
        txt('pin_locked_until', 40),
        txt('phone', 40),
        txt('email', 160),
        int('colour', { min: 1, max: 12 }),
        bool('active'),
        rel('member', 'members'),
        json('pay', 2000),
        day('starts'),
        txt('notes', 2000),
        bool('training'),
      ].concat(stamps),
      ['CREATE INDEX idx_staff_active ON staff (active, name)', "CREATE INDEX idx_staff_pin ON staff (pin_hash) WHERE pin_hash != ''"],
    );
    addFields('members', [rel('staff', 'staff')]);

    make(
      'devices',
      [
        rel('outlet', 'outlets', { required: true }),
        req('name', 80),
        sel('kind', ['register', 'handheld', 'kitchen', 'expo', 'host', 'kiosk', 'board', 'display'], true),
        txt('station', 30),
        sel('status', ['unpaired', 'paired', 'removed'], true),
        txt('token_hash', 100),
        txt('code_hash', 100),
        txt('code_expires', 40),
        txt('paired_by', 160),
        txt('paired_at', 40),
        txt('last_seen', 40),
        json('prefs', 4000),
      ].concat(stamps),
      ["CREATE INDEX idx_devices_token ON devices (token_hash) WHERE token_hash != ''", "CREATE INDEX idx_devices_code ON devices (code_hash) WHERE code_hash != ''", 'CREATE INDEX idx_devices_outlet ON devices (outlet, status)'],
    );

    make(
      'staff_sessions',
      [
        rel('device', 'devices', { required: true, cascadeDelete: true }),
        rel('staff', 'staff', { required: true, cascadeDelete: true }),
        req('token_hash', 100),
        txt('started', 40),
        txt('last_active', 40),
        txt('ended', 40),
        sel('end_reason', ['switch', 'idle', 'sign_out', 'replaced', 'removed', 'archived']),
      ].concat(stamps),
      ['CREATE UNIQUE INDEX idx_sessions_token ON staff_sessions (token_hash)', "CREATE INDEX idx_sessions_open ON staff_sessions (device, ended)"],
    );

    make(
      'approve_reasons',
      [req('rule', 40), req('code', 40), req('label', 120), int('sort'), bool('active')].concat(stamps),
      ['CREATE UNIQUE INDEX idx_approve_reasons ON approve_reasons (rule, code)'],
    );

    make(
      'approvals_used',
      [
        req('rule', 40),
        rel('approver', 'staff', { required: true }),
        txt('approver_name', 120),
        txt('actor_kind', 20),
        txt('actor_staff', 30),
        txt('actor_member', 30),
        txt('device', 30),
        txt('outlet', 30),
        txt('reason', 40),
        txt('reason_label', 120),
        txt('op', 80),
        txt('record', 30),
        txt('expires', 40),
        txt('used_at', 40),
      ].concat(stamps),
      ['CREATE INDEX idx_approvals_used_at ON approvals_used (used_at)', 'CREATE INDEX idx_approvals_approver ON approvals_used (approver, used_at)'],
    );

    /* --------------------------------------------------------- machinery */

    make(
      'audit',
      [
        sel('actor_kind', ['member', 'staff', 'agent', 'device', 'system'], true),
        txt('member', 30),
        txt('staff', 30),
        txt('device', 30),
        txt('outlet', 30),
        txt('who', 160),
        txt('approver', 30),
        txt('approver_name', 120),
        txt('reason', 120),
        txt('op', 80),
        txt('collection', 60),
        txt('record', 30),
        txt('summary', 600),
        json('before', 50000),
        json('after', 50000),
        json('data', 20000),
        bool('revertible'),
        txt('reverted_at', 40),
        { name: 'created', type: 'autodate', onCreate: true },
      ],
      ['CREATE INDEX idx_audit_record ON audit (collection, record)', 'CREATE INDEX idx_audit_created ON audit (created)', 'CREATE INDEX idx_audit_member ON audit (member)', 'CREATE INDEX idx_audit_op ON audit (op)', 'CREATE INDEX idx_audit_outlet ON audit (outlet, created)'],
    );

    make(
      'proposals',
      [
        sel('kind', ['menu', 'stock', 'purchasing', 'team', 'guests', 'reach', 'channels', 'bookings', 'packs', 'mixed'], true),
        req('title', 300),
        txt('why', 4000),
        sel('origin', ['agent', 'rule'], true),
        sel('status', ['pending', 'accepted', 'partial', 'dismissed', 'withdrawn', 'failed', 'expired', 'undone'], true),
        sel('risk', ['low', 'medium', 'high']),
        json('items', 200000),
        txt('target', 80),
        txt('note', 2000),
        txt('outlet', 30),
        txt('decided_by', 30),
        txt('decided_at', 40),
        txt('undo_until', 40),
        txt('undone_by', 30),
        txt('undone_at', 40),
      ].concat(stamps),
      ['CREATE INDEX idx_proposals_status ON proposals (status, created)'],
    );

    // One row per (job, record): the latest ask of your AI agent about that
    // record, mirrored from the record's own `agent_asks` by lib_agent, so the
    // Inbox and the counts read one indexed table.
    make(
      'asks',
      [
        req('job', 60),
        req('collection', 60),
        req('record', 30),
        txt('label', 200),
        txt('outlet', 30),
        txt('request', 40),
        txt('asked_at', 40),
        txt('by', 30),
        txt('by_name', 160),
        txt('source', 60),
        txt('note', 2000),
        txt('ended_at', 40),
        txt('outcome', 40),
        txt('result', 2000),
      ].concat(stamps),
      ['CREATE UNIQUE INDEX idx_asks_key ON asks (job, collection, record)', 'CREATE INDEX idx_asks_open ON asks (ended_at, asked_at)'],
    );

    make(
      'agent_questions',
      [
        req('question', 4000),
        txt('context', 300),
        sel('status', ['asked', 'answered', 'cancelled'], true),
        txt('answer', 20000),
        txt('answered_at', 40),
        rel('asked_by', 'members'),
        txt('asked_by_name', 160),
        txt('outlet', 30),
        json('agent_asks', 20000),
      ].concat(stamps),
      ['CREATE INDEX idx_agent_questions_by ON agent_questions (asked_by, created)', 'CREATE INDEX idx_agent_questions_status ON agent_questions (status, created)'],
    );

    make(
      'notifications',
      [
        rel('member', 'members', { required: true, cascadeDelete: true }),
        txt('kind', 40),
        req('title', 200),
        txt('body', 2000),
        txt('link', 300),
        json('facts', 20000),
        txt('ref', 200),
        bool('read'),
        { name: 'created', type: 'autodate', onCreate: true },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      ['CREATE INDEX idx_notifications_member ON notifications (member, read, created)', 'CREATE INDEX idx_notifications_ref ON notifications (member, kind, ref)'],
    );

    make(
      'imports',
      [
        req('kind', 40),
        { name: 'file', type: 'file', maxSelect: 1, maxSize: 20000000, mimeTypes: ['text/csv', 'text/plain', 'application/vnd.ms-excel'], protected: true },
        sel('status', ['dry_run', 'committed', 'failed'], true),
        json('report', 200000),
        int('rows', { min: 0 }),
        txt('member', 30),
        sel('actor', ['member', 'staff', 'agent', 'device', 'system']),
      ].concat(stamps),
      ['CREATE INDEX idx_imports_kind ON imports (kind, created)'],
    );

    /* -------------------------------------------------------------- seed */

    const MODULES = ['service', 'register', 'kitchen', 'menu', 'bookings', 'guests', 'reach', 'channels', 'stock', 'safety', 'team', 'money', 'reports', 'admin'];
    const KINDS = ['register', 'handheld', 'kitchen', 'expo', 'host', 'kiosk', 'board', 'display'];
    const lv = (map) => {
      const out = {};
      for (const m of MODULES) out[m] = map[m] || 'none';
      return out;
    };
    const ALL = {};
    for (const m of MODULES) ALL[m] = 'full';
    const lim = (o) =>
      Object.assign(
        { discount_pct_max: 0, comp_minor_max: 0, refund: false, void_after_fire: false, cash: false, approve: false, reopen: false, no_sale: false, price_override: false, deposit_waive: false, drawer_x: false },
        o || {},
      );
    const FULL_LIMITS = lim({ discount_pct_max: 100, comp_minor_max: null, refund: true, void_after_fire: true, cash: true, approve: true, reopen: true, no_sale: true, price_override: true, deposit_waive: true, drawer_x: true });
    const seedRoles = [
      { code: 'owner', name: 'Owner', rank: 100, levels: ALL, devices: KINDS, limits: FULL_LIMITS, lands_on: '#/home', desc: 'Everything, including settings, roles, members, autonomy, automation switches and exports.' },
      {
        code: 'manager',
        name: 'Manager',
        rank: 80,
        levels: { service: 'full', register: 'full', kitchen: 'full', menu: 'full', bookings: 'full', guests: 'full', reach: 'edit', channels: 'edit', stock: 'full', safety: 'full', team: 'edit', money: 'edit', reports: 'full', admin: 'edit' },
        devices: KINDS,
        limits: FULL_LIMITS,
        lands_on: '#/home',
        desc: 'Runs the floor, the menu, stock and the team; approves voids, discounts, comps, refunds and cash moves.',
      },
      {
        code: 'host',
        name: 'Host',
        rank: 30,
        levels: { service: 'edit', bookings: 'edit', guests: 'edit', menu: 'view', register: 'view' },
        devices: ['host', 'handheld', 'register'],
        limits: lim(),
        lands_on: '#/bookings',
        desc: 'Reservations, the waitlist, seating, guest notes and walk-ins.',
      },
      {
        code: 'server',
        name: 'Server',
        rank: 40,
        levels: { service: 'edit', register: 'edit', menu: 'view', kitchen: 'view', guests: 'view', bookings: 'view' },
        // The host stand too: where there is no host, servers seat bookings and walk-ins (bookings.seat takes service edit).
        devices: ['handheld', 'register', 'host'],
        limits: lim({ discount_pct_max: 10 }),
        lands_on: '#/service',
        desc: 'Tables, seating bookings and walk-ins, ordering by seat and course, firing, splits, payments and tips.',
      },
      {
        code: 'bartender',
        name: 'Bartender',
        rank: 40,
        levels: { service: 'edit', register: 'edit', menu: 'view', kitchen: 'view', guests: 'view' },
        devices: ['register', 'handheld'],
        limits: lim({ discount_pct_max: 10 }),
        lands_on: '#/register',
        desc: 'Tabs, orders and payments at the bar.',
      },
      {
        code: 'cashier',
        name: 'Cashier',
        rank: 40,
        levels: { register: 'edit', menu: 'view', kitchen: 'view', guests: 'view' },
        devices: ['register', 'handheld'],
        // The drawer is the cashier's: the X report of it (blind while drawers close blind).
        limits: lim({ discount_pct_max: 10, drawer_x: true }),
        lands_on: '#/register',
        desc: 'Counter and takeaway orders, QR handoffs, payments and the cash drawer.',
      },
      {
        code: 'cook',
        name: 'Cook',
        rank: 10,
        levels: { kitchen: 'edit', menu: 'view', stock: 'view', safety: 'edit' },
        devices: ['kitchen', 'expo'],
        limits: lim(),
        lands_on: '#/kitchen',
        desc: 'Bump, recall, 86, prep lists, temperature checks and waste.',
      },
      {
        code: 'expo',
        name: 'Expo',
        rank: 20,
        levels: { kitchen: 'edit', service: 'view', menu: 'view', safety: 'edit' },
        devices: ['expo', 'kitchen', 'board'],
        limits: lim(),
        lands_on: '#/kitchen',
        desc: 'The pass: ready marks, recall, rush and firing the next course.',
      },
    ];
    const roles = app.findCollectionByNameOrId('roles');
    seedRoles.forEach((r, i) => {
      const rec = new Record(roles);
      rec.set('code', r.code);
      rec.set('name', r.name);
      rec.set('levels', lv(r.levels));
      rec.set('devices', r.devices);
      rec.set('limits', r.limits);
      rec.set('lands_on', r.lands_on);
      rec.set('rank', r.rank);
      rec.set('system', true);
      rec.set('description', r.desc);
      rec.set('sort', i + 1);
      app.save(rec);
    });

    const classes = app.findCollectionByNameOrId('tax_classes');
    [
      ['food', 'Food'],
      ['drink', 'Drinks'],
      ['alcohol', 'Alcohol'],
      ['service', 'Service charge'],
      ['exempt', 'No tax'],
    ].forEach((c, i) => {
      const rec = new Record(classes);
      rec.set('code', c[0]);
      rec.set('name', c[1]);
      rec.set('system', true);
      rec.set('sort', (i + 1) * 10);
      app.save(rec);
    });

    const REASONS = {
      void_fired: [
        ['wrong_item', 'Wrong item rung'],
        ['guest_changed_mind', 'Guest changed their mind'],
        ['kitchen_error', 'Kitchen error'],
        ['quality', 'Quality complaint'],
        ['duplicate', 'Rung twice'],
        ['other', 'Other'],
      ],
      discount_over: [
        ['regular', 'Regular guest'],
        ['service_recovery', 'Service recovery'],
        ['staff_meal', 'Staff meal'],
        ['promotion', 'Promotion'],
        ['manager_choice', "Manager's choice"],
        ['other', 'Other'],
      ],
      comp_over: [
        ['quality', 'Quality complaint'],
        ['long_wait', 'Long wait'],
        ['service_recovery', 'Service recovery'],
        ['occasion', 'Birthday or occasion'],
        ['staff_meal', 'Staff meal'],
        ['other', 'Other'],
      ],
      refund: [
        ['quality', 'Quality complaint'],
        ['wrong_order', 'Wrong order'],
        ['overcharged', 'Overcharged'],
        ['paid_twice', 'Paid twice'],
        ['other', 'Other'],
      ],
      cash_move: [
        ['float_top_up', 'Float top-up'],
        ['safe_drop', 'Safe drop'],
        ['petty_cash', 'Petty cash'],
        ['supplier_paid', 'Supplier paid in cash'],
        ['tip_payout', 'Tip payout'],
        ['other', 'Other'],
      ],
      reopen_check: [
        ['payment_error', 'Payment entered wrong'],
        ['add_items', 'Items to add'],
        ['tip_correction', 'Tip correction'],
        ['other', 'Other'],
      ],
      no_sale: [
        ['change_given', 'Change for a guest'],
        ['cash_count', 'Cash count'],
        ['other', 'Other'],
      ],
      price_override: [
        ['open_price', 'Open-priced item'],
        ['price_error', 'Menu price wrong'],
        ['special_request', 'Special request'],
        ['other', 'Other'],
      ],
      deposit_waive: [
        ['regular', 'Regular guest'],
        ['large_party', 'Large party exception'],
        ['service_recovery', 'Service recovery'],
        ['other', 'Other'],
      ],
    };
    const reasons = app.findCollectionByNameOrId('approve_reasons');
    for (const rule of Object.keys(REASONS)) {
      REASONS[rule].forEach((r, i) => {
        const rec = new Record(reasons);
        rec.set('rule', rule);
        rec.set('code', r[0]);
        rec.set('label', r[1]);
        rec.set('sort', (i + 1) * 10);
        rec.set('active', true);
        app.save(rec);
      });
    }

    const s = new Record(app.findCollectionByNameOrId('settings'));
    s.set('business_name', '');
    s.set('reporting_currency', '');
    s.set('default_locale', '');
    s.set('service_style', 'both');
    s.set('autonomy', { menu: 'propose', stock: 'propose', purchasing: 'propose', team: 'propose', guests: 'propose', reach: 'propose', channels: 'propose', bookings: 'propose', packs: 'propose' });
    s.set('automation', {});
    s.set('guards', { max_price_change_pct: 10, min_margin_pct: null, po_ceiling_minor: {}, recovery_offer_cap_minor: null, campaign_budget_minor_month: null });
    s.set('signup', 'open');
    s.set('agent_sees_pay', false);
    s.set('setup', {});
    s.set('setup_done', false);
    s.set('public_base_url', '');
    s.set('rate_limits', { login_fails: 10, lock_minutes: 15, pin_fails: 5, pin_lock_minutes: 15 });
    app.save(s);

    const ps = app.settings();
    ps.trustedProxy.headers = ['Cf-Connecting-Ip', 'X-Forwarded-For'];
    ps.trustedProxy.useLeftmostIP = true;
    ps.rateLimits.enabled = true;
    ps.rateLimits.rules = [
      { label: '*:auth', maxRequests: 240, duration: 60 },
      { label: '/api/collections/', maxRequests: 1200, duration: 60 },
      { label: 'POST /api/ops/auth/login', maxRequests: 30, duration: 60 },
      { label: 'POST /api/ops/auth/signup', maxRequests: 20, duration: 60 },
      { label: 'POST /api/ops/auth/accept-invite', maxRequests: 30, duration: 60 },
      { label: 'POST /api/ops/auth/recover', maxRequests: 10, duration: 60 },
      { label: 'POST /api/ops/devices/pair', maxRequests: 30, duration: 60 },
      { label: 'POST /api/ops/devices/unlock', maxRequests: 120, duration: 60 },
      { label: '/api/ops/setup/', maxRequests: 300, duration: 60 },
      { label: '/api/ops/', maxRequests: 1800, duration: 60 },
      { label: '/api/_console', maxRequests: 120, duration: 60 },
      { label: '/api/_coverage', maxRequests: 600, duration: 60 },
    ];
    app.save(ps);
  },
  (app) => {
    const names = [
      'imports', 'notifications', 'agent_questions', 'asks', 'proposals', 'audit', 'approvals_used', 'approve_reasons', 'staff_sessions', 'devices',
      'pin_vault', 'members', 'staff', 'tax_rates', 'tax_classes', 'outlets', 'holidays', 'holiday_calendars', 'roles', 'counters', 'settings',
    ];
    for (const n of names) {
      try {
        const c = app.findCollectionByNameOrId(n);
        if (n === 'staff') {
          const m = app.findCollectionByNameOrId('members');
          m.fields.removeByName('staff');
          app.save(m);
        }
        app.delete(c);
      } catch {
        /* already gone */
      }
    }
  },
);
