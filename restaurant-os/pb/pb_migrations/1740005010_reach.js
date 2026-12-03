/// <reference path="../pb_data/types.d.ts" />
/**
 * Restaurant OS reach (phase 2, phase2-contract 1): messaging (settings with
 * sealed provider keys, every message sent or blocked), post-visit feedback,
 * review sources and imported reviews with drafted replies, journeys (plain
 * code, all off), campaigns, slow-shift records and catering leads.
 *
 * Every collection is closed to the raw API (all rules null): the screens,
 * the public pages and your AI agent reach the data only through the
 * operations (cat_reach_*.js).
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
    const txt = (name, max) => ({ name: name, type: 'text', max: max || 200 });
    const int = (name, extra) => Object.assign({ name: name, type: 'number', onlyInt: true }, extra || {});
    const num = (name) => ({ name: name, type: 'number' });
    const minor = (name) => ({ name: name, type: 'number', onlyInt: true });
    const bool = (name) => ({ name: name, type: 'bool' });
    const date = (name) => ({ name: name, type: 'date' });
    const sel = (name, values, required) => ({ name: name, type: 'select', maxSelect: 1, values: values, required: required === true });
    const day = (name) => ({ name: name, type: 'text', max: 10, pattern: DAY });
    const json = (name, max) => ({ name: name, type: 'json', maxSize: max || 20000 });
    const rel = (name, target, extra) => Object.assign({ name: name, type: 'relation', maxSelect: 1, collectionId: id(target), cascadeDelete: false }, extra || {});
    const make = (name, fields, indexes) => {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields.concat(stamps), indexes: indexes || [] }, closed));
      app.save(c);
      return c;
    };
    const CHANNELS = ['sms', 'whatsapp', 'email'];

    const settings = make('messaging_settings', [json('providers', 8000), json('secrets', 8000), json('windows', 8000), json('costs', 8000), json('options', 4000)]);

    make(
      'campaigns',
      [
        rel('outlet', 'outlets', { required: true }),
        txt('name', 120),
        sel('channel', CHANNELS, true),
        json('audience', 4000),
        txt('subject', 200),
        txt('body', 1600),
        json('offer', 2000),
        sel('status', ['draft', 'proposed', 'scheduled', 'sending', 'sent', 'cancelled'], true),
        date('schedule_at'),
        json('estimate', 4000),
        json('sent', 4000),
        sel('made_by', ['person', 'agent'], true),
        txt('made_by_name', 120),
        txt('slow_shift', 30),
        date('sent_at'),
        txt('sent_by', 120),
        json('agent_asks', 8000),
      ],
      ['CREATE INDEX idx_campaigns_status ON campaigns (status, schedule_at)', 'CREATE INDEX idx_campaigns_outlet ON campaigns (outlet, created)'],
    );

    make(
      'messages',
      [
        rel('outlet', 'outlets'),
        rel('guest', 'guests'),
        sel('channel', CHANNELS, true),
        txt('to', 160),
        sel('purpose', ['transactional', 'feedback', 'marketing'], true),
        txt('template', 80),
        txt('subject', 200),
        txt('body', 4000),
        sel('status', ['queued', 'sent', 'failed', 'blocked'], true),
        txt('error', 300),
        txt('provider', 20),
        txt('provider_ref', 120),
        minor('cost_minor'),
        txt('currency', 3),
        int('segments', { min: 0 }),
        rel('campaign', 'campaigns'),
        txt('journey', 30),
        txt('ref_collection', 40),
        txt('ref_id', 80),
        date('scheduled_for'),
        date('sent_at'),
        int('attempts', { min: 0 }),
        txt('by_name', 120),
      ],
      [
        'CREATE INDEX idx_messages_queue ON messages (status, scheduled_for)',
        'CREATE INDEX idx_messages_guest ON messages (guest, purpose, created)',
        'CREATE INDEX idx_messages_campaign ON messages (campaign)',
        'CREATE INDEX idx_messages_journey ON messages (journey, guest, ref_id)',
        'CREATE INDEX idx_messages_month ON messages (purpose, status, created)',
      ],
    );

    make(
      'feedback',
      [
        rel('outlet', 'outlets', { required: true }),
        rel('guest', 'guests'),
        rel('check', 'checks'),
        rel('sale', 'sales'),
        day('day'),
        txt('token', 40),
        int('score', { min: 0, max: 5 }),
        txt('comment', 2000),
        date('answered_at'),
        date('viewed_at'),
        date('asked_at'),
        txt('asked_by', 20),
        bool('low'),
        bool('alerted'),
        sel('recovery_status', ['none', 'drafted', 'sent', 'resolved'], true),
        json('recovery', 4000),
        txt('table_label', 40),
        txt('staff_name', 120),
        json('agent_asks', 8000),
      ],
      ['CREATE UNIQUE INDEX idx_feedback_token ON feedback (token)', 'CREATE INDEX idx_feedback_outlet ON feedback (outlet, answered_at)', 'CREATE INDEX idx_feedback_guest ON feedback (guest)', "CREATE UNIQUE INDEX idx_feedback_sale ON feedback (sale) WHERE sale != ''"],
    );

    make(
      'review_sources',
      [rel('outlet', 'outlets', { required: true }), txt('platform', 30), txt('name', 80), txt('public_url', 500), txt('listing_url', 500), bool('active'), date('last_synced'), int('sort'), json('agent_asks', 8000)],
      ['CREATE INDEX idx_review_sources ON review_sources (outlet, active)'],
    );

    make(
      'reviews',
      [
        rel('source', 'review_sources', { required: true }),
        rel('outlet', 'outlets', { required: true }),
        txt('platform', 30),
        txt('ext_id', 200),
        txt('author', 120),
        num('rating'),
        txt('text', 8000),
        txt('url', 500),
        date('posted_at'),
        txt('language', 12),
        txt('reply_draft', 4000),
        txt('reply_text', 4000),
        sel('reply_status', ['none', 'drafted', 'approved', 'posted'], true),
        date('reply_posted_at'),
        txt('reply_url', 500),
        txt('reply_note', 300),
        txt('approved_by', 120),
        date('approved_at'),
        rel('guest', 'guests'),
        json('agent_asks', 8000),
      ],
      ['CREATE UNIQUE INDEX idx_reviews_ext ON reviews (source, ext_id)', 'CREATE INDEX idx_reviews_outlet ON reviews (outlet, posted_at)', 'CREATE INDEX idx_reviews_status ON reviews (reply_status)'],
    );

    const journeys = make(
      'journeys',
      [sel('key', ['post_visit', 'first_visit', 'fourth_visit', 'birthday', 'lapsed', 'rebook', 'slow_shift'], true), bool('active'), sel('channel', CHANNELS, true), txt('subject', 200), txt('template', 1000), json('settings', 4000), json('outlets', 4000), int('sort')],
      ['CREATE UNIQUE INDEX idx_journeys_key ON journeys (key)'],
    );

    make(
      'slow_shifts',
      [rel('outlet', 'outlets', { required: true }), day('day'), txt('period', 40), int('booked_covers', { min: 0 }), int('capacity', { min: 0 }), num('fill_pct'), rel('campaign', 'campaigns'), txt('note', 300), json('agent_asks', 8000)],
      ['CREATE UNIQUE INDEX idx_slow_shifts ON slow_shifts (outlet, day, period)'],
    );

    make(
      'catering_leads',
      [
        rel('outlet', 'outlets', { required: true }),
        txt('name', 120),
        txt('phone', 32),
        txt('email', 160),
        day('day'),
        int('guests', { min: 0 }),
        minor('budget_minor'),
        txt('currency', 3),
        txt('note', 2000),
        sel('status', ['new', 'quoted', 'won', 'lost'], true),
        json('quote', 8000),
        txt('source', 20),
        rel('guest', 'guests'),
        json('agent_asks', 8000),
      ],
      ['CREATE INDEX idx_catering_leads ON catering_leads (outlet, status, created)'],
    );

    // One settings row; providers start as none (nothing is sent until a person sets one up).
    const s = new Record(settings);
    s.set('providers', { email: { on: false, from_name: '', from_address: '' }, sms: { provider: 'none', account: '', from: '' }, whatsapp: { provider: 'none', phone_number_id: '', business_id: '', templates: { marketing: { name: '', language: 'en' }, utility: { name: '', language: 'en' } } } });
    s.set('secrets', {});
    s.set('windows', {});
    s.set('costs', {});
    s.set('options', { low_at: 3, gap_days: 2 });
    app.save(s);

    // The journeys, every one off (BUILD_SPEC 0.4: automatic work starts switched off).
    const J = [
      ['post_visit', 'email', 'Thank you for visiting {outlet}', 'Thank you for visiting {outlet}, {first_name}. How was it? {feedback_link}', { delay_min: 120 }],
      ['first_visit', 'email', 'Thanks for your first visit', 'Thank you for your first visit to {outlet}, {first_name}. Tell us how it went: {feedback_link}', { delay_min: 180 }],
      ['fourth_visit', 'sms', '', 'Hi {first_name}, thanks for coming back to {outlet}. Your next visit is on us: show this message for a free dessert.', { delay_days: 2, after_visits: 3 }],
      ['birthday', 'sms', '', 'Happy birthday {first_name}! Celebrate at {outlet} this week and the dessert is ours.', { days_before: 7 }],
      ['lapsed', 'sms', '', 'We miss you at {outlet}, {first_name}. Come back this month and the first drink is on us.', { days: 60 }],
      ['rebook', 'sms', '', 'Sorry we missed you at {outlet}, {first_name}. Book again any time.', { delay_days: 1 }],
      ['slow_shift', 'sms', '', 'Tables free at {outlet} on {day}, {first_name}. Book now and the first round is on us.', { regulars_only: true, gap_days: 14 }],
    ];
    J.forEach((j, i) => {
      const r = new Record(journeys);
      r.set('key', j[0]);
      r.set('active', false);
      r.set('channel', j[1]);
      r.set('subject', j[2]);
      r.set('template', j[3]);
      r.set('settings', j[4]);
      r.set('outlets', []);
      r.set('sort', (i + 1) * 10);
      app.save(r);
    });
  },
  (app) => {
    for (const n of ['catering_leads', 'slow_shifts', 'journeys', 'reviews', 'review_sources', 'feedback', 'messages', 'campaigns', 'messaging_settings']) {
      try {
        app.delete(app.findCollectionByNameOrId(n));
      } catch {
        /* already gone */
      }
    }
  },
);
