/// <reference path="../pb_data/types.d.ts" />
/**
 * The outreach workspace (OUTREACH_PAGE.md): target groups, plans (your AI
 * agent's plan and results analysis, by version), suggestions (typed
 * actions you apply or dismiss), a person's group, an outreach's brief and
 * its settings overrides, and the feed verbs they write.
 */
const VERBS = ['created', 'started', 'paused', 'resumed', 'archived', 'done', 'renamed', 'added', 'imported', 'found', 'asked', 'researched', 'drafted', 'approved', 'edited', 'redraft', 'skipped', 'stopped', 'marked', 'scheduled', 'sent', 'followup_sent', 'answer_sent', 'test_sent', 'failed', 'replied', 'auto_reply', 'bounced', 'labelled', 'opted_out', 'no_reply', 'cannot', 'retried', 'removed', 'answer_drafted', 'answered', 'dnc', 'group_added', 'group_changed', 'grouped', 'planned', 'analysed', 'suggestion_applied', 'suggestion_dismissed', 'brief_changed', 'settings_changed'];

migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const stamps = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const outreaches = app.findCollectionByNameOrId('outreaches');

    const plans = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'plans',
        fields: [
          { name: 'outreach', type: 'relation', collectionId: outreaches.id, cascadeDelete: true, maxSelect: 1, required: true },
          { name: 'version', type: 'number', onlyInt: true, min: 0 },
          { name: 'kind', type: 'select', maxSelect: 1, required: true, values: ['plan', 'results'] },
          { name: 'sections', type: 'json', maxSize: 200000 },
          { name: 'request', type: 'text', max: 40 },
        ].concat(stamps),
        indexes: ['CREATE INDEX idx_plans_outreach ON plans (outreach, kind, version)'],
      }),
    );
    app.save(plans);

    const groups = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'groups',
        fields: [
          { name: 'outreach', type: 'relation', collectionId: outreaches.id, cascadeDelete: true, maxSelect: 1, required: true },
          { name: 'name', type: 'text', max: 120, required: true },
          { name: 'criteria', type: 'json', maxSize: 20000 },
          { name: 'angle', type: 'text', max: 2000 },
          { name: 'target', type: 'number', onlyInt: true, min: 0 },
          { name: 'status', type: 'select', maxSelect: 1, required: true, values: ['active', 'paused', 'suggested'] },
          { name: 'color', type: 'text', max: 20 },
          { name: 'order', type: 'number', onlyInt: true },
          { name: 'created_by', type: 'select', maxSelect: 1, values: ['you', 'agent'] },
          { name: 'plan', type: 'relation', collectionId: plans.id, cascadeDelete: false, maxSelect: 1 },
          { name: 'agent', type: 'json', maxSize: 20000 },
        ].concat(stamps),
        indexes: ['CREATE INDEX idx_groups_outreach ON groups (outreach, status)'],
      }),
    );
    app.save(groups);

    const suggestions = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'suggestions',
        fields: [
          { name: 'outreach', type: 'relation', collectionId: outreaches.id, cascadeDelete: true, maxSelect: 1, required: true },
          { name: 'plan', type: 'relation', collectionId: plans.id, cascadeDelete: true, maxSelect: 1 },
          { name: 'reason', type: 'text', max: 500, required: true },
          { name: 'figures', type: 'json', maxSize: 5000 },
          { name: 'action', type: 'json', maxSize: 20000 },
          { name: 'status', type: 'select', maxSelect: 1, required: true, values: ['open', 'applied', 'dismissed'] },
          { name: 'decided_by', type: 'select', maxSelect: 1, values: ['you', 'agent'] },
          { name: 'decided_at', type: 'date' },
          { name: 'result', type: 'text', max: 500 },
        ].concat(stamps),
        indexes: ['CREATE INDEX idx_suggestions_outreach ON suggestions (outreach, status)'],
      }),
    );
    app.save(suggestions);

    const people = app.findCollectionByNameOrId('people');
    people.fields.add(new RelationField({ name: 'group', collectionId: groups.id, cascadeDelete: false, maxSelect: 1 }));
    people.addIndex('idx_people_group', false, 'outreach, "group"', '');
    app.save(people);

    outreaches.fields.add(new JSONField({ name: 'brief', maxSize: 50000 }));
    outreaches.fields.add(new JSONField({ name: 'settings', maxSize: 5000 }));
    app.save(outreaches);

    const activity = app.findCollectionByNameOrId('activity');
    activity.fields.getByName('verb').values = VERBS;
    activity.fields.add(new RelationField({ name: 'group', collectionId: groups.id, cascadeDelete: false, maxSelect: 1 }));
    app.save(activity);
  },
  (app) => {
    const activity = app.findCollectionByNameOrId('activity');
    activity.fields.removeByName('group');
    app.save(activity);
    const outreaches = app.findCollectionByNameOrId('outreaches');
    outreaches.fields.removeByName('brief');
    outreaches.fields.removeByName('settings');
    app.save(outreaches);
    const people = app.findCollectionByNameOrId('people');
    people.removeIndex('idx_people_group');
    people.fields.removeByName('group');
    app.save(people);
    for (const name of ['suggestions', 'groups', 'plans']) app.delete(app.findCollectionByNameOrId(name));
  },
);
