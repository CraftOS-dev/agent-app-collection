/// <reference path="../pb_data/types.d.ts" />
/**
 * A referral closes the person who pointed elsewhere (CLI audit item 12):
 * the closed stage `referred`. People a referral moved to Interested before
 * this (their latest reply labelled referral, still interested, never a
 * meeting) become referred and lose the interested milestone, so the
 * figures stop counting them as interested. Attachments keep who added
 * them (`added_by`: your AI agent removes only its own); the existing ones
 * were added by the user. A change keeps the suggestion it applied
 * (`changes.suggestion`: undoing it puts that suggestion back to open).
 */
const STAGES = ['queued', 'qualifying', 'qualified', 'researching', 'drafting', 'review', 'scheduled', 'contacted', 'following_up', 'replied', 'interested', 'meeting', 'not_interested', 'later', 'no_reply', 'bounced', 'opted_out', 'skipped', 'stopped', 'not_a_fit', 'referred'];

migrate(
  (app) => {
    const people = app.findCollectionByNameOrId('people');
    people.fields.getByName('stage').values = STAGES;
    app.save(people);
    app
      .db()
      .newQuery(
        "UPDATE people SET stage = 'referred', closed_from = 'interested', closed_reason = 'Referred someone else', won_at = '' " +
          "WHERE stage = 'interested' AND (SELECT r.label FROM replies r WHERE r.person = people.id AND r.kind = 'human' ORDER BY r.received_at DESC LIMIT 1) = 'referral'",
      )
      .execute();

    const attachments = app.findCollectionByNameOrId('attachments');
    attachments.fields.add(new SelectField({ name: 'added_by', maxSelect: 1, values: ['agent', 'you'] }));
    app.save(attachments);
    app.db().newQuery("UPDATE attachments SET added_by = 'you'").execute();

    const changes = app.findCollectionByNameOrId('changes');
    changes.fields.add(new TextField({ name: 'suggestion', max: 30 }));
    app.save(changes);
  },
  (app) => {
    app.db().newQuery("UPDATE people SET stage = 'interested', closed_from = '', closed_reason = '' WHERE stage = 'referred'").execute();
    const people = app.findCollectionByNameOrId('people');
    people.fields.getByName('stage').values = STAGES.filter((s) => s !== 'referred');
    app.save(people);
    const attachments = app.findCollectionByNameOrId('attachments');
    attachments.fields.removeByName('added_by');
    app.save(attachments);
    const changes = app.findCollectionByNameOrId('changes');
    changes.fields.removeByName('suggestion');
    app.save(changes);
  },
);
