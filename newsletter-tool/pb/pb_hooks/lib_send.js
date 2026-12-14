/// <reference path="../pb_data/types.d.ts" />
/**
 * The send engine.
 *
 * start()   snapshots the audience: one `sends` row per subscribed person
 *           (queued, with a private token for their links), and the issue
 *           becomes `sending`.
 * pump()    sends what is queued, a batch at a time: it claims rows with one
 *           UPDATE (so the minute cron and a screen's pump never send the
 *           same email twice), renders each email for its person, hands it
 *           to the channel, and records what happened. It keeps the
 *           channel's pace and rolling 24-hour cap, waits out rate limits,
 *           pauses the issue when the password is refused, and finishes the
 *           issue when nothing is left.
 * recover() rows claimed but never answered (the app stopped mid-send) become
 *           failed, never sent again without the person (send.retry-failed).
 *
 * The agent channel never sends here: the agent takes batches with
 * delivery.next and reports with delivery.report.
 */

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function Mail() {
  return require(`${__hooks}/lib_mail.js`);
}

/* --------------------------------------------------------------- render */

/**
 * Everything one issue's emails share. opts.mode: 'app' (the app's own
 * pages), 'public' or 'inline' (images in the email), '' = pick: public when
 * the web address works, else inline.
 */
function context(app, rec, opts) {
  const u = U();
  const S = require(`${__hooks}/lib_settings.js`);
  const I = require(`${__hooks}/lib_issues.js`);
  const settings = S.row(app);
  const ch = Mail().channel(app);
  const base = S.publicBase(settings);
  const lasting = S.lasting(settings);
  let mode = opts.mode || (lasting ? 'public' : 'inline');
  if (mode === 'public' && !base) mode = 'inline';
  const mailbox = ch && ch.kind === 'smtp' && (Mail().preset(ch.preset) || {}).user === 'address';
  // The channel's address is the sender; an email service may send as another
  // address on its verified domain (the issue's own From). A mailbox (Gmail,
  // iCloud...) can only send as itself.
  let from = (ch ? ch.from_email : '') || settings.getString('sender_email');
  if (ch && !mailbox && ch.kind !== 'craftbot' && rec.getString('from_email') !== '') from = rec.getString('from_email');
  const replyTo = rec.getString('reply_to') || settings.getString('reply_to') || '';
  return {
    rec: rec,
    id: rec.id,
    subject: rec.getString('subject'),
    preheader: rec.getString('preheader'),
    blocks: I.blocksOf(rec),
    design: I.designOf(app, rec),
    settings: S.renderContext(app),
    from: from,
    from_name: rec.getString('from_name') || settings.getString('sender_name') || settings.getString('newsletter_name'),
    reply_to: replyTo,
    unsub_mailbox: replyTo || from,
    base: base,
    track_opens: !opts.preview && !opts.test && base !== '' && settings.getBool('track_opens'),
    track_clicks: !opts.preview && !opts.test && lasting && settings.getBool('track_clicks'),
    links: u.getJson(rec, 'links') || [],
    web: rec.getBool('web') && lasting && rec.getString('slug') !== '',
    image: require(`${__hooks}/lib_assets.js`).resolver(app, mode, base),
    mode: mode,
    channel: ch,
    preview: !!opts.preview,
    test: !!opts.test,
  };
}

/** One person's email. token: their send's token ('preview' and 'test' make inert links). */
function renderFor(app, ctx, person, token) {
  const R = require(`${__hooks}/lib_render.js`);
  const live = token !== 'preview' && token !== 'test';
  let unsubscribe = '';
  if (ctx.base && live) unsubscribe = ctx.base + '/nl/u/' + token;
  else if (ctx.base) unsubscribe = ctx.base + '/nl/u/test';
  else if (ctx.unsub_mailbox) unsubscribe = 'mailto:' + ctx.unsub_mailbox + '?subject=' + encodeURIComponent('Unsubscribe ' + (live ? token : 'test'));
  const links = {
    unsubscribe: unsubscribe,
    web: ctx.web ? ctx.base + '/nl/w/' + ctx.rec.getString('slug') : '',
    open: ctx.track_opens && live ? ctx.base + '/nl/o/' + token + '.gif' : '',
    click: (url) => {
      if (!ctx.track_clicks || !live || !/^https?:\/\//i.test(url)) return url;
      let i = ctx.links.indexOf(url);
      if (i < 0) return url;
      return ctx.base + '/nl/l/' + token + '/' + i;
    },
  };
  const ctxFill = { person: person, settings: ctx.settings, links: links };
  const r = R.render({ subject: ctx.subject, preheader: ctx.preheader, blocks: ctx.blocks, design: ctx.design, settings: ctx.settings, person: person, image: ctx.image, links: links });
  return {
    subject: R.fill(ctx.subject, ctxFill, false) || 'Untitled issue',
    preheader: R.fill(ctx.preheader, ctxFill, false),
    html: r.html,
    text: r.text,
    inline: r.inline,
    unsubscribe: unsubscribe,
    token: token,
  };
}

/** The message for the channel: addresses, headers (List-Unsubscribe), parts. */
function message(app, ctx, r, to) {
  const headers = {};
  if (r.unsubscribe) {
    if (/^https:/i.test(r.unsubscribe)) {
      const mailto = ctx.unsub_mailbox ? ', <mailto:' + ctx.unsub_mailbox + '?subject=' + encodeURIComponent('Unsubscribe ' + r.token) + '>' : '';
      headers['List-Unsubscribe'] = '<' + r.unsubscribe + '>' + mailto;
      headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    } else headers['List-Unsubscribe'] = '<' + r.unsubscribe + '>';
  }
  if (r.token && r.token !== 'preview' && r.token !== 'test') headers['X-Newsletter-Ref'] = r.token;
  return {
    from: ctx.from,
    from_name: ctx.from_name,
    to: to.email,
    to_name: to.name || '',
    reply_to: ctx.reply_to,
    subject: r.subject,
    html: r.html,
    text: r.text,
    headers: headers,
    inline: r.inline,
  };
}

/** Inline images as base64 (for the agent, which attaches them itself). */
function inlineFiles(msg) {
  const M = require(`${__hooks}/lib_mime.js`);
  const out = [];
  for (const f of msg.inline || []) {
    const bytes = M.fileBytes(f.dir, f.name);
    if (bytes) out.push({ cid: f.cid, type: f.type || 'image/png', base64: M.encodeLarge(bytes, M.B64, true, 0) });
  }
  return out;
}

function personOf(app, sub) {
  const u = U();
  if (!sub) return null;
  return { id: sub.id, first_name: sub.getString('first_name'), last_name: sub.getString('last_name'), email: sub.getString('email'), fields: u.getJson(sub, 'fields') || {} };
}

/* ---------------------------------------------------------------- start */

function slugify(s) {
  const base = String(s || 'issue')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return (base || 'issue') + '-' + U().newId().slice(0, 5);
}

/** Every http(s) link in the issue, in order (the click-tracking table). */
function collectLinks(app, rec) {
  const I = require(`${__hooks}/lib_issues.js`);
  const R = require(`${__hooks}/lib_render.js`);
  const found = [];
  R.render({
    subject: '',
    preheader: '',
    blocks: I.blocksOf(rec),
    design: I.designOf(app, rec),
    settings: {},
    person: null,
    image: () => null,
    links: {
      click: (url) => {
        if (/^https?:\/\//i.test(url) && found.indexOf(url) < 0) found.push(url);
        return url;
      },
    },
  });
  return found;
}

function start(app, rec) {
  const u = U();
  const Subs = require(`${__hooks}/lib_subscribers.js`);
  const ch = Mail().channel(app);
  // Claim the issue first: the minute clock and a screen's pump may both find
  // it due at the same moment, and only one of them may queue its emails.
  const claimed = app.db().newQuery("UPDATE issues SET status = 'sending' WHERE id = {:id} AND status IN ('scheduled', 'draft')").bind({ id: rec.id }).execute();
  let won = 1;
  try {
    won = claimed.rowsAffected();
  } catch {
    won = 1;
  }
  if (won !== 1) return 0;
  const people = Subs.audienceRows(app, u.getJson(rec, 'audience') || { mode: 'all' });
  const seen = {};
  const now = u.pbTime();
  const values = [];
  for (const s of people) {
    if (seen[s.email]) continue;
    seen[s.email] = true;
    values.push({ id: u.newId(), sub: s.id, email: s.email, name: (s.first_name + ' ' + s.last_name).trim(), token: u.token() });
  }
  app.runInTransaction((tx) => {
    for (let i = 0; i < values.length; i += 200) {
      const chunk = values.slice(i, i + 200);
      const bind = { issue: rec.id, now: now };
      const parts = chunk.map((v, k) => {
        bind['i' + k] = v.id;
        bind['s' + k] = v.sub;
        bind['e' + k] = v.email;
        bind['n' + k] = v.name;
        bind['t' + k] = v.token;
        return '({:i' + k + '}, {:issue}, {:s' + k + '}, {:e' + k + '}, {:n' + k + "}, 'queued', {:t" + k + '}, 0, {:now}, {:now})';
      });
      tx.db()
        .newQuery('INSERT INTO sends (id, issue, subscriber, email, name, status, token, attempts, created, updated) VALUES ' + parts.join(', '))
        .bind(bind)
        .execute();
    }
    const fresh = tx.findRecordById('issues', rec.id);
    fresh.set('status', 'sending');
    fresh.set('started_at', now);
    fresh.set('recipients_count', values.length);
    fresh.set('sent_count', 0);
    fresh.set('failed_count', 0);
    fresh.set('bounced_count', 0);
    fresh.set('channel', ch ? ch.preset : '');
    fresh.set('error', '');
    fresh.set('wait_until', '');
    fresh.set('links', collectLinks(tx, fresh));
    if (fresh.getBool('web') && fresh.getString('slug') === '') fresh.set('slug', slugify(fresh.getString('subject')));
    tx.save(fresh);
  });
  if (ch && ch.kind === 'agent') {
    require(`${__hooks}/lib_jobs.js`).ask(app, null, { kind: 'delivery', issue: rec.id, brief: 'Send ' + u.plural(values.length, 'email') + ' of "' + (rec.getString('subject') || 'Untitled issue') + '" with your email tool.' });
  }
  U().pulse(app, 'app', '');
  return values.length;
}

/** Scheduled issues whose time has come start sending. */
function startDue(app) {
  const u = U();
  const due = app.findRecordsByFilter('issues', "status = 'scheduled' && scheduled_at != '' && scheduled_at <= {:t}", 'scheduled_at', 10, 0, { t: u.pbTime() });
  for (const rec of due) {
    const I = require(`${__hooks}/lib_issues.js`);
    const blockers = I.checks(app, rec).filter((c) => c.level === 'block');
    if (blockers.length) {
      rec.set('status', 'draft');
      rec.set('scheduled_at', '');
      rec.set('error', 'Not sent at its scheduled time: ' + blockers.map((c) => c.text).join(' '));
      app.save(rec);
      continue;
    }
    start(app, rec);
  }
  return due.length;
}

/* ----------------------------------------------------------------- pump */

function sentLast24h(app) {
  const u = U();
  return u.count(app, "SELECT COUNT(*) AS n FROM sends WHERE sent_at != '' AND sent_at >= {:t}", { t: u.pbTime(Date.now() - 86400000) });
}

/** When the oldest of the last day's sends leaves the 24-hour window (the next free slot). */
function nextFreeSlot(app, limit) {
  const u = U();
  const r = u.rows(app, "SELECT sent_at FROM sends WHERE sent_at != '' AND sent_at >= {:t} ORDER BY sent_at DESC LIMIT 1 OFFSET {:o}", { sent_at: '' }, { t: u.pbTime(Date.now() - 86400000), o: Math.max(0, limit - 1) });
  return r.length ? u.ms(r[0].sent_at) + 86400000 : Date.now() + 3600000;
}

function claim(app, issueId, n, who) {
  const u = U();
  const c = who + '-' + u.newId().slice(0, 8);
  app.db()
    .newQuery("UPDATE sends SET status = 'sending', claim = {:c}, claimed_at = {:t}, attempts = attempts + 1 WHERE id IN (SELECT id FROM sends WHERE issue = {:i} AND status = 'queued' ORDER BY created, id LIMIT {:n})")
    .bind({ c: c, t: u.pbTime(), i: issueId, n: n })
    .execute();
  return app.findRecordsByFilter('sends', 'claim = {:c}', 'created', 0, 0, { c: c });
}

function recordResult(app, row, res) {
  const u = U();
  const now = u.pbTime();
  const issue = row.getString('issue');
  const sub = row.getString('subscriber');
  if (res.ok) {
    app.db().newQuery("UPDATE sends SET status = 'sent', sent_at = {:t}, error = '', claim = '', message_id = {:m} WHERE id = {:id}").bind({ t: now, m: String(res.id || '').slice(0, 300), id: row.id }).execute();
    if (sub) app.db().newQuery('UPDATE subscribers SET last_sent_at = {:t}, sent_count = COALESCE(sent_count, 0) + 1 WHERE id = {:id}').bind({ t: now, id: sub }).execute();
    app.db().newQuery('UPDATE issues SET sent_count = COALESCE(sent_count, 0) + 1 WHERE id = {:id}').bind({ id: issue }).execute();
    return 'sent';
  }
  if (res.kind === 'recipient') {
    app.db().newQuery("UPDATE sends SET status = 'bounced', error = {:e}, claim = '' WHERE id = {:id}").bind({ e: res.error.slice(0, 1000), id: row.id }).execute();
    app.db().newQuery('UPDATE issues SET bounced_count = COALESCE(bounced_count, 0) + 1 WHERE id = {:id}').bind({ id: issue }).execute();
    if (sub) {
      app.db().newQuery("UPDATE subscribers SET status = 'bounced', bounced_at = {:t}, bounce_reason = {:e} WHERE id = {:id} AND status = 'subscribed'").bind({ t: now, e: res.error.slice(0, 400), id: sub }).execute();
      require(`${__hooks}/lib_events.js`).log(app, 'bounced', { subscriber: sub, issue: issue, send: row.id, detail: res.error.slice(0, 400) });
    }
    return 'bounced';
  }
  if (res.kind === 'message' || (res.kind === 'temporary' && row.getInt('attempts') >= 3)) {
    app.db().newQuery("UPDATE sends SET status = 'failed', error = {:e}, claim = '' WHERE id = {:id}").bind({ e: res.error.slice(0, 1000), id: row.id }).execute();
    app.db().newQuery('UPDATE issues SET failed_count = COALESCE(failed_count, 0) + 1 WHERE id = {:id}').bind({ id: issue }).execute();
    return 'failed';
  }
  // Not this person's fault (auth, limit, network): back to the queue.
  app.db().newQuery("UPDATE sends SET status = 'queued', error = {:e}, claim = '' WHERE id = {:id}").bind({ e: res.error.slice(0, 1000), id: row.id }).execute();
  return 'requeued';
}

/** Release rows a stopped pump left claimed. */
function release(app, rows) {
  for (const r of rows) {
    app.db().newQuery("UPDATE sends SET status = 'queued', claim = '', attempts = MAX(attempts - 1, 0) WHERE id = {:id} AND status = 'sending'").bind({ id: r.id }).execute();
  }
}

function finishIfDone(app, issueId) {
  const u = U();
  const left = u.count(app, "SELECT COUNT(*) AS n FROM sends WHERE issue = {:i} AND status IN ('queued','sending')", { i: issueId });
  const rec = u.byId(app, 'issues', issueId);
  if (!rec || left > 0 || rec.getString('kind') === 'welcome') return false;
  if (rec.getString('status') !== 'sending') return false;
  const by = {};
  for (const r of u.rows(app, 'SELECT status, COUNT(*) AS n FROM sends WHERE issue = {:i} GROUP BY status', { status: '', n: 0 }, { i: issueId })) by[r.status] = r.n;
  rec.set('status', 'sent');
  rec.set('sent_at', u.pbTime());
  rec.set('sent_count', by.sent || 0);
  rec.set('failed_count', by.failed || 0);
  rec.set('bounced_count', by.bounced || 0);
  rec.set('wait_until', '');
  rec.set('error', by.failed ? u.plural(by.failed, 'email') + ' could not be sent.' : '');
  app.save(rec);
  if (u.count(app, "SELECT COUNT(*) AS n FROM sends WHERE status IN ('queued','sending')") === 0) require(`${__hooks}/lib_jobs.js`).settle(app, 'delivery', issueId, 'done', 'All emails were handed over.');
  if (require(`${__hooks}/lib_settings.js`).row(app).getBool('auto_check_replies')) {
    require(`${__hooks}/lib_jobs.js`).ask(app, null, { kind: 'replies', issue: '', brief: '"' + (rec.getString('subject') || 'An issue') + '" finished sending. Check the inbox for unsubscribe requests, bounces and spam complaints.' });
  }
  return true;
}

function setIssue(app, id, fields) {
  const rec = U().byId(app, 'issues', id);
  if (!rec) return;
  for (const k of Object.keys(fields)) rec.set(k, fields[k]);
  app.save(rec);
}

/**
 * Send queued emails for up to budgetMs. Answers what it did. Safe to call
 * from the cron and from a screen at the same time.
 */
function pump(app, budgetMs) {
  const u = U();
  const t0 = Date.now();
  const done = { sent: 0, failed: 0, bounced: 0, waiting: '' };
  startDue(app);
  recover(app);
  const ch = Mail().channel(app);
  if (!ch || ch.kind === 'agent') return done;
  const store = app.store();
  const busy = store.get('nl.pump');
  if (busy && Date.now() - busy < 55000) return done;
  store.set('nl.pump', Date.now());
  try {
    const settings = require(`${__hooks}/lib_settings.js`).row(app);
    const welcomeOn = settings.getBool('welcome_on');
    const rows = u.rows(
      app,
      "SELECT DISTINCT s.issue AS id, i.kind AS kind, i.wait_until AS wait FROM sends s JOIN issues i ON i.id = s.issue WHERE s.status = 'queued' AND (i.status = 'sending' OR i.kind = 'welcome') ORDER BY i.kind DESC, i.started_at",
      { id: '', kind: '', wait: '' },
    );
    const paceMs = Math.max(0, Math.round(Mail().paceOf(ch) * 1000));
    let used = sentLast24h(app);
    for (const it of rows) {
      if (it.kind === 'welcome' && !welcomeOn) continue;
      if (u.ms(it.wait) > Date.now()) {
        done.waiting = u.iso(it.wait);
        continue;
      }
      const rec = u.byId(app, 'issues', it.id);
      if (!rec) continue;
      const ctx = context(app, rec, { mode: '' });
      let stopIssue = false;
      while (!stopIssue && Date.now() - t0 < budgetMs) {
        const left = ch.daily_limit - used;
        if (left <= 0) {
          const until = nextFreeSlot(app, ch.daily_limit);
          setIssue(app, it.id, { wait_until: u.pbTime(until), error: '' });
          done.waiting = new Date(until).toISOString();
          return done;
        }
        const batch = Math.max(1, Math.min(left, paceMs > 0 ? Math.max(1, Math.floor((budgetMs - (Date.now() - t0)) / Math.max(paceMs, 400))) : 20, 20));
        const claimed = claim(app, it.id, batch, 'pump');
        if (claimed.length === 0) break;
        for (let k = 0; k < claimed.length; k++) {
          const row = claimed[k];
          // Keep the channel's pace across pumps.
          const last = store.get('nl.lastSend') || 0;
          const wait = last + paceMs - Date.now();
          if (wait > 0) {
            if (Date.now() - t0 + wait > budgetMs) {
              release(app, claimed.slice(k));
              stopIssue = true;
              break;
            }
            sleep(wait);
          }
          const sub = row.getString('subscriber') ? u.byId(app, 'subscribers', row.getString('subscriber')) : null;
          if (sub && ['unsubscribed', 'bounced', 'complained'].indexOf(sub.getString('status')) >= 0) {
            app.db().newQuery("UPDATE sends SET status = 'skipped', error = {:e}, claim = '' WHERE id = {:id}").bind({ e: 'They ' + (sub.getString('status') === 'unsubscribed' ? 'unsubscribed' : sub.getString('status')) + ' before this email went out.', id: row.id }).execute();
            continue;
          }
          const person = personOf(app, sub) || { first_name: '', last_name: '', email: row.getString('email'), fields: {} };
          const r = renderFor(app, ctx, person, row.getString('token'));
          const msg = message(app, ctx, r, { email: row.getString('email'), name: row.getString('name') });
          store.set('nl.lastSend', Date.now());
          const res = Mail().deliver(app, ch, msg);
          const outcome = recordResult(app, row, res);
          if (outcome === 'sent') {
            done.sent += 1;
            used += 1;
            if (it.kind === 'welcome' && sub) require(`${__hooks}/lib_events.js`).log(app, 'welcomed', { subscriber: sub.id, issue: it.id, send: row.id });
          } else if (outcome === 'bounced') done.bounced += 1;
          else if (outcome === 'failed') done.failed += 1;
          else {
            // The channel itself has a problem: stop this issue and say why.
            release(app, claimed.slice(k + 1));
            Mail().noteError(app, res.message || res.error);
            if (res.kind === 'auth' || res.kind === 'config') {
              if (it.kind === 'welcome') setIssue(app, it.id, { error: res.error });
              else setIssue(app, it.id, { status: 'paused', error: res.error });
            } else {
              const daily = /daily/i.test(res.error);
              const until = Date.now() + (daily ? 24 * 3600000 : res.kind === 'limit' ? 15 * 60000 : 2 * 60000);
              setIssue(app, it.id, { wait_until: u.pbTime(until), error: res.error });
              done.waiting = new Date(until).toISOString();
            }
            stopIssue = true;
            break;
          }
        }
      }
      if (!stopIssue) {
        if (u.ms(rec.getString('wait_until')) || rec.getString('error')) {
          const fresh = u.byId(app, 'issues', it.id);
          if (fresh && fresh.getString('status') === 'sending' && (fresh.getString('wait_until') !== '' || /slow down|reach|try again|Could not reach/i.test(fresh.getString('error')))) {
            fresh.set('wait_until', '');
            fresh.set('error', '');
            app.save(fresh);
          }
        }
        finishIfDone(app, it.id);
      }
      if (Date.now() - t0 >= budgetMs) break;
    }
    // Issues with nothing queued left (all claimed rows answered) finish too.
    for (const r of app.findRecordsByFilter('issues', "status = 'sending'", '', 20, 0)) finishIfDone(app, r.id);
  } finally {
    store.remove('nl.pump');
  }
  if (done.sent + done.failed + done.bounced > 0) u.pulse(app, 'app', '');
  return done;
}

/** Claimed rows nobody answered: failed (never sent twice without the person). */
function recover(app) {
  const u = U();
  const ch = Mail().channel(app);
  const minutes = ch && ch.kind === 'agent' ? 120 : 10;
  const stale = app.findRecordsByFilter('sends', "status = 'sending' && claimed_at != '' && claimed_at < {:t}", '', 500, 0, { t: u.pbTime(Date.now() - minutes * 60000) });
  const touched = {};
  for (const r of stale) {
    r.set('status', 'failed');
    r.set('claim', '');
    r.set('error', ch && ch.kind === 'agent' ? 'Your agent took this email but never said whether it was sent. Retry to send it again.' : 'Sending stopped before the server answered for this email. Retry to send it again.');
    app.save(r);
    touched[r.getString('issue')] = (touched[r.getString('issue')] || 0) + 1;
  }
  for (const id of Object.keys(touched)) {
    app.db().newQuery('UPDATE issues SET failed_count = COALESCE(failed_count, 0) + {:n} WHERE id = {:id}').bind({ n: touched[id], id: id }).execute();
    finishIfDone(app, id);
  }
  return stale.length;
}

/* ----------------------------------------------------- the agent channel */

/**
 * The agent's next batch: up to `limit` emails, each ready to send (from,
 * to, subject, html, text, headers, inline images as base64, and `raw`: the
 * whole MIME message as base64url, which Gmail's API takes as it is).
 */
function agentNext(app, e, p) {
  const u = U();
  const ch = Mail().channel(app);
  if (!ch || ch.kind !== 'agent') throw u.fail(409, 'Sending is not set to "Your AI agent", so the app sends these itself.');
  startDue(app);
  recover(app);
  const limit = u.int(p, 'limit', 10, 1, 50);
  const issueId = u.str(p, 'issue', '');
  const rows = u.rows(app, "SELECT DISTINCT s.issue AS id FROM sends s JOIN issues i ON i.id = s.issue WHERE s.status = 'queued' AND (i.status = 'sending' OR i.kind = 'welcome')" + (issueId ? ' AND s.issue = {:i}' : '') + ' ORDER BY i.started_at LIMIT 1', { id: '' }, { i: issueId });
  if (rows.length === 0) {
    const waiting = u.count(app, "SELECT COUNT(*) AS n FROM sends WHERE status = 'sending'");
    return { emails: [], done: waiting === 0, note: waiting ? waiting + ' emails you took are waiting for delivery.report.' : 'Nothing left to send.' };
  }
  const used = sentLast24h(app);
  const left = ch.daily_limit - used;
  if (left <= 0) return { emails: [], done: false, note: 'The daily limit (' + ch.daily_limit + ' emails a day) is reached. Come back after ' + new Date(nextFreeSlot(app, ch.daily_limit)).toISOString() + '.' };
  const rec = u.byId(app, 'issues', rows[0].id);
  const ctx = context(app, rec, { mode: '' });
  const claimed = claim(app, rec.id, Math.min(limit, left), 'agent');
  const M = require(`${__hooks}/lib_mime.js`);
  const raw = u.bool(p, 'raw', true);
  const emails = [];
  for (const row of claimed) {
    const sub = row.getString('subscriber') ? u.byId(app, 'subscribers', row.getString('subscriber')) : null;
    if (sub && ['unsubscribed', 'bounced', 'complained'].indexOf(sub.getString('status')) >= 0) {
      app.db().newQuery("UPDATE sends SET status = 'skipped', error = 'They left before this email went out.', claim = '' WHERE id = {:id}").bind({ id: row.id }).execute();
      continue;
    }
    const person = personOf(app, sub) || { first_name: '', last_name: '', email: row.getString('email'), fields: {} };
    const r = renderFor(app, ctx, person, row.getString('token'));
    const msg = message(app, ctx, r, { email: row.getString('email'), name: row.getString('name') });
    const inline = inlineFiles(msg);
    const item = { send: row.id, to: msg.to, to_name: msg.to_name, from: msg.from, from_name: msg.from_name, reply_to: msg.reply_to, subject: msg.subject, headers: msg.headers, text: msg.text, html: msg.html, inline_images: inline };
    if (raw) {
      const mime = M.newsletter({ from_name: msg.from_name, from: msg.from, to: msg.to, to_name: msg.to_name, reply_to: msg.reply_to, subject: msg.subject, text: msg.text, html: msg.html, headers: msg.headers, inline: inline.map((f) => ({ cid: f.cid, type: f.type, name: f.cid, bytes: M.decodeBase64(f.base64) })) });
      item.raw = M.base64url(mime);
      delete item.html;
      delete item.text;
      delete item.inline_images;
    }
    emails.push(item);
  }
  require(`${__hooks}/lib_jobs.js`).settle(app, 'delivery', rec.id, 'working', '');
  return { issue: rec.id, subject: rec.getString('subject'), emails: emails, left: u.count(app, "SELECT COUNT(*) AS n FROM sends WHERE issue = {:i} AND status = 'queued'", { i: rec.id }) };
}

/** results: [{ send, ok, error, bounced }]: what happened to each email the agent took. */
function agentReport(app, e, p) {
  const u = U();
  const list = u.list(p, 'results', '[{"send":"{id}","ok":true}]');
  if (!list || list.length === 0) throw u.fail(400, 'results is required: [{"send":"{id}","ok":true}] for every email you took');
  const out = { sent: 0, failed: 0, bounced: 0, unknown: [] };
  const issues = {};
  for (const r of list) {
    const row = u.byId(app, 'sends', String((r && r.send) || ''));
    if (!row || row.getString('status') !== 'sending') {
      out.unknown.push(String((r && r.send) || ''));
      continue;
    }
    issues[row.getString('issue')] = true;
    const ok = r.ok === true || r.ok === 'true';
    const res = ok ? { ok: true, id: String(r.id || '') } : { ok: false, kind: r.bounced === true || r.bounced === 'true' ? 'recipient' : 'message', error: String(r.error || 'Your agent could not send it.').slice(0, 900) };
    const outcome = recordResult(app, row, res);
    if (outcome === 'sent') out.sent += 1;
    else if (outcome === 'bounced') out.bounced += 1;
    else out.failed += 1;
    if (ok && row.getString('subscriber')) {
      const iss = u.byId(app, 'issues', row.getString('issue'));
      if (iss && iss.getString('kind') === 'welcome') require(`${__hooks}/lib_events.js`).log(app, 'welcomed', { subscriber: row.getString('subscriber'), issue: iss.id, send: row.id });
    }
  }
  for (const id of Object.keys(issues)) finishIfDone(app, id);
  // Emails the agent delivered prove its email tool works.
  if (out.sent > 0) {
    const ch = Mail().channel(app);
    if (ch && ch.kind === 'agent' && ch.verified_at === '') Mail().markVerified(app);
  }
  return out;
}

/* ------------------------------------------- welcome and confirm emails */

/** Queue the welcome email for a new subscriber (when it is on). */
function queueWelcome(app, sub) {
  const u = U();
  const S = require(`${__hooks}/lib_settings.js`);
  if (!S.row(app).getBool('welcome_on')) return false;
  const w = u.findOne(app, 'issues', "kind = 'welcome'", {});
  if (!w) return false;
  if (u.findOne(app, 'sends', 'issue = {:i} && subscriber = {:s}', { i: w.id, s: sub.id })) return false;
  // Clicks are counted against the welcome's link list: add links the email
  // has now, at the end (emails already sent keep their link numbers).
  const have = u.getJson(w, 'links') || [];
  const more = collectLinks(app, w).filter((l) => have.indexOf(l) < 0);
  if (more.length) app.db().newQuery('UPDATE issues SET links = {:l} WHERE id = {:id}').bind({ l: JSON.stringify(have.concat(more)), id: w.id }).execute();
  const rec = new Record(app.findCollectionByNameOrId('sends'));
  rec.set('issue', w.id);
  rec.set('subscriber', sub.id);
  rec.set('email', sub.getString('email'));
  rec.set('name', (sub.getString('first_name') + ' ' + sub.getString('last_name')).trim());
  rec.set('status', 'queued');
  rec.set('token', u.token());
  rec.set('attempts', 0);
  app.save(rec);
  app.db().newQuery('UPDATE issues SET recipients_count = COALESCE(recipients_count, 0) + 1 WHERE id = {:id}').bind({ id: w.id }).execute();
  const ch = Mail().channel(app);
  if (ch && ch.kind === 'agent') require(`${__hooks}/lib_jobs.js`).ask(app, null, { kind: 'delivery', issue: w.id, brief: 'Send the welcome email to a new subscriber.' });
  return true;
}

/**
 * The double opt-in email, sent right away (it is one email to one person who
 * just asked for it). Needs a channel the app sends through itself.
 */
function sendConfirm(app, sub) {
  const u = U();
  const S = require(`${__hooks}/lib_settings.js`);
  const settings = S.row(app);
  const base = S.publicBase(settings);
  const ch = Mail().channel(app);
  if (!base || !ch || ch.kind === 'agent') return { ok: false, error: 'No direct sending channel' };
  const name = settings.getString('newsletter_name') || settings.getString('sender_name') || 'our newsletter';
  const B = require(`${__hooks}/lib_blocks.js`);
  const blocks = B.normalize([
    { type: 'heading', text: 'Confirm your subscription', level: 2 },
    { type: 'text', html: 'Please confirm that you want to get ' + B.escText(name) + '.' },
    { type: 'button', label: 'Yes, subscribe me', url: base + '/nl/c/' + sub.getString('token'), align: 'left' },
    { type: 'text', size: 'small', html: 'If you did not sign up, ignore this email and you will not hear from us.' },
  ]).blocks;
  const R = require(`${__hooks}/lib_render.js`);
  const design = S.brand(settings);
  const ctxSettings = S.renderContext(app);
  const person = personOf(app, sub);
  const r = R.render({ subject: 'Confirm your subscription', preheader: 'One click and you are in.', blocks: blocks, design: design, settings: ctxSettings, person: person, image: require(`${__hooks}/lib_assets.js`).resolver(app, 'public', base), links: {} });
  const from = ch.from_email || settings.getString('sender_email');
  const res = Mail().deliver(app, ch, { from: from, from_name: settings.getString('sender_name') || name, to: sub.getString('email'), to_name: '', reply_to: settings.getString('reply_to'), subject: 'Confirm your subscription to ' + name, html: r.html, text: r.text, headers: {}, inline: [] });
  if (!res.ok) Mail().noteError(app, res.message || res.error);
  return res;
}

/** The screens pump while someone watches a send (a few seconds of work). */
function pumpOp(app, p) {
  require(`${__hooks}/lib_jobs.js`).refire(app);
  const done = pump(app, 8000);
  const I = require(`${__hooks}/lib_issues.js`);
  const sending = app.findRecordsByFilter('issues', "status = 'sending' || status = 'paused' || (status = 'scheduled' && scheduled_at <= {:t})", '', 10, 0, { t: U().pbTime(Date.now() + 15000) });
  return { done: done, issues: sending.map((r) => I.shape(app, r, false)) };
}

module.exports = {
  pumpOp: pumpOp,
  context: context,
  renderFor: renderFor,
  message: message,
  inlineFiles: inlineFiles,
  start: start,
  startDue: startDue,
  pump: pump,
  recover: recover,
  agentNext: agentNext,
  agentReport: agentReport,
  queueWelcome: queueWelcome,
  sendConfirm: sendConfirm,
  sentLast24h: sentLast24h,
  slugify: slugify,
};
