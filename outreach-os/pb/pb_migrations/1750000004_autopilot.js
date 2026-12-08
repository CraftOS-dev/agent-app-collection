/// <reference path="../pb_data/types.d.ts" />
/**
 * Autopilot (AUTOPILOT.md): a running outreach works on its own until a
 * stop condition. outreaches.autopilot (lead_target, state, since,
 * last_review_at, last_review_sends, empty_finds, note), written for every
 * existing outreach; settings.review_every_sends (20); the change log
 * (`changes`: what your AI agent changed, with undo); attachments (files
 * sent with an outreach's emails); the feed verbs of all three.
 */
const VERBS = ['created', 'started', 'paused', 'resumed', 'archived', 'done', 'renamed', 'added', 'imported', 'found', 'asked', 'researched', 'drafted', 'approved', 'edited', 'redraft', 'skipped', 'stopped', 'marked', 'scheduled', 'sent', 'followup_sent', 'answer_sent', 'test_sent', 'failed', 'replied', 'auto_reply', 'bounced', 'labelled', 'opted_out', 'no_reply', 'cannot', 'retried', 'removed', 'answer_drafted', 'answered', 'dnc', 'group_added', 'group_changed', 'grouped', 'planned', 'analysed', 'suggestion_applied', 'suggestion_dismissed', 'brief_changed', 'settings_changed', 'screen_asked', 'qualified', 'not_a_fit', 'kept', 'dropped', 'targeting_changed', 'changed', 'change_undone', 'exhausted', 'keep_looking', 'attached', 'detached'];
const NEW_VERBS = ['changed', 'change_undone', 'exhausted', 'keep_looking', 'attached', 'detached'];
const MIME = ['application/pdf', 'image/png', 'image/jpeg', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/csv', 'text/plain'];

migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const stamps = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const outreaches = app.findCollectionByNameOrId('outreaches');
    outreaches.fields.add(new JSONField({ name: 'autopilot', maxSize: 20000 }));
    app.save(outreaches);
    app.db().newQuery('UPDATE outreaches SET autopilot = {:a}').bind({ a: JSON.stringify({ lead_target: 50, state: '', since: '', last_review_at: '', last_review_sends: 0, empty_finds: 0, note: '' }) }).execute();

    const settings = app.findCollectionByNameOrId('settings');
    settings.fields.add(new NumberField({ name: 'review_every_sends', onlyInt: true, min: 0 }));
    app.save(settings);
    app.db().newQuery('UPDATE settings SET review_every_sends = 20').execute();

    const changes = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'changes',
        fields: [
          { name: 'outreach', type: 'relation', collectionId: outreaches.id, cascadeDelete: true, maxSelect: 1, required: true },
          { name: 'at', type: 'date' },
          { name: 'by', type: 'select', maxSelect: 1, required: true, values: ['agent', 'you'] },
          { name: 'area', type: 'select', maxSelect: 1, required: true, values: ['groups', 'exclusions', 'brief', 'settings'] },
          { name: 'kind', type: 'text', max: 40 },
          { name: 'ref', type: 'text', max: 40 },
          { name: 'summary', type: 'text', max: 500, required: true },
          { name: 'before', type: 'json', maxSize: 50000 },
          { name: 'after', type: 'json', maxSize: 50000 },
          { name: 'source', type: 'text', max: 40 },
          { name: 'undone_at', type: 'date' },
        ].concat(stamps),
        indexes: ['CREATE INDEX idx_changes_outreach ON changes (outreach, at)'],
      }),
    );
    app.save(changes);

    const attachments = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'attachments',
        fields: [
          { name: 'outreach', type: 'relation', collectionId: outreaches.id, cascadeDelete: true, maxSelect: 1, required: true },
          { name: 'file', type: 'file', maxSelect: 1, maxSize: 10485760, mimeTypes: MIME, required: true },
          { name: 'name', type: 'text', max: 200, required: true },
          { name: 'size', type: 'number', onlyInt: true, min: 0 },
          { name: 'type', type: 'text', max: 120 },
          { name: 'attach_to', type: 'select', maxSelect: 1, required: true, values: ['first', 'all', 'answers'] },
        ].concat(stamps),
        indexes: ['CREATE INDEX idx_attachments_outreach ON attachments (outreach)'],
      }),
    );
    app.save(attachments);

    const activity = app.findCollectionByNameOrId('activity');
    activity.fields.getByName('verb').values = VERBS;
    app.save(activity);
  },
  (app) => {
    const activity = app.findCollectionByNameOrId('activity');
    activity.fields.getByName('verb').values = VERBS.filter((v) => NEW_VERBS.indexOf(v) < 0);
    app.save(activity);
    for (const name of ['attachments', 'changes']) app.delete(app.findCollectionByNameOrId(name));
    const settings = app.findCollectionByNameOrId('settings');
    settings.fields.removeByName('review_every_sends');
    app.save(settings);
    const outreaches = app.findCollectionByNameOrId('outreaches');
    outreaches.fields.removeByName('autopilot');
    app.save(outreaches);
  },
);
