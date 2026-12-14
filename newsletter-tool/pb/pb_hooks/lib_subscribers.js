/// <reference path="../pb_data/types.d.ts" />
/**
 * Subscribers: the list, a person's profile, adding (one, many, or from a
 * CSV), tags and custom fields, unsubscribes, bounces and complaints.
 *
 * Statuses: pending (signed up, has not confirmed yet), subscribed,
 * unsubscribed, bounced, complained. Only `subscribed` people get issues.
 * Someone who unsubscribed, bounced or complained is never subscribed again
 * by an import or by adding them again; only the person running the app can
 * do that, on purpose (subscribers.update --status subscribed --consent "...").
 */

const STATUSES = ['pending', 'subscribed', 'unsubscribed', 'bounced', 'complained'];
const SUPPRESSED = ['unsubscribed', 'bounced', 'complained'];

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function E() {
  return require(`${__hooks}/lib_events.js`);
}

function parseJson(text, dflt) {
  if (!text) return dflt;
  try {
    const v = JSON.parse(text);
    return v === null || v === undefined ? dflt : v;
  } catch {
    return dflt;
  }
}

/** Every subscriber as a plain object (one SQL query; for filters, segments and audiences). */
function allRows(app) {
  const u = U();
  const rows = u.rows(
    app,
    'SELECT id, email, first_name, last_name, status, tags, fields, source, joined_at, created, last_opened_at, last_clicked_at, last_sent_at, open_count, click_count, sent_count FROM subscribers',
    { id: '', email: '', first_name: '', last_name: '', status: '', tags: '', fields: '', source: '', joined_at: '', created: '', last_opened_at: '', last_clicked_at: '', last_sent_at: '', open_count: 0, click_count: 0, sent_count: 0 },
  );
  return rows.map((r) => {
    const tags = parseJson(r.tags, []);
    return {
      id: r.id,
      email: r.email,
      first_name: r.first_name,
      last_name: r.last_name,
      status: r.status || 'subscribed',
      tags: Array.isArray(tags) ? tags.map(String) : [],
      fields: parseJson(r.fields, {}) || {},
      source: r.source,
      joined_ms: u.ms(r.joined_at || r.created),
      opened_ms: u.ms(r.last_opened_at),
      clicked_ms: u.ms(r.last_clicked_at),
      sent_ms: u.ms(r.last_sent_at),
      open_count: r.open_count,
      click_count: r.click_count,
      sent_count: r.sent_count,
    };
  });
}

function rowShape(s) {
  return {
    id: s.id,
    email: s.email,
    first_name: s.first_name,
    last_name: s.last_name,
    name: (s.first_name + ' ' + s.last_name).trim(),
    status: s.status,
    tags: s.tags,
    source: s.source,
    joined: s.joined_ms ? new Date(s.joined_ms).toISOString() : '',
    last_opened: s.opened_ms ? new Date(s.opened_ms).toISOString() : '',
    last_clicked: s.clicked_ms ? new Date(s.clicked_ms).toISOString() : '',
    emails_sent: s.sent_count,
    opens: s.open_count,
    clicks: s.click_count,
  };
}

function recShape(rec) {
  const u = U();
  return {
    id: rec.id,
    email: rec.getString('email'),
    first_name: rec.getString('first_name'),
    last_name: rec.getString('last_name'),
    name: (rec.getString('first_name') + ' ' + rec.getString('last_name')).trim(),
    status: rec.getString('status'),
    tags: u.getJson(rec, 'tags') || [],
    fields: u.getJson(rec, 'fields') || {},
    source: rec.getString('source'),
    consent: rec.getString('consent'),
    notes: rec.getString('notes'),
    joined: u.iso(rec.getString('joined_at') || rec.getString('created')),
    confirmed: u.iso(rec.getString('confirmed_at')),
    unsubscribed: u.iso(rec.getString('unsubscribed_at')),
    unsubscribe_reason: rec.getString('unsub_reason'),
    bounced: u.iso(rec.getString('bounced_at')),
    bounce_reason: rec.getString('bounce_reason'),
    last_sent: u.iso(rec.getString('last_sent_at')),
    last_opened: u.iso(rec.getString('last_opened_at')),
    last_clicked: u.iso(rec.getString('last_clicked_at')),
    emails_sent: rec.getInt('sent_count'),
    opens: rec.getInt('open_count'),
    clicks: rec.getInt('click_count'),
  };
}

/** The filter a list, bulk action or export applies. */
function filterFrom(app, p) {
  const u = U();
  const status = u.oneOf(p, 'status', STATUSES.concat(['all', 'active']), 'all');
  const tag = u.str(p, 'tag', '');
  const search = u.str(p, 'search', '').toLowerCase();
  const source = u.str(p, 'source', '');
  const segId = u.str(p, 'segment', '');
  let seg = null;
  if (segId) {
    const rec = u.must(app, 'segments', segId, 'segment');
    seg = require(`${__hooks}/lib_segments.js`).matcher(rec.getString('match') || 'all', u.getJson(rec, 'rules') || []);
  }
  return (s) => {
    if (status === 'active' && s.status !== 'subscribed') return false;
    if (status !== 'all' && status !== 'active' && s.status !== status) return false;
    if (tag && !s.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return false;
    if (source && s.source !== source) return false;
    if (search) {
      const hay = (s.email + ' ' + s.first_name + ' ' + s.last_name).toLowerCase();
      if (hay.indexOf(search) < 0) return false;
    }
    if (seg && !seg(s)) return false;
    return true;
  };
}

function list(app, p) {
  const u = U();
  const all = allRows(app);
  const keep = filterFrom(app, p);
  const sort = u.oneOf(p, 'sort', ['newest', 'oldest', 'email', 'name', 'active'], 'newest');
  const rows = all.filter(keep);
  const cmp = {
    newest: (a, b) => b.joined_ms - a.joined_ms,
    oldest: (a, b) => a.joined_ms - b.joined_ms,
    email: (a, b) => (a.email < b.email ? -1 : a.email > b.email ? 1 : 0),
    name: (a, b) => ((a.first_name + a.last_name).toLowerCase() < (b.first_name + b.last_name).toLowerCase() ? -1 : 1),
    active: (a, b) => Math.max(b.opened_ms, b.clicked_ms) - Math.max(a.opened_ms, a.clicked_ms),
  }[sort];
  rows.sort(cmp);
  const limit = u.int(p, 'limit', 100, 1, 1000);
  const offset = u.int(p, 'offset', 0, 0, 10000000);
  const counts = { all: all.length };
  for (const s of STATUSES) counts[s] = 0;
  const tagCount = {};
  const fieldNames = [];
  const sources = {};
  for (const s of all) {
    counts[s.status] = (counts[s.status] || 0) + 1;
    for (const t of s.tags) tagCount[t] = (tagCount[t] || 0) + 1;
    for (const k of Object.keys(s.fields || {})) if (fieldNames.indexOf(k) < 0) fieldNames.push(k);
    if (s.source) sources[s.source] = (sources[s.source] || 0) + 1;
  }
  return {
    subscribers: rows.slice(offset, offset + limit).map(rowShape),
    total: rows.length,
    counts: counts,
    tags: Object.keys(tagCount)
      .sort((a, b) => tagCount[b] - tagCount[a] || (a < b ? -1 : 1))
      .map((t) => ({ name: t, count: tagCount[t] })),
    fields: fieldNames.sort(),
    sources: Object.keys(sources).map((k) => ({ name: k, count: sources[k] })),
  };
}

function find(app, p) {
  const u = U();
  const id = u.str(p, 'subscriber', '') || u.str(p, 'id', '');
  if (id) {
    if (u.isEmail(id.toLowerCase())) return byEmail(app, id.toLowerCase());
    return u.byId(app, 'subscribers', id);
  }
  const email = u.str(p, 'email', '').toLowerCase();
  if (email) return byEmail(app, email);
  const token = u.str(p, 'token', '');
  if (token) return byToken(app, token);
  return null;
}

function byEmail(app, email) {
  try {
    return app.findFirstRecordByFilter('subscribers', 'email = {:e}', { e: String(email).toLowerCase() });
  } catch {
    return null;
  }
}

/** A subscriber from their own token, or from the token of one email they were sent. */
function byToken(app, token) {
  const u = U();
  if (!/^[A-Za-z0-9]{16,40}$/.test(token)) return null;
  const s = u.byToken(app, 'subscribers', token);
  if (s) return s;
  const send = u.byToken(app, 'sends', token);
  if (send && send.getString('subscriber')) return u.byId(app, 'subscribers', send.getString('subscriber'));
  if (send) return byEmail(app, send.getString('email'));
  return null;
}

function must(app, p) {
  const s = find(app, p);
  if (!s) throw U().fail(404, 'No subscriber matches ' + JSON.stringify(U().str(p, 'subscriber', '') || U().str(p, 'email', '') || U().str(p, 'token', '')));
  return s;
}

function get(app, p) {
  const s = must(app, p);
  const u = U();
  const sends = app.findRecordsByFilter('sends', 'subscriber = {:s}', '-created', 50, 0, { s: s.id });
  const issues = {};
  const received = sends.map((r) => {
    const iid = r.getString('issue');
    if (issues[iid] === undefined) {
      const i = u.byId(app, 'issues', iid);
      issues[iid] = i ? i.getString('subject') || 'Untitled issue' : '';
    }
    return {
      issue: iid,
      subject: issues[iid],
      status: r.getString('status'),
      sent_at: u.iso(r.getString('sent_at')),
      opened: r.getString('opened_at') !== '',
      clicked: r.getString('clicked_at') !== '',
      error: r.getString('error'),
    };
  });
  return { subscriber: recShape(s), timeline: E().timeline(app, s.id, 100), issues: received };
}

/* --------------------------------------------------------------- writes */

function cleanFields(obj) {
  const out = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const k of Object.keys(obj)) {
    const key = String(k)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    if (key === '' || ['email', 'first_name', 'last_name', 'name', 'unsubscribe_url', 'newsletter'].indexOf(key) >= 0) continue;
    const v = obj[k];
    if (v === null || v === undefined) continue;
    out[key] = String(v).slice(0, 500);
  }
  return out;
}

function mergeTags(a, b) {
  const out = (a || []).slice();
  for (const t of b || []) if (!out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  return out;
}

/**
 * Add one person, or update them when the email is already on the list
 * (names given replace, tags and fields merge). Answers { subscriber, created,
 * kept_status } — kept_status is set when someone who left was not
 * subscribed again.
 */
function upsert(app, data, by, mods) {
  const u = (mods && mods.u) || U();
  const ev = (mods && mods.ev) || E();
  const email = String(data.email || '')
    .trim()
    .toLowerCase();
  if (!u.isEmail(email)) throw u.fail(422, '"' + email + '" is not an email address');
  let rec = byEmail(app, email);
  const created = !rec;
  let keptStatus = '';
  if (!rec) {
    rec = new Record(app.findCollectionByNameOrId('subscribers'));
    rec.set('email', email);
    rec.set('token', u.token());
    rec.set('status', data.status || 'subscribed');
    rec.set('source', data.source || (by === 'agent' ? 'agent' : 'manual'));
    rec.set('joined_at', data.joined_ms ? u.pbTime(data.joined_ms) : u.pbTime());
    rec.set('tags', data.tags || []);
    rec.set('fields', cleanFields(data.fields));
    rec.set('consent', String(data.consent || '').slice(0, 300));
    if ((data.status || 'subscribed') === 'subscribed') rec.set('confirmed_at', u.pbTime());
  } else {
    rec.set('tags', mergeTags(u.getJson(rec, 'tags') || [], data.tags || []));
    rec.set('fields', Object.assign({}, u.getJson(rec, 'fields') || {}, cleanFields(data.fields)));
    if (data.status && data.status !== rec.getString('status')) {
      if (SUPPRESSED.indexOf(rec.getString('status')) >= 0) keptStatus = rec.getString('status');
      else if (rec.getString('status') === 'pending' && data.status === 'subscribed') {
        rec.set('status', 'subscribed');
        rec.set('confirmed_at', u.pbTime());
      }
    }
  }
  if (data.first_name !== undefined && String(data.first_name).trim() !== '') rec.set('first_name', String(data.first_name).trim().slice(0, 100));
  if (data.last_name !== undefined && String(data.last_name).trim() !== '') rec.set('last_name', String(data.last_name).trim().slice(0, 100));
  if (data.notes !== undefined && String(data.notes).trim() !== '') rec.set('notes', String(data.notes).slice(0, 2000));
  app.save(rec);
  if (created) ev.log(app, 'joined', { subscriber: rec.id, detail: data.event_detail || sourceText(rec.getString('source')), by: by });
  return { rec: rec, created: created, kept_status: keptStatus };
}

function sourceText(source) {
  return { manual: 'Added by you', agent: 'Added by your agent', import: 'Imported', form: 'Signed up on the form', reply: 'Asked by email' }[source] || source || '';
}

/** Split "Ada Lovelace" when only a full name is given. */
function names(p) {
  const u = U();
  let first = u.str(p, 'first_name', undefined);
  let last = u.str(p, 'last_name', undefined);
  const full = u.str(p, 'name', '');
  if (first === undefined && last === undefined && full !== '') {
    const i = full.indexOf(' ');
    first = i < 0 ? full : full.slice(0, i);
    last = i < 0 ? '' : full.slice(i + 1).trim();
  }
  return { first: first, last: last };
}

function add(app, e, p) {
  const u = U();
  const n = names(p);
  const by = u.actor(e);
  const r = upsert(
    app,
    {
      email: u.email(p, 'email', true),
      first_name: n.first,
      last_name: n.last,
      tags: u.words(p, 'tags') || [],
      fields: u.obj(p, 'fields', '{"company":"Acme"}'),
      notes: u.str(p, 'notes', undefined),
      consent: u.str(p, 'consent', '') || (by === 'agent' ? 'Added by the agent' : 'Added by you'),
      source: u.str(p, 'source', '') || undefined,
      status: 'subscribed',
    },
    by,
  );
  let note = '';
  if (r.kept_status) note = r.rec.getString('email') + ' had ' + (r.kept_status === 'unsubscribed' ? 'unsubscribed' : r.kept_status === 'bounced' ? 'bounced' : 'complained') + ', so they stay off the list. Open their profile to subscribe them again.';
  return { subscriber: recShape(r.rec), created: r.created, note: note };
}

function update(app, e, p) {
  const u = U();
  const rec = must(app, p);
  const by = u.actor(e);
  if (u.has(p, 'new_email')) {
    const email = u.email(p, 'new_email', true);
    if (email !== rec.getString('email')) {
      if (byEmail(app, email)) throw u.fail(409, email + ' is already on the list');
      rec.set('email', email);
    }
  }
  if (u.has(p, 'first_name')) rec.set('first_name', u.str(p, 'first_name', '').slice(0, 100));
  if (u.has(p, 'last_name')) rec.set('last_name', u.str(p, 'last_name', '').slice(0, 100));
  if (u.has(p, 'tags')) rec.set('tags', u.words(p, 'tags') || []);
  if (u.has(p, 'fields')) rec.set('fields', cleanFields(u.obj(p, 'fields', '{"company":"Acme"}')));
  if (u.has(p, 'notes')) rec.set('notes', u.str(p, 'notes', '').slice(0, 2000));
  if (u.has(p, 'status')) {
    const st = u.oneOf(p, 'status', ['subscribed', 'unsubscribed'], rec.getString('status'));
    const was = rec.getString('status');
    if (st !== was) {
      if (st === 'subscribed') {
        if (by === 'agent' && SUPPRESSED.indexOf(was) >= 0) throw u.fail(403, 'Only the person can subscribe someone again who ' + (was === 'unsubscribed' ? 'unsubscribed' : was) + '. Ask them to do it in the app.');
        const consent = u.str(p, 'consent', '');
        if (SUPPRESSED.indexOf(was) >= 0 && consent === '') throw u.fail(400, 'consent is required to subscribe someone again: say how they asked to come back');
        rec.set('status', 'subscribed');
        rec.set('confirmed_at', u.pbTime());
        if (consent) rec.set('consent', consent.slice(0, 300));
        rec.set('bounce_reason', '');
        app.save(rec);
        E().log(app, 'resubscribed', { subscriber: rec.id, detail: consent, by: by });
      } else {
        unsubscribeRec(app, rec, { reason: u.str(p, 'reason', '') || (by === 'agent' ? 'Unsubscribed by your agent' : 'Unsubscribed by you'), by: by });
      }
    }
  }
  app.save(rec);
  return { subscriber: recShape(rec) };
}

/** Unsubscribe a record (and credit the issue whose email it came from). */
function unsubscribeRec(app, rec, o) {
  const u = U();
  if (rec.getString('status') === 'unsubscribed') return false;
  rec.set('status', 'unsubscribed');
  rec.set('unsubscribed_at', u.pbTime());
  rec.set('unsub_reason', String(o.reason || '').slice(0, 300));
  app.save(rec);
  let issue = o.issue || '';
  if (o.send) {
    o.send.set('unsubscribed_at', u.pbTime());
    app.save(o.send);
    issue = o.send.getString('issue');
  }
  if (issue) bump(app, issue, 'unsub_count', 1);
  E().log(app, 'unsubscribed', { subscriber: rec.id, issue: issue, send: o.send ? o.send.id : '', detail: o.reason, by: o.by || '' });
  return true;
}

function bump(app, issueId, field, by) {
  try {
    app.db().newQuery('UPDATE issues SET ' + field + ' = COALESCE(' + field + ', 0) + {:n} WHERE id = {:id}').bind({ n: by, id: issueId }).execute();
  } catch (err) {
    console.error('[newsletter] counter failed:', err);
  }
}

/**
 * Unsubscribe by id, email or token (the token in an unsubscribe link or in
 * the subject of an unsubscribe reply).
 */
function unsubscribe(app, e, p) {
  const u = U();
  let send = null;
  const token = u.str(p, 'token', '');
  if (token) send = u.byToken(app, 'sends', token);
  const rec = must(app, p);
  const done = unsubscribeRec(app, rec, { reason: u.str(p, 'reason', '') || (u.fromAgent(e) ? 'Asked by email (handled by your agent)' : 'Unsubscribed by you'), send: send, by: u.actor(e) });
  return { subscriber: recShape(rec), changed: done };
}

/** A bounce or complaint reported later (from the inbox, or a provider). */
function mark(app, e, p, kind) {
  const u = U();
  const rec = must(app, p);
  const reason = u.str(p, 'reason', '').slice(0, 400);
  if (rec.getString('status') === kind) return { subscriber: recShape(rec), changed: false };
  rec.set('status', kind);
  if (kind === 'bounced') {
    rec.set('bounced_at', u.pbTime());
    rec.set('bounce_reason', reason);
  } else {
    rec.set('unsubscribed_at', u.pbTime());
    rec.set('unsub_reason', reason || 'Marked an email as spam');
  }
  app.save(rec);
  // Credit the latest issue they were sent.
  const last = app.findRecordsByFilter('sends', 'subscriber = {:s} && status = "sent"', '-sent_at', 1, 0, { s: rec.id });
  if (last.length) {
    if (kind === 'bounced') {
      last[0].set('status', 'bounced');
      last[0].set('error', reason || 'Bounced after sending');
      app.save(last[0]);
      bump(app, last[0].getString('issue'), 'bounced_count', 1);
      bump(app, last[0].getString('issue'), 'sent_count', -1);
      // Their own counts follow: that email did not arrive.
      app.db()
        .newQuery("UPDATE subscribers SET sent_count = (SELECT COUNT(*) FROM sends WHERE subscriber = {:s} AND status = 'sent'), last_sent_at = COALESCE((SELECT MAX(sent_at) FROM sends WHERE subscriber = {:s} AND status = 'sent'), '') WHERE id = {:s}")
        .bind({ s: rec.id })
        .execute();
    } else bump(app, last[0].getString('issue'), 'complaint_count', 1);
  }
  E().log(app, kind, { subscriber: rec.id, issue: last.length ? last[0].getString('issue') : '', detail: reason, by: u.actor(e) });
  return { subscriber: recShape(rec), changed: true };
}

/** The records a bulk action or export targets: explicit ids, or everyone matching a filter. */
function targets(app, p) {
  const u = U();
  const ids = u.has(p, 'ids') ? u.words(p, 'ids') || [] : null;
  if (ids) {
    const out = [];
    for (const id of ids) {
      const r = u.isEmail(id.toLowerCase()) ? byEmail(app, id.toLowerCase()) : u.byId(app, 'subscribers', id);
      if (r) out.push(r);
    }
    return out;
  }
  if (!u.has(p, 'status') && !u.has(p, 'tag') && !u.has(p, 'search') && !u.has(p, 'segment') && !u.has(p, 'source') && !u.bool(p, 'everyone', false)) {
    throw u.fail(400, 'Name who: ids (a list of ids or emails), or a filter (status, tag, segment, search, source), or everyone=true');
  }
  const keep = filterFrom(app, p);
  const hits = allRows(app).filter(keep);
  return hits.map((s) => u.byId(app, 'subscribers', s.id)).filter(Boolean);
}

function bulk(app, e, p) {
  const u = U();
  const action = u.oneOf(p, 'action', ['tag', 'untag', 'unsubscribe'], '');
  if (action === '') throw u.fail(400, 'action is required: tag, untag or unsubscribe');
  const tags = u.words(p, 'tags') || [];
  if ((action === 'tag' || action === 'untag') && tags.length === 0) throw u.fail(400, 'tags is required, e.g. --tags "vip, beta"');
  const recs = targets(app, p);
  let changed = 0;
  const by = u.actor(e);
  for (const r of recs) {
    if (action === 'tag') {
      const before = u.getJson(r, 'tags') || [];
      const next = mergeTags(before, tags);
      if (next.length !== before.length) {
        r.set('tags', next);
        app.save(r);
        changed += 1;
      }
    } else if (action === 'untag') {
      const before = u.getJson(r, 'tags') || [];
      const low = tags.map((t) => t.toLowerCase());
      const next = before.filter((t) => low.indexOf(String(t).toLowerCase()) < 0);
      if (next.length !== before.length) {
        r.set('tags', next);
        app.save(r);
        changed += 1;
      }
    } else if (action === 'unsubscribe') {
      if (unsubscribeRec(app, r, { reason: u.str(p, 'reason', '') || (by === 'agent' ? 'Unsubscribed by your agent' : 'Unsubscribed by you'), by: by })) changed += 1;
    }
  }
  return { matched: recs.length, changed: changed };
}

function remove(app, e, p) {
  const u = U();
  const recs = targets(app, p);
  for (const r of recs) {
    // Keep issue history counts, but not the person: their sends lose the address.
    app.db().newQuery("UPDATE sends SET email = 'removed@deleted.invalid', name = '', subscriber = '' WHERE subscriber = {:s}").bind({ s: r.id }).execute();
    app.db().newQuery('DELETE FROM events WHERE subscriber = {:s}').bind({ s: r.id }).execute();
    app.delete(r);
  }
  return { deleted: recs.length };
}

/* ------------------------------------------------------------------ tags */

function tags(app) {
  return { tags: list(app, { limit: 1 }).tags };
}

function tagRename(app, e, p) {
  const u = U();
  const from = u.req(p, 'tag', 'vip');
  const to = u.squash(u.req(p, 'to', '"VIP readers"')).slice(0, 60);
  let changed = 0;
  for (const s of allRows(app)) {
    if (!s.tags.some((t) => t.toLowerCase() === from.toLowerCase())) continue;
    const rec = u.byId(app, 'subscribers', s.id);
    const next = [];
    for (const t of s.tags) {
      const v = t.toLowerCase() === from.toLowerCase() ? to : t;
      if (!next.some((x) => x.toLowerCase() === v.toLowerCase())) next.push(v);
    }
    rec.set('tags', next);
    app.save(rec);
    changed += 1;
  }
  return { changed: changed };
}

function tagRemove(app, e, p) {
  const u = U();
  const name = u.req(p, 'tag', 'vip');
  return bulk(app, e, { action: 'untag', tags: name, tag: name });
}

/* ------------------------------------------------------------------- CSV */

/** RFC 4180 CSV (also ; and tab separated), quoted fields with commas, quotes and line breaks. */
function parseCsv(text) {
  const s = String(text || '').replace(/^﻿/, '');
  const firstLine = s.split(/\r?\n/, 1)[0] || '';
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let q = false;
  for (const ch of firstLine) {
    if (ch === '"') q = !q;
    else if (!q && counts[ch] !== undefined) counts[ch] += 1;
  }
  const sep = counts['\t'] > counts[','] && counts['\t'] >= counts[';'] ? '\t' : counts[';'] > counts[','] ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (quoted) {
      if (c === '"') {
        if (s.charAt(i + 1) === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && cell === '') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s.charAt(i + 1) === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

const GUESS = [
  { to: 'email', re: /^(e-?mail( address)?|mail|address)$/i },
  { to: 'first_name', re: /^(first( name)?|firstname|given( name)?|fname|first_name)$/i },
  { to: 'last_name', re: /^(last( name)?|lastname|surname|family( name)?|lname|last_name)$/i },
  { to: 'name', re: /^(name|full ?name|display ?name)$/i },
  { to: 'tags', re: /^(tags?|labels?|groups?|lists?)$/i },
  { to: 'joined', re: /^(joined( on| at)?|join date|created|subscribed( at| on| date)?|sign(ed)? ?up( on| at| date)?|date( added| joined| subscribed)?|opt.?in( date| time)?|created_at|subscribed_at|joined_at)$/i },
  { to: 'status', re: /^(status|state|subscription( status)?)$/i },
];

/** Columns -> fields: email, first_name, last_name, name, tags, joined, status, field:<name>, skip. */
function guessMapping(header, rows) {
  const map = [];
  const used = {};
  header.forEach((h, i) => {
    const name = String(h || '').trim();
    let to = 'skip';
    for (const g of GUESS) {
      if (g.re.test(name) && !used[g.to]) {
        to = g.to;
        break;
      }
    }
    if (to === 'skip' && !used.email && rows.slice(0, 20).some((r) => U().isEmail(String(r[i] || '').trim().toLowerCase()))) to = 'email';
    if (to === 'skip' && name !== '' && !/^\d+$/.test(name)) to = 'field:' + name.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
    if (to !== 'skip' && to.indexOf('field:') !== 0) used[to] = true;
    map.push(to);
  });
  return map;
}

/** Read the CSV the way the import will: header, mapping, and one plan per row. */
function plan(app, p) {
  const u = U();
  const text = u.raw(p, 'csv', '', 20 * 1024 * 1024);
  if (text.trim() === '') throw u.fail(400, 'csv is required: the file’s text (from the CLI: --csv @list.csv)');
  const rows = parseCsv(text);
  if (rows.length === 0) throw u.fail(400, 'The file has no rows.');
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const first = rows[0];
  const looksHeader = !first.some((c) => u.isEmail(String(c).trim().toLowerCase()));
  const hasHeader = u.bool(p, 'has_header', looksHeader);
  const header = hasHeader ? first.map((c) => String(c).trim()) : first.map((_c, i) => 'Column ' + (i + 1));
  while (header.length < width) header.push('Column ' + (header.length + 1));
  const body = hasHeader ? rows.slice(1) : rows;
  let mapping = u.list(p, 'mapping', '["email","first_name","last_name"]');
  if (!mapping) mapping = guessMapping(header, body);
  mapping = header.map((_h, i) => String(mapping[i] || 'skip'));
  for (const m of mapping) {
    if (['email', 'first_name', 'last_name', 'name', 'tags', 'joined', 'status', 'skip'].indexOf(m) < 0 && m.indexOf('field:') !== 0) {
      throw u.fail(400, 'mapping values must be email, first_name, last_name, name, tags, joined, status, field:<name> or skip (got "' + m + '")');
    }
  }
  const emailCol = mapping.indexOf('email');
  if (emailCol < 0) throw u.fail(400, 'Choose which column holds the email address.');
  const existing = {};
  for (const s of allRows(app)) existing[s.email] = s;
  const seen = {};
  const out = [];
  for (let i = 0; i < body.length; i++) {
    const r = body[i];
    const item = { line: i + 1 + (hasHeader ? 1 : 0), email: '', first_name: undefined, last_name: undefined, tags: [], fields: {}, joined_ms: 0, wants: '' };
    mapping.forEach((m, c) => {
      const v = String(r[c] === undefined ? '' : r[c]).trim();
      if (v === '') return;
      if (m === 'email') item.email = v.toLowerCase().replace(/^mailto:/, '');
      else if (m === 'first_name') item.first_name = v;
      else if (m === 'last_name') item.last_name = v;
      else if (m === 'name') {
        const k = v.indexOf(' ');
        if (item.first_name === undefined) item.first_name = k < 0 ? v : v.slice(0, k);
        if (item.last_name === undefined) item.last_name = k < 0 ? '' : v.slice(k + 1).trim();
      } else if (m === 'tags') item.tags = u.words({ t: v.replace(/[;|]/g, ',') }, 't') || [];
      else if (m === 'joined') {
        const t = Date.parse(v);
        if (isFinite(t) && t < Date.now() + 86400000) item.joined_ms = t;
      } else if (m === 'status') item.wants = /unsub|opt.?out|cleaned|bounce|complain/i.test(v) ? 'unsubscribed' : '';
      else if (m.indexOf('field:') === 0) item.fields[m.slice(6)] = v;
    });
    if (!u.isEmail(item.email)) {
      item.outcome = 'invalid';
      item.why = item.email === '' ? 'no email address' : 'not an email address';
    } else if (seen[item.email]) {
      item.outcome = 'duplicate';
      item.why = 'already in this file on line ' + seen[item.email];
    } else {
      seen[item.email] = item.line;
      const ex = existing[item.email];
      if (item.wants === 'unsubscribed') item.outcome = ex ? 'update' : 'left';
      else if (!ex) item.outcome = 'new';
      else if (SUPPRESSED.indexOf(ex.status) >= 0) {
        item.outcome = 'kept_out';
        item.why = ex.status === 'unsubscribed' ? 'unsubscribed earlier' : ex.status === 'bounced' ? 'their email bounced earlier' : 'marked an email as spam earlier';
      } else item.outcome = 'update';
    }
    out.push(item);
  }
  return { header: header, mapping: mapping, has_header: hasHeader, items: out };
}

/** The rows an import leaves out, with why (the first 50). */
function leftOut(items) {
  return items
    .filter((i) => i.why)
    .slice(0, 50)
    .map((i) => ({ line: i.line, value: i.email, why: i.why }));
}

function tally(items) {
  const t = { new: 0, update: 0, kept_out: 0, left: 0, invalid: 0, duplicate: 0 };
  for (const i of items) t[i.outcome] += 1;
  return t;
}

function importPreview(app, p) {
  const pl = plan(app, p);
  return {
    header: pl.header,
    mapping: pl.mapping,
    has_header: pl.has_header,
    rows: pl.items.length,
    counts: tally(pl.items),
    sample: pl.items.slice(0, 8).map((i) => ({ line: i.line, email: i.email, first_name: i.first_name || '', last_name: i.last_name || '', tags: i.tags, outcome: i.outcome })),
    problems: leftOut(pl.items),
  };
}

/**
 * Import. Requires consent=true: the person confirms everyone on the list
 * agreed to get these emails. New people join as subscribed (or unsubscribed
 * when the file says they left, so they are never emailed); people already
 * on the list are updated (names, tags merged, fields); people who left
 * earlier stay out.
 */
function importRun(app, e, p) {
  const u = U();
  if (!u.bool(p, 'consent', false)) throw u.fail(400, 'consent=true is required: everyone in this file agreed to get your emails');
  const pl = plan(app, p);
  const tagsAll = u.words(p, 'tags') || [];
  const updateExisting = u.bool(p, 'update_existing', true);
  // The timeline dates the event; the consent record carries its own readable date.
  const file = u.str(p, 'file_name', '').slice(0, 80);
  const label = 'Imported' + (file ? ' from ' + file : '');
  const d = new Date();
  const onDay = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
  const consentText = 'Confirmed they agreed when imported on ' + onDay + (file ? ' from ' + file : '');
  const by = u.actor(e);
  const t = tally(pl.items);
  let added = 0;
  let updated = 0;
  // One transaction; new people go in with batched INSERTs (a 10,000-row file
  // takes seconds), people already on the list are updated one by one.
  const mods = { u: u, ev: E() };
  app.runInTransaction((tx) => {
    const now = u.pbTime();
    const fresh = pl.items.filter((i) => i.outcome === 'new' || i.outcome === 'left');
    for (let k = 0; k < fresh.length; k += 150) {
      const chunk = fresh.slice(k, k + 150);
      const bind = { now: now, src: 'import', consent: consentText, by: by, detail: label };
      const subRows = [];
      const evRows = [];
      chunk.forEach((i, n) => {
        const id = u.newId();
        const left = i.outcome === 'left';
        const joined = i.joined_ms ? u.pbTime(i.joined_ms) : now;
        bind['i' + n] = id;
        bind['e' + n] = i.email;
        bind['f' + n] = String(i.first_name || '').slice(0, 100);
        bind['l' + n] = String(i.last_name || '').slice(0, 100);
        bind['s' + n] = left ? 'unsubscribed' : 'subscribed';
        bind['t' + n] = JSON.stringify(mergeTags(i.tags, tagsAll));
        bind['x' + n] = JSON.stringify(cleanFields(i.fields));
        bind['k' + n] = u.token();
        bind['j' + n] = joined;
        bind['c' + n] = left ? '' : now;
        bind['u' + n] = left ? now : '';
        bind['r' + n] = left ? 'Unsubscribed before the import' : '';
        bind['v' + n] = u.newId();
        subRows.push('({:i' + n + '}, {:e' + n + '}, {:f' + n + '}, {:l' + n + '}, {:s' + n + '}, {:t' + n + '}, {:x' + n + '}, {:src}, {:k' + n + '}, {:consent}, {:j' + n + '}, {:c' + n + '}, {:u' + n + '}, {:r' + n + '}, {:now}, {:now})');
        evRows.push("({:v" + n + "}, 'joined', {:i" + n + "}, {:detail}, {:by}, {:now})");
      });
      tx.db()
        .newQuery('INSERT INTO subscribers (id, email, first_name, last_name, status, tags, fields, source, token, consent, joined_at, confirmed_at, unsubscribed_at, unsub_reason, created, updated) VALUES ' + subRows.join(', '))
        .bind(bind)
        .execute();
      tx.db()
        .newQuery('INSERT INTO events (id, kind, subscriber, detail, by, created) VALUES ' + evRows.join(', '))
        .bind(bind)
        .execute();
      added += chunk.length;
    }
    for (const i of pl.items) {
      if (i.outcome !== 'update' || !updateExisting) continue;
      const data = { email: i.email, first_name: i.first_name, last_name: i.last_name, tags: mergeTags(i.tags, tagsAll), fields: i.fields, joined_ms: i.joined_ms, source: 'import', consent: consentText, event_detail: label, status: 'subscribed' };
      const r = upsert(tx, data, by, mods);
      if (i.wants === 'unsubscribed') unsubscribeRec(tx, r.rec, { reason: 'Marked as left in the import file', by: by });
      updated += 1;
    }
  });
  return { added: added, updated: updated, kept_out: t.kept_out, invalid: t.invalid, duplicates: t.duplicate, already_left: t.left, left_out: leftOut(pl.items) };
}

function exportCsv(app, p) {
  const u = U();
  const hasFilter = ['status', 'tag', 'search', 'segment', 'source', 'ids'].some((k) => u.has(p, k));
  const recs = hasFilter ? targets(app, p) : app.findRecordsByFilter('subscribers', "id != ''", 'email', 0, 0);
  const fieldNames = [];
  for (const r of recs) for (const k of Object.keys(u.getJson(r, 'fields') || {})) if (fieldNames.indexOf(k) < 0) fieldNames.push(k);
  const esc = (v) => {
    const s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [['email', 'first_name', 'last_name', 'status', 'tags', 'joined', 'source'].concat(fieldNames).join(',')];
  for (const r of recs) {
    const f = u.getJson(r, 'fields') || {};
    lines.push(
      [r.getString('email'), r.getString('first_name'), r.getString('last_name'), r.getString('status'), (u.getJson(r, 'tags') || []).join('; '), u.iso(r.getString('joined_at')).slice(0, 10), r.getString('source')]
        .concat(fieldNames.map((k) => f[k] || ''))
        .map(esc)
        .join(','),
    );
  }
  return { count: recs.length, file_name: 'subscribers-' + new Date().toISOString().slice(0, 10) + '.csv', csv: lines.join('\n') + '\n' };
}

/* -------------------------------------------------------------- audience */

/**
 * The subscribed people an audience reaches. aud: { mode: all | tags |
 * segment, tags: [], exclude_tags: [], segment: id }. Tags match any of them.
 */
function audienceRows(app, aud) {
  const a = aud && typeof aud === 'object' ? aud : { mode: 'all' };
  let rows = allRows(app).filter((s) => s.status === 'subscribed');
  if (a.mode === 'tags') {
    const want = (a.tags || []).map((t) => String(t).toLowerCase());
    rows = rows.filter((s) => s.tags.some((t) => want.indexOf(t.toLowerCase()) >= 0));
  } else if (a.mode === 'segment') {
    const seg = U().byId(app, 'segments', String(a.segment || ''));
    if (!seg) return [];
    const m = require(`${__hooks}/lib_segments.js`).matcher(seg.getString('match') || 'all', U().getJson(seg, 'rules') || []);
    rows = rows.filter(m);
  }
  const ex = (a.exclude_tags || []).map((t) => String(t).toLowerCase());
  if (ex.length) rows = rows.filter((s) => !s.tags.some((t) => ex.indexOf(t.toLowerCase()) >= 0));
  return rows;
}

function cleanAudience(app, raw) {
  const u = U();
  const a = raw && typeof raw === 'object' ? raw : {};
  const mode = ['all', 'tags', 'segment'].indexOf(a.mode) >= 0 ? a.mode : 'all';
  const out = { mode: mode };
  if (mode === 'tags') out.tags = u.words({ t: a.tags || [] }, 't') || [];
  if (mode === 'segment') {
    const seg = u.byId(app, 'segments', String(a.segment || ''));
    if (!seg) throw u.fail(400, 'audience.segment must be a saved segment id (segments.list)');
    out.segment = seg.id;
  }
  const ex = u.words({ t: a.exclude_tags || [] }, 't') || [];
  if (ex.length) out.exclude_tags = ex;
  return out;
}

function audienceText(app, a) {
  if (!a || a.mode === 'all') return 'Everyone';
  let s = '';
  if (a.mode === 'tags') s = (a.tags || []).length ? 'Tagged ' + a.tags.join(' or ') : 'Nobody (no tag chosen)';
  if (a.mode === 'segment') {
    const seg = U().byId(app, 'segments', String(a.segment || ''));
    s = seg ? 'Segment ' + seg.getString('name') : 'A deleted segment';
  }
  if ((a.exclude_tags || []).length) s += ', except ' + a.exclude_tags.join(', ');
  return s;
}

function markBounced(app, e, p) {
  return mark(app, e, p, 'bounced');
}

function markComplained(app, e, p) {
  return mark(app, e, p, 'complained');
}

module.exports = {
  markBounced: markBounced,
  markComplained: markComplained,
  STATUSES: STATUSES,
  SUPPRESSED: SUPPRESSED,
  allRows: allRows,
  list: list,
  get: get,
  find: find,
  byEmail: byEmail,
  byToken: byToken,
  recShape: recShape,
  upsert: upsert,
  add: add,
  update: update,
  unsubscribe: unsubscribe,
  unsubscribeRec: unsubscribeRec,
  mark: mark,
  bulk: bulk,
  remove: remove,
  tags: tags,
  tagRename: tagRename,
  tagRemove: tagRemove,
  parseCsv: parseCsv,
  importPreview: importPreview,
  importRun: importRun,
  exportCsv: exportCsv,
  audienceRows: audienceRows,
  cleanAudience: cleanAudience,
  audienceText: audienceText,
  bump: bump,
};
