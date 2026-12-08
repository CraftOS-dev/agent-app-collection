/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS fiscal layer (phase6-contract section 2): the fiscal
 * provider of each outlet, the signing device's transactions, e-invoices
 * and the month close.
 *
 *   fiscal_outlets  one row per outlet: the provider (none, fiskaly for a
 *                   German cloud TSE, myinvois for Malaysian e-invoices),
 *                   its state, the non-secret setup (TSS and client ids and
 *                   serials, the taxpayer's details) and the sealed
 *                   credentials (`secrets`, hidden: never in an answer), or
 *                   the record that a certified till is used alongside
 *                   (external: this app then keeps non-fiscal records).
 *   fiscal_tx       one row per transaction on the signing device: a
 *                   receipt (started when the check opens, finished at
 *                   payment), an order (each send of a table check), a
 *                   refund, or a test. What was sent and what the device
 *                   answered (number, times, counter, signature, QR).
 *   einvoices       e-invoices and notes: a buyer's own e-invoice (asked
 *                   from the receipt QR), a single sale over the provider's
 *                   limit, the monthly consolidated e-invoice, and refund
 *                   notes; status, submission and validation ids, errors.
 *   fiscal_periods  one row per outlet and month: what the month close
 *                   needs (facts the app works out, the checklist your AI
 *                   agent writes) and its asks.
 *
 * sales and refunds gain `fiscal` (json): the signature data printed on the
 * receipt, a TSE failure, or the non-fiscal mark. It is not part of the
 * sale's hash (the device's signature is its own proof).
 *
 * Every collection is closed to the raw API (all rules null); people,
 * devices and your AI agent reach them through the fiscal operations.
 */
migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const DAY = '^(\\d{4}-\\d{2}-\\d{2})?$';
    const MONTH = '^(\\d{4}-\\d{2})?$';
    const stamps = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const id = (name) => app.findCollectionByNameOrId(name).id;
    const txt = (name, max, extra) => Object.assign({ name: name, type: 'text', max: max || 200 }, extra || {});
    const bool = (name) => ({ name: name, type: 'bool' });
    const int = (name) => ({ name: name, type: 'number', onlyInt: true });
    const sel = (name, values, required) => ({ name: name, type: 'select', maxSelect: 1, values: values, required: required === true });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const date = (name) => ({ name: name, type: 'date' });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields, indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };

    make(
      'fiscal_outlets',
      [
        rel('outlet', 'outlets', { required: true }),
        sel('provider', ['none', 'fiskaly', 'myinvois'], true),
        sel('status', ['off', 'connected', 'failed'], true),
        sel('env', ['test', 'live', 'sandbox', 'production']),
        json('config', 20000),
        { name: 'secrets', type: 'text', max: 8000, hidden: true },
        bool('external'),
        txt('external_note', 300),
        txt('external_by', 120),
        date('external_at'),
        txt('connected_by', 120),
        date('connected_at'),
        date('last_ok_at'),
        txt('last_error', 600),
        date('last_error_at'),
        txt('last_step', 60),
        date('outage_since'),
        json('outages', 20000),
        json('last_signature', 4000),
      ].concat(stamps),
      ['CREATE UNIQUE INDEX idx_fiscal_outlets_outlet ON fiscal_outlets (outlet)'],
    );

    make(
      'fiscal_tx',
      [
        rel('outlet', 'outlets', { required: true }),
        sel('kind', ['receipt', 'order', 'refund', 'test'], true),
        txt('check', 30),
        txt('sale', 30),
        txt('refund', 30),
        txt('provider', 20),
        txt('tx_id', 40),
        int('revision'),
        sel('state', ['start_due', 'active', 'order_due', 'finish_due', 'finished', 'cancel_due', 'cancelled', 'failed'], true),
        txt('receipt_type', 30),
        bool('training'),
        json('lines', 40000),
        json('schema', 40000),
        json('result', 20000),
        date('started_at'),
        date('finished_at'),
        txt('error', 600),
        txt('error_code', 60),
        int('tries'),
        date('next_try_at'),
        bool('late'),
      ].concat(stamps),
      [
        'CREATE INDEX idx_fiscal_tx_check ON fiscal_tx (`check`, kind)',
        'CREATE INDEX idx_fiscal_tx_sale ON fiscal_tx (sale)',
        'CREATE INDEX idx_fiscal_tx_state ON fiscal_tx (outlet, state)',
      ],
    );

    const einv = make(
      'einvoices',
      [
        rel('outlet', 'outlets', { required: true }),
        sel('kind', ['invoice', 'consolidated', 'refund_note'], true),
        sel('reason', ['requested', 'over_limit', 'month', 'refund'], true),
        sel('status', ['draft', 'submitted', 'valid', 'invalid', 'cancelled', 'failed'], true),
        int('number'),
        txt('code', 40),
        txt('month', 7, { pattern: MONTH }),
        txt('sale', 30),
        txt('refund', 30),
        json('sales', 400000),
        json('buyer', 4000),
        json('totals', 8000),
        json('lines', 200000),
        json('document', 400000),
        txt('document_hash', 80),
        txt('env', 20),
        txt('submission_uid', 60),
        txt('uuid', 60),
        txt('long_id', 120),
        date('submitted_at'),
        txt('submitted_by', 120),
        date('validated_at'),
        json('errors', 20000),
        txt('cancel_reason', 300),
        date('cancelled_at'),
        txt('cancelled_by', 120),
        txt('due', 10, { pattern: DAY }),
        bool('cancel_suggested'),
        date('reminded_at'),
        date('polled_at'),
        txt('note', 600),
      ].concat(stamps),
      [
        'CREATE INDEX idx_einvoices_outlet ON einvoices (outlet, month, kind)',
        'CREATE INDEX idx_einvoices_sale ON einvoices (sale)',
        'CREATE INDEX idx_einvoices_status ON einvoices (status)',
      ],
    );
    einv.fields.add(new RelationField({ name: 'original', maxSelect: 1, collectionId: einv.id, cascadeDelete: false }));
    app.save(einv);

    make(
      'fiscal_periods',
      [
        rel('outlet', 'outlets', { required: true }),
        txt('month', 7, { required: true, pattern: MONTH }),
        sel('status', ['open', 'reviewed'], true),
        json('facts', 40000),
        json('checklist', 40000),
        txt('summary', 2000),
        date('reviewed_at'),
        txt('reviewed_by', 120),
        json('agent_asks', 8000),
      ].concat(stamps),
      ['CREATE UNIQUE INDEX idx_fiscal_periods_month ON fiscal_periods (outlet, month)'],
    );

    for (const name of ['sales', 'refunds']) {
      const c = app.findCollectionByNameOrId(name);
      c.fields.add(new JSONField({ name: 'fiscal', maxSize: 20000 }));
      app.save(c);
    }
  },
  (app) => {
    for (const name of ['sales', 'refunds']) {
      const c = app.findCollectionByNameOrId(name);
      c.fields.removeByName('fiscal');
      app.save(c);
    }
    for (const name of ['fiscal_periods', 'einvoices', 'fiscal_tx', 'fiscal_outlets']) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch {
        /* already gone */
      }
    }
  },
);
