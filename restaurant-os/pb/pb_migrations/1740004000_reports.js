/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS reports (home-reports): a narrow cache of the figures of
 * closed trading days, read instead of the wide sales snapshots.
 *
 *   report_facts  one row per sale, sold line, payment and tax line of a
 *                 closed trading day (kind sale, line, pay, tax), with the
 *                 local hour, the weekday, the order type, the server and
 *                 the tenders already worked out, and plain number columns
 *   report_days   which (outlet, trading day) is in the cache, and with which
 *                 version of the derivation (another version is built again)
 *
 * A closed trading day never changes (sales are write-once and a reopen is
 * refused once its day is closed; refunds count on their own day and are
 * read from the refunds table), so its facts are worked out once, on the
 * first read that needs them (lib_reports.js). Open days are read from the
 * sales themselves with the same derivation. Closed to the raw API.
 */
migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const stamps = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const txt = (name, max) => ({ name: name, type: 'text', max: max || 200 });
    const int = (name) => ({ name: name, type: 'number', onlyInt: true });
    const num = (name) => ({ name: name, type: 'number' });
    const make = (name, fields, indexes) => {
      app.save(new Collection(Object.assign({ type: 'base', name: name, fields: fields.concat(stamps), indexes: indexes }, closed)));
    };
    make(
      'report_facts',
      [
        txt('outlet', 30),
        txt('day', 10),
        txt('kind', 8),
        txt('sale', 30),
        txt('closed_at', 30),
        int('hour'),
        int('weekday'),
        txt('mode', 20),
        txt('staff', 30),
        txt('tenders', 400),
        txt('key', 60),
        txt('name', 200),
        txt('grp', 200),
        int('qty'),
        int('covers'),
        int('net'),
        int('total'),
        int('tax'),
        int('discounts'),
        int('comps'),
        int('service'),
        int('tips'),
        num('rate'),
        int('inclusive'),
      ],
      ['CREATE INDEX idx_report_facts_day ON report_facts (outlet, kind, day)'],
    );
    make('report_days', [txt('outlet', 30), txt('day', 10), int('version'), int('facts'), txt('built', 30)], ['CREATE UNIQUE INDEX idx_report_days ON report_days (outlet, day)']);
  },
  (app) => {
    for (const n of ['report_days', 'report_facts']) {
      try {
        app.delete(app.findCollectionByNameOrId(n));
      } catch {
        /* already gone */
      }
    }
  },
);
