/// <reference path="../pb_data/types.d.ts" />
/**
 * Reviews (BUILD_SPEC 2.3 and 9, phase2-contract 1): the outlet's review
 * sources (Google, Tripadvisor, Yelp, TheFork, Tabelog, Dianping, Naver and
 * the country data's list) with the guest-facing "leave a review" link and
 * the page your AI agent reads; reviews your AI agent imports with its own
 * tools (reviews_sync); drafted replies (review_reply_draft, allowed);
 * posting a reply needs a person's approval (proposed; review_reply_post
 * fires once, when a person approves), and your AI agent posts it with its
 * own tools and reports back (reviews.reply-posted).
 *
 * Nothing here asks guests for reviews by their score: the public links are
 * shown to everyone (lib_feedback), and replies never offer anything for a
 * changed or removed review.
 */

const PLATFORMS = {
  google: 'Google',
  tripadvisor: 'Tripadvisor',
  yelp: 'Yelp',
  thefork: 'TheFork',
  opentable: 'OpenTable',
  facebook: 'Facebook',
  tabelog: 'Tabelog',
  dianping: 'Dianping',
  naver: 'Naver',
  zomato: 'Zomato',
  other: 'Other',
};

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function url(p, name) {
  const util = u();
  const v = util.str(p, name, '');
  if (v === '') return '';
  if (v.length > 500 || !/^https?:\/\/[^\s]+\.[^\s]+$/.test(v)) throw util.fail(400, name + ' is a web address starting with https://.', 'invalid_param', { param: name });
  return v;
}

/* ------------------------------------------------------------- sources */

function sourceView(app, r) {
  const util = u();
  const s = util.one(app, "SELECT COUNT(*) AS n, CAST(COALESCE(ROUND(AVG(rating) * 10), 0) AS INTEGER) AS avg10, CAST(COALESCE(SUM(CASE WHEN reply_status IN ('none', 'drafted') THEN 1 ELSE 0 END), 0) AS INTEGER) AS waiting FROM reviews WHERE source = {:s}", { n: 0, avg10: 0, waiting: 0 }, { s: r.id });
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    platform: r.getString('platform'),
    name: r.getString('name'),
    public_url: r.getString('public_url'),
    listing_url: r.getString('listing_url'),
    active: r.getBool('active'),
    last_synced: r.getString('last_synced'),
    count: s.n,
    avg: s.avg10 / 10,
    waiting: s.waiting,
    ask: L('lib_agent').view(r, 'reviews_sync'),
  };
}

function sourceRef(ctx, id) {
  const util = u();
  const r = util.byId(ctx.app, 'review_sources', util.req({ source: id }, 'source'));
  if (r === null) throw util.fail(404, 'No review source ' + id + '. Run reviews.sources.', 'not_found');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

/** reviews.sources: an outlet's review sources, and the platforms its country uses. */
function sourcesOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  let suggested = [];
  try {
    suggested = (L('lib_countries').restaurant(outlet.getString('country')).channels || []).filter((c) => c.kind === 'reviews').map((c) => ({ platform: PLATFORMS[c.code] ? c.code : 'other', name: c.name }));
  } catch {
    suggested = [];
  }
  if (!suggested.some((x) => x.platform === 'google')) suggested.unshift({ platform: 'google', name: 'Google' });
  return {
    outlet: outlet.id,
    sources: util.findMany(ctx.app, 'review_sources', 'outlet = {:o}', 'sort,created', 50, { o: outlet.id }).map((r) => sourceView(ctx.app, r)),
    suggested: suggested,
    platforms: Object.keys(PLATFORMS).map((k) => ({ platform: k, name: PLATFORMS[k] })),
  };
}

/** reviews.source-save: add or change a review source (the leave-a-review link guests get, and the page your AI agent reads). */
function sourceSaveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const id = util.str(p, 'source', '');
  let r;
  if (id !== '') r = sourceRef(ctx, id);
  else {
    const outlet = L('lib_outlets').outletOf(ctx, p);
    r = util.newRecord(app, 'review_sources');
    r.set('outlet', outlet.id);
    r.set('active', true);
    r.set('agent_asks', {});
    r.set('sort', util.count(app, 'SELECT COUNT(*) AS n FROM review_sources WHERE outlet = {:o}', { o: outlet.id }) * 10 + 10);
  }
  const before = id !== '' ? sourceView(app, r) : null;
  if (util.has(p, 'platform') || id === '') {
    const pf = util.oneOf(p, 'platform', Object.keys(PLATFORMS), '');
    if (pf === '') throw util.fail(400, 'platform is one of: ' + Object.keys(PLATFORMS).join(', ') + '.', 'missing_param', { param: 'platform' });
    r.set('platform', pf);
    if (r.getString('name') === '') r.set('name', PLATFORMS[pf]);
  }
  if (util.has(p, 'name')) r.set('name', util.text(p, 'name', 80, '') || PLATFORMS[r.getString('platform')] || 'Reviews');
  if (util.has(p, 'public_url')) r.set('public_url', url(p, 'public_url'));
  if (util.has(p, 'listing_url')) r.set('listing_url', url(p, 'listing_url'));
  if (util.has(p, 'active')) r.set('active', util.bool(p, 'active', true));
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'review_sources', record: r.id, outlet: r.getString('outlet'), summary: (id !== '' ? 'Changed' : 'Added') + ' the review source ' + r.getString('name'), before: before, after: sourceView(app, r) });
  return { source: sourceView(app, r) };
}

/** reviews.source-remove: remove a review source and the reviews imported from it. */
function sourceRemoveOp(ctx, p) {
  const util = u();
  const r = sourceRef(ctx, util.req(p, 'source'));
  let n = 0;
  for (const rv of util.findMany(ctx.app, 'reviews', 'source = {:s}', '', 0, { s: r.id })) {
    ctx.app.delete(rv);
    n++;
  }
  const name = r.getString('name');
  ctx.app.delete(r);
  L('lib_audit').note(ctx, { collection: 'review_sources', record: p.source, summary: 'Removed the review source ' + name + ' (' + n + ' reviews)' });
  return { removed: true, reviews: n };
}

/** reviews.sync: a person asks your AI agent to read a source's new reviews (reviews_sync). */
function syncOp(ctx, p) {
  const util = u();
  const r = sourceRef(ctx, util.req(p, 'source'));
  if (r.getString('listing_url') === '' && r.getString('public_url') === '') throw util.fail(409, 'Add the page where the reviews are (or the review link) first.', 'no_url');
  const a = L('lib_agent').ask(ctx, r, 'reviews_sync', { note: util.text(p, 'note', 1000, ''), defer: true });
  L('lib_audit').note(ctx, { collection: 'review_sources', record: r.id, summary: 'Asked your AI agent to read the reviews on ' + r.getString('name') });
  return { source: sourceView(ctx.app, ctx.app.findRecordById('review_sources', r.id)), asked: a.asked === true, open: a.open === true };
}

/* ------------------------------------------------------------- reviews */

function view(app, r, pending) {
  const util = u();
  const s = util.byId(app, 'review_sources', r.getString('source'));
  return {
    id: r.id,
    source: r.getString('source'),
    source_name: s ? s.getString('name') : '',
    outlet: r.getString('outlet'),
    platform: r.getString('platform'),
    ext_id: r.getString('ext_id'),
    author: r.getString('author'),
    rating: r.getFloat('rating'),
    text: r.getString('text'),
    url: r.getString('url'),
    posted_at: r.getString('posted_at'),
    language: r.getString('language'),
    reply_draft: r.getString('reply_draft'),
    reply_text: r.getString('reply_text'),
    reply_status: r.getString('reply_status'),
    reply_posted_at: r.getString('reply_posted_at'),
    reply_url: r.getString('reply_url'),
    reply_note: r.getString('reply_note'),
    approved_by: r.getString('approved_by'),
    approved_at: r.getString('approved_at'),
    guest: r.getString('guest'),
    proposal: pending && pending[r.id] ? pending[r.id] : '',
    ask_draft: L('lib_agent').view(r, 'review_reply_draft'),
    ask_post: L('lib_agent').view(r, 'review_reply_post'),
  };
}

function ref(ctx, id) {
  const util = u();
  const r = util.byId(ctx.app, 'reviews', util.req({ review: id }, 'review'));
  if (r === null) throw util.fail(404, 'No review ' + id + '. Run reviews.list.', 'not_found');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

/** reviews.list: reviews newest first (filters: outlet, source, status waiting|drafted|approved|posted, rating at most), with each source's counts. */
function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const where = ['outlet = {:o}'];
  const bind = { o: outlet.id };
  const src = util.str(p, 'source', '');
  if (src !== '') {
    where.push('source = {:s}');
    bind.s = src;
  }
  const st = util.oneOf(p, 'status', ['all', 'waiting', 'drafted', 'approved', 'posted'], 'all');
  if (st === 'waiting') where.push("(reply_status = 'none' || reply_status = 'drafted')");
  else if (st !== 'all') {
    where.push('reply_status = {:st}');
    bind.st = st;
  }
  const max = util.num(p, 'rating_max', { min: 0, max: 5 });
  if (max !== null) {
    where.push('rating <= {:rm}');
    bind.rm = max;
  }
  const pg = util.page(p, 40, 300);
  const pending = L('lib_reach').pendingProposals(app, 'reviews.approve-reply', 'review');
  const rows = util.findMany(app, 'reviews', where.join(' && '), '-posted_at,-created', pg.limit + pg.offset, bind).slice(pg.offset);
  return {
    outlet: outlet.id,
    sources: util.findMany(app, 'review_sources', 'outlet = {:o}', 'sort,created', 50, { o: outlet.id }).map((r) => sourceView(app, r)),
    reviews: rows.map((r) => view(app, r, pending)),
  };
}

function getOp(ctx, p) {
  const app = ctx.app;
  return view(app, ref(ctx, u().req(p, 'review')), L('lib_reach').pendingProposals(app, 'reviews.approve-reply', 'review'));
}

function readItem(it, i) {
  const util = u();
  util.keysOnly(it, ['ext_id', 'author', 'rating', 'text', 'posted_at', 'url', 'language', 'reply'], 'items[' + i + ']');
  const ext = util.clip(String((it && it.ext_id) || '').trim(), 200);
  if (ext === '') throw util.fail(400, 'items[' + i + '].ext_id is the review\'s own id or link on the platform.', 'invalid_param', { param: 'items' });
  const rating = Number(it.rating);
  if (!Number.isFinite(rating) || rating < 0 || rating > 5) throw util.fail(400, 'items[' + i + '].rating is 0 to 5.', 'invalid_param', { param: 'items' });
  let posted = String(it.posted_at || '').trim();
  if (posted !== '') {
    const ms = Date.parse(util.isDay(posted) ? posted + 'T12:00:00Z' : posted);
    if (Number.isNaN(ms)) throw util.fail(400, 'items[' + i + '].posted_at is a date (YYYY-MM-DD or ISO).', 'invalid_param', { param: 'items' });
    posted = new Date(ms).toISOString();
  }
  return { ext_id: ext, author: util.clip(util.squash(it.author || ''), 120), rating: rating, text: util.clip(String(it.text || ''), 8000), posted_at: posted, url: util.clip(String(it.url || ''), 500), language: util.clip(String(it.language || ''), 12), reply: util.clip(String(it.reply || ''), 4000) };
}

/** reviews.import: your AI agent brings in the reviews it read on a source (new ones are added, known ones updated). */
function importOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = sourceRef(ctx, util.req(p, 'source'));
  const raw = util.list(p, 'items');
  if (raw === undefined) throw util.fail(400, 'items is a JSON list of reviews.', 'missing_param', { param: 'items' });
  if (raw.length > 200) throw util.fail(400, 'At most 200 reviews in one import.', 'too_many');
  const items = raw.map(readItem);
  let added = 0;
  let updated = 0;
  const fresh = [];
  const reviews = [];
  for (const it of items) {
    let r = util.findOne(app, 'reviews', 'source = {:s} && ext_id = {:e}', { s: s.id, e: it.ext_id });
    const isNew = r === null;
    if (isNew) {
      r = util.newRecord(app, 'reviews');
      r.set('source', s.id);
      r.set('outlet', s.getString('outlet'));
      r.set('platform', s.getString('platform'));
      r.set('ext_id', it.ext_id);
      r.set('reply_status', 'none');
      r.set('agent_asks', {});
    }
    r.set('author', it.author);
    r.set('rating', it.rating);
    r.set('text', it.text);
    if (it.posted_at !== '') r.set('posted_at', it.posted_at);
    else if (isNew) r.set('posted_at', util.nowIso());
    if (it.url !== '') r.set('url', it.url);
    if (it.language !== '') r.set('language', it.language);
    if (it.reply !== '' && r.getString('reply_status') !== 'posted') {
      r.set('reply_text', it.reply);
      r.set('reply_status', 'posted');
      if (r.getString('reply_posted_at') === '') r.set('reply_posted_at', util.nowIso());
    }
    app.save(r);
    reviews.push({ id: r.id, ext_id: it.ext_id, author: it.author, rating: it.rating, isnew: isNew });
    if (isNew) {
      added++;
      fresh.push(r);
    } else updated++;
  }
  s.set('last_synced', util.nowIso());
  app.save(s);
  L('lib_agent').end(app, s, 'reviews_sync', 'done', added + ' new, ' + updated + ' updated');
  let asked = 0;
  for (const r of fresh) {
    L('lib_events').emit(ctx, 'review.imported', { review: view(app, r, {}) });
    if (r.getString('reply_status') === 'none' && L('lib_agent').automatic(app, 'review_draft_on_import')) {
      try {
        const a = L('lib_agent').ask(app, r, 'review_reply_draft', { source: 'review_draft_on_import', defer: true });
        if (a.asked || a.waiting) asked++;
      } catch (err) {
        console.error('[ro] review_reply_draft ask failed:', err);
      }
    }
  }
  L('lib_audit').note(ctx, { collection: 'review_sources', record: s.id, outlet: s.getString('outlet'), summary: 'Imported reviews from ' + s.getString('name') + ': ' + added + ' new, ' + updated + ' updated' });
  return { source: sourceView(app, app.findRecordById('review_sources', s.id)), added: added, updated: updated, drafts_asked: asked, reviews: reviews.map((x) => ({ id: x.id, ext_id: x.ext_id, author: x.author, rating: x.rating, new: x.isnew })) };
}

/** reviews.ask-draft: a person asks your AI agent to draft a reply (review_reply_draft). */
function askDraftOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'review'));
  if (r.getString('reply_status') === 'posted') throw util.fail(409, 'This review already has a reply.', 'conflict');
  const a = L('lib_agent').ask(ctx, r, 'review_reply_draft', { note: util.text(p, 'note', 1000, ''), defer: true });
  L('lib_audit').note(ctx, { collection: 'reviews', record: r.id, summary: 'Asked your AI agent to draft a reply to ' + (r.getString('author') || 'a review') });
  return { review: getOp(ctx, { review: r.id }), asked: a.asked === true, open: a.open === true };
}

/** reviews.reply-draft: write or change the drafted reply (your AI agent or a person); nothing is posted. */
function replyDraftOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'review'));
  if (r.getString('reply_status') === 'posted') throw util.fail(409, 'This review already has a reply.', 'conflict');
  const text = util.text(p, 'text', 4000, '');
  if (util.squash(text) === '') throw util.fail(400, 'Write the reply.', 'missing_param', { param: 'text' });
  const before = r.getString('reply_draft');
  r.set('reply_draft', text);
  r.set('reply_status', 'drafted');
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'reviews', record: r.id, summary: 'Reply drafted for ' + (r.getString('author') || 'a review'), before: { reply_draft: before }, after: { reply_draft: text } });
  return { review: getOp(ctx, { review: r.id }) };
}

/** Undo of your AI agent's draft (Activity): taken away while it is still the draft it wrote. */
function undoDraft(ctx, x) {
  const p = x.params || {};
  const r = u().byId(ctx.app, 'reviews', String(p.review || ''));
  if (r === null || r.getString('reply_status') !== 'drafted' || r.getString('reply_draft') !== String(p.text || '')) throw u().fail(409, 'The draft changed since; left as it is.', 'conflict');
  r.set('reply_draft', '');
  r.set('reply_status', 'none');
  ctx.app.save(r);
  return { ok: true };
}

/** Guard for automatic posting: only replies to reviews of 4 stars or more. */
function approveGuard(ctx, p) {
  const r = u().byId(ctx.app, 'reviews', String(p.review || ''));
  if (r === null) return { ok: false, reasons: ['unknown review'] };
  return r.getFloat('rating') >= 4 ? { ok: true, reasons: [] } : { ok: false, reasons: ['replies to reviews under 4 stars are approved by a person'] };
}

function approvePreview(ctx, p) {
  const r = u().byId(ctx.app, 'reviews', String(p.review || ''));
  if (r === null) return { label: 'Post a reply to a review', fields: [] };
  const text = String(p.text || '') || r.getString('reply_draft');
  return { label: 'Post a reply to ' + (r.getString('author') || 'a guest') + ' (' + r.getFloat('rating') + ' stars on ' + (PLATFORMS[r.getString('platform')] || r.getString('platform')) + ')', target: 'reviews:' + r.id, fields: [{ name: 'review', before: '', after: u().clip(r.getString('text'), 400) }, { name: 'reply', before: r.getString('reply_text'), after: text }], notes: [], risk: r.getFloat('rating') < 3 ? 'medium' : 'low' };
}

/**
 * reviews.approve-reply: approve the reply for posting (a person, or a
 * proposal a person accepts). Your AI agent is asked once to post it
 * (review_reply_post) and reports with reviews.reply-posted.
 */
function approveReplyOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = ref(ctx, util.req(p, 'review'));
  if (r.getString('reply_status') === 'posted') throw util.fail(409, 'This review already has a reply.', 'conflict');
  const text = util.text(p, 'text', 4000, '') || r.getString('reply_draft');
  if (util.squash(text) === '') throw util.fail(400, 'There is no reply to approve: draft one first.', 'no_draft');
  r.set('reply_draft', text);
  r.set('reply_text', text);
  r.set('reply_status', 'approved');
  r.set('reply_note', '');
  r.set('approved_by', ctx.isAgent ? 'Your AI agent' : ctx.name || '');
  r.set('approved_at', util.nowIso());
  app.save(r);
  L('lib_agent').endAll(app, r, ['review_reply_draft'], 'done');
  let asked = false;
  if (!ctx.isAgent && ctx.dryRun !== true) {
    const a = L('lib_agent').ask(ctx, app.findRecordById('reviews', r.id), 'review_reply_post', { defer: true });
    asked = a.asked === true || a.waiting === true;
  }
  L('lib_audit').note(ctx, { collection: 'reviews', record: r.id, summary: 'Reply approved for ' + (r.getString('author') || 'a review') });
  const out = { review: getOp(ctx, { review: r.id }), post_asked: asked };
  if (ctx.isAgent) out.next = 'Approved within the guards: post this reply on ' + (PLATFORMS[r.getString('platform')] || 'the platform') + ' with your own tools, then call reviews.reply-posted --review ' + r.id + '.';
  return out;
}

/** reviews.reply-posted: the approved reply is on the platform (or, with failed, why it could not be posted). */
function replyPostedOp(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'review'));
  const failed = util.text(p, 'failed', 300, '');
  if (failed !== '') {
    r.set('reply_note', failed);
    ctx.app.save(r);
    L('lib_agent').end(ctx.app, r, 'review_reply_post', 'failed', failed);
    L('lib_audit').note(ctx, { collection: 'reviews', record: r.id, summary: 'Reply not posted: ' + failed });
    return { review: getOp(ctx, { review: r.id }) };
  }
  if (r.getString('reply_status') !== 'approved' && !(r.getString('reply_status') === 'drafted' && !ctx.isAgent)) throw util.fail(409, 'Only an approved reply is posted.', 'not_approved');
  if (r.getString('reply_text') === '') r.set('reply_text', r.getString('reply_draft'));
  r.set('reply_status', 'posted');
  r.set('reply_posted_at', util.nowIso());
  r.set('reply_url', util.clip(util.str(p, 'url', ''), 500));
  r.set('reply_note', '');
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'reviews', record: r.id, summary: 'Reply posted to ' + (r.getString('author') || 'a review') });
  return { review: getOp(ctx, { review: r.id }) };
}

/**
 * review_reply_draft's line for the person who asked (lib_agent summary):
 * whose review, its rating and the drafted reply.
 */
function askResult(ctx, rec) {
  const util = u();
  const r = ctx.app.findRecordById('reviews', rec.id);
  const text = util.squash(r.getString('reply_draft'));
  if (text === '') return '';
  return 'Reply drafted to ' + (r.getString('author') || 'a guest') + "'s " + r.getInt('rating') + '-star review: "' + util.clip(text, 400) + '". Approve it before it is posted.';
}

module.exports = {
  askResult: askResult,
  PLATFORMS: PLATFORMS,
  sourceView: sourceView,
  sourcesOp: sourcesOp,
  sourceSaveOp: sourceSaveOp,
  sourceRemoveOp: sourceRemoveOp,
  syncOp: syncOp,
  view: view,
  listOp: listOp,
  getOp: getOp,
  importOp: importOp,
  askDraftOp: askDraftOp,
  replyDraftOp: replyDraftOp,
  undoDraft: undoDraft,
  approveGuard: approveGuard,
  approvePreview: approvePreview,
  approveReplyOp: approveReplyOp,
  replyPostedOp: replyPostedOp,
};
