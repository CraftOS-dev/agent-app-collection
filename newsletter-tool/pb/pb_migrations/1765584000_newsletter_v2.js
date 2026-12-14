/// <reference path="../pb_data/types.d.ts" />
/**
 * Newsletter Tool 2.0: real sending, issues, sends, assets, segments, the
 * agent's jobs and the live signal.
 *
 * Upgrades a 1.0 database in place (and a fresh one, which has just replayed
 * 1.0's migrations):
 * - subscribers: first/last name, a tag list, statuses for double opt-in,
 *   bounces and complaints, engagement counters, a private link token.
 * - campaigns -> issues: the JSON "sidecar" in `body` becomes real fields;
 *   1.0 sends (recipients recorded, nothing emailed) stay as sent issues
 *   marked `legacy`; images embedded as data: URLs become uploaded assets.
 * - campaign_recipients -> sends (one row per recipient of an issue).
 * - templates: sidecar -> fields; the starter templates ship as built-ins.
 * - settings: brand, public address, signup form, welcome email, tracking.
 * - 1.0's untouched example rows (Ada, Grace and Alan @example.com, the
 *   plain "Monthly update" template, "newsletter@example.com") are removed:
 *   nobody can receive email at example.com.
 * Every collection is readable only by the app itself (the screens and the
 * agent go through the operations); `live` carries no data and is open so
 * screens can listen for changes.
 */
migrate(
  (app) => {
    const PRIVATE = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };

    function lock(col) {
      col.listRule = null;
      col.viewRule = null;
      col.createRule = null;
      col.updateRule = null;
      col.deleteRule = null;
    }

    function addField(col, field) {
      if (!col.fields.getByName(field.name)) col.fields.add(field);
    }

    function sidecar(text) {
      const s = String(text || '').trim();
      if (s.charAt(0) !== '{') return null;
      try {
        const o = JSON.parse(s);
        return o && o.__meta === true ? o : null;
      } catch (_e) {
        return null;
      }
    }

    function jsonOf(rec, field) {
      const raw = rec.getString(field);
      if (raw === '' || raw === 'null') return null;
      try {
        return JSON.parse(raw);
      } catch (_e) {
        return null;
      }
    }

    function rid() {
      return $security.randomStringWithAlphabet(15, 'abcdefghijklmnopqrstuvwxyz0123456789');
    }

    function tok() {
      return $security.randomStringWithAlphabet(32, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
    }

    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    function decode64(text) {
      const out = [];
      let buf = 0;
      let bits = 0;
      for (let i = 0; i < text.length; i++) {
        const v = B64.indexOf(text.charAt(i));
        if (v < 0) continue;
        buf = ((buf << 6) | v) & 0xffffff;
        bits += 6;
        if (bits >= 8) {
          bits -= 8;
          out.push((buf >> bits) & 255);
        }
      }
      return out;
    }

    /* ---------------------------------------------------------- assets */

    const assets = new Collection({
      type: 'base',
      name: 'assets',
      ...PRIVATE,
      fields: [
        { name: 'file', type: 'file', required: true, maxSelect: 1, maxSize: 15 * 1024 * 1024, mimeTypes: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] },
        { name: 'name', type: 'text', max: 200 },
        { name: 'width', type: 'number' },
        { name: 'height', type: 'number' },
        { name: 'bytes', type: 'number' },
        { name: 'alt', type: 'text', max: 300 },
        { name: 'by', type: 'text', max: 10 },
        { name: 'created', type: 'autodate', onCreate: true },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_assets_created ON assets (created)'],
    });
    app.save(assets);

    const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

    /** A data: URL image -> an asset id ('' when it cannot be read). */
    function assetFromDataUrl(url, alt) {
      const m = /^data:(image\/[a-z+]+);base64,(.*)$/i.exec(String(url || ''));
      if (!m) return '';
      const type = m[1].toLowerCase();
      const ext = MIME_EXT[type];
      if (!ext) return '';
      try {
        const bytes = decode64(m[2]);
        if (bytes.length === 0) return '';
        const rec = new Record(assets);
        rec.set('file', $filesystem.fileFromBytes(bytes, 'image.' + ext));
        rec.set('name', 'Image from 1.0.' + ext);
        rec.set('bytes', bytes.length);
        rec.set('alt', String(alt || '').slice(0, 300));
        rec.set('by', 'you');
        app.save(rec);
        return rec.id;
      } catch (err) {
        console.log('[newsletter v2] could not keep an embedded image: ' + err);
        return '';
      }
    }

    /** 1.0 blocks: data: URL images become assets; everything else is kept for the 2.0 normalizer. */
    function upgradeBlocks(list) {
      if (!Array.isArray(list)) return [];
      return list.map((b) => {
        if (!b || typeof b !== 'object') return b;
        if (b.type === 'image' && /^data:/i.test(String(b.url || ''))) {
          const id = assetFromDataUrl(b.url, b.alt);
          const copy = Object.assign({}, b);
          delete copy.url;
          copy.asset = id;
          return copy;
        }
        return b;
      });
    }

    /* ----------------------------------------------------- subscribers */

    const subs = app.findCollectionByNameOrId('subscribers');
    // 1.0's seed rows, still as seeded, go (example.com cannot receive email).
    const SEED = ['ada@example.com', 'grace@example.com', 'alan@example.com'];
    for (const email of SEED) {
      try {
        const r = app.findFirstRecordByFilter('subscribers', 'email = {:e}', { e: email });
        if (r && r.getString('created') === r.getString('updated')) app.delete(r);
      } catch (_e) {
        /* not there */
      }
    }

    subs.fields.getByName('tags').name = 'tags_v1';
    subs.fields.getByName('name').name = 'name_v1';
    lock(subs);
    app.save(subs);

    const subStatus = subs.fields.getByName('status');
    subStatus.values = ['pending', 'subscribed', 'unsubscribed', 'bounced', 'complained'];
    subStatus.required = true;
    addField(subs, new TextField({ name: 'first_name', max: 100 }));
    addField(subs, new TextField({ name: 'last_name', max: 100 }));
    addField(subs, new JSONField({ name: 'tags', maxSize: 20000 }));
    addField(subs, new JSONField({ name: 'fields', maxSize: 20000 }));
    addField(subs, new TextField({ name: 'source', max: 60 }));
    addField(subs, new TextField({ name: 'notes', max: 2000 }));
    addField(subs, new TextField({ name: 'token', max: 40 }));
    addField(subs, new TextField({ name: 'consent', max: 300 }));
    addField(subs, new DateField({ name: 'joined_at' }));
    addField(subs, new DateField({ name: 'confirmed_at' }));
    addField(subs, new DateField({ name: 'reminded_at' }));
    addField(subs, new DateField({ name: 'unsubscribed_at' }));
    addField(subs, new TextField({ name: 'unsub_reason', max: 300 }));
    addField(subs, new DateField({ name: 'bounced_at' }));
    addField(subs, new TextField({ name: 'bounce_reason', max: 400 }));
    addField(subs, new DateField({ name: 'last_sent_at' }));
    addField(subs, new DateField({ name: 'last_opened_at' }));
    addField(subs, new DateField({ name: 'last_clicked_at' }));
    addField(subs, new NumberField({ name: 'sent_count' }));
    addField(subs, new NumberField({ name: 'open_count' }));
    addField(subs, new NumberField({ name: 'click_count' }));
    app.save(subs);

    for (const r of app.findAllRecords('subscribers')) {
      const full = r.getString('name_v1').trim();
      const sp = full.indexOf(' ');
      r.set('first_name', sp < 0 ? full : full.slice(0, sp));
      r.set('last_name', sp < 0 ? '' : full.slice(sp + 1).trim());
      const tags = [];
      for (const t of r.getString('tags_v1').split(',')) {
        const x = t.trim();
        if (x !== '' && tags.indexOf(x) < 0) tags.push(x);
      }
      r.set('tags', tags);
      r.set('fields', {});
      if (r.getString('status') === '') r.set('status', 'subscribed');
      r.set('source', 'manual');
      r.set('token', tok());
      r.set('joined_at', r.getString('created'));
      if (r.getString('status') === 'subscribed') r.set('confirmed_at', r.getString('created'));
      app.saveNoValidate(r);
    }
    subs.fields.removeByName('tags_v1');
    subs.fields.removeByName('name_v1');
    subs.addIndex('idx_subscribers_token', true, 'token', "token != ''");
    subs.addIndex('idx_subscribers_status', false, 'status', '');
    subs.addIndex('idx_subscribers_joined', false, 'joined_at', '');
    app.save(subs);

    /* ---------------------------------------------------------- issues */

    const issues = app.findCollectionByNameOrId('campaigns');
    issues.name = 'issues';
    lock(issues);
    const subj = issues.fields.getByName('subject');
    subj.required = false;
    subj.max = 300;
    const ist = issues.fields.getByName('status');
    ist.values = ['draft', 'scheduled', 'sending', 'paused', 'sent', 'stopped'];
    addField(issues, new TextField({ name: 'kind', max: 20 }));
    addField(issues, new TextField({ name: 'preheader', max: 300 }));
    addField(issues, new TextField({ name: 'from_name', max: 200 }));
    addField(issues, new TextField({ name: 'from_email', max: 254 }));
    addField(issues, new TextField({ name: 'reply_to', max: 254 }));
    addField(issues, new JSONField({ name: 'design', maxSize: 20000 }));
    addField(issues, new JSONField({ name: 'audience', maxSize: 20000 }));
    addField(issues, new DateField({ name: 'started_at' }));
    addField(issues, new NumberField({ name: 'sent_count' }));
    addField(issues, new NumberField({ name: 'failed_count' }));
    addField(issues, new NumberField({ name: 'bounced_count' }));
    addField(issues, new NumberField({ name: 'open_count' }));
    addField(issues, new NumberField({ name: 'click_count' }));
    addField(issues, new NumberField({ name: 'unsub_count' }));
    addField(issues, new NumberField({ name: 'complaint_count' }));
    addField(issues, new TextField({ name: 'channel', max: 40 }));
    addField(issues, new TextField({ name: 'template', max: 20 }));
    addField(issues, new TextField({ name: 'by', max: 10 }));
    addField(issues, new TextField({ name: 'error', max: 1000 }));
    addField(issues, new BoolField({ name: 'legacy' }));
    addField(issues, new BoolField({ name: 'web' }));
    addField(issues, new TextField({ name: 'slug', max: 120 }));
    addField(issues, new DateField({ name: 'tested_at' }));
    addField(issues, new TextField({ name: 'tested_hash', max: 80 }));
    addField(issues, new DateField({ name: 'wait_until' }));
    addField(issues, new JSONField({ name: 'links', maxSize: 200000 }));
    addField(issues, new TextField({ name: 'notes', max: 4000 }));
    app.save(issues);
    issues.fields.getByName('blocks').maxSize = 5 * 1024 * 1024;
    app.save(issues);

    for (const r of app.findAllRecords('issues')) {
      const sc = sidecar(r.getString('body')) || {};
      const name = String(sc.name || '').trim();
      let subject = String(sc.subject !== undefined ? sc.subject : r.getString('subject')).trim();
      if (subject === '' || subject === '(no subject)') subject = name;
      r.set('subject', subject);
      r.set('kind', 'issue');
      r.set('preheader', String(sc.preheader || ''));
      r.set('from_name', String(sc.fromName || ''));
      r.set('from_email', String(sc.fromEmail || ''));
      r.set('reply_to', String(sc.replyTo || ''));
      r.set('design', sc.design && typeof sc.design === 'object' ? sc.design : {});
      const all = sc.targetAll === undefined ? true : sc.targetAll === true || sc.targetAll === 'true';
      const tags = Array.isArray(sc.targetTags) ? sc.targetTags.map((t) => String(t).trim()).filter(Boolean) : [];
      r.set('audience', all ? { mode: 'all' } : { mode: 'tags', tags: tags });
      let blocks = jsonOf(r, 'blocks');
      if ((!Array.isArray(blocks) || blocks.length === 0) && !sidecar(r.getString('body')) && r.getString('body').trim() !== '') {
        blocks = [{ type: 'text', text: r.getString('body').trim() }];
      }
      r.set('blocks', upgradeBlocks(blocks || []));
      const col = r.getString('status');
      if (col === 'sent') {
        r.set('status', 'sent');
        r.set('legacy', true);
        r.set('sent_count', 0);
        r.set('channel', 'none');
      } else if (r.getString('scheduled_at') !== '' && String(sc.status || '') === 'scheduled') {
        r.set('status', 'scheduled');
      } else {
        r.set('status', 'draft');
        r.set('scheduled_at', '');
      }
      r.set('by', 'you');
      r.set('error', String(sc.errorMessage || '').slice(0, 1000));
      app.saveNoValidate(r);
    }
    issues.fields.removeByName('body');
    issues.fields.removeByName('deliver');
    issues.fields.removeByName('delivered_count');
    issues.addIndex('idx_issues_status', false, 'status, scheduled_at', '');
    app.save(issues);

    /* ----------------------------------------------------------- sends */

    const sends = app.findCollectionByNameOrId('campaign_recipients');
    sends.name = 'sends';
    lock(sends);
    sends.fields.getByName('campaign').name = 'issue';
    sends.fields.getByName('detail').name = 'error';
    sends.fields.getByName('error').max = 1000;
    const sst = sends.fields.getByName('status');
    sst.values = ['queued', 'sending', 'sent', 'failed', 'bounced', 'skipped', 'recorded', 'delivered', 'logged'];
    addField(sends, new TextField({ name: 'subscriber', max: 20 }));
    addField(sends, new NumberField({ name: 'attempts' }));
    addField(sends, new TextField({ name: 'claim', max: 40 }));
    addField(sends, new DateField({ name: 'claimed_at' }));
    addField(sends, new DateField({ name: 'sent_at' }));
    addField(sends, new TextField({ name: 'message_id', max: 300 }));
    addField(sends, new TextField({ name: 'token', max: 40 }));
    addField(sends, new DateField({ name: 'opened_at' }));
    addField(sends, new NumberField({ name: 'open_count' }));
    addField(sends, new DateField({ name: 'clicked_at' }));
    addField(sends, new NumberField({ name: 'click_count' }));
    addField(sends, new DateField({ name: 'unsubscribed_at' }));
    addField(sends, new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    app.save(sends);
    for (const r of app.findAllRecords('sends')) {
      const st = r.getString('status');
      r.set('status', st === 'delivered' ? 'sent' : st === 'failed' ? 'failed' : 'recorded');
      app.saveNoValidate(r);
    }
    sst.values = ['queued', 'sending', 'sent', 'failed', 'bounced', 'skipped', 'recorded'];
    sends.addIndex('idx_sends_issue_status', false, 'issue, status', '');
    sends.addIndex('idx_sends_token', true, 'token', "token != ''");
    sends.addIndex('idx_sends_subscriber', false, 'subscriber', '');
    sends.addIndex('idx_sends_sent', false, 'sent_at', '');
    app.save(sends);

    /* ------------------------------------------------------- templates */

    const tpl = app.findCollectionByNameOrId('templates');
    lock(tpl);
    addField(tpl, new TextField({ name: 'preheader', max: 300 }));
    addField(tpl, new JSONField({ name: 'design', maxSize: 20000 }));
    addField(tpl, new BoolField({ name: 'builtin' }));
    addField(tpl, new NumberField({ name: 'uses' }));
    addField(tpl, new TextField({ name: 'key', max: 40 }));
    addField(tpl, new TextField({ name: 'about', max: 200 }));
    app.save(tpl);
    tpl.fields.getByName('blocks').maxSize = 5 * 1024 * 1024;
    app.save(tpl);
    const SEED_BODY = 'Hi there,\n\nHere is what happened this month:\n\n- Highlight one\n- Highlight two\n- Highlight three\n\nThanks for reading!\n';
    for (const r of app.findAllRecords('templates')) {
      const sc = sidecar(r.getString('body'));
      if (!sc && r.getString('name') === 'Monthly update' && r.getString('body') === SEED_BODY && r.getString('created') === r.getString('updated')) {
        const blocks = jsonOf(r, 'blocks');
        if (!Array.isArray(blocks) || blocks.length === 0) {
          app.delete(r);
          continue;
        }
      }
      let blocks = jsonOf(r, 'blocks');
      if ((!Array.isArray(blocks) || blocks.length === 0) && !sc && r.getString('body').trim() !== '') blocks = [{ type: 'text', text: r.getString('body').trim() }];
      r.set('blocks', upgradeBlocks(blocks || []));
      r.set('preheader', sc ? String(sc.preheader || '') : '');
      r.set('design', sc && sc.design && typeof sc.design === 'object' ? sc.design : {});
      r.set('uses', sc ? Number(sc.usageCount) || 0 : 0);
      r.set('builtin', false);
      app.saveNoValidate(r);
    }
    tpl.fields.removeByName('body');
    app.save(tpl);

    /* -------------------------------------------------------- settings */

    const set = app.findCollectionByNameOrId('settings');
    lock(set);
    addField(set, new TextField({ name: 'newsletter_name', max: 120 }));
    addField(set, new TextField({ name: 'about', max: 600 }));
    addField(set, new TextField({ name: 'footer_note', max: 500 }));
    addField(set, new JSONField({ name: 'brand', maxSize: 20000 }));
    addField(set, new TextField({ name: 'public_url', max: 300 }));
    addField(set, new DateField({ name: 'public_ok_at' }));
    addField(set, new TextField({ name: 'public_error', max: 500 }));
    addField(set, new BoolField({ name: 'track_opens' }));
    addField(set, new BoolField({ name: 'track_clicks' }));
    addField(set, new BoolField({ name: 'double_opt_in' }));
    addField(set, new BoolField({ name: 'welcome_on' }));
    addField(set, new JSONField({ name: 'form', maxSize: 20000 }));
    addField(set, new BoolField({ name: 'auto_check_replies' }));
    addField(set, new TextField({ name: 'timezone', max: 60 }));
    addField(set, new DateField({ name: 'agent_seen_at' }));
    addField(set, new BoolField({ name: 'onboarded' }));
    app.save(set);
    let srow = null;
    const srows = app.findAllRecords('settings');
    if (srows.length > 0) srow = srows[0];
    if (!srow) {
      srow = new Record(set);
    }
    let senderEmail = srow.getString('sender_email');
    let senderName = srow.getString('sender_name');
    if (senderEmail === 'newsletter@example.com') senderEmail = '';
    if (senderName === 'My Newsletter' && senderEmail === '') senderName = '';
    srow.set('sender_name', senderName);
    srow.set('sender_email', senderEmail);
    srow.set('newsletter_name', senderName);
    srow.set('brand', {});
    srow.set('track_opens', false);
    srow.set('track_clicks', false);
    srow.set('double_opt_in', true);
    srow.set('welcome_on', false);
    srow.set('form', {});
    srow.set('auto_check_replies', false);
    srow.set('onboarded', senderEmail !== '');
    app.saveNoValidate(srow);

    /* --------------------------------------------------------- channel */

    app.save(
      new Collection({
        type: 'base',
        name: 'channel',
        ...PRIVATE,
        fields: [
          { name: 'kind', type: 'text', max: 20 },
          { name: 'preset', type: 'text', max: 40 },
          { name: 'host', type: 'text', max: 200 },
          { name: 'port', type: 'number' },
          { name: 'security', type: 'text', max: 10 },
          { name: 'username', type: 'text', max: 254 },
          { name: 'password', type: 'text', max: 500, hidden: true },
          { name: 'from_email', type: 'text', max: 254 },
          { name: 'daily_limit', type: 'number' },
          { name: 'per_minute', type: 'number' },
          { name: 'verified_at', type: 'date' },
          { name: 'last_error', type: 'text', max: 1000 },
          { name: 'last_error_at', type: 'date' },
          { name: 'saved', type: 'json', maxSize: 20000, hidden: true },
          { name: 'created', type: 'autodate', onCreate: true },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      }),
    );

    /* ---------------------------------------------------------- events */

    app.save(
      new Collection({
        type: 'base',
        name: 'events',
        ...PRIVATE,
        fields: [
          { name: 'kind', type: 'text', required: true, max: 30 },
          { name: 'subscriber', type: 'text', max: 20 },
          { name: 'issue', type: 'text', max: 20 },
          { name: 'send', type: 'text', max: 20 },
          { name: 'url', type: 'text', max: 2000 },
          { name: 'detail', type: 'text', max: 500 },
          { name: 'by', type: 'text', max: 10 },
          { name: 'created', type: 'autodate', onCreate: true },
        ],
        indexes: ['CREATE INDEX idx_events_sub ON events (subscriber, created)', 'CREATE INDEX idx_events_issue ON events (issue, kind)', 'CREATE INDEX idx_events_kind ON events (kind, created)'],
      }),
    );

    /* -------------------------------------------------------- segments */

    app.save(
      new Collection({
        type: 'base',
        name: 'segments',
        ...PRIVATE,
        fields: [
          { name: 'name', type: 'text', required: true, max: 120 },
          { name: 'match', type: 'text', max: 5 },
          { name: 'rules', type: 'json', maxSize: 20000 },
          { name: 'by', type: 'text', max: 10 },
          { name: 'created', type: 'autodate', onCreate: true },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      }),
    );

    /* ------------------------------------------------------------ jobs */

    app.save(
      new Collection({
        type: 'base',
        name: 'jobs',
        ...PRIVATE,
        fields: [
          { name: 'kind', type: 'text', required: true, max: 30 },
          { name: 'issue', type: 'text', max: 20 },
          { name: 'brief', type: 'text', max: 8000 },
          { name: 'status', type: 'text', max: 20 },
          { name: 'request_id', type: 'text', max: 40 },
          { name: 'note', type: 'text', max: 8000 },
          { name: 'result', type: 'json', maxSize: 200000 },
          { name: 'by', type: 'text', max: 10 },
          { name: 'started_at', type: 'date' },
          { name: 'finished_at', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE INDEX idx_jobs_status ON jobs (status, kind)'],
      }),
    );

    /* ------------------------------------------------------------ live */

    app.save(
      new Collection({
        type: 'base',
        name: 'live',
        listRule: '',
        viewRule: '',
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'by', type: 'text', max: 10 },
          { name: 'client', type: 'text', max: 40 },
          { name: 'at', type: 'number' },
        ],
      }),
    );

    /* ------------------------------------------------ starter templates */

    const STARTERS = require(`${__hooks}/lib_starters.js`).STARTERS;
    let order = 0;
    for (const s of STARTERS) {
      const r = new Record(tpl);
      r.set('name', s.name);
      r.set('key', s.key);
      r.set('about', s.about);
      r.set('subject', s.subject);
      r.set('preheader', s.preheader);
      r.set('blocks', s.blocks);
      r.set('design', s.design || {});
      r.set('builtin', true);
      r.set('uses', 0);
      order += 1;
      app.save(r);
    }
  },
  () => {
    // 2.0 converts data in place; going back means restoring a backup.
  },
);
