/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS register (phase 1, phase1-contract 3): checks and their
 * lines, payments, the write-once sales record with gapless numbers and a
 * hash chain per outlet, refunds, register shifts and cash moves, trading
 * days, discount presets, exceptions (voids, comps, discounts, refunds, no
 * sales, cash differences, reopens), the register's own settings per outlet
 * and the screen state a customer display follows.
 *
 * Every collection is closed to the raw API (all rules null): people,
 * devices and your AI agent reach the data only through the operations
 * (cat_register_*.js, cat_money_*.js).
 *
 * Money: integers of the outlet currency's minor unit. Days: 'YYYY-MM-DD'.
 * Timestamps: PocketBase dates (UTC).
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
      'checks',
      [
        rel('outlet', 'outlets', { required: true }),
        int('number', { min: 0 }),
        day('day'),
        sel('mode', ['dine_in', 'takeaway', 'delivery', 'counter', 'tab', 'online', 'qr'], true),
        sel('status', ['open', 'paid', 'void', 'merged'], true),
        rel('table', 'floor_items'),
        txt('table_label', 40),
        int('covers', { min: 0 }),
        txt('name', 120),
        txt('label', 160),
        rel('staff', 'staff'),
        txt('staff_name', 120),
        txt('channel', 40),
        sel('source', ['register', 'booking', 'channel', 'agent', 'qr', 'online'], true),
        txt('external_ref', 120),
        txt('guest', 30),
        txt('booking', 30),
        date('opened_at'),
        txt('opened_by', 160),
        date('first_sent_at'),
        date('printed_at'),
        date('closed_at'),
        int('version', { min: 0 }),
        json('totals', 60000),
        json('discounts', 4000),
        json('service_charge', 2000),
        json('split', 2000),
        txt('note', 1000),
        rel('device', 'devices'),
        bool('training'),
        bool('agent_draft'),
        json('agent_asks', 8000),
      ],
      ['CREATE INDEX idx_checks_open ON checks (outlet, status)', 'CREATE INDEX idx_checks_day ON checks (outlet, day, number)', 'CREATE INDEX idx_checks_table ON checks (`table`, status)'],
    );
    const checks = app.findCollectionByNameOrId('checks');
    checks.fields.add(new RelationField({ name: 'merged_into', maxSelect: 1, collectionId: checks.id, cascadeDelete: false }));
    checks.fields.add(new RelationField({ name: 'split_from', maxSelect: 1, collectionId: checks.id, cascadeDelete: false }));
    app.save(checks);

    make(
      'check_lines',
      [
        rel('check', 'checks', { required: true }),
        rel('item', 'menu_items'),
        txt('name', 160),
        txt('kitchen_name', 160),
        int('qty', { min: 0 }),
        minor('unit_minor'),
        minor('base_minor'),
        json('mods', 8000),
        json('parts', 8000),
        int('seat', { min: 0 }),
        txt('course', 40),
        sel('state', ['held', 'fired', 'ready', 'served', 'void'], true),
        bool('hold'),
        date('fired_at'),
        date('fire_at'),
        date('ready_at'),
        txt('note', 300),
        rel('tax_class', 'tax_classes'),
        rel('station', 'stations'),
        int('prep_min', { min: 0 }),
        json('allergens', 2000),
        json('discount', 2000),
        bool('comp'),
        txt('comp_reason', 160),
        txt('comp_by', 120),
        txt('void_reason', 160),
        txt('voided_by', 120),
        date('voided_at'),
        txt('approver', 120),
        txt('price_level', 20),
        int('sort'),
        txt('added_by', 120),
        txt('added_kind', 20),
      ],
      ['CREATE INDEX idx_check_lines_check ON check_lines (`check`, sort)', 'CREATE INDEX idx_check_lines_state ON check_lines (state)'],
    );

    make(
      'cash_shifts',
      [
        rel('outlet', 'outlets', { required: true }),
        rel('device', 'devices'),
        txt('member', 30),
        rel('opened_by', 'staff'),
        txt('opened_by_name', 120),
        date('opened_at'),
        day('day'),
        json('float', 4000),
        minor('float_minor'),
        sel('status', ['open', 'closed'], true),
        json('counted', 4000),
        minor('counted_minor'),
        minor('expected_minor'),
        minor('diff_minor'),
        date('closed_at'),
        rel('closed_by', 'staff'),
        txt('closed_by_name', 120),
        int('z_number', { min: 0 }),
        bool('blind'),
        json('summary', 20000),
        txt('note', 500),
      ],
      ['CREATE INDEX idx_cash_shifts_open ON cash_shifts (outlet, status)', 'CREATE INDEX idx_cash_shifts_device ON cash_shifts (device, status)', 'CREATE INDEX idx_cash_shifts_member ON cash_shifts (member, status)'],
    );

    make(
      'sales',
      [
        rel('outlet', 'outlets', { required: true }),
        int('number', { min: 0 }),
        txt('receipt_no', 40),
        rel('check', 'checks'),
        day('day'),
        txt('mode', 20),
        txt('currency', 3),
        json('totals', 60000),
        json('lines', 100000),
        json('payments', 20000),
        json('tax', 8000),
        minor('total_minor'),
        minor('net_minor'),
        minor('tax_minor'),
        minor('discount_minor'),
        minor('comp_minor'),
        minor('service_minor'),
        minor('tips_minor'),
        minor('rounding_minor'),
        minor('paid_minor'),
        int('covers', { min: 0 }),
        txt('channel', 40),
        txt('source', 20),
        txt('table_label', 40),
        rel('staff', 'staff'),
        txt('staff_name', 120),
        rel('device', 'devices'),
        json('header', 8000),
        bool('training'),
        txt('prev_hash', 80),
        txt('hash', 80),
        minor('refunded_minor'),
        txt('receipt_email', 160),
        txt('token', 40),
        int('printed', { min: 0 }),
        date('closed_at'),
      ],
      [
        'CREATE UNIQUE INDEX idx_sales_number ON sales (outlet, training, number)',
        'CREATE INDEX idx_sales_day ON sales (outlet, day)',
        'CREATE INDEX idx_sales_check ON sales (`check`)',
        "CREATE INDEX idx_sales_token ON sales (token) WHERE token != ''",
        'CREATE INDEX idx_sales_receipt ON sales (receipt_no)',
      ],
    );
    const sales = app.findCollectionByNameOrId('sales');
    checks.fields.add(new RelationField({ name: 'sale', maxSelect: 1, collectionId: sales.id, cascadeDelete: false }));
    app.save(checks);

    make(
      'payments',
      [
        rel('check', 'checks', { required: true }),
        rel('sale', 'sales'),
        rel('shift', 'cash_shifts'),
        txt('tender', 40),
        txt('tender_name', 80),
        txt('kind', 20),
        minor('amount_minor'),
        minor('tip_minor'),
        minor('tendered_minor'),
        minor('change_minor'),
        minor('rounding_minor'),
        txt('ref', 120),
        sel('status', ['ok', 'void'], true),
        rel('staff', 'staff'),
        txt('staff_name', 120),
        rel('device', 'devices'),
        date('at'),
        txt('key', 64),
        bool('training'),
        txt('void_reason', 160),
      ],
      ['CREATE INDEX idx_payments_check ON payments (`check`, status)', "CREATE UNIQUE INDEX idx_payments_key ON payments (`check`, key) WHERE key != ''", 'CREATE INDEX idx_payments_shift ON payments (shift, status)'],
    );

    make(
      'refunds',
      [
        rel('outlet', 'outlets', { required: true }),
        rel('sale', 'sales', { required: true }),
        int('number', { min: 0 }),
        txt('refund_no', 40),
        day('day'),
        sel('kind', ['lines', 'full', 'reopen'], true),
        json('lines', 40000),
        minor('amount_minor'),
        minor('tax_minor'),
        minor('tips_minor'),
        txt('tender', 40),
        txt('tender_kind', 20),
        rel('shift', 'cash_shifts'),
        txt('reason', 160),
        rel('staff', 'staff'),
        txt('staff_name', 120),
        txt('approver', 120),
        rel('device', 'devices'),
        date('at'),
        bool('training'),
        txt('prev_hash', 80),
        txt('hash', 80),
      ],
      ['CREATE INDEX idx_refunds_sale ON refunds (sale)', 'CREATE UNIQUE INDEX idx_refunds_number ON refunds (outlet, training, number)', 'CREATE INDEX idx_refunds_day ON refunds (outlet, day)'],
    );

    make(
      'cash_moves',
      [
        rel('shift', 'cash_shifts', { required: true }),
        rel('outlet', 'outlets'),
        sel('kind', ['in', 'out', 'drop', 'no_sale'], true),
        minor('amount_minor'),
        txt('reason', 160),
        txt('note', 300),
        rel('staff', 'staff'),
        txt('by_name', 120),
        txt('approver', 120),
        date('at'),
      ],
      ['CREATE INDEX idx_cash_moves_shift ON cash_moves (shift)'],
    );

    make(
      'days',
      [
        rel('outlet', 'outlets', { required: true }),
        day('day'),
        sel('status', ['open', 'closed'], true),
        date('opened_at'),
        date('closed_at'),
        txt('closed_by', 160),
        json('summary', 40000),
        txt('briefing', 2000),
        date('briefing_at'),
        json('agent_asks', 8000),
      ],
      ['CREATE UNIQUE INDEX idx_days_outlet_day ON days (outlet, day)'],
    );

    make(
      'discount_presets',
      [txt('name', 80), sel('kind', ['pct', 'amount', 'comp'], true), num('value'), sel('scope', ['line', 'check'], true), json('outlets', 4000), int('sort'), bool('active')],
      ['CREATE INDEX idx_discount_presets_active ON discount_presets (active, sort)'],
    );

    make(
      'exceptions',
      [
        rel('outlet', 'outlets', { required: true }),
        day('day'),
        sel('kind', ['void', 'comp', 'discount', 'refund', 'no_sale', 'cash_diff', 'reopen'], true),
        rel('check', 'checks'),
        rel('sale', 'sales'),
        rel('shift', 'cash_shifts'),
        txt('label', 200),
        minor('amount_minor'),
        rel('staff', 'staff'),
        txt('staff_name', 120),
        txt('approver', 120),
        txt('reason', 160),
        txt('note', 2000),
        txt('note_by', 120),
        date('note_at'),
        bool('over'),
        json('agent_asks', 8000),
      ],
      ['CREATE INDEX idx_exceptions_day ON exceptions (outlet, day)', 'CREATE INDEX idx_exceptions_kind ON exceptions (kind, created)'],
    );

    make(
      'register_settings',
      [rel('outlet', 'outlets', { required: true }), minor('exception_minor'), bool('agent_auto_fire'), bool('pace'), bool('blind_close'), sel('after_pay', ['ask', 'print', 'none'])],
      ['CREATE UNIQUE INDEX idx_register_settings_outlet ON register_settings (outlet)'],
    );

    make(
      'register_screens',
      [rel('device', 'devices', { required: true, cascadeDelete: true }), rel('follows', 'devices'), rel('check', 'checks'), sel('phase', ['idle', 'order', 'pay', 'done']), json('data', 4000)],
      ['CREATE UNIQUE INDEX idx_register_screens_device ON register_screens (device)'],
    );

    const presets = app.findCollectionByNameOrId('discount_presets');
    [
      ['10% off', 'pct', 10, 'check'],
      ['Staff meal 50%', 'pct', 50, 'check'],
      ['Item 20% off', 'pct', 20, 'line'],
    ].forEach((p, i) => {
      const r = new Record(presets);
      r.set('name', p[0]);
      r.set('kind', p[1]);
      r.set('value', p[2]);
      r.set('scope', p[3]);
      r.set('outlets', []);
      r.set('sort', (i + 1) * 10);
      r.set('active', true);
      app.save(r);
    });
  },
  (app) => {
    try {
      const c = app.findCollectionByNameOrId('checks');
      for (const f of ['sale', 'merged_into', 'split_from']) c.fields.removeByName(f);
      app.save(c);
    } catch {
      /* already gone */
    }
    for (const n of ['register_screens', 'register_settings', 'exceptions', 'discount_presets', 'days', 'cash_moves', 'refunds', 'payments', 'sales', 'cash_shifts', 'check_lines', 'checks']) {
      try {
        app.delete(app.findCollectionByNameOrId(n));
      } catch {
        /* already gone */
      }
    }
  },
);
