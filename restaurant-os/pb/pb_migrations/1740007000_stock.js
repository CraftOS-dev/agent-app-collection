/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS stock schema (phase3-contract.md section 1): stock items
 * with count units, pack units and densities, levels per outlet derived from
 * an append-only ledger of moves (reversals, never deletes), recipes for
 * dishes, prep items made in house and base sub-recipes, suppliers and
 * their items (order guides), price history, purchase orders, receiving,
 * invoices read by your AI agent, counts, waste, transfers between outlets,
 * prep lists, and the stock settings.
 *
 * Every collection is closed to the raw API (all rules null): people,
 * devices and your AI agent reach the data through the stock operations
 * (pb_hooks/cat_stock_*.js).
 *
 * Money: integer minor units of the business currency. A unit cost is kept
 * twice: cost_minor (rounded, for people) and cost_e4 (minor units times
 * 10,000, integer) so a cost per gram stays exact. Quantities are numbers in
 * the item's count unit. Days 'YYYY-MM-DD' (trading days), timestamps UTC.
 *
 * Contract additions: stock_items.cost_e4, shelf, auto86, import_batch,
 * notes; stock_levels.below (crossed under the reorder point); stock_moves
 * unit_cost_e4, ref_line, key (unique: one move per sale line and item, so
 * depletion never doubles), day, reverses (text ids instead of a self
 * relation); recipes.name, kind (dish, prep, base: a base recipe is a
 * sub-recipe that is not stocked and depletes its own ingredients), cost_e4,
 * missing; price_history, transfers and stock_settings collections;
 * suppliers.agent_asks; invoices.filename and posting fields; counts.day.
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
    const txt = (name, max, extra) => Object.assign({ name: name, type: 'text', max: max || 200 }, extra || {});
    const req = (name, max) => ({ name: name, type: 'text', required: true, max: max || 200 });
    const int = (name, extra) => Object.assign({ name: name, type: 'number', onlyInt: true }, extra || {});
    const num = (name, extra) => Object.assign({ name: name, type: 'number' }, extra || {});
    const bool = (name) => ({ name: name, type: 'bool' });
    const sel = (name, values, required) => ({ name: name, type: 'select', maxSelect: 1, values: values, required: required === true });
    const day = (name) => ({ name: name, type: 'text', max: 10, pattern: DAY });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const date = (name) => ({ name: name, type: 'date' });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const file = (name, maxSize, mimeTypes) => ({ name: name, type: 'file', maxSelect: 1, maxSize: maxSize, mimeTypes: mimeTypes, protected: true });
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields, indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };

    make(
      'stock_items',
      [
        req('name', 120),
        sel('kind', ['ingredient', 'prep', 'packaging', 'drink', 'other'], true),
        txt('category', 60),
        req('count_unit', 30),
        json('units', 4000),
        num('density_g_per_ml', { min: 0 }),
        num('yield_pct', { min: 1, max: 100 }),
        int('cost_minor', { min: 0 }),
        int('cost_e4', { min: 0 }),
        txt('currency', 3),
        json('par', 8000),
        txt('storage', 60),
        int('shelf'),
        json('allergens', 2000),
        bool('active'),
        bool('agent_made'),
        bool('auto86'),
        txt('import_batch', 30),
        txt('notes', 500),
      ].concat(stamps),
      ['CREATE INDEX idx_stock_items_name ON stock_items (name)', 'CREATE INDEX idx_stock_items_storage ON stock_items (storage, shelf)', 'CREATE INDEX idx_stock_items_batch ON stock_items (import_batch)'],
    );

    make(
      'stock_levels',
      [rel('item', 'stock_items', { required: true, cascadeDelete: true }), rel('outlet', 'outlets', { required: true }), num('qty'), int('value_minor'), bool('below')].concat(stamps),
      ['CREATE UNIQUE INDEX idx_stock_levels_item_outlet ON stock_levels (item, outlet)', 'CREATE INDEX idx_stock_levels_outlet ON stock_levels (outlet)'],
    );

    make(
      'stock_moves',
      [
        rel('item', 'stock_items', { required: true, cascadeDelete: true }),
        rel('outlet', 'outlets', { required: true }),
        sel('kind', ['receive', 'sale', 'waste', 'count', 'transfer_in', 'transfer_out', 'adjust', 'prep_make', 'prep_use', 'return'], true),
        num('qty'),
        int('cost_minor'),
        int('unit_cost_e4'),
        txt('ref_collection', 40),
        txt('ref_id', 30),
        txt('ref_line', 40),
        txt('key', 160),
        txt('staff', 160),
        txt('reason', 200),
        date('at'),
        day('day'),
        txt('reversed_by', 30),
        txt('reverses', 30),
      ].concat(stamps),
      [
        "CREATE UNIQUE INDEX idx_stock_moves_key ON stock_moves (key) WHERE key != ''",
        'CREATE INDEX idx_stock_moves_item ON stock_moves (item, outlet, at)',
        'CREATE INDEX idx_stock_moves_outlet_day ON stock_moves (outlet, day, kind)',
        'CREATE INDEX idx_stock_moves_ref ON stock_moves (ref_collection, ref_id)',
      ],
    );

    make(
      'recipes',
      [
        rel('item', 'menu_items', { cascadeDelete: true }),
        rel('stock_item', 'stock_items', { cascadeDelete: true }),
        txt('name', 120),
        sel('kind', ['dish', 'prep', 'base'], true),
        num('yield_qty', { min: 0 }),
        txt('yield_unit', 30),
        num('cooking_yield_pct', { min: 1, max: 400 }),
        json('lines', 60000),
        int('cost_minor'),
        int('cost_e4'),
        json('allergens', 2000),
        json('missing', 8000),
        sel('status', ['draft', 'live'], true),
        bool('agent_made'),
        txt('note', 1000),
      ].concat(stamps),
      ["CREATE UNIQUE INDEX idx_recipes_item ON recipes (item) WHERE item != ''", "CREATE UNIQUE INDEX idx_recipes_stock_item ON recipes (stock_item) WHERE stock_item != ''", 'CREATE INDEX idx_recipes_kind ON recipes (kind, name)'],
    );

    make(
      'suppliers',
      [
        req('name', 120),
        txt('contact', 120),
        txt('phone', 40),
        txt('email', 160),
        txt('whatsapp', 40),
        sel('order_channel', ['email', 'whatsapp', 'portal', 'phone']),
        int('lead_days', { min: 0, max: 60 }),
        json('order_days', 200),
        int('min_order_minor', { min: 0 }),
        txt('terms', 200),
        json('outlets', 4000),
        bool('active'),
        bool('agent_made'),
        txt('notes', 1000),
        json('agent_asks', 8000),
      ].concat(stamps),
      ['CREATE INDEX idx_suppliers_name ON suppliers (name)'],
    );

    make(
      'supplier_items',
      [
        rel('supplier', 'suppliers', { required: true, cascadeDelete: true }),
        rel('stock_item', 'stock_items', { required: true, cascadeDelete: true }),
        txt('sku', 60),
        txt('name', 160),
        txt('pack', 60),
        num('pack_to_count', { min: 0 }),
        int('price_minor', { min: 0 }),
        txt('currency', 3),
        int('last_price_minor', { min: 0 }),
        date('price_changed_at'),
        bool('preferred'),
        bool('active'),
      ].concat(stamps),
      ['CREATE INDEX idx_supplier_items_supplier ON supplier_items (supplier)', 'CREATE INDEX idx_supplier_items_item ON supplier_items (stock_item)'],
    );

    make(
      'price_history',
      [
        rel('supplier_item', 'supplier_items', { cascadeDelete: true }),
        rel('stock_item', 'stock_items', { required: true, cascadeDelete: true }),
        rel('supplier', 'suppliers'),
        int('price_minor', { min: 0 }),
        int('prev_minor', { min: 0 }),
        num('pack_to_count', { min: 0 }),
        int('change_bp'),
        sel('source', ['invoice', 'manual', 'receipt']),
        txt('ref_id', 30),
        date('at'),
      ].concat(stamps),
      ['CREATE INDEX idx_price_history_item ON price_history (stock_item, at)', 'CREATE INDEX idx_price_history_at ON price_history (at)'],
    );

    make(
      'purchase_orders',
      [
        rel('outlet', 'outlets', { required: true }),
        rel('supplier', 'suppliers', { required: true }),
        int('number'),
        sel('status', ['draft', 'proposed', 'approved', 'sent', 'partial', 'received', 'closed', 'cancelled'], true),
        json('lines', 60000),
        int('total_minor'),
        txt('currency', 3),
        day('expected'),
        date('sent_at'),
        txt('sent_via', 40),
        txt('made_by', 160),
        txt('made_kind', 20),
        txt('approved_by', 160),
        date('approved_at'),
        date('received_at'),
        txt('note', 1000),
        json('agent_asks', 8000),
      ].concat(stamps),
      ['CREATE UNIQUE INDEX idx_purchase_orders_number ON purchase_orders (outlet, number)', 'CREATE INDEX idx_purchase_orders_status ON purchase_orders (status, supplier)'],
    );

    make(
      'receipts_in',
      [
        rel('po', 'purchase_orders'),
        rel('outlet', 'outlets', { required: true }),
        rel('supplier', 'suppliers'),
        json('lines', 60000),
        json('credit_request', 20000),
        sel('credit_status', ['none', 'requested', 'received', 'refused']),
        txt('staff', 160),
        date('at'),
        txt('note', 1000),
      ].concat(stamps),
      ['CREATE INDEX idx_receipts_in_po ON receipts_in (po)', 'CREATE INDEX idx_receipts_in_outlet ON receipts_in (outlet, at)'],
    );

    make(
      'invoices',
      [
        rel('outlet', 'outlets', { required: true }),
        rel('supplier', 'suppliers'),
        rel('po', 'purchase_orders'),
        txt('number', 60),
        day('day'),
        file('file', 26214400, []),
        txt('filename', 200),
        json('lines', 60000),
        int('total_minor'),
        txt('currency', 3),
        sel('status', ['waiting', 'read', 'matched', 'disputed', 'posted', 'failed'], true),
        json('price_alerts', 20000),
        txt('by', 30),
        txt('by_name', 160),
        txt('note', 1000),
        date('posted_at'),
        txt('posted_by', 160),
        json('agent_asks', 8000),
      ].concat(stamps),
      ['CREATE INDEX idx_invoices_outlet ON invoices (outlet, created)', 'CREATE INDEX idx_invoices_status ON invoices (status)'],
    );

    make(
      'counts',
      [
        rel('outlet', 'outlets', { required: true }),
        txt('name', 120),
        sel('status', ['open', 'done', 'cancelled'], true),
        bool('blind'),
        json('areas', 4000),
        json('lines', 500000),
        txt('started_by', 160),
        date('done_at'),
        txt('posted_by', 160),
        day('day'),
        bool('agent_made'),
      ].concat(stamps),
      ['CREATE INDEX idx_counts_outlet ON counts (outlet, status, done_at)'],
    );

    make(
      'waste',
      [
        rel('outlet', 'outlets', { required: true }),
        rel('stock_item', 'stock_items'),
        rel('menu_item', 'menu_items'),
        num('qty'),
        txt('unit', 30),
        sel('reason', ['spoiled', 'dropped', 'overcooked', 'returned', 'expired', 'other'], true),
        int('cost_minor'),
        txt('staff', 160),
        date('at'),
        day('day'),
        txt('note', 300),
        bool('reversed'),
      ].concat(stamps),
      ['CREATE INDEX idx_waste_outlet ON waste (outlet, at)'],
    );

    make(
      'transfers',
      [
        rel('from_outlet', 'outlets', { required: true }),
        rel('to_outlet', 'outlets', { required: true }),
        int('number'),
        sel('status', ['sent', 'received', 'cancelled'], true),
        json('lines', 40000),
        int('value_minor'),
        txt('sent_by', 160),
        date('sent_at'),
        txt('received_by', 160),
        date('received_at'),
        txt('note', 500),
      ].concat(stamps),
      ['CREATE INDEX idx_transfers_from ON transfers (from_outlet, status)', 'CREATE INDEX idx_transfers_to ON transfers (to_outlet, status)'],
    );

    make(
      'prep_lists',
      [rel('outlet', 'outlets', { required: true }), day('day'), json('lines', 60000), sel('made_from', ['par', 'forecast']), txt('made_by', 160)].concat(stamps),
      ['CREATE UNIQUE INDEX idx_prep_lists_day ON prep_lists (outlet, day)'],
    );

    const settings = make('stock_settings', [int('price_alert_bp', { min: 0 }), int('margin_drift_bp', { min: 0 }), json('variance_caps', 8000), json('refund_return', 2000)].concat(stamps), []);
    const s = new Record(settings);
    s.set('price_alert_bp', 500);
    s.set('margin_drift_bp', 300);
    s.set('variance_caps', { '*': 200 });
    s.set('refund_return', []);
    app.save(s);
  },
  (app) => {
    for (const n of ['stock_settings', 'prep_lists', 'transfers', 'waste', 'counts', 'invoices', 'receipts_in', 'purchase_orders', 'price_history', 'supplier_items', 'suppliers', 'recipes', 'stock_moves', 'stock_levels', 'stock_items']) {
      try {
        app.delete(app.findCollectionByNameOrId(n));
      } catch {
        /* already gone */
      }
    }
  },
);
