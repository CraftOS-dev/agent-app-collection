/// <reference path="../pb_data/types.d.ts" />
/**
 * Service (the floor): areas of an outlet (dining room, patio, bar), the
 * layers drawn on each area (tables, bar seats, walls, labels, zones, doors),
 * server sections, and the floor settings of an outlet.
 *
 * Every collection is closed to the raw API (all rules null); people, devices
 * and your AI agent reach them through the service operations
 * (cat_service_*.js -> lib_floor*.js).
 *
 * Canvas units: one unit is one centimetre of the room. x and y are the top
 * left corner of the unrotated box, rotation (degrees) turns it about its
 * centre, z stacks the layers of an area (higher on top). Every value is a
 * whole number.
 *
 * A table's live state (seated, ordered, check printed) comes from the open
 * checks on it; `status` keeps only the states a person sets: free, dirty or
 * blocked.
 */
migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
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
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields.concat(stamps), indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };

    make(
      'areas',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        req('name', 60),
        int('sort'),
        int('width', { min: 0, max: 100000 }),
        int('height', { min: 0, max: 100000 }),
        bool('active'),
        int('version', { min: 0 }),
      ],
      ['CREATE UNIQUE INDEX idx_areas_name ON areas (outlet, name COLLATE NOCASE)', 'CREATE INDEX idx_areas_sort ON areas (outlet, sort)'],
    );

    make(
      'floor_items',
      [
        rel('area', 'areas', { required: true, cascadeDelete: true }),
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        sel('kind', ['table', 'bar_seat', 'wall', 'label', 'zone', 'door'], true),
        txt('label', 40),
        sel('shape', ['round', 'square', 'rect', 'booth']),
        int('seats', { min: 0, max: 99 }),
        int('seats_min', { min: 0, max: 99 }),
        int('x', { min: -100000, max: 100000 }),
        int('y', { min: -100000, max: 100000 }),
        int('w', { min: 0, max: 100000 }),
        int('h', { min: 0, max: 100000 }),
        int('rotation', { min: 0, max: 359 }),
        int('z'),
        bool('locked'),
        bool('hidden'),
        bool('combinable'),
        sel('availability', ['online', 'in_house', 'walk_in']),
        sel('status', ['free', 'dirty', 'blocked']),
        txt('status_at', 40),
        txt('status_by', 120),
        txt('status_note', 160),
      ],
      ['CREATE INDEX idx_floor_items_area ON floor_items (area, z)', 'CREATE INDEX idx_floor_items_outlet ON floor_items (outlet, kind)'],
    );

    make(
      'sections',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        req('name', 60),
        json('tables', 20000),
        rel('staff', 'staff'),
        bool('active'),
        int('sort'),
      ],
      ['CREATE UNIQUE INDEX idx_sections_name ON sections (outlet, name COLLATE NOCASE)'],
    );

    make('floor_prefs', [rel('outlet', 'outlets', { required: true, cascadeDelete: true }), bool('dirty_after_paid')], ['CREATE UNIQUE INDEX idx_floor_prefs_outlet ON floor_prefs (outlet)']);

    // Outlets made before this module shipped get their first area now (new ones get it from outlet.created).
    const areas = app.findCollectionByNameOrId('areas');
    const prefs = app.findCollectionByNameOrId('floor_prefs');
    for (const o of app.findRecordsByFilter('outlets', '1=1', 'sort,created', 0, 0)) {
      const a = new Record(areas);
      a.set('outlet', o.id);
      a.set('name', 'Main');
      a.set('sort', 1);
      a.set('width', 1600);
      a.set('height', 1000);
      a.set('active', true);
      a.set('version', 0);
      app.save(a);
      const p = new Record(prefs);
      p.set('outlet', o.id);
      p.set('dirty_after_paid', true);
      app.save(p);
    }
  },
  (app) => {
    for (const name of ['floor_prefs', 'sections', 'floor_items', 'areas']) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch {
        /* already gone */
      }
    }
  },
);
