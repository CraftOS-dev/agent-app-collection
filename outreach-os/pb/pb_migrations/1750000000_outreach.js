/// <reference path="../pb_data/types.d.ts" />
/**
 * Outreach OS collections (SPEC 7.2). Every rule is closed: records change
 * and are read only through the app's operations (lib_ops.js); screens hear
 * about changes on the realtime topic "oo" (lib_bus.js).
 *
 *   settings    the one settings row (SPEC 6)
 *   outreaches  a group of people and what the outreach is about
 *   people      one person in one outreach, with their stage and milestones
 *   replies     messages from someone else found in a person's thread
 *   emails      the steps (first email, follow-ups) and the answers to replies
 *   dnc         the do-not-contact list (emails and domains)
 *   activity    the feed: one line per thing that happened, built by code
 *   audit       every write: who (you, your AI agent, the app), what, which record
 */
const STAGES = ['queued', 'researching', 'drafting', 'review', 'scheduled', 'contacted', 'following_up', 'replied', 'interested', 'meeting', 'not_interested', 'later', 'no_reply', 'bounced', 'opted_out', 'skipped', 'stopped'];
const VERBS = ['created', 'started', 'paused', 'resumed', 'archived', 'done', 'renamed', 'added', 'imported', 'found', 'asked', 'researched', 'drafted', 'approved', 'edited', 'redraft', 'skipped', 'stopped', 'marked', 'scheduled', 'sent', 'followup_sent', 'answer_sent', 'test_sent', 'failed', 'replied', 'auto_reply', 'bounced', 'labelled', 'opted_out', 'no_reply', 'cannot', 'retried', 'removed', 'answer_drafted', 'answered', 'dnc'];

migrate(
  (app) => {
    const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
    const stamps = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];

    const settings = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'settings',
        fields: [
          { name: 'review_before_send', type: 'bool' },
          { name: 'followups', type: 'number', onlyInt: true, min: 0, max: 3 },
          { name: 'wait_days', type: 'number', onlyInt: true, min: 0, max: 14 },
          { name: 'daily_limit', type: 'number', onlyInt: true, min: 0, max: 200 },
          { name: 'gap_minutes', type: 'number', onlyInt: true, min: 0, max: 30 },
          { name: 'send_start', type: 'text', max: 5 },
          { name: 'send_end', type: 'text', max: 5 },
          { name: 'send_days', type: 'json', maxSize: 2000 },
          { name: 'timezone', type: 'text', max: 64 },
          { name: 'stop_company_on_reply', type: 'bool' },
          { name: 'sender_name', type: 'text', max: 120 },
          { name: 'signature', type: 'text', max: 2000 },
          { name: 'agent', type: 'json', maxSize: 20000 },
          { name: 'sweep_minutes', type: 'number', onlyInt: true, min: 0, max: 60 },
          { name: 'demo', type: 'bool' },
          { name: 'mail', type: 'json', maxSize: 20000 },
          { name: 'cron', type: 'json', maxSize: 20000 },
        ].concat(stamps),
      }),
    );
    app.save(settings);

    const outreaches = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'outreaches',
        fields: [
          { name: 'name', type: 'text', max: 200 },
          { name: 'goal', type: 'text', max: 5000 },
          { name: 'website', type: 'text', max: 500 },
          { name: 'audience', type: 'text', max: 2000 },
          { name: 'status', type: 'select', maxSelect: 1, required: true, values: ['draft', 'running', 'paused', 'done', 'archived'] },
          { name: 'started_at', type: 'date' },
          { name: 'agent', type: 'json', maxSize: 200000 },
        ].concat(stamps),
        indexes: ['CREATE INDEX idx_outreaches_status ON outreaches (status)'],
      }),
    );
    app.save(outreaches);

    const people = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'people',
        fields: [
          { name: 'outreach', type: 'relation', collectionId: outreaches.id, cascadeDelete: true, maxSelect: 1, required: true },
          { name: 'name', type: 'text', max: 200 },
          { name: 'email', type: 'text', max: 254 },
          { name: 'email_norm', type: 'text', max: 254 },
          { name: 'domain', type: 'text', max: 200 },
          { name: 'company', type: 'text', max: 200 },
          { name: 'role', type: 'text', max: 200 },
          { name: 'website', type: 'text', max: 500 },
          { name: 'linkedin', type: 'text', max: 500 },
          { name: 'notes', type: 'text', max: 2000 },
          { name: 'source', type: 'select', maxSelect: 1, values: ['added', 'imported', 'found', 'referral'] },
          { name: 'source_url', type: 'text', max: 500 },
          { name: 'stage', type: 'select', maxSelect: 1, required: true, values: STAGES },
          { name: 'stage_at', type: 'date' },
          { name: 'closed_from', type: 'text', max: 20 },
          { name: 'closed_reason', type: 'text', max: 300 },
          { name: 'asked_at', type: 'date' },
          { name: 'researched_at', type: 'date' },
          { name: 'drafted_at', type: 'date' },
          { name: 'approved_at', type: 'date' },
          { name: 'first_sent_at', type: 'date' },
          { name: 'followup_sent_at', type: 'date' },
          { name: 'replied_at', type: 'date' },
          { name: 'won_at', type: 'date' },
          { name: 'research', type: 'json', maxSize: 100000 },
          { name: 'thread_id', type: 'text', max: 100 },
          { name: 'first_message_id', type: 'text', max: 400 },
          { name: 'next_at', type: 'date' },
          { name: 'checked_at', type: 'date' },
          { name: 'agent', type: 'json', maxSize: 50000 },
        ].concat(stamps),
        indexes: [
          "CREATE UNIQUE INDEX idx_people_outreach_email ON people (outreach, email_norm) WHERE email_norm != ''",
          'CREATE INDEX idx_people_stage ON people (stage)',
          'CREATE INDEX idx_people_outreach_stage ON people (outreach, stage)',
          'CREATE INDEX idx_people_email_norm ON people (email_norm)',
          'CREATE INDEX idx_people_domain ON people (domain)',
          'CREATE INDEX idx_people_thread ON people (thread_id)',
        ],
      }),
    );
    app.save(people);

    const replies = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'replies',
        fields: [
          { name: 'person', type: 'relation', collectionId: people.id, cascadeDelete: true, maxSelect: 1, required: true },
          { name: 'outreach', type: 'relation', collectionId: outreaches.id, cascadeDelete: true, maxSelect: 1, required: true },
          { name: 'gmail_id', type: 'text', max: 100 },
          { name: 'thread_id', type: 'text', max: 100 },
          { name: 'message_id', type: 'text', max: 400 },
          { name: 'from_email', type: 'text', max: 254 },
          { name: 'from_name', type: 'text', max: 200 },
          { name: 'received_at', type: 'date' },
          { name: 'subject', type: 'text', max: 1000 },
          { name: 'snippet', type: 'text', max: 1000 },
          { name: 'body', type: 'text', max: 20000 },
          { name: 'kind', type: 'select', maxSelect: 1, required: true, values: ['human', 'auto_reply', 'bounce'] },
          { name: 'label', type: 'select', maxSelect: 1, values: ['interested', 'question', 'meeting', 'referral', 'not_now', 'not_interested', 'unsubscribe', 'other'] },
          { name: 'summary', type: 'text', max: 500 },
          { name: 'needs_you', type: 'bool' },
          { name: 'handled', type: 'bool' },
          { name: 'agent', type: 'json', maxSize: 20000 },
        ].concat(stamps),
        indexes: [
          "CREATE UNIQUE INDEX idx_replies_gmail ON replies (gmail_id) WHERE gmail_id != ''",
          'CREATE INDEX idx_replies_person ON replies (person)',
          'CREATE INDEX idx_replies_received ON replies (received_at)',
        ],
      }),
    );
    app.save(replies);

    const emails = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'emails',
        fields: [
          { name: 'person', type: 'relation', collectionId: people.id, cascadeDelete: true, maxSelect: 1, required: true },
          { name: 'outreach', type: 'relation', collectionId: outreaches.id, cascadeDelete: true, maxSelect: 1, required: true },
          { name: 'reply', type: 'relation', collectionId: replies.id, cascadeDelete: false, maxSelect: 1 },
          { name: 'kind', type: 'select', maxSelect: 1, required: true, values: ['step', 'answer'] },
          { name: 'step', type: 'number', onlyInt: true, min: 0, max: 3 },
          { name: 'subject', type: 'text', max: 400 },
          { name: 'body', type: 'text', max: 20000 },
          { name: 'status', type: 'select', maxSelect: 1, required: true, values: ['draft', 'waiting', 'scheduled', 'sending', 'sent', 'failed', 'cancelled'] },
          { name: 'due_at', type: 'date' },
          { name: 'sent_at', type: 'date' },
          { name: 'claimed_at', type: 'date' },
          { name: 'to_email', type: 'text', max: 254 },
          { name: 'gmail_id', type: 'text', max: 100 },
          { name: 'thread_id', type: 'text', max: 100 },
          { name: 'message_id', type: 'text', max: 400 },
          { name: 'in_reply_to', type: 'text', max: 400 },
          { name: 'refs', type: 'text', max: 2000 },
          { name: 'send_key', type: 'text', max: 100 },
          { name: 'written_by', type: 'select', maxSelect: 1, values: ['agent', 'you'] },
          { name: 'edited', type: 'bool' },
          { name: 'error', type: 'text', max: 1000 },
          { name: 'test_sent_at', type: 'date' },
        ].concat(stamps),
        indexes: [
          "CREATE UNIQUE INDEX idx_emails_send_key ON emails (send_key) WHERE send_key != ''",
          'CREATE INDEX idx_emails_person ON emails (person, kind, step)',
          'CREATE INDEX idx_emails_status_due ON emails (status, due_at)',
          'CREATE INDEX idx_emails_sent ON emails (sent_at)',
          'CREATE INDEX idx_emails_gmail ON emails (gmail_id)',
        ],
      }),
    );
    app.save(emails);

    const dnc = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'dnc',
        fields: [
          { name: 'value', type: 'text', max: 254, required: true },
          { name: 'kind', type: 'select', maxSelect: 1, required: true, values: ['email', 'domain'] },
          { name: 'reason', type: 'text', max: 300 },
        ].concat(stamps),
        indexes: ['CREATE UNIQUE INDEX idx_dnc_value ON dnc (value)'],
      }),
    );
    app.save(dnc);

    const activity = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'activity',
        fields: [
          { name: 'at', type: 'date', required: true },
          { name: 'actor', type: 'select', maxSelect: 1, required: true, values: ['you', 'agent', 'app'] },
          { name: 'verb', type: 'select', maxSelect: 1, required: true, values: VERBS },
          { name: 'outreach', type: 'relation', collectionId: outreaches.id, cascadeDelete: true, maxSelect: 1 },
          { name: 'person', type: 'relation', collectionId: people.id, cascadeDelete: true, maxSelect: 1 },
          { name: 'from_stage', type: 'text', max: 20 },
          { name: 'to_stage', type: 'text', max: 20 },
          { name: 'text', type: 'text', max: 500 },
          { name: 'moved', type: 'number', onlyInt: true, min: 0 },
        ].concat(stamps),
        indexes: ['CREATE INDEX idx_activity_at ON activity (at)', 'CREATE INDEX idx_activity_outreach ON activity (outreach, at)', 'CREATE INDEX idx_activity_person ON activity (person, at)'],
      }),
    );
    app.save(activity);

    const audit = new Collection(
      Object.assign({}, closed, {
        type: 'base',
        name: 'audit',
        fields: [
          { name: 'actor', type: 'select', maxSelect: 1, required: true, values: ['you', 'agent', 'app'] },
          { name: 'op', type: 'text', max: 80 },
          { name: 'collection', type: 'text', max: 60 },
          { name: 'record', type: 'text', max: 30 },
          { name: 'summary', type: 'text', max: 600 },
          { name: 'data', type: 'json', maxSize: 20000 },
        ].concat(stamps),
        indexes: ['CREATE INDEX idx_audit_created ON audit (created)', 'CREATE INDEX idx_audit_record ON audit (collection, record)'],
      }),
    );
    app.save(audit);

    const s = new Record(settings);
    s.set('review_before_send', true);
    s.set('followups', 2);
    s.set('wait_days', 4);
    s.set('daily_limit', 25);
    s.set('gap_minutes', 2);
    s.set('send_start', '09:00');
    s.set('send_end', '17:00');
    s.set('send_days', ['mon', 'tue', 'wed', 'thu', 'fri']);
    s.set('timezone', '');
    s.set('stop_company_on_reply', true);
    s.set('sender_name', '');
    s.set('signature', '');
    s.set('agent', { prepare_auto: true, replies_auto: true });
    s.set('sweep_minutes', 5);
    s.set('demo', false);
    s.set('mail', { address: '', connected: false, checked_at: '', error: '' });
    s.set('cron', {});
    app.save(s);
  },
  (app) => {
    for (const name of ['audit', 'activity', 'dnc', 'emails', 'replies', 'people', 'outreaches', 'settings']) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch {
        /* already gone */
      }
    }
  },
);
