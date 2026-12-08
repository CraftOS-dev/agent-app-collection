/**
 * Catalog: review sources and reviews (phase2-contract 1, BUILD_SPEC 9).
 * Your AI agent imports the reviews it reads with its own tools and drafts
 * replies; posting a reply is proposed and needs a person's approval.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const REVIEW = S('Review id', { required: true });
const SOURCE = S('Review source id (reviews.sources)', { required: true });

module.exports = [
  {
    name: 'reviews.sources',
    method: 'GET',
    fn: 'lib_reviews.sourcesOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'An outlet\'s review sources (platform, the leave-a-review link guests get, the page to read, counts, average, last read) and the platforms its country uses.',
    params: { outlet: S('Outlet id') },
  },
  {
    name: 'reviews.source-save',
    method: 'POST',
    fn: 'lib_reviews.sourceSaveOp',
    perm: 'reach:edit',
    agent: 'propose',
    kind: 'reach',
    effect: 'write',
    desc: 'Add or change a review source: platform, name, public_url (the leave-a-review link on receipts and the feedback page), listing_url (where the reviews are read), active.',
    params: { source: S('Source id (empty adds one)'), outlet: S('Outlet id'), platform: S('google, tripadvisor, yelp, thefork, opentable, facebook, tabelog, dianping, naver, zomato or other'), name: S('Name shown'), public_url: S('https link where guests leave a review'), listing_url: S('https link where the reviews are read'), active: B('Shown to guests') },
  },
  {
    name: 'reviews.source-remove',
    method: 'POST',
    fn: 'lib_reviews.sourceRemoveOp',
    perm: 'reach:full',
    agent: 'deny',
    destructive: true,
    effect: 'write',
    desc: 'Remove a review source and the reviews imported from it.',
    params: { source: SOURCE },
  },
  {
    name: 'reviews.list',
    method: 'GET',
    fn: 'lib_reviews.listOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'Reviews newest first with their reply state (none, drafted, approved, posted) and each source\'s counts; filters outlet, source, status (waiting, drafted, approved, posted), rating_max.',
    params: { outlet: S('Outlet id'), source: S('Source id'), status: S('all, waiting, drafted, approved or posted'), rating_max: N('Only ratings at or under this'), limit: N('Rows (default 40)'), offset: N('Rows to skip') },
  },
  {
    name: 'reviews.get',
    method: 'GET',
    fn: 'lib_reviews.getOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'One review with its text, rating, author, the drafted and approved reply and where it stands.',
    params: { review: REVIEW },
  },
  {
    name: 'reviews.sync',
    method: 'POST',
    fn: 'lib_reviews.syncOp',
    perm: 'reach:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'Ask your AI agent to read a source\'s new reviews (reviews_sync).',
    params: { source: SOURCE, note: S('What the person wants') },
  },
  {
    name: 'reviews.import',
    method: 'POST',
    fn: 'lib_reviews.importOp',
    perm: 'reach:edit',
    effect: 'write',
    desc: 'Bring in reviews read on a source: items [{ext_id, author, rating, text, posted_at, url, language, reply}] (reply: an owner reply already there). Known ext_ids are updated.',
    params: { source: SOURCE, items: S('JSON list, at most 200, e.g. [{"ext_id":"<platform review id or link>","author":"Daniel K.","rating":2,"text":"as written","posted_at":"2026-11-18","url":"<link>","language":"en","reply":""}]; a known ext_id is updated', { required: true }) },
  },
  {
    name: 'reviews.ask-draft',
    method: 'POST',
    fn: 'lib_reviews.askDraftOp',
    perm: 'reach:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'Ask your AI agent to draft a reply to a review (review_reply_draft).',
    params: { review: REVIEW, note: S('What the person wants said') },
  },
  {
    name: 'reviews.reply-draft',
    method: 'POST',
    fn: 'lib_reviews.replyDraftOp',
    perm: 'reach:edit',
    undo: 'lib_reviews.undoDraft',
    effect: 'write',
    desc: 'Write or change the drafted reply to a review. Nothing is posted.',
    params: { review: REVIEW, text: S('The reply', { required: true }) },
  },
  {
    name: 'reviews.approve-reply',
    method: 'POST',
    fn: 'lib_reviews.approveReplyOp',
    perm: 'reach:edit',
    agent: 'propose',
    kind: 'reach',
    preview: 'lib_reviews.approvePreview',
    guard: 'lib_reviews.approveGuard',
    effect: 'write',
    desc: 'Approve a reply for posting (the draft, or text). Your AI agent is then asked once to post it (review_reply_post).',
    params: { review: REVIEW, text: S('The final reply (default the draft)') },
  },
  {
    name: 'reviews.reply-posted',
    method: 'POST',
    fn: 'lib_reviews.replyPostedOp',
    perm: 'reach:edit',
    effect: 'write',
    desc: 'The approved reply is on the platform (url of the reply), or with failed, why it could not be posted.',
    params: { review: REVIEW, url: S('Link to the posted reply'), failed: S('Why it could not be posted') },
  },
];
