/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS food safety schema (phase3-contract.md section 2):
 * checklists and their daily runs, temperature points and their logs,
 * shelf lives and labels, the HACCP plan, the certificate register, the
 * allergen sign-off, and one safety row per outlet.
 *
 * Every collection is closed to the raw API (all rules null): people,
 * devices and your AI agent reach the data through the safety operations
 * (pb_hooks/cat_safety_*.js). Records are append-only where the law wants
 * a trail: a signed or missed run and every temperature log take
 * annotations only; nothing here is deleted by an operation (archive).
 *
 * Days 'YYYY-MM-DD' (trading days for runs and logs), times 'HH:MM',
 * timestamps UTC. Temperatures are numbers in the point's unit (c or f).
 *
 * Contract additions: safety_outlets (id = the outlet id; settings and the
 * HACCP draft ask, so safety_plan_draft { outlet_id } names it), checklists
 * status (draft, active, archived) in place of `active`, items with ids and
 * a temperature point link, sort, made_by, active_from; checklist_runs
 * name, kind, due, due_at, items (the template as it was), late,
 * annotations, photos, started_at, staff_id, by_kind; temp_points bounds
 * (which limits apply), active, sort, note; temp_logs action_code, day,
 * staff_id, by_kind, run, recheck; labels name, hours, basis, storage,
 * allergens, copies, batch; shelf_lives basis, note, agent_made; haccp_plans
 * version, made_kind, activated_at, retired_at, note, basis; certificates
 * name, issuer, active, notice_30, notice_expired, agent_made, by_name;
 * allergen_checks (a manager's sign-off of an item's allergens, with
 * may-contain).
 */
migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const DAY = '^(\\d{4}-\\d{2}-\\d{2})?$';
    const TIME = '^(\\d{2}:\\d{2})?$';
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
    const hhmm = (name) => ({ name: name, type: 'text', max: 5, pattern: TIME });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const date = (name) => ({ name: name, type: 'date' });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const file = (name, maxSize, mimeTypes, maxSelect) => ({ name: name, type: 'file', maxSelect: maxSelect || 1, maxSize: maxSize, mimeTypes: mimeTypes, protected: true });
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields, indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };
    const IMAGES = ['image/jpeg', 'image/png', 'image/webp'];

    make('safety_outlets', [rel('outlet', 'outlets', { required: true, cascadeDelete: true }), sel('unit', ['c', 'f']), json('settings', 4000), json('agent_asks', 8000)].concat(stamps), ['CREATE UNIQUE INDEX idx_safety_outlets_outlet ON safety_outlets (outlet)']);

    make(
      'checklists',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        req('name', 120),
        sel('kind', ['opening', 'closing', 'cleaning', 'custom'], true),
        json('schedule', 2000),
        json('items', 40000),
        sel('status', ['draft', 'active', 'archived'], true),
        day('active_from'),
        bool('agent_made'),
        txt('made_by', 160),
        int('sort'),
        txt('note', 1000),
      ].concat(stamps),
      ['CREATE INDEX idx_checklists_outlet ON checklists (outlet, status, sort)'],
    );

    make(
      'checklist_runs',
      [
        rel('checklist', 'checklists', { required: true, cascadeDelete: true }),
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        day('day'),
        txt('name', 120),
        txt('kind', 20),
        hhmm('due'),
        date('due_at'),
        json('items', 40000),
        json('answers', 200000),
        sel('status', ['open', 'done', 'missed'], true),
        bool('signed'),
        bool('late'),
        txt('staff', 160),
        txt('staff_id', 30),
        txt('by_kind', 20),
        date('done_at'),
        txt('started_by', 160),
        date('started_at'),
        json('annotations', 40000),
        file('photos', 8388608, IMAGES, 99),
      ].concat(stamps),
      ['CREATE UNIQUE INDEX idx_checklist_runs_day ON checklist_runs (checklist, day)', 'CREATE INDEX idx_checklist_runs_outlet ON checklist_runs (outlet, day, status)'],
    );

    make(
      'temp_points',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        req('name', 80),
        sel('kind', ['fridge', 'freezer', 'hot_hold', 'cooling', 'delivery', 'other'], true),
        num('min'),
        num('max'),
        sel('bounds', ['max', 'min', 'both'], true),
        sel('unit', ['c', 'f'], true),
        int('every_min', { min: 0, max: 10080 }),
        bool('active'),
        int('sort'),
        txt('note', 500),
      ].concat(stamps),
      ['CREATE INDEX idx_temp_points_outlet ON temp_points (outlet, active, sort)'],
    );

    make(
      'temp_logs',
      [
        rel('point', 'temp_points', { required: true, cascadeDelete: true }),
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        num('value'),
        sel('unit', ['c', 'f'], true),
        bool('ok'),
        txt('action', 500),
        txt('action_code', 30),
        txt('staff', 160),
        txt('staff_id', 30),
        txt('by_kind', 20),
        date('at'),
        day('day'),
        txt('run', 30),
        txt('recheck', 30),
        json('annotations', 20000),
      ].concat(stamps),
      ['CREATE INDEX idx_temp_logs_point ON temp_logs (point, at)', 'CREATE INDEX idx_temp_logs_outlet ON temp_logs (outlet, day)'],
    );

    make(
      'shelf_lives',
      [
        rel('stock_item', 'stock_items', { cascadeDelete: true }),
        rel('recipe', 'recipes', { cascadeDelete: true }),
        num('hours', { min: 0 }),
        sel('basis', ['hours', 'days'], true),
        txt('storage', 60),
        txt('note', 300),
        bool('agent_made'),
      ].concat(stamps),
      ['CREATE UNIQUE INDEX idx_shelf_lives_target ON shelf_lives (stock_item, recipe, storage)'],
    );

    make(
      'labels',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        rel('stock_item', 'stock_items'),
        rel('recipe', 'recipes'),
        req('name', 160),
        date('made_at'),
        date('use_by'),
        num('hours'),
        txt('basis', 10),
        txt('storage', 60),
        txt('qty', 40),
        txt('staff', 160),
        txt('staff_id', 30),
        bool('printed'),
        int('copies', { min: 1, max: 50 }),
        json('allergens', 2000),
        txt('batch', 30),
      ].concat(stamps),
      ['CREATE INDEX idx_labels_outlet ON labels (outlet, made_at)', 'CREATE INDEX idx_labels_batch ON labels (batch)'],
    );

    make(
      'haccp_plans',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        sel('status', ['draft', 'active', 'retired'], true),
        int('version'),
        json('points', 200000),
        json('basis', 20000),
        txt('made_by', 160),
        sel('made_kind', ['agent', 'person', 'standard']),
        txt('activated_by', 160),
        date('activated_at'),
        date('retired_at'),
        txt('note', 2000),
      ].concat(stamps),
      ['CREATE INDEX idx_haccp_plans_outlet ON haccp_plans (outlet, status)'],
    );

    make(
      'certificates',
      [
        rel('outlet', 'outlets', { cascadeDelete: true }),
        rel('staff', 'staff'),
        req('kind', 40),
        txt('name', 120),
        txt('number', 80),
        txt('issuer', 120),
        day('issued'),
        day('expires'),
        file('file', 10485760, ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
        txt('note', 500),
        bool('active'),
        day('notice_30'),
        day('notice_expired'),
        bool('agent_made'),
        txt('by_name', 160),
      ].concat(stamps),
      ['CREATE INDEX idx_certificates_outlet ON certificates (outlet, active, expires)', 'CREATE INDEX idx_certificates_staff ON certificates (staff)'],
    );

    make(
      'allergen_checks',
      [rel('outlet', 'outlets', { required: true, cascadeDelete: true }), rel('item', 'menu_items', { required: true, cascadeDelete: true }), json('codes', 2000), json('may_contain', 2000), txt('checked_by', 160), date('checked_at'), txt('note', 300)].concat(stamps),
      ['CREATE UNIQUE INDEX idx_allergen_checks_item ON allergen_checks (outlet, item)'],
    );
  },
  (app) => {
    for (const n of ['allergen_checks', 'certificates', 'haccp_plans', 'labels', 'shelf_lives', 'temp_logs', 'temp_points', 'checklist_runs', 'checklists', 'safety_outlets']) {
      try {
        app.delete(app.findCollectionByNameOrId(n));
      } catch {
        /* already gone */
      }
    }
  },
);
