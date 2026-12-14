/// <reference path="../pb_data/types.d.ts" />
/**
 * The activity log behind a subscriber's timeline and an issue's report:
 * joined, confirmed, unsubscribed, resubscribed, bounced, complained,
 * opened, clicked, welcomed, imported. One row per thing that happened.
 */

const KINDS = ['joined', 'confirmed', 'unsubscribed', 'resubscribed', 'bounced', 'complained', 'opened', 'clicked', 'welcomed', 'imported', 'edited'];

const LABEL = {
  joined: 'Joined',
  confirmed: 'Confirmed their subscription',
  unsubscribed: 'Unsubscribed',
  resubscribed: 'Subscribed again',
  bounced: 'Email bounced',
  complained: 'Marked an email as spam',
  opened: 'Opened',
  clicked: 'Clicked a link',
  welcomed: 'Got the welcome email',
  imported: 'Imported',
  edited: 'Details changed',
};

function log(app, kind, o) {
  try {
    const rec = new Record(app.findCollectionByNameOrId('events'));
    rec.set('kind', kind);
    rec.set('subscriber', (o && o.subscriber) || '');
    rec.set('issue', (o && o.issue) || '');
    rec.set('send', (o && o.send) || '');
    rec.set('url', String((o && o.url) || '').slice(0, 2000));
    rec.set('detail', String((o && o.detail) || '').slice(0, 500));
    rec.set('by', (o && o.by) || '');
    app.save(rec);
  } catch (err) {
    console.error('[newsletter] event log failed:', err);
  }
}

/** A subscriber's timeline, newest first. */
function timeline(app, subscriberId, limit) {
  const U = require(`${__hooks}/lib_util.js`);
  const rows = app.findRecordsByFilter('events', 'subscriber = {:s}', '-created', limit || 100, 0, { s: subscriberId });
  const issueIds = [];
  for (const r of rows) if (r.getString('issue') !== '' && issueIds.indexOf(r.getString('issue')) < 0) issueIds.push(r.getString('issue'));
  const subjects = {};
  for (const id of issueIds) {
    const i = U.byId(app, 'issues', id);
    subjects[id] = i ? i.getString('subject') || 'Untitled issue' : 'A deleted issue';
  }
  return rows.map((r) => ({
    kind: r.getString('kind'),
    label: LABEL[r.getString('kind')] || r.getString('kind'),
    issue: r.getString('issue'),
    issue_subject: r.getString('issue') ? subjects[r.getString('issue')] : '',
    url: r.getString('url'),
    detail: r.getString('detail'),
    by: r.getString('by'),
    at: U.iso(r.getString('created')),
  }));
}

module.exports = { KINDS: KINDS, LABEL: LABEL, log: log, timeline: timeline };
