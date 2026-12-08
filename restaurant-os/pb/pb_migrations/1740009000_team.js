/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS team (phase 4, phase4-contract): availability, work terms,
 * time off, schedule weeks and shifts, swaps and open shifts, time clock
 * punches, timesheets, tip pools and runs, labour settings per outlet and
 * the notices staff see on the time clock after their PIN.
 *
 * Also (authorised by the contract): the register's `exceptions.kind`
 * gains `missed_clock_out` and `overtime_risk`. Every seeded role may use a
 * time clock (`kiosk` joins each role's device kinds), so every person can
 * clock in with their PIN.
 *
 * Every collection is closed to the raw API (all rules null). Money: minor
 * units. Days 'YYYY-MM-DD', times 'HH:MM', timestamps PocketBase dates (UTC).
 */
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
    const int = (name, extra) => Object.assign({ name: name, type: 'number', onlyInt: true }, extra || {});
    const minor = (name) => ({ name: name, type: 'number', onlyInt: true });
    const bool = (name) => ({ name: name, type: 'bool' });
    const date = (name) => ({ name: name, type: 'date' });
    const sel = (name, values, required) => ({ name: name, type: 'select', maxSelect: 1, values: values, required: required === true });
    const day = (name) => ({ name: name, type: 'text', max: 10, pattern: DAY });
    const hhmm = (name) => ({ name: name, type: 'text', max: 5, pattern: HHMM });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields.concat(stamps), indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };

    make('availability', [rel('staff', 'staff', { required: true, cascadeDelete: true }), json('weekly', 8000), txt('notes', 500), txt('by_name', 120)], ['CREATE UNIQUE INDEX idx_availability_staff ON availability (staff)']);

    make(
      'work_terms',
      [rel('staff', 'staff', { required: true, cascadeDelete: true }), day('birth_day'), sel('employment', ['full_time', 'part_time', 'casual']), int('contract_week_min', { min: 0 }), bool('ot_exempt'), txt('note', 500)],
      ['CREATE UNIQUE INDEX idx_work_terms_staff ON work_terms (staff)'],
    );

    make(
      'time_off',
      [
        rel('staff', 'staff', { required: true, cascadeDelete: true }),
        day('from'),
        day('to'),
        sel('part', ['full', 'am', 'pm'], true),
        txt('kind', 40),
        sel('status', ['requested', 'approved', 'declined', 'cancelled'], true),
        txt('decided_by', 120),
        date('decided_at'),
        txt('note', 500),
        txt('by_name', 120),
      ],
      ['CREATE INDEX idx_time_off_staff ON time_off (staff, `from`)', 'CREATE INDEX idx_time_off_status ON time_off (status, `from`)'],
    );

    make(
      'schedule_weeks',
      [
        rel('outlet', 'outlets', { required: true }),
        day('week'),
        sel('status', ['draft', 'published'], true),
        date('published_at'),
        int('published_version', { min: 0 }),
        txt('published_by', 120),
        json('labour_target', 2000),
        json('forecast', 40000),
        txt('notes', 2000),
        json('agent_asks', 8000),
      ],
      ['CREATE UNIQUE INDEX idx_schedule_weeks_outlet ON schedule_weeks (outlet, week)'],
    );

    make(
      'shifts',
      [
        rel('week', 'schedule_weeks', { required: true, cascadeDelete: true }),
        rel('outlet', 'outlets', { required: true }),
        rel('staff', 'staff'),
        rel('role', 'roles'),
        txt('station', 60),
        day('day'),
        hhmm('start'),
        hhmm('end'),
        int('break_min', { min: 0 }),
        txt('note', 300),
        sel('status', ['draft', 'published', 'cancelled'], true),
        bool('changed_after_publish'),
        txt('made_by', 20),
        txt('by_name', 120),
        json('published', 2000),
      ],
      ['CREATE INDEX idx_shifts_week ON shifts (week, day)', 'CREATE INDEX idx_shifts_outlet_day ON shifts (outlet, day)', 'CREATE INDEX idx_shifts_staff_day ON shifts (staff, day)'],
    );

    make(
      'shift_swaps',
      [
        rel('shift', 'shifts', { required: true, cascadeDelete: true }),
        rel('outlet', 'outlets', { required: true }),
        rel('from_staff', 'staff'),
        rel('to_staff', 'staff'),
        rel('other_shift', 'shifts', { cascadeDelete: true }),
        sel('kind', ['swap', 'give_away', 'pick_up'], true),
        sel('status', ['asked', 'accepted', 'approved', 'declined', 'cancelled'], true),
        txt('decided_by', 120),
        date('decided_at'),
        txt('note', 300),
      ],
      ['CREATE INDEX idx_shift_swaps_outlet ON shift_swaps (outlet, status)', 'CREATE INDEX idx_shift_swaps_shift ON shift_swaps (shift, status)'],
    );

    make(
      'punches',
      [
        rel('staff', 'staff', { required: true }),
        rel('outlet', 'outlets', { required: true }),
        rel('device', 'devices'),
        sel('kind', ['in', 'out', 'break_start', 'break_end'], true),
        date('at'),
        day('day'),
        rel('shift', 'shifts'),
        sel('source', ['kiosk', 'phone', 'manager'], true),
        json('geo', 1000),
        bool('flagged'),
        txt('flag_reason', 200),
        txt('edited_by', 120),
        txt('edit_reason', 200),
        date('original_at'),
        bool('deleted'),
        minor('tips_declared_minor'),
        txt('missed', 30),
      ],
      ['CREATE INDEX idx_punches_staff ON punches (staff, at)', 'CREATE INDEX idx_punches_outlet_day ON punches (outlet, day)'],
    );

    make(
      'timesheets',
      [
        rel('staff', 'staff', { required: true }),
        rel('outlet', 'outlets', { required: true }),
        day('from'),
        day('to'),
        json('days', 80000),
        json('totals', 8000),
        json('exceptions', 20000),
        sel('status', ['open', 'approved', 'exported'], true),
        txt('approved_by', 120),
        date('approved_at'),
        date('exported_at'),
      ],
      ['CREATE UNIQUE INDEX idx_timesheets_period ON timesheets (staff, outlet, `from`, `to`)', 'CREATE INDEX idx_timesheets_outlet ON timesheets (outlet, `from`)'],
    );

    make('tip_pools', [rel('outlet', 'outlets', { required: true }), txt('name', 80), sel('method', ['hours', 'points', 'percent'], true), json('roles', 4000), json('sources', 2000), bool('active')], ['CREATE INDEX idx_tip_pools_outlet ON tip_pools (outlet, active)']);

    make(
      'tip_runs',
      [
        rel('pool', 'tip_pools', { required: true }),
        rel('outlet', 'outlets', { required: true }),
        day('from'),
        day('to'),
        minor('total_minor'),
        txt('currency', 3),
        json('sources', 4000),
        json('shares', 60000),
        json('math', 8000),
        sel('status', ['draft', 'approved', 'exported'], true),
        txt('approved_by', 120),
        date('approved_at'),
        date('exported_at'),
        txt('made_by', 20),
        txt('by_name', 120),
      ],
      ['CREATE INDEX idx_tip_runs_outlet ON tip_runs (outlet, `from`)', 'CREATE INDEX idx_tip_runs_pool ON tip_runs (pool, status)'],
    );

    make(
      'labour_settings',
      [rel('outlet', 'outlets', { required: true }), txt('country', 2), txt('region', 20), json('rules', 8000), int('week_start', { min: 0, max: 6 }), json('targets', 2000), json('clock', 2000), json('blocking', 1000)],
      ['CREATE UNIQUE INDEX idx_labour_settings_outlet ON labour_settings (outlet)'],
    );

    make(
      'team_notices',
      [
        rel('outlet', 'outlets'),
        rel('staff', 'staff', { required: true, cascadeDelete: true }),
        sel('kind', ['schedule', 'swap', 'time_off', 'open_shift', 'tips'], true),
        txt('title', 200),
        txt('body', 1000),
        txt('ref', 80),
        txt('link', 200),
        txt('channel', 20),
        date('seen_at'),
      ],
      ['CREATE INDEX idx_team_notices_staff ON team_notices (staff, seen_at)'],
    );

    // The register's exceptions gain the two kinds the team's plain code writes.
    const ex = app.findCollectionByNameOrId('exceptions');
    const kind = ex.fields.getByName('kind');
    const have = [];
    for (const v of kind.values) have.push(v);
    for (const v of ['missed_clock_out', 'overtime_risk']) if (have.indexOf(v) < 0) have.push(v);
    kind.values = have;
    app.save(ex);

    // Every role may use a time clock.
    for (const r of app.findRecordsByFilter('roles', '1=1', '', 0, 0)) {
      let kinds = [];
      try {
        kinds = JSON.parse(r.getString('devices') || '[]') || [];
      } catch {
        kinds = [];
      }
      if (kinds.indexOf('kiosk') >= 0) continue;
      kinds.push('kiosk');
      r.set('devices', kinds);
      app.save(r);
    }
  },
  (app) => {
    for (const n of ['team_notices', 'labour_settings', 'tip_runs', 'tip_pools', 'timesheets', 'punches', 'shift_swaps', 'shifts', 'schedule_weeks', 'time_off', 'work_terms', 'availability']) {
      try {
        app.delete(app.findCollectionByNameOrId(n));
      } catch {
        /* already gone */
      }
    }
    try {
      const ex = app.findCollectionByNameOrId('exceptions');
      const kind = ex.fields.getByName('kind');
      const keep = [];
      for (const v of kind.values) if (v !== 'missed_clock_out' && v !== 'overtime_risk') keep.push(v);
      kind.values = keep;
      app.save(ex);
    } catch {
      /* the register is gone */
    }
  },
);
