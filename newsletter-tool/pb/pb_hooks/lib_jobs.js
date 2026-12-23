/// <reference path="../pb_data/types.d.ts" />
/**
 * Work the app asks the person's AI agent to do. One kind of work, one
 * trigger (events.json), one `jobs` row naming what it is about:
 *
 *   draft     issue_draft_requested     write this issue from the person's brief
 *   review    issue_review_requested    proofread, check links, suggest subject lines
 *   delivery  delivery_requested        send queued emails with the agent's own email tool
 *   test_send delivery_requested        send a test (of an issue, or the setup's own test email)
 *   replies   replies_check_requested   read the mailbox: unsubscribe requests, bounces, complaints
 *   import    list_import_requested     bring a list in from somewhere else
 *
 * A job is fired by a person's click (or, for replies, an opt-in switch in
 * Settings, off by default). The same job is never fired twice while one is
 * open; a job nobody picked up in 24 hours shows Retry. The agent opens the
 * job (jobs.start), does the work through the ordinary operations, and
 * closes it (jobs.done with a note for the person, or jobs.fail).
 */

const KINDS = {
  draft: { trigger: 'issue_draft_requested', label: 'Write this issue', needsIssue: true },
  review: { trigger: 'issue_review_requested', label: 'Review this issue', needsIssue: true },
  delivery: { trigger: 'delivery_requested', label: 'Send the emails', needsIssue: true },
  test_send: { trigger: 'delivery_requested', label: 'Send a test', needsIssue: false },
  replies: { trigger: 'replies_check_requested', label: 'Check replies', needsIssue: false },
  import: { trigger: 'list_import_requested', label: 'Import a list', needsIssue: false },
};
const OPEN = ['asked', 'working'];
const STALE_MS = 24 * 3600 * 1000;

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function shape(app, rec) {
  const u = U();
  const status = rec.getString('status');
  const created = u.ms(rec.getString('created'));
  const k = KINDS[rec.getString('kind')] || { label: rec.getString('kind') };
  return {
    id: rec.id,
    kind: rec.getString('kind'),
    label: k.label,
    issue: rec.getString('issue'),
    brief: rec.getString('brief'),
    status: status,
    stale: status === 'asked' && Date.now() - created > STALE_MS,
    note: rec.getString('note'),
    result: u.getJson(rec, 'result'),
    request: rec.getString('request_id'),
    asked_at: u.iso(rec.getString('created')),
    started_at: u.iso(rec.getString('started_at')),
    finished_at: u.iso(rec.getString('finished_at')),
  };
}

function openFor(app, kind, issue) {
  // One delivery job covers every queued email (delivery.next takes them all).
  if (kind === 'delivery') return U().findOne(app, 'jobs', "kind = 'delivery' && (status = 'asked' || status = 'working')", {});
  // A bound '' does not match an empty field in a filter: name "no issue" literally.
  if (!issue) return U().findOne(app, 'jobs', "kind = {:k} && issue = '' && (status = 'asked' || status = 'working')", { k: kind });
  return U().findOne(app, 'jobs', "kind = {:k} && issue = {:i} && (status = 'asked' || status = 'working')", { k: kind, i: issue });
}

function fire(app, rec) {
  const k = KINDS[rec.getString('kind')];
  const fired = require(`${__hooks}/agent_requests.js`).fire(app, k.trigger, {}, 'hook');
  if (fired && fired.ok) {
    rec.set('request_id', String(fired.id));
    rec.set('status', 'asked');
    rec.set('note', '');
  } else if (fired && (fired.code === 'cooldown' || fired.code === 'rate_capped')) {
    // Too soon after the last request of this kind: it waits, and the clock asks again (refire).
    rec.set('request_id', '');
    rec.set('status', 'asked');
    rec.set('note', '');
  } else {
    rec.set('status', 'not_sent');
    rec.set('note', 'Your agent could not be asked: ' + String((fired && fired.message) || 'the request was refused') + '. Try again in a minute.');
  }
  app.save(rec);
}

/**
 * Ask the agent (o: kind, issue, brief, result). Answers the open job when
 * the same work is already waiting, so a second click never asks twice.
 */
function ask(app, e, o) {
  const u = U();
  const kind = String(o.kind || '');
  const k = KINDS[kind];
  if (!k) throw u.fail(400, 'kind must be one of: ' + Object.keys(KINDS).join(', '));
  const issue = String(o.issue || '');
  if (k.needsIssue) u.must(app, 'issues', issue, 'issue');
  const open = openFor(app, kind, issue);
  if (open) {
    if (o.brief && kind !== 'delivery') {
      open.set('brief', String(o.brief).slice(0, 8000));
      app.save(open);
    }
    return { job: shape(app, open), already_asked: true };
  }
  const rec = new Record(app.findCollectionByNameOrId('jobs'));
  rec.set('kind', kind);
  rec.set('issue', issue);
  rec.set('brief', String(o.brief || '').slice(0, 8000));
  rec.set('result', o.result || null);
  rec.set('by', e ? u.actor(e) : 'app');
  rec.set('status', 'asked');
  app.save(rec);
  fire(app, rec);
  return { job: shape(app, rec), already_asked: false };
}

/** Ask again for jobs that had to wait (a request of the same kind went out seconds before). */
function refire(app) {
  const waiting = app.findRecordsByFilter('jobs', "status = 'asked' && request_id = ''", 'created', 10, 0);
  for (const rec of waiting) {
    fire(app, rec);
    if (rec.getString('request_id') === '') break; // still too soon: the next run tries again
  }
  return waiting.length;
}

/** From the screens: ask for a kind of work about an issue (or the list), with the person's brief. */
function askOp(app, e, p) {
  const u = U();
  return ask(app, e, { kind: u.req(p, 'kind', 'draft'), issue: u.str(p, 'issue', ''), brief: u.str(p, 'brief', '') });
}

/** A job by its id or by the request id the agent's task carries. */
function find(app, p) {
  const u = U();
  const id = u.str(p, 'job', '') || u.str(p, 'request', '');
  if (!id) throw u.fail(400, 'Name the job: --job {id} (or --request {the task’s payload.request})');
  const rec = u.byId(app, 'jobs', id) || u.findOne(app, 'jobs', 'request_id = {:r}', { r: id });
  if (!rec) throw u.fail(404, 'No job ' + id + '. It may have been replaced by a newer one: jobs.list shows what is open.');
  return rec;
}

const STEPS = {
  draft: 'Read the brief and the issue (issues.get). Write it: issues.update with subject, preheader and blocks (app.guide lists the block types). Keep what the person already wrote unless the brief says otherwise. Then jobs.done with a short note.',
  review: 'Read the issue (issues.get, issues.checks, issues.preview). Fix plain mistakes yourself with issues.update or blocks.edit; put suggestions (subject lines, tone, facts to check) in jobs.done --note.',
  delivery: 'Loop: delivery.next (a batch of finished emails), send each with your email tool exactly as given (raw is the whole message for Gmail’s API), then delivery.report with every result. Stop when delivery.next says nothing is left. Then jobs.done.',
  test_send: 'With no issue, result.message is the finished test email: send it to result.to exactly as given (raw is the whole message, base64url, which Gmail’s API sends as is). With an issue: issues.preview --issue {issue} --format message --to {address} for each address in result.to; send it with "[Test] " before the subject. Then jobs.done (or jobs.fail with what went wrong).',
  replies: 'Read the inbox of the sending address since the last check. For unsubscribe requests ("Unsubscribe {token}" subjects or replies asking to stop): subscribers.unsubscribe --token or --email. Bounce messages: subscribers.mark-bounced --email --reason. Spam complaints: subscribers.mark-complained. Then jobs.done with a count of each and anything the person should read.',
  import: 'Read the brief: where the list is (a file, a sheet, another platform). Get the people, then subscribers.import with the CSV (consent=true only if the person confirmed these people agreed). Then jobs.done with what was added.',
};

/** The framework task that carried this job: claimed for about a minute at a time. */
const TASK = 'This job reached you as a task (a2app <app> tasks next claims it for about a minute): keep it while you work with a2app <app> tasks progress {task id} --step "...", and after jobs.done finish it with a2app <app> tasks complete {task id} --summary "...".';

function get(app, p) {
  const u = U();
  const rec = find(app, p);
  const out = { job: shape(app, rec), how: STEPS[rec.getString('kind')] || '', task: TASK };
  if (rec.getString('kind') === 'replies') {
    // Since the last check (the previous replies job that finished), and what went out since.
    const prev = app.findRecordsByFilter('jobs', "kind = 'replies' && status = 'done' && id != {:id}", '-finished_at', 1, 0, { id: rec.id });
    out.since = prev.length ? u.iso(prev[0].getString('finished_at')) : '';
    const sent = app.findRecordsByFilter('issues', "kind = 'issue' && (status = 'sent' || status = 'stopped' || status = 'sending') && started_at != ''" + (out.since ? ' && started_at >= {:t}' : ''), '-started_at', 10, 0, { t: prev.length ? prev[0].getString('finished_at') : '' });
    out.sent_since = sent.map((i) => ({ id: i.id, subject: i.getString('subject'), sent_at: u.iso(i.getString('started_at')), recipients: i.getInt('recipients_count') }));
  }
  if (rec.getString('issue')) {
    const I = require(`${__hooks}/lib_issues.js`);
    const i = U().byId(app, 'issues', rec.getString('issue'));
    if (i) out.issue = I.shape(app, i, false);
  }
  return out;
}

function list(app, p) {
  const u = U();
  const which = u.oneOf(p, 'status', ['open', 'all', 'done'], 'open');
  const filter = which === 'open' ? "status = 'asked' || status = 'working'" : which === 'done' ? "status = 'done' || status = 'failed'" : "id != ''";
  const rows = app.findRecordsByFilter('jobs', filter, '-created', u.int(p, 'limit', 50, 1, 200), 0);
  return { jobs: rows.map((r) => shape(app, r)) };
}

function start(app, e, p) {
  const rec = find(app, p);
  if (OPEN.indexOf(rec.getString('status')) < 0 && rec.getString('status') !== 'not_sent') throw U().fail(409, 'This job is ' + rec.getString('status') + '.');
  rec.set('status', 'working');
  rec.set('started_at', U().pbTime());
  app.save(rec);
  return get(app, { job: rec.id });
}

function done(app, e, p) {
  const u = U();
  const rec = find(app, p);
  rec.set('status', 'done');
  rec.set('note', u.str(p, 'note', '').slice(0, 8000));
  const result = u.obj(p, 'result', '{"added":12}');
  if (result) rec.set('result', Object.assign({}, u.getJson(rec, 'result') || {}, result));
  rec.set('finished_at', u.pbTime());
  app.save(rec);
  // A test the agent sent proves its email tool works, and counts as the person's test of the issue.
  if (rec.getString('kind') === 'test_send') {
    require(`${__hooks}/lib_mail.js`).markVerified(app);
    const issue = rec.getString('issue') ? u.byId(app, 'issues', rec.getString('issue')) : null;
    if (issue) require(`${__hooks}/lib_issues.js`).markTested(app, issue);
  }
  return { job: shape(app, rec) };
}

function failJob(app, e, p) {
  const u = U();
  const rec = find(app, p);
  rec.set('status', 'failed');
  rec.set('note', u.req(p, 'note', '"Could not open the sheet: no access"').slice(0, 8000));
  rec.set('finished_at', u.pbTime());
  app.save(rec);
  return { job: shape(app, rec) };
}

/** The person asks again: a job nobody picked up in 24 hours, a failed one, or one that could not be sent. */
function retry(app, e, p) {
  const u = U();
  const rec = find(app, p);
  const st = rec.getString('status');
  const stale = st === 'asked' && Date.now() - u.ms(rec.getString('created')) > STALE_MS;
  if (!(stale || st === 'failed' || st === 'not_sent')) throw u.fail(409, st === 'asked' ? 'Your agent was asked less than a day ago.' : 'This job is ' + st + '.');
  if (st === 'failed') {
    const fresh = ask(app, e, { kind: rec.getString('kind'), issue: rec.getString('issue'), brief: rec.getString('brief'), result: u.getJson(rec, 'result') });
    return fresh;
  }
  fire(app, rec);
  return { job: shape(app, rec) };
}

function cancel(app, e, p) {
  const rec = find(app, p);
  if (OPEN.indexOf(rec.getString('status')) < 0 && rec.getString('status') !== 'not_sent') return { job: shape(app, rec) };
  rec.set('status', 'cancelled');
  rec.set('finished_at', U().pbTime());
  app.save(rec);
  return { job: shape(app, rec) };
}

/** The jobs about one issue (the editor shows the latest of each kind). */
function forIssue(app, issueId) {
  const rows = app.findRecordsByFilter('jobs', 'issue = {:i}', '-created', 20, 0, { i: issueId });
  const seen = {};
  const out = [];
  for (const r of rows) {
    if (seen[r.getString('kind')]) continue;
    seen[r.getString('kind')] = true;
    out.push(shape(app, r));
  }
  return out;
}

/** Internal: move the open job of a kind for an issue (delivery progress). */
function settle(app, kind, issue, status, note) {
  const rec = openFor(app, kind, issue);
  if (!rec) return;
  if (status === 'working' && rec.getString('status') === 'working') return;
  rec.set('status', status);
  if (note) rec.set('note', note);
  if (status === 'working') rec.set('started_at', U().pbTime());
  else rec.set('finished_at', U().pbTime());
  app.save(rec);
}

module.exports = {
  refire: refire, KINDS: KINDS, ask: ask, askOp: askOp, get: get, list: list, start: start, done: done, fail: failJob, retry: retry, cancel: cancel, forIssue: forIssue, settle: settle, shape: shape };
