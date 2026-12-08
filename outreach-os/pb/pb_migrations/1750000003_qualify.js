/// <reference path="../pb_data/types.d.ts" />
/**
 * Qualification (QUALIFY.md): the screen every person passes before any
 * research or writing. Stages qualifying, qualified and the closed stage
 * not_a_fit; the milestone qualified_at; people.qualify (the screen's
 * record: verdict, score, band, the four checks); outreaches.targeting
 * (threshold, competitors, exclusions, large companies), written for every
 * existing outreach; the feed verbs of the screen. People already in the
 * pipeline keep their stage and their emails, with no record ("Not checked").
 */
const STAGES = ['queued', 'qualifying', 'qualified', 'researching', 'drafting', 'review', 'scheduled', 'contacted', 'following_up', 'replied', 'interested', 'meeting', 'not_interested', 'later', 'no_reply', 'bounced', 'opted_out', 'skipped', 'stopped', 'not_a_fit'];
const VERBS = ['created', 'started', 'paused', 'resumed', 'archived', 'done', 'renamed', 'added', 'imported', 'found', 'asked', 'researched', 'drafted', 'approved', 'edited', 'redraft', 'skipped', 'stopped', 'marked', 'scheduled', 'sent', 'followup_sent', 'answer_sent', 'test_sent', 'failed', 'replied', 'auto_reply', 'bounced', 'labelled', 'opted_out', 'no_reply', 'cannot', 'retried', 'removed', 'answer_drafted', 'answered', 'dnc', 'group_added', 'group_changed', 'grouped', 'planned', 'analysed', 'suggestion_applied', 'suggestion_dismissed', 'brief_changed', 'settings_changed', 'screen_asked', 'qualified', 'not_a_fit', 'kept', 'dropped', 'targeting_changed'];
/** The large AI labs and big tech domains every outreach starts with (editable per outreach). */
const LARGE = ['openai.com', 'anthropic.com', 'google.com', 'deepmind.com', 'deepmind.google', 'microsoft.com', 'github.com', 'meta.com', 'fb.com', 'apple.com', 'amazon.com', 'nvidia.com', 'x.ai', 'mistral.ai', 'cohere.com', 'ibm.com', 'oracle.com', 'salesforce.com', 'bytedance.com', 'tiktok.com', 'baidu.com', 'alibaba-inc.com', 'tencent.com', 'perplexity.ai', 'stability.ai', 'inflection.ai', 'character.ai'];

migrate(
  (app) => {
    const people = app.findCollectionByNameOrId('people');
    people.fields.getByName('stage').values = STAGES;
    people.fields.add(new JSONField({ name: 'qualify', maxSize: 20000 }));
    people.fields.add(new DateField({ name: 'qualified_at' }));
    app.save(people);

    const outreaches = app.findCollectionByNameOrId('outreaches');
    outreaches.fields.add(new JSONField({ name: 'targeting', maxSize: 50000 }));
    app.save(outreaches);
    const targeting = JSON.stringify({ threshold: 60, competitors: [], exclude: { competitors: true, big_tech: true, public_figures: true, investors: true, press: true }, large_companies: LARGE });
    app.db().newQuery('UPDATE outreaches SET targeting = {:t}').bind({ t: targeting }).execute();

    const activity = app.findCollectionByNameOrId('activity');
    activity.fields.getByName('verb').values = VERBS;
    app.save(activity);
  },
  (app) => {
    const activity = app.findCollectionByNameOrId('activity');
    activity.fields.getByName('verb').values = VERBS.filter((v) => ['screen_asked', 'qualified', 'not_a_fit', 'kept', 'dropped', 'targeting_changed'].indexOf(v) < 0);
    app.save(activity);
    const outreaches = app.findCollectionByNameOrId('outreaches');
    outreaches.fields.removeByName('targeting');
    app.save(outreaches);
    const people = app.findCollectionByNameOrId('people');
    people.fields.removeByName('qualify');
    people.fields.removeByName('qualified_at');
    people.fields.getByName('stage').values = STAGES.filter((s) => ['qualifying', 'qualified', 'not_a_fit'].indexOf(s) < 0);
    app.save(people);
  },
);
