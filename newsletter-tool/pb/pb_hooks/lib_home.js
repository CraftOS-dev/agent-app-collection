/// <reference path="../pb_data/types.d.ts" />
/**
 * Home: how the newsletter is doing, at a glance.
 * - setup: the steps left before the first send (each one is an action)
 * - figures: subscribers, new subscribers, click rate (or emails sent when
 *   clicks are not counted) and unsubscribes, each against the 30 days before
 * - growth: subscribers day by day for 90 days, with the issues sent marked
 * - last issue against your own average; what is sending, scheduled, drafted
 * - recent subscribers and where they came from; the agent's open work
 */

const DAY = 86400000;

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function get(app, e, p) {
  const u = U();
  const now = Date.now();
  // Days follow the newsletter's time zone: the screens send its offset (minutes east of UTC).
  const off = u.int(p || {}, 'tz_offset', 0, -840, 840) * 60000;
  const S = require(`${__hooks}/lib_settings.js`);
  const Mail = require(`${__hooks}/lib_mail.js`);
  const I = require(`${__hooks}/lib_issues.js`);
  const settings = S.row(app);
  const ch = Mail.channel(app);

  const people = u.rows(app, 'SELECT id, email, first_name, last_name, status, source, joined_at, created, unsubscribed_at, bounced_at FROM subscribers', { id: '', email: '', first_name: '', last_name: '', status: '', source: '', joined_at: '', created: '', unsubscribed_at: '', bounced_at: '' });
  const rows = people.map((r) => ({
    id: r.id,
    email: r.email,
    name: (r.first_name + ' ' + r.last_name).trim(),
    status: r.status,
    source: r.source,
    joined: u.ms(r.joined_at || r.created),
    left: r.status === 'subscribed' || r.status === 'pending' ? 0 : u.ms(r.unsubscribed_at || r.bounced_at) || u.ms(r.created),
  }));
  // Subscribed at a moment = joined by then and not yet left. One sorted pass
  // over joins and leaves answers any number of moments.
  const joins = [];
  const leaves = [];
  for (const r of rows) {
    if (r.status === 'pending') continue;
    joins.push(r.joined);
    if (r.left !== 0) leaves.push(r.left);
  }
  joins.sort((a, b) => a - b);
  leaves.sort((a, b) => a - b);
  const countUpTo = (arr, t) => {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const activeAt = (t) => countUpTo(joins, t) - countUpTo(leaves, t);
  const subscribed = rows.filter((r) => r.status === 'subscribed').length;

  // Growth: 90 days, one point a day (the end of each day in the newsletter's zone).
  const endToday = Math.floor((now + off) / DAY) * DAY + DAY - 1 - off;
  const growth = [];
  for (let i = 89; i >= 0; i--) {
    const t = endToday - i * DAY;
    growth.push({ date: new Date(t + off).toISOString().slice(0, 10), subscribers: activeAt(Math.min(t, now)) });
  }
  const sentRecent = app.findRecordsByFilter('issues', "kind = 'issue' && (status = 'sent' || status = 'stopped') && sent_at >= {:t}", '-sent_at', 50, 0, { t: u.pbTime(now - 90 * DAY) });
  const markers = sentRecent.map((r) => ({ id: r.id, date: new Date(u.ms(r.getString('started_at') || r.getString('sent_at')) + off).toISOString().slice(0, 10), subject: r.getString('subject') || 'Untitled issue', recipients: r.getInt('recipients_count') }));

  const inWindow = (t, from, to) => t > from && t <= to;
  const newNow = rows.filter((r) => r.status !== 'pending' && inWindow(r.joined, now - 30 * DAY, now)).length;
  const newPrev = rows.filter((r) => r.status !== 'pending' && inWindow(r.joined, now - 60 * DAY, now - 30 * DAY)).length;
  const unsubNow = u.count(app, "SELECT COUNT(*) AS n FROM events WHERE kind IN ('unsubscribed','complained') AND created > {:a} AND created <= {:b}", { a: u.pbTime(now - 30 * DAY), b: u.pbTime(now) });
  const unsubPrev = u.count(app, "SELECT COUNT(*) AS n FROM events WHERE kind IN ('unsubscribed','complained') AND created > {:a} AND created <= {:b}", { a: u.pbTime(now - 60 * DAY), b: u.pbTime(now - 30 * DAY) });
  const counting = S.lasting(settings) && settings.getBool('track_clicks');
  const sentIssues = app.findRecordsByFilter('issues', "kind = 'issue' && status = 'sent' && legacy = false && sent_count > 0", '-sent_at', 10, 0);
  const rateOf = (r) => (r.getInt('sent_count') > 0 ? (r.getInt('click_count') / r.getInt('sent_count')) * 100 : 0);
  const recentRates = sentIssues.filter((r) => u.ms(r.getString('sent_at')) > now - 30 * DAY).map(rateOf);
  const prevRates = sentIssues.filter((r) => u.ms(r.getString('sent_at')) <= now - 30 * DAY && u.ms(r.getString('sent_at')) > now - 60 * DAY).map(rateOf);
  const avg = (a) => (a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 10) / 10 : null);
  const emailsNow = u.count(app, "SELECT COUNT(*) AS n FROM sends WHERE sent_at != '' AND sent_at > {:a}", { a: u.pbTime(now - 30 * DAY) });
  const emailsPrev = u.count(app, "SELECT COUNT(*) AS n FROM sends WHERE sent_at != '' AND sent_at > {:a} AND sent_at <= {:b}", { a: u.pbTime(now - 60 * DAY), b: u.pbTime(now - 30 * DAY) });

  const figures = [
    { key: 'subscribers', label: 'Subscribers', value: subscribed, before: activeAt(now - 30 * DAY), unit: 'people' },
    { key: 'new', label: 'New in 30 days', value: newNow, before: newPrev, unit: 'people' },
    counting ? { key: 'click_rate', label: 'Click rate, 30 days', value: avg(recentRates), before: avg(prevRates), unit: 'percent' } : { key: 'emails', label: 'Emails sent, 30 days', value: emailsNow, before: emailsPrev, unit: 'emails' },
    { key: 'unsubscribes', label: 'Unsubscribes, 30 days', value: unsubNow, before: unsubPrev, unit: 'people', lower_is_better: true },
  ];

  // The last issue against the ones before it.
  let last = null;
  if (sentIssues.length) {
    const r = sentIssues[0];
    last = { issue: I.shape(app, r, false), average: I.averageAgainst(app, r) };
  }

  const sending = app.findRecordsByFilter('issues', "kind = 'issue' && (status = 'sending' || status = 'paused')", 'started_at', 5, 0).map((r) => I.shape(app, r, false));
  const scheduled = app.findRecordsByFilter('issues', "kind = 'issue' && status = 'scheduled'", 'scheduled_at', 5, 0).map((r) => I.shape(app, r, false));
  const drafts = app.findRecordsByFilter('issues', "kind = 'issue' && status = 'draft'", '-updated', 4, 0).map((r) => I.shape(app, r, false));
  const recent = rows
    .filter((r) => r.status === 'subscribed' || r.status === 'pending')
    .sort((a, b) => b.joined - a.joined)
    .slice(0, 6)
    .map((r) => ({ id: r.id, email: r.email, name: r.name, status: r.status, source: r.source, joined: new Date(r.joined).toISOString() }));
  const sources = {};
  for (const r of rows) if (r.joined > now - 90 * DAY && r.status !== 'pending') sources[r.source || 'manual'] = (sources[r.source || 'manual'] || 0) + 1;

  const issueCount = u.count(app, "SELECT COUNT(*) AS n FROM issues WHERE kind = 'issue'");
  const everSent = u.count(app, "SELECT COUNT(*) AS n FROM issues WHERE kind = 'issue' AND status IN ('sent','stopped','sending','paused') AND legacy = 0");
  const setup = [
    // Sending through the agent counts once it has sent a test (it may never connect).
    { key: 'channel', label: 'Set up sending', done: !!ch && (ch.kind !== 'agent' || ch.verified_at !== '') },
    { key: 'test', label: 'Send a test email', done: !!ch && ch.verified_at !== '' },
    { key: 'sender', label: 'Add your name and postal address', done: settings.getString('sender_name') !== '' && settings.getString('organization_address') !== '' },
    { key: 'subscribers', label: 'Add subscribers', done: rows.length > 0 },
    { key: 'issue', label: 'Write your first issue', done: issueCount > 0 },
    { key: 'send', label: 'Send it', done: everSent > 0 },
  ];

  // Agents get one point a week (the screens draw every day).
  const agent = e && u.fromAgent(e);
  const growthOut = agent ? growth.filter((g, i) => (growth.length - 1 - i) % 7 === 0) : growth;
  return {
    newsletter: settings.getString('newsletter_name') || settings.getString('sender_name'),
    setup: setup,
    setup_done: setup.every((s) => s.done),
    figures: figures,
    counting_clicks: counting,
    growth: growthOut,
    markers: markers,
    last_issue: last,
    sending: sending,
    scheduled: scheduled,
    drafts: drafts,
    recent: recent,
    sources: Object.keys(sources)
      .map((k) => ({ source: k, people: sources[k] }))
      .sort((a, b) => b.people - a.people),
    jobs: require(`${__hooks}/lib_jobs.js`).list(app, { status: 'open', limit: 10 }).jobs,
    channel: Mail.publicChannel(app),
    pending: rows.filter((r) => r.status === 'pending').length,
  };
}

module.exports = { get: get };
