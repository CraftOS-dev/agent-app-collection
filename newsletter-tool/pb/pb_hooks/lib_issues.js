/// <reference path="../pb_data/types.d.ts" />
/**
 * Issues: the newsletters themselves. A draft is written (blocks, subject,
 * preview text, design), checked, tested, then sent now or scheduled. While
 * it goes out its status is `sending` (or `paused`); after, `sent` (or
 * `stopped` when the person stopped it part way). The welcome email is an
 * issue of kind `welcome` that never "sends" as a whole: each new subscriber
 * gets it.
 */

const EDITABLE = ['draft', 'scheduled'];

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function B() {
  return require(`${__hooks}/lib_blocks.js`);
}

function S() {
  return require(`${__hooks}/lib_settings.js`);
}

function Subs() {
  return require(`${__hooks}/lib_subscribers.js`);
}

function must(app, p) {
  const u = U();
  return u.must(app, 'issues', u.req(p, 'issue', '{id}'), 'issue');
}

function blocksOf(rec) {
  return B().normalize(U().getJson(rec, 'blocks') || []).blocks;
}

/** The issue's design: the brand with the issue's own overrides. */
function designOf(app, rec) {
  const brandRaw = U().getJson(S().row(app), 'brand') || {};
  return B().design(Object.assign({}, brandRaw, U().getJson(rec, 'design') || {}));
}

function rate(n, d) {
  return d > 0 ? Math.round((n / d) * 1000) / 10 : 0;
}

function shape(app, rec, full) {
  const u = U();
  const status = rec.getString('status');
  const aud = u.getJson(rec, 'audience') || { mode: 'all' };
  const sent = rec.getInt('sent_count');
  const out = {
    id: rec.id,
    kind: rec.getString('kind') || 'issue',
    subject: rec.getString('subject'),
    preheader: rec.getString('preheader'),
    status: status,
    audience_text: Subs().audienceText(app, aud),
    scheduled_at: u.iso(rec.getString('scheduled_at')),
    started_at: u.iso(rec.getString('started_at')),
    sent_at: u.iso(rec.getString('sent_at')),
    recipients: rec.getInt('recipients_count'),
    sent: sent,
    failed: rec.getInt('failed_count'),
    bounced: rec.getInt('bounced_count'),
    opened: rec.getInt('open_count'),
    clicked: rec.getInt('click_count'),
    unsubscribed: rec.getInt('unsub_count'),
    complaints: rec.getInt('complaint_count'),
    open_rate: rate(rec.getInt('open_count'), sent),
    click_rate: rate(rec.getInt('click_count'), sent),
    channel: rec.getString('channel'),
    legacy: rec.getBool('legacy'),
    web: rec.getBool('web'),
    by: rec.getString('by'),
    error: rec.getString('error'),
    wait_until: u.iso(rec.getString('wait_until')),
    tested_at: u.iso(rec.getString('tested_at')),
    updated: u.iso(rec.getString('updated')),
    created: u.iso(rec.getString('created')),
  };
  if (status === 'sending' || status === 'paused') {
    const q = u.rows(app, 'SELECT status, COUNT(*) AS n FROM sends WHERE issue = {:i} GROUP BY status', { status: '', n: 0 }, { i: rec.id });
    const by = {};
    for (const r of q) by[r.status] = r.n;
    out.progress = { queued: (by.queued || 0) + (by.sending || 0), sent: (by.sent || 0) + (by.bounced || 0), failed: by.failed || 0, total: rec.getInt('recipients_count') };
  }
  if (full) {
    out.blocks = blocksOf(rec);
    out.design = u.getJson(rec, 'design') || {};
    out.design_effective = designOf(app, rec);
    out.audience = aud;
    out.from_name = rec.getString('from_name');
    out.from_email = rec.getString('from_email');
    out.reply_to = rec.getString('reply_to');
    out.notes = rec.getString('notes');
    out.template = rec.getString('template');
    out.slug = rec.getString('slug');
  }
  return out;
}

const TABS = {
  drafts: ['draft'],
  scheduled: ['scheduled'],
  sending: ['sending', 'paused'],
  sent: ['sent', 'stopped'],
};

function list(app, p) {
  const u = U();
  const tab = u.oneOf(p, 'status', ['all', 'drafts', 'scheduled', 'sending', 'sent'], 'all');
  const search = u.str(p, 'search', '').toLowerCase();
  const kind = u.oneOf(p, 'kind', ['issue', 'welcome'], 'issue');
  const rows = app.findRecordsByFilter('issues', 'kind = {:k}', '-updated', 0, 0, { k: kind });
  const counts = { all: 0, drafts: 0, scheduled: 0, sending: 0, sent: 0 };
  const keep = [];
  for (const r of rows) {
    const st = r.getString('status');
    counts.all += 1;
    for (const t of Object.keys(TABS)) if (TABS[t].indexOf(st) >= 0) counts[t] += 1;
    if (tab !== 'all' && TABS[tab].indexOf(st) < 0) continue;
    if (search && (r.getString('subject') + ' ' + r.getString('preheader')).toLowerCase().indexOf(search) < 0) continue;
    keep.push(r);
  }
  // Scheduled: soonest first; sent: newest send first; others: last edited.
  if (tab === 'scheduled') keep.sort((a, b) => u.ms(a.getString('scheduled_at')) - u.ms(b.getString('scheduled_at')));
  if (tab === 'sent') keep.sort((a, b) => u.ms(b.getString('sent_at') || b.getString('started_at')) - u.ms(a.getString('sent_at') || a.getString('started_at')));
  const limit = u.int(p, 'limit', 100, 1, 500);
  const offset = u.int(p, 'offset', 0, 0, 100000);
  return { issues: keep.slice(offset, offset + limit).map((r) => shape(app, r, false)), total: keep.length, counts: counts };
}

function get(app, p) {
  const rec = must(app, p);
  const out = { issue: shape(app, rec, true) };
  out.audience_count = Subs().audienceRows(app, out.issue.audience).length;
  out.jobs = require(`${__hooks}/lib_jobs.js`).forIssue(app, rec.id);
  return out;
}

/* --------------------------------------------------------------- writes */

function editable(rec) {
  const u = U();
  const st = rec.getString('status');
  if (rec.getString('kind') === 'welcome') return;
  if (EDITABLE.indexOf(st) < 0) throw u.fail(409, 'This issue is ' + st + ' and cannot be edited. Duplicate it to make a new draft.');
}

/** A new draft: blank, from a template (template), or a copy of an issue (from_issue). */
function create(app, e, p) {
  const u = U();
  const rec = new Record(app.findCollectionByNameOrId('issues'));
  rec.set('kind', 'issue');
  rec.set('status', 'draft');
  rec.set('audience', { mode: 'all' });
  rec.set('by', u.actor(e));
  const tplId = u.str(p, 'template', '');
  const fromId = u.str(p, 'from_issue', '');
  if (tplId) {
    const t = u.must(app, 'templates', tplId, 'template');
    rec.set('subject', t.getString('subject'));
    rec.set('preheader', t.getString('preheader'));
    rec.set('blocks', B().normalize(u.getJson(t, 'blocks') || []).blocks);
    rec.set('design', u.getJson(t, 'design') || {});
    rec.set('template', t.id);
    t.set('uses', t.getInt('uses') + 1);
    app.save(t);
  } else if (fromId) {
    const f = u.must(app, 'issues', fromId, 'issue');
    rec.set('subject', f.getString('subject'));
    rec.set('preheader', f.getString('preheader'));
    rec.set('blocks', blocksOf(f));
    rec.set('design', u.getJson(f, 'design') || {});
    rec.set('audience', u.getJson(f, 'audience') || { mode: 'all' });
    rec.set('from_name', f.getString('from_name'));
    rec.set('from_email', f.getString('from_email'));
    rec.set('reply_to', f.getString('reply_to'));
  } else {
    rec.set('blocks', [{ id: u.newId().slice(0, 10), type: 'text', html: '', size: 'normal' }]);
    rec.set('design', {});
  }
  applyFields(app, rec, p);
  app.save(rec);
  return { issue: shape(app, rec, true) };
}

function applyFields(app, rec, p) {
  const u = U();
  if (u.has(p, 'subject')) rec.set('subject', u.str(p, 'subject', '').slice(0, 300));
  if (u.has(p, 'preheader')) rec.set('preheader', u.str(p, 'preheader', '').slice(0, 300));
  if (u.has(p, 'from_name')) rec.set('from_name', u.str(p, 'from_name', '').slice(0, 200));
  if (u.has(p, 'from_email')) rec.set('from_email', u.email(p, 'from_email', false));
  if (u.has(p, 'reply_to')) rec.set('reply_to', u.email(p, 'reply_to', false));
  if (u.has(p, 'notes')) rec.set('notes', u.str(p, 'notes', '').slice(0, 4000));
  if (u.has(p, 'web')) rec.set('web', u.bool(p, 'web', false));
  if (u.has(p, 'blocks')) {
    const n = B().normalize(u.list(p, 'blocks', '[{"type":"heading","text":"Hello"}]'));
    if (n.problems.length) throw u.fail(400, n.problems.join('; '));
    rec.set('blocks', n.blocks);
  }
  if (u.has(p, 'design')) {
    const next = u.obj(p, 'design', '{"button":"#111111"}') || {};
    const prev = u.getJson(rec, 'design') || {};
    const merged = Object.assign({}, prev, next);
    // An empty value means "use the brand" again.
    for (const k of Object.keys(next)) if (next[k] === '' || next[k] === null) delete merged[k];
    rec.set('design', merged);
  }
  if (u.has(p, 'audience')) rec.set('audience', Subs().cleanAudience(app, u.obj(p, 'audience', '{"mode":"tags","tags":["vip"]}')));
  else if (u.has(p, 'tags')) rec.set('audience', Subs().cleanAudience(app, { mode: 'tags', tags: u.words(p, 'tags') }));
  else if (u.has(p, 'segment')) rec.set('audience', Subs().cleanAudience(app, { mode: 'segment', segment: u.str(p, 'segment', '') }));
}

function update(app, e, p) {
  const rec = must(app, p);
  editable(rec);
  const u = U();
  // A screen sends the version it edited: refuse when someone else saved in between.
  const base = u.str(p, 'base_updated', '');
  if (base && u.ms(base) && Math.abs(u.ms(base) - u.ms(rec.getString('updated'))) > 1) {
    throw u.fail(409, 'This issue changed while you were editing it.', { issue: shape(app, rec, true), conflict: true });
  }
  applyFields(app, rec, p);
  app.save(rec);
  return { issue: shape(app, rec, true) };
}

/**
 * One block at a time, by position (index from 0) or block id:
 * action add (block, at index or the end), update (merge fields into the
 * block), move (to index), remove.
 */
function blocksEdit(app, e, p) {
  const u = U();
  const issueId = u.str(p, 'issue', '');
  const tplId = u.str(p, 'template', '');
  if (!issueId && !tplId) throw u.fail(400, 'Name the issue (--issue) or the template (--template)');
  const rec = issueId ? u.must(app, 'issues', issueId, 'issue') : u.must(app, 'templates', tplId, 'template');
  if (issueId) editable(rec);
  const blocks = B().normalize(u.getJson(rec, 'blocks') || []).blocks;
  const action = u.oneOf(p, 'action', ['add', 'update', 'move', 'remove'], '');
  if (!action) throw u.fail(400, 'action is required: add, update, move or remove');
  const findIndex = () => {
    const id = u.str(p, 'block', '');
    if (id) {
      const i = blocks.findIndex((b) => b.id === id);
      if (i < 0) throw u.fail(404, 'No block with id ' + id);
      return i;
    }
    const i = u.int(p, 'index', -1, -1, blocks.length - 1);
    if (i < 0) throw u.fail(400, 'Name the block: --block {id} or --index {0-' + (blocks.length - 1) + '}');
    return i;
  };
  let changed = null;
  if (action === 'add') {
    const raw = u.obj(p, 'data', '{"type":"text","html":"Hello"}');
    if (!raw) throw u.fail(400, 'data is required: the new block, e.g. --data \'{"type":"text","html":"Hello"}\'');
    const b = B().block(raw);
    if (!b) throw u.fail(400, 'Unknown block type. Types: ' + B().TYPES.join(', '));
    const at = u.int(p, 'index', blocks.length, 0, blocks.length);
    blocks.splice(at, 0, b);
    changed = b;
  } else if (action === 'update') {
    const i = findIndex();
    const raw = u.obj(p, 'data', '{"html":"New text"}');
    if (!raw) throw u.fail(400, 'data is required: the fields to change');
    const b = B().block(Object.assign({}, blocks[i], raw, { id: blocks[i].id, type: raw.type || blocks[i].type }));
    blocks[i] = b;
    changed = b;
  } else if (action === 'move') {
    const i = findIndex();
    const to = u.int(p, 'to', -1, 0, blocks.length - 1);
    if (to < 0) throw u.fail(400, '--to is required (0-' + (blocks.length - 1) + ')');
    const b = blocks.splice(i, 1)[0];
    blocks.splice(to, 0, b);
    changed = b;
  } else {
    const i = findIndex();
    changed = blocks.splice(i, 1)[0];
  }
  rec.set('blocks', blocks);
  app.save(rec);
  return { block: changed, blocks: blocks.map((b, i) => ({ index: i, id: b.id, type: b.type, text: summary(b) })) };
}

function summary(b) {
  const T = B().textOf;
  if (b.type === 'heading') return b.text;
  if (b.type === 'text' || b.type === 'quote') return T(b.html).slice(0, 80);
  if (b.type === 'button') return b.label + (b.url ? ' -> ' + b.url : ' (no link)');
  if (b.type === 'image') return b.asset ? 'image ' + b.asset : b.src || '(no picture)';
  if (b.type === 'list') return b.items.length + ' items';
  return '';
}

function duplicate(app, e, p) {
  const src = must(app, p);
  const out = create(app, e, { from_issue: src.id, subject: U().str(p, 'subject', '') || src.getString('subject') });
  return out;
}

function remove(app, e, p) {
  const u = U();
  const rec = must(app, p);
  if (rec.getString('status') === 'sending') throw u.fail(409, 'This issue is sending. Stop it first.');
  if (rec.getString('kind') === 'welcome') {
    const s = S().row(app);
    s.set('welcome_on', false);
    app.save(s);
  }
  app.db().newQuery('DELETE FROM jobs WHERE issue = {:i}').bind({ i: rec.id }).execute();
  app.delete(rec);
  return { ok: true };
}

/* -------------------------------------------------------------- preview */

/** The person a preview shows: one given, else the first in the audience, else nobody (fallbacks show). */
function previewPerson(app, rec, p) {
  const u = U();
  const who = u.str(p, 'subscriber', '');
  let r = null;
  if (who) r = Subs().find(app, { subscriber: who });
  if (!r) {
    const rows = Subs().audienceRows(app, u.getJson(rec, 'audience') || { mode: 'all' });
    if (rows.length) r = u.byId(app, 'subscribers', rows[0].id);
  }
  if (!r) return null;
  return { id: r.id, first_name: r.getString('first_name'), last_name: r.getString('last_name'), email: r.getString('email'), fields: u.getJson(r, 'fields') || {} };
}

function preview(app, e, p) {
  const u = U();
  const rec = must(app, p);
  const format = u.oneOf(p, 'format', ['html', 'text', 'both', 'message'], 'html');
  const Send = require(`${__hooks}/lib_send.js`);
  const person = previewPerson(app, rec, p);
  const ctx = Send.context(app, rec, { mode: format === 'message' ? 'inline' : 'app', preview: true });
  const r = Send.renderFor(app, ctx, person, 'preview');
  const out = { subject: r.subject, preheader: r.preheader, person: person ? person.email : '', bytes: r.html.length };
  if (format === 'html' || format === 'both') out.html = r.html;
  if (format === 'text' || format === 'both') out.text = r.text;
  if (format === 'message') {
    const msg = Send.message(app, ctx, r, { email: u.str(p, 'to', '') || ctx.from, name: '' });
    out.message = { from: msg.from, from_name: msg.from_name, reply_to: msg.reply_to, to: msg.to, subject: msg.subject, headers: msg.headers, html: msg.html, text: msg.text, inline: Send.inlineFiles(msg) };
  }
  return out;
}

/* --------------------------------------------------------------- checks */

const BRACKETS = /\[[^\]\n]{2,90}\]/g;

/** Every piece of text a reader sees in a block, as plain text. */
function readerTexts(b) {
  const t = (h) => B().textOf(h || '');
  switch (b.type) {
    case 'heading':
      return [b.text];
    case 'text':
    case 'html':
      return [t(b.html)];
    case 'quote':
      return [t(b.html), b.cite];
    case 'list':
      return (b.items || []).map(t);
    case 'button':
      return [b.label];
    case 'image':
      return [b.alt, b.caption];
    case 'columns':
      return [b.left, b.right].reduce((acc, c) => acc.concat([c.heading, t(c.html), c.alt, c.button_label]), []);
    default:
      return [];
  }
}

/** Bracketed text a template put there, so it is surely still to be replaced. */
function templatePlaceholders(app, rec) {
  const set = {};
  const scan = (s) => String(s || '').replace(BRACKETS, (m) => ((set[m] = true), m));
  scan(JSON.stringify(require(`${__hooks}/lib_starters.js`).STARTERS));
  const tpl = rec.getString('template') ? U().byId(app, 'templates', rec.getString('template')) : null;
  if (tpl) scan(tpl.getString('blocks') + ' ' + tpl.getString('subject') + ' ' + tpl.getString('preheader'));
  return set;
}

/**
 * Text still in [brackets], one check per place so the editor can jump to it.
 * A template's own placeholder left untouched stops the send; other bracketed
 * text ("[Sponsored]") is only pointed out.
 */
function placeholderChecks(app, rec, blocks, add) {
  const known = templatePlaceholders(app, rec);
  const places = [];
  const head = [rec.getString('subject'), rec.getString('preheader')].join('\n').match(BRACKETS) || [];
  if (head.length) places.push({ block: '', found: head, where: 'Subject or preview text' });
  for (const b of blocks) {
    const found = readerTexts(b).join('\n').match(BRACKETS) || [];
    if (/\bTK\b/.test(readerTexts(b).join('\n'))) found.push('TK');
    if (found.length) places.push({ block: b.id, found: found, where: '' });
  }
  const shown = places.slice(0, 8);
  for (const pl of shown) {
    const uniq = pl.found.filter((x, i) => pl.found.indexOf(x) === i);
    const fromTemplate = uniq.some((x) => known[x]);
    const list = uniq.slice(0, 3).join(', ') + (uniq.length > 3 ? ' and ' + (uniq.length - 3) + ' more' : '');
    add(fromTemplate ? 'block' : 'warn', 'placeholder', (pl.where ? pl.where + ': replace ' : 'Replace ') + list, pl.block);
  }
  if (places.length > shown.length) {
    const rest = places.slice(shown.length);
    add(rest.some((pl) => pl.found.some((x) => known[x])) ? 'block' : 'warn', 'placeholder', (places.length - shown.length) + ' more places still have text in [brackets].');
  }
}

/**
 * What stands between this issue and the inbox. level 'block' stops a send;
 * 'warn' is shown and the person decides. Each check says where (block id).
 */
function checks(app, rec) {
  const u = U();
  const out = [];
  const add = (level, code, text, where) => out.push({ level: level, code: code, text: text, block: where || '' });
  const st = rec.getString('status');
  const blocks = blocksOf(rec);
  const settings = S().row(app);
  const Mail = require(`${__hooks}/lib_mail.js`);
  const ch = Mail.channel(app);
  const subject = rec.getString('subject').trim();
  if (st === 'sent' || st === 'stopped') add('block', 'already_sent', 'This issue was already sent.');
  if (st === 'sending' || st === 'paused') add('block', 'sending', 'This issue is sending now.');
  if (subject === '') add('block', 'no_subject', 'Add a subject line.');
  const plain = B().plain(blocks).trim();
  if (plain === '' && !blocks.some((b) => b.type === 'image' || b.type === 'html')) add('block', 'empty', 'The email is empty.');
  if (!ch) add('block', 'no_channel', 'Set up sending first (Settings, Sending).');
  else if (ch.verified_at === '') add('block', 'not_tested', ch.kind === 'agent' ? 'Your agent has not sent a test email yet (Settings, Sending).' : 'Send a test email from Settings, Sending, so we know the password works.');
  const fromEmail = rec.getString('from_email') || settings.getString('sender_email') || (ch ? ch.from_email : '');
  if (fromEmail === '') add('block', 'no_sender', 'Add the address emails come from (Settings, Sender).');
  const audience = Subs().audienceRows(app, u.getJson(rec, 'audience') || { mode: 'all' });
  if (audience.length === 0) add('block', 'no_audience', 'Nobody is in this audience yet.');

  // Warnings.
  const texts = [subject, rec.getString('preheader')];
  for (const b of blocks) {
    if (b.type === 'heading') texts.push(b.text);
    if (b.type === 'text' || b.type === 'quote' || b.type === 'html') texts.push(b.html);
    if (b.type === 'list') texts.push(b.items.join(' '));
    if (b.type === 'button') texts.push(b.label);
    if (b.type === 'columns') texts.push([b.left.heading, b.left.html, b.right.heading, b.right.html, b.left.button_label, b.right.button_label].join(' '));
  }
  const all = texts.join(' \n ');
  placeholderChecks(app, rec, blocks, add);
  const fieldNames = [];
  for (const s of audience.slice(0, 2000)) for (const k of Object.keys(s.fields || {})) if (fieldNames.indexOf(k) < 0) fieldNames.push(k);
  const unknown = require(`${__hooks}/lib_render.js`).unknownTags(all, fieldNames);
  if (unknown.length) add('warn', 'unknown_tag', 'No subscriber has a value for ' + unknown.join(', ') + '.');
  blocks.forEach((b) => {
    if (b.type === 'button' && b.url === '') add('warn', 'button_link', 'The button "' + b.label + '" has no link.', b.id);
    if (b.type === 'image' && !b.asset && !b.src) add('warn', 'image_empty', 'An image block has no picture.', b.id);
    if (b.type === 'image' && (b.asset || b.src) && b.alt.trim() === '') add('warn', 'alt', 'An image has no description (alt text) for people who cannot see it.', b.id);
    if (b.type === 'columns') {
      for (const c of [b.left, b.right]) if (c.button_label && !c.button_url) add('warn', 'button_link', 'The button "' + c.button_label + '" has no link.', b.id);
    }
  });
  const assetIds = [];
  for (const b of blocks) {
    if (b.type === 'image' && b.asset) assetIds.push(b.asset);
    if (b.type === 'columns') for (const c of [b.left, b.right]) if (c.asset) assetIds.push(c.asset);
  }
  for (const id of assetIds) {
    const a = u.byId(app, 'assets', id);
    if (a && (a.getInt('width') > 1600 || a.getInt('bytes') > 1000000)) {
      add('warn', 'image_big', 'An image is ' + a.getInt('width') + ' px wide and ' + Math.round(a.getInt('bytes') / 1024) + ' KB: emails load faster with images under 1,200 px and 300 KB.', blocks.find((b) => b.asset === id || (b.type === 'columns' && (b.left.asset === id || b.right.asset === id))).id);
      break;
    }
  }
  // Links that point nowhere yet, each named by its words (and its block, for the editor).
  const bad = (l) => /^https?:\/\/(www\.)?example\.(com|org)\b/i.test(l) || /^https?:\/\/?$/i.test(l);
  const badLinks = [];
  for (const b of blocks) {
    const htmls = b.type === 'columns' ? [b.left.html, b.right.html] : b.type === 'text' || b.type === 'quote' || b.type === 'html' ? [b.html] : b.type === 'list' ? b.items : [];
    for (const h of htmls) String(h || '').replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href, inner) => (bad(href.replace(/&amp;/g, '&')) && badLinks.push({ words: B().textOf(inner).trim(), block: b.id }), _m));
    if (b.type === 'button' && b.url && bad(b.url)) badLinks.push({ words: b.label, block: b.id });
    if (b.type === 'image' && b.link && bad(b.link)) badLinks.push({ words: 'the picture', block: b.id });
    if (b.type === 'columns') for (const c of [b.left, b.right]) if (c.button_url && bad(c.button_url)) badLinks.push({ words: c.button_label, block: b.id });
  }
  for (const l of badLinks.slice(0, 5)) add('warn', 'link', (l.words === 'the picture' ? 'The link on the picture' : 'The link "' + (l.words || 'link').slice(0, 40) + '"') + ' still points to an example address.', l.block);
  if (/click here/i.test(B().textOf(all))) add('warn', 'click_here', 'Say where a link goes instead of "click here".');
  if (subject.length > 80) add('warn', 'subject_long', 'The subject is ' + subject.length + ' characters; phones show about 40.');
  if (rec.getString('preheader').trim() === '') add('warn', 'no_preheader', 'No preview text yet.');
  if (settings.getString('organization_address').trim() === '') add('warn', 'no_address', 'Add your postal address (Settings, Sender). The law in many countries asks for it.');
  if (ch && ch.kind !== 'agent' && audience.length > 0) {
    const used = u.count(app, "SELECT COUNT(*) AS n FROM sends WHERE status IN ('sent','bounced') AND sent_at >= {:t}", { t: u.pbTime(Date.now() - 86400000) });
    const left = Math.max(0, ch.daily_limit - used);
    if (audience.length > left) {
      const days = Math.ceil((audience.length - left) / Math.max(1, ch.daily_limit)) + 1;
      add('warn', 'daily_limit', 'Your sending limit is ' + ch.daily_limit + ' emails a day, so ' + audience.length + ' emails take about ' + days + ' days to go out.');
    }
  }
  const tested = u.ms(rec.getString('tested_at'));
  if (st === 'draft' || st === 'scheduled') {
    if (!tested) add('warn', 'no_test', 'Send yourself a test first.');
    else if (rec.getString('tested_hash') !== contentHash(rec)) add('warn', 'test_old', 'You changed the email after your last test.');
  }
  try {
    const Send = require(`${__hooks}/lib_send.js`);
    const ctx = Send.context(app, rec, { mode: 'inline', preview: true });
    const r = Send.renderFor(app, ctx, null, 'preview');
    if (r.html.length > 90000) add('warn', 'size', 'The email is ' + Math.round(r.html.length / 1024) + ' KB of text; Gmail cuts emails over about 100 KB.');
  } catch (err) {
    add('warn', 'render', 'Could not build the email: ' + String((err && err.message) || err).slice(0, 200));
  }
  return out;
}

function checksOp(app, p) {
  const rec = must(app, p);
  const list = checks(app, rec);
  return { checks: list, can_send: !list.some((c) => c.level === 'block'), audience_count: Subs().audienceRows(app, U().getJson(rec, 'audience') || { mode: 'all' }).length };
}

/* ----------------------------------------------------------- test, send */

/** Send the issue to yourself (or to the addresses given) with "[Test]" in front of the subject. */
function test(app, e, p) {
  const u = U();
  const rec = must(app, p);
  const Send = require(`${__hooks}/lib_send.js`);
  const Mail = require(`${__hooks}/lib_mail.js`);
  const ch = Mail.channel(app);
  if (!ch) throw u.fail(409, 'Set up sending first (channel.setup).');
  const settings = S().row(app);
  const to = u.words(p, 'to') || [];
  if (to.length === 0) to.push(settings.getString('sender_email') || ch.from_email);
  for (const t of to) if (!u.isEmail(String(t).toLowerCase())) throw u.fail(400, '"' + t + '" is not an email address');
  if (to.length > 5) throw u.fail(400, 'Send a test to at most 5 addresses.');
  if (ch.kind === 'agent') {
    const job = require(`${__hooks}/lib_jobs.js`).ask(app, e, { kind: 'test_send', issue: rec.id, brief: 'Send a test of this issue to ' + to.join(', ') + '.', result: { to: to } });
    return { sent: [], agent: true, job: job.job };
  }
  const ctx = Send.context(app, rec, { mode: '', preview: false, test: true });
  const person = previewPerson(app, rec, p);
  const results = [];
  for (const addr of to) {
    const r = Send.renderFor(app, ctx, person, 'test');
    const msg = Send.message(app, ctx, r, { email: String(addr).toLowerCase(), name: '' });
    msg.subject = '[Test] ' + msg.subject;
    const res = Mail.deliver(app, ch, msg);
    results.push({ to: addr, ok: res.ok, error: res.ok ? '' : res.message || res.error, detail: res.ok ? '' : res.detail || '' });
    if (!res.ok) {
      Mail.noteError(app, res.message || res.error);
      if (res.kind === 'auth' || res.kind === 'config') break;
    } else Mail.markVerified(app);
  }
  if (results.some((r) => r.ok)) {
    markTested(app, rec);
    app.saveNoValidate(rec);
  }
  if (!results.some((r) => r.ok)) throw u.fail(/Could not reach|try again/i.test(results[0].error) ? 502 : 422, results[0].error, { results: results });
  return { sent: results, issue: shape(app, rec, false) };
}

/** A fingerprint of what a test shows: subject, preview text, blocks, design. */
function contentHash(rec) {
  return $security.sha256(JSON.stringify([rec.getString('subject'), rec.getString('preheader'), rec.getString('blocks'), rec.getString('design')]));
}

/** Record that the issue as it is now was tested. */
function markTested(app, rec) {
  const at = U().pbTime();
  const hash = contentHash(rec);
  app.db().newQuery('UPDATE issues SET tested_at = {:t}, tested_hash = {:h} WHERE id = {:id}').bind({ t: at, h: hash, id: rec.id }).execute();
  rec.set('tested_at', at);
  rec.set('tested_hash', hash);
}

function blockers(app, rec) {
  return checks(app, rec).filter((c) => c.level === 'block');
}

function schedule(app, e, p) {
  const u = U();
  const rec = must(app, p);
  editable(rec);
  const at = u.time(p, 'at');
  if (!at) throw u.fail(400, 'at is required: when to send, e.g. --at 2026-12-20T09:00:00+08:00');
  if (at < Date.now() + 60000) throw u.fail(400, 'Pick a time at least a minute from now. To send right away use send.now.');
  const b = blockers(app, rec);
  if (b.length) throw u.fail(409, 'This issue cannot be scheduled yet: ' + b.map((c) => c.text).join(' '), { checks: b });
  rec.set('status', 'scheduled');
  rec.set('scheduled_at', u.pbTime(at));
  rec.set('error', '');
  app.save(rec);
  return { issue: shape(app, rec, false) };
}

function unschedule(app, e, p) {
  const rec = must(app, p);
  if (rec.getString('status') !== 'scheduled') throw U().fail(409, 'This issue is not scheduled.');
  rec.set('status', 'draft');
  rec.set('scheduled_at', '');
  app.save(rec);
  return { issue: shape(app, rec, false) };
}

/**
 * Send now. From the screens it starts after 10 seconds (the Undo window,
 * send.unschedule takes it back); from the agent it starts at once (an
 * agent asks the person first; see AGENT_APP.md, Approval and safety).
 */
function send(app, e, p) {
  const u = U();
  const rec = must(app, p);
  editable(rec);
  const b = blockers(app, rec);
  if (b.length) throw u.fail(409, 'This issue cannot be sent yet: ' + b.map((c) => c.text).join(' '), { checks: b });
  const delay = u.fromAgent(e) ? 0 : u.int(p, 'delay_seconds', 10, 0, 60);
  rec.set('status', 'scheduled');
  rec.set('scheduled_at', u.pbTime(Date.now() + delay * 1000));
  rec.set('error', '');
  app.save(rec);
  const Send = require(`${__hooks}/lib_send.js`);
  if (delay === 0) Send.start(app, rec);
  return { issue: shape(app, u.byId(app, 'issues', rec.id), false), starts_in_seconds: delay };
}

function pause(app, e, p) {
  const rec = must(app, p);
  if (rec.getString('status') !== 'sending') throw U().fail(409, 'This issue is not sending.');
  rec.set('status', 'paused');
  rec.set('error', '');
  app.save(rec);
  return { issue: shape(app, rec, false) };
}

function resume(app, e, p) {
  const u = U();
  const rec = must(app, p);
  if (rec.getString('status') !== 'paused') throw u.fail(409, 'This issue is not paused.');
  const ch = require(`${__hooks}/lib_mail.js`).channel(app);
  if (!ch) throw u.fail(409, 'Set up sending first.');
  rec.set('status', 'sending');
  rec.set('error', '');
  rec.set('wait_until', '');
  app.save(rec);
  return { issue: shape(app, rec, false) };
}

/** Stop a send part way: the emails not sent yet are skipped. */
function stop(app, e, p) {
  const u = U();
  const rec = must(app, p);
  if (['sending', 'paused'].indexOf(rec.getString('status')) < 0) throw u.fail(409, 'This issue is not sending.');
  app.db().newQuery("UPDATE sends SET status = 'skipped', claim = '' WHERE issue = {:i} AND status = 'queued'").bind({ i: rec.id }).execute();
  rec.set('status', 'stopped');
  rec.set('sent_at', u.pbTime());
  rec.set('wait_until', '');
  app.save(rec);
  return { issue: shape(app, rec, false) };
}

/** Send again to the recipients whose email failed (not to bounced addresses). */
function retryFailed(app, e, p) {
  const u = U();
  const rec = must(app, p);
  if (['sent', 'stopped', 'paused', 'sending'].indexOf(rec.getString('status')) < 0) throw u.fail(409, 'Only a sent or sending issue has failed emails to retry.');
  const n = u.count(app, "SELECT COUNT(*) AS n FROM sends WHERE issue = {:i} AND status = 'failed'", { i: rec.id });
  if (n === 0) return { retried: 0, issue: shape(app, rec, false) };
  app.db().newQuery("UPDATE sends SET status = 'queued', claim = '', attempts = 0, error = '' WHERE issue = {:i} AND status = 'failed'").bind({ i: rec.id }).execute();
  rec.set('failed_count', Math.max(0, rec.getInt('failed_count') - n));
  rec.set('status', 'sending');
  rec.set('error', '');
  rec.set('wait_until', '');
  app.save(rec);
  return { retried: n, issue: shape(app, rec, false) };
}

/* ---------------------------------------------------------------- report */

/** The average of the ten other issues sent most recently: what "vs your average" compares to (Home and the report alike). */
function averageAgainst(app, rec) {
  const prev = app.findRecordsByFilter('issues', "kind = 'issue' && status = 'sent' && legacy = false && id != {:i} && sent_count > 0", '-sent_at', 10, 0, { i: rec.id });
  const rateOf = (n, d) => (d > 0 ? (n / d) * 100 : 0);
  const avg = (f) => (prev.length ? Math.round((prev.reduce((s, r) => s + rateOf(r.getInt(f), r.getInt('sent_count')), 0) / prev.length) * 10) / 10 : null);
  return { issues: prev.length, open_rate: avg('open_count'), click_rate: avg('click_count'), unsubscribe_rate: avg('unsub_count') };
}

function report(app, p) {
  const u = U();
  const rec = must(app, p);
  const issue = shape(app, rec, false);
  // Clicks per link, from the click log.
  const links = u.rows(app, "SELECT url, COUNT(*) AS total, COUNT(DISTINCT subscriber) AS people FROM events WHERE issue = {:i} AND kind = 'clicked' GROUP BY url ORDER BY people DESC LIMIT 50", { url: '', total: 0, people: 0 }, { i: rec.id });
  // Opens and clicks hour by hour over the first two days.
  const start = u.ms(rec.getString('started_at'));
  const hours = [];
  if (start) {
    const ev = u.rows(app, "SELECT kind, created FROM events WHERE issue = {:i} AND kind IN ('opened','clicked') ORDER BY created", { kind: '', created: '' }, { i: rec.id });
    for (let h = 0; h < 48; h++) hours.push({ hour: h, opened: 0, clicked: 0 });
    for (const x of ev) {
      const h = Math.floor((u.ms(x.created) - start) / 3600000);
      if (h >= 0 && h < 48) hours[h][x.kind] += 1;
    }
  }
  if (!hours.some((h) => h.opened > 0 || h.clicked > 0)) hours.length = 0;
  // Your own recent average (last 10 sent issues before this one).
  const settings = S().row(app);
  return {
    issue: issue,
    tracking: { opens: settings.getBool('track_opens') && S().publicBase(settings) !== '', clicks: settings.getBool('track_clicks') && S().lasting(settings) },
    links: links,
    hours: hours,
    average: averageAgainst(app, rec),
  };
}

function recipients(app, p) {
  const u = U();
  const rec = must(app, p);
  const which = u.oneOf(p, 'filter', ['all', 'sent', 'failed', 'bounced', 'queued', 'opened', 'clicked', 'unsubscribed', 'skipped'], 'all');
  const cond = {
    all: '',
    sent: " AND status = 'sent'",
    failed: " AND status = 'failed'",
    bounced: " AND status = 'bounced'",
    queued: " AND status IN ('queued','sending')",
    opened: " AND opened_at != ''",
    clicked: " AND clicked_at != ''",
    unsubscribed: " AND unsubscribed_at != ''",
    skipped: " AND status = 'skipped'",
  }[which];
  const search = u.str(p, 'search', '').toLowerCase();
  // Who clicked one link (the url as issues.report lists it).
  const link = u.str(p, 'link', '');
  const bind = { i: rec.id, q: '%' + search + '%', l: link };
  const where = 'issue = {:i}' + cond + (search ? ' AND (LOWER(email) LIKE {:q} OR LOWER(name) LIKE {:q})' : '') + (link ? " AND id IN (SELECT send FROM events WHERE issue = {:i} AND kind = 'clicked' AND url = {:l})" : '');
  const total = u.count(app, 'SELECT COUNT(*) AS n FROM sends WHERE ' + where, bind);
  const limit = u.int(p, 'limit', 100, 1, 1000);
  const offset = u.int(p, 'offset', 0, 0, 10000000);
  const rows = u.rows(app, 'SELECT id, subscriber, email, name, status, error, sent_at, opened_at, clicked_at, unsubscribed_at, open_count, click_count FROM sends WHERE ' + where + ' ORDER BY email LIMIT ' + limit + ' OFFSET ' + offset, { id: '', subscriber: '', email: '', name: '', status: '', error: '', sent_at: '', opened_at: '', clicked_at: '', unsubscribed_at: '', open_count: 0, click_count: 0 }, bind);
  return {
    total: total,
    recipients: rows.map((r) => ({ id: r.id, subscriber: r.subscriber, email: r.email, name: r.name, status: r.status, error: r.error, sent_at: u.iso(r.sent_at), opened_at: u.iso(r.opened_at), clicked_at: u.iso(r.clicked_at), unsubscribed_at: u.iso(r.unsubscribed_at), opens: r.open_count, clicks: r.click_count })),
  };
}

/** The welcome email (an issue of kind welcome), made on first use from the starter. */
function welcome(app, e) {
  const u = U();
  let rec = u.findOne(app, 'issues', "kind = 'welcome'", {});
  if (!rec) {
    rec = new Record(app.findCollectionByNameOrId('issues'));
    const s = require(`${__hooks}/lib_starters.js`).STARTERS.find((x) => x.key === 'welcome');
    rec.set('kind', 'welcome');
    rec.set('status', 'draft');
    rec.set('subject', s.subject);
    rec.set('preheader', s.preheader);
    rec.set('blocks', B().normalize(s.blocks).blocks);
    rec.set('design', s.design || {});
    rec.set('audience', { mode: 'all' });
    rec.set('by', e ? u.actor(e) : 'you');
    app.save(rec);
  }
  return rec;
}

function welcomeOp(app, e) {
  const rec = welcome(app, e);
  return { issue: shape(app, rec, true) };
}

module.exports = {
  welcomeOp: welcomeOp,
  markTested: markTested,
  averageAgainst: averageAgainst,
  shape: shape,
  list: list,
  get: get,
  create: create,
  update: update,
  blocksEdit: blocksEdit,
  duplicate: duplicate,
  remove: remove,
  preview: preview,
  checks: checks,
  checksOp: checksOp,
  test: test,
  schedule: schedule,
  unschedule: unschedule,
  send: send,
  pause: pause,
  resume: resume,
  stop: stop,
  retryFailed: retryFailed,
  report: report,
  recipients: recipients,
  designOf: designOf,
  blocksOf: blocksOf,
  welcome: welcome,
  must: must,
};
