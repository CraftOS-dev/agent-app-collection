/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS rule packs (phase6-contract.md section 1): dated, sourced,
 * tested bundles of tax, fee, labour, consent, food, payment, document and
 * fiscal rules per jurisdiction, the packs applied to each outlet, and each
 * outlet's own rule choices.
 *
 *   rule_packs     one row per pack version (built-in versions come from
 *                  pb_hooks/packs/<code>.js; drafts from a person or your AI
 *                  agent). Status draft, active or retired; a version is
 *                  active only when every value has a source, nothing is
 *                  unknown and every vector passes.
 *   outlet_packs   one row per apply: what it wrote (tax rows added or
 *                  ended, outlet fields, labour settings) so undo can take
 *                  exactly that back.
 *   outlet_rules   one row per outlet: the city pack its owner chose (a city
 *                  is never matched from free text) and the confirmations a
 *                  pack asks for (a mandatory fee shown on the menu).
 *
 * Every collection is closed to the raw API (all rules null): people, devices
 * and your AI agent reach them through the packs operations
 * (pb_hooks/cat_packs_*.js).
 *
 * Contract additions: rule_packs name, country, parent, unknowns, gaps,
 * vector_results, made_by, activated_by, activated_at; outlet_packs code,
 * from, status, undone_at, undone_by, note; the outlet_rules collection.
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
    const bool = (name) => ({ name: name, type: 'bool' });
    const sel = (name, values, required) => ({ name: name, type: 'select', maxSelect: 1, values: values, required: required === true });
    const day = (name) => ({ name: name, type: 'text', max: 10, pattern: DAY });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const date = (name) => ({ name: name, type: 'date' });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields, indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };

    make(
      'rule_packs',
      [
        txt('code', 40, { required: true, pattern: '^[a-z]{2}(-[a-z0-9]{2,8}){0,2}$' }),
        txt('name', 120),
        txt('country', 2),
        txt('region', 20),
        sel('level', ['country', 'state', 'city'], true),
        txt('parent', 40),
        txt('version', 40, { required: true }),
        sel('status', ['active', 'draft', 'retired'], true),
        day('effective_from'),
        day('effective_to'),
        json('domains', 2000),
        json('data', 200000),
        json('sources', 40000),
        json('vectors', 200000),
        bool('vectors_passed'),
        json('vector_results', 40000),
        json('unknowns', 20000),
        json('gaps', 10000),
        txt('notes', 4000),
        bool('built_in'),
        sel('made_by', ['builtin', 'person', 'agent']),
        txt('made_by_name', 120),
        txt('activated_by', 120),
        date('activated_at'),
        json('agent_asks', 8000),
      ].concat(stamps),
      ['CREATE UNIQUE INDEX idx_rule_packs_code_version ON rule_packs (code, version)', 'CREATE INDEX idx_rule_packs_country ON rule_packs (country, level, status)'],
    );

    make(
      'outlet_packs',
      [
        rel('outlet', 'outlets', { required: true, cascadeDelete: true }),
        rel('pack', 'rule_packs', { required: true }),
        txt('code', 40),
        date('applied_at'),
        txt('applied_by', 120),
        txt('applied_version', 40),
        day('from'),
        sel('status', ['applied', 'undone'], true),
        json('changes', 100000),
        date('undone_at'),
        txt('undone_by', 120),
        txt('note', 1000),
      ].concat(stamps),
      ['CREATE INDEX idx_outlet_packs_outlet ON outlet_packs (outlet, status)'],
    );

    make(
      'outlet_rules',
      [rel('outlet', 'outlets', { required: true, cascadeDelete: true }), txt('city', 40), json('confirmations', 4000), txt('updated_by', 120)].concat(stamps),
      ['CREATE UNIQUE INDEX idx_outlet_rules_outlet ON outlet_rules (outlet)'],
    );
  },
  (app) => {
    for (const n of ['outlet_rules', 'outlet_packs', 'rule_packs']) {
      try {
        app.delete(app.findCollectionByNameOrId(n));
      } catch {
        /* already gone */
      }
    }
  },
);
