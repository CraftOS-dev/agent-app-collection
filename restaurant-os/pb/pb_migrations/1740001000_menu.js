/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS menu schema (phase1-contract.md section 1): kitchen
 * stations and courses, menus with day and time windows, categories, items
 * with prices per price level, modifier groups and options (an option may
 * name an item so a set meal routes its parts), per-outlet price overrides,
 * price windows (happy hour), the 86 board and menu files read by your AI
 * agent.
 *
 * Every collection is closed to the raw API (all rules null): people,
 * devices and your AI agent reach the data through the menu operations
 * (pb_hooks/cat_menu_*.js).
 *
 * Money: integer minor units. Base item prices are in the business currency
 * (settings.reporting_currency); an outlet with another currency sells an
 * item only with its own prices in item_outlets. Days of the week: 1 Monday
 * to 7 Sunday. Times of day: 'HH:MM' local to the outlet. Timestamps: UTC.
 *
 * Changes to the contract: a menu lists its categories (menus.categories,
 * empty = every category) instead of each category listing its menus, so
 * "this menu offers these categories" is one record. Additions:
 * menu_categories.routes and menu_items.routes
 * (station per outlet, { outlet id: station id }, for outlets other than the
 * one the station rel belongs to), menu_items.import, published_at and
 * agent_asks, modifier_options.allergens, price_windows.levels, the 86
 * fields back_kind, by_name, ended_at, ended_by, ended_kind, and
 * menu_imports.filename, by, by_name. item_outlets carries prices only
 * (menu_items.outlets says where an item is sold).
 */
migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const HHMM = '^(([01]\\d|2[0-3]):[0-5]\\d)?$';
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
    const hhmm = (name) => ({ name: name, type: 'text', max: 5, pattern: HHMM });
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
      'stations',
      [rel('outlet', 'outlets', { required: true }), req('name', 60), sel('kind', ['prep', 'bar', 'expo'], true), int('sort'), bool('print'), bool('active')].concat(stamps),
      ['CREATE INDEX idx_stations_outlet ON stations (outlet, sort)'],
    );

    make('courses', [req('code', 30), req('name', 60), int('sort')].concat(stamps), ['CREATE UNIQUE INDEX idx_courses_code ON courses (code)']);

    make(
      'menus',
      [rel('outlet', 'outlets', { required: true }), req('name', 80), json('channels', 400), json('windows', 4000), json('categories', 8000), int('sort'), bool('active')].concat(stamps),
      ['CREATE INDEX idx_menus_outlet ON menus (outlet, sort)'],
    );

    make(
      'menu_categories',
      [req('name', 80), int('sort'), txt('icon', 40), rel('station', 'stations'), json('routes', 4000), txt('course', 30), bool('active')].concat(stamps),
      ['CREATE INDEX idx_menu_categories_sort ON menu_categories (sort)'],
    );

    make('modifier_groups', [req('name', 80), txt('kitchen_name', 80), int('min', { min: 0 }), int('max', { min: 0 }), int('free', { min: 0 }), int('sort')].concat(stamps), ['CREATE INDEX idx_modifier_groups_sort ON modifier_groups (sort)']);

    make(
      'menu_imports',
      [
        rel('outlet', 'outlets'),
        file('file', 26214400, []),
        txt('filename', 200),
        sel('kind', ['photo', 'pdf', 'sheet']),
        sel('status', ['waiting', 'working', 'done', 'failed'], true),
        json('result', 20000),
        txt('note', 1000),
        txt('by', 30),
        txt('by_name', 160),
        json('agent_asks', 8000),
      ].concat(stamps),
      ['CREATE INDEX idx_menu_imports_created ON menu_imports (created)'],
    );

    make(
      'menu_items',
      [
        rel('category', 'menu_categories', { required: true }),
        req('name', 120),
        txt('kitchen_name', 60),
        txt('description', 1000),
        file('photo', 5242880, ['image/jpeg', 'image/png', 'image/webp']),
        json('prices', 2000),
        rel('tax_class', 'tax_classes'),
        rel('station', 'stations'),
        json('routes', 4000),
        txt('course', 30),
        int('prep_min', { min: 0, max: 600 }),
        json('allergens', 2000),
        json('diets', 1000),
        txt('plu', 30),
        txt('barcode', 60),
        json('channels', 400),
        json('modifier_groups', 4000),
        sel('status', ['draft', 'live', 'archived'], true),
        int('sort'),
        json('outlets', 4000),
        bool('favourite'),
        bool('agent_made'),
        rel('import', 'menu_imports'),
        txt('published_at', 40),
        json('agent_asks', 8000),
      ].concat(stamps),
      [
        'CREATE INDEX idx_menu_items_category ON menu_items (category, sort)',
        'CREATE INDEX idx_menu_items_status ON menu_items (status)',
        'CREATE INDEX idx_menu_items_import ON menu_items (import)',
        'CREATE INDEX idx_menu_items_plu ON menu_items (plu)',
        'CREATE INDEX idx_menu_items_barcode ON menu_items (barcode)',
      ],
    );

    make(
      'modifier_options',
      [
        rel('group', 'modifier_groups', { required: true, cascadeDelete: true }),
        req('name', 80),
        txt('kitchen_label', 80),
        int('delta_minor'),
        rel('item', 'menu_items'),
        json('allergens', 1000),
        int('sort'),
        bool('default'),
      ].concat(stamps),
      ['CREATE INDEX idx_modifier_options_group ON modifier_options ([[group]], sort)'],
    );

    make(
      'item_outlets',
      [rel('item', 'menu_items', { required: true, cascadeDelete: true }), rel('outlet', 'outlets', { required: true, cascadeDelete: true }), json('prices', 2000)].concat(stamps),
      ['CREATE UNIQUE INDEX idx_item_outlets ON item_outlets (item, outlet)', 'CREATE INDEX idx_item_outlets_outlet ON item_outlets (outlet)'],
    );

    make(
      'price_windows',
      [
        rel('outlet', 'outlets', { required: true }),
        req('name', 80),
        json('days', 200),
        hhmm('from'),
        hhmm('to'),
        sel('kind', ['pct', 'amount'], true),
        int('value', { min: 0 }),
        json('scope', 8000),
        json('levels', 400),
        bool('active'),
      ].concat(stamps),
      ['CREATE INDEX idx_price_windows_outlet ON price_windows (outlet)'],
    );

    make(
      'eighty_six',
      [
        rel('outlet', 'outlets', { required: true }),
        rel('item', 'menu_items', { cascadeDelete: true }),
        rel('option', 'modifier_options', { cascadeDelete: true }),
        date('until'),
        sel('back_kind', ['end_of_day', 'in_1h', 'in_4h', 'at', 'manual'], true),
        txt('reason', 200),
        txt('by_kind', 20),
        txt('by_id', 30),
        txt('by_name', 160),
        date('ended_at'),
        txt('ended_by', 160),
        sel('ended_kind', ['time', 'person', 'day_close']),
      ].concat(stamps),
      [
        'CREATE INDEX idx_eighty_six_outlet ON eighty_six (outlet, ended_at)',
        'CREATE INDEX idx_eighty_six_until ON eighty_six (ended_at, until)',
        'CREATE INDEX idx_eighty_six_item ON eighty_six (item)',
      ],
    );

    // Seeded courses (editable): the order a table is served in.
    const courses = app.findCollectionByNameOrId('courses');
    for (const c of [
      ['drinks', 'Drinks', 10],
      ['starters', 'Starters', 20],
      ['mains', 'Mains', 30],
      ['desserts', 'Desserts', 40],
    ]) {
      const r = new Record(courses);
      r.set('code', c[0]);
      r.set('name', c[1]);
      r.set('sort', c[2]);
      app.save(r);
    }
  },
  (app) => {
    for (const n of ['eighty_six', 'price_windows', 'item_outlets', 'modifier_options', 'menu_items', 'menu_imports', 'modifier_groups', 'menu_categories', 'menus', 'courses', 'stations']) {
      try {
        app.delete(app.findCollectionByNameOrId(n));
      } catch {
        /* already gone */
      }
    }
  },
);
