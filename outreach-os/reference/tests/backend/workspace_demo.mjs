/**
 * The outreach workspace on the demo seed: every tab of an outreach page
 * has real data (target groups with figures and a suggested group, briefs,
 * one outreach's own settings, a plan and a results analysis whose figures
 * match results.get, suggestions open, applied and dismissed, every Results
 * series, the Emails tab's filters, the CSV exports), and the seed asked
 * your AI agent nothing.
 *
 *   node reference/tests/backend/workspace_demo.mjs
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { boot, check, summary, PORT, BRIDGE } from './harness.mjs';

const t = await boot({ name: 'workspace_demo' });
const { api, mock } = t;
const DASH = /[\u2013\u2014]/;

try {
  execFileSync('node', [join(t.dir, 'tools', 'dev', 'seed_demo.mjs'), t.dir, String(PORT), String(BRIDGE), '--fresh'], { stdio: 'ignore' });
  check('the seed asked your AI agent nothing and called no bridge', (await mock.fires()).length === 0 && (await mock.calls()).count === 0, await mock.calls());
  const list = (await api.op('outreach.list')).outreaches;
  const by = (name) => list.find((o) => o.name === name);
  const o1 = by('Logistics CTOs in Europe');
  const o2 = by('Design partners for the reporting API');
  const o4 = by('Retail operations leaders');

  // Target groups.
  const g1 = await api.op('groups.list', { outreach: o1.id });
  const active = g1.groups.filter((g) => g.status === 'active' && g.created_by !== 'agent');
  const byAgent = g1.groups.filter((g) => g.created_by === 'agent');
  check('o1: two active groups with people and figures, one added by your AI agent (the plan, applied at once)', active.length === 2 && active.every((g) => g.figures.people > 0 && g.figures.contacted > 0 && Object.keys(g.criteria).length >= 5 && g.angle !== '') && byAgent.length === 1 && byAgent[0].status === 'active' && byAgent[0].figures.people === 0, g1.groups.map((g) => [g.name, g.status, g.created_by, g.figures.people]));
  check('o1: Ungrouped holds the person no group fits and the four ruled out', g1.ungrouped.people === 5 && g1.ungrouped.contacted === 0, g1.ungrouped);
  check('o1: lawful basis notes per market', active[0].criteria.lawful_basis.length === 2, active[0].criteria.lawful_basis);
  const g2 = await api.op('groups.list', { outreach: o2.id });
  check('o2: three groups (one added by your AI agent), everyone in one', g2.groups.length === 3 && g2.ungrouped.people === 0 && g2.groups.filter((g) => g.created_by === 'agent').length === 1, g2.groups.map((g) => g.figures.people));
  check('o4 (draft): one group with its 4 people', (await api.op('groups.list', { outreach: o4.id })).groups[0].figures.people === 4);
  check('people.list --group on the demo', (await api.op('people.list', { outreach: o1.id, group: active[0].id })).total === active[0].figures.people);

  // Brief and settings.
  const b1 = (await api.op('brief.get', { outreach: o1.id })).brief;
  check('o1 brief filled: offer, proof points, tone, never say, a sample email', b1.filled >= 6 && b1.tone === 'direct' && b1.proof_points.length === 3 && b1.never_say.length === 3 && b1.sample_email.length > 100 && b1.global.sender_name === 'Maya Chen', b1);
  check('o1 sample email drafted by your AI agent, with placeholders', b1.sample_by === 'agent' && b1.sample_at !== '' && b1.sample_email.indexOf('{first_name}') >= 0 && b1.sample_subject.indexOf('{company}') >= 0, [b1.sample_by, b1.sample_subject]);
  check('o2 brief: warm and medium (180 words)', (await api.op('brief.get', { outreach: o2.id })).brief.words.first === 180);
  const st2 = await api.op('outreach.settings-get', { outreach: o2.id });
  const row = (v, k) => v.rows.find((r) => r.key === k);
  check("o2's own settings: daily share 10, 5 days between emails", row(st2, 'daily_share').overridden && row(st2, 'daily_share').value === 10 && row(st2, 'wait_days').value === 5 && row(st2, 'wait_days').global === 4, st2.rows);
  check("o1: the applied suggestion's daily share", row(await api.op('outreach.settings-get', { outreach: o1.id }), 'daily_share').value === 15);

  // Plan and analysis.
  const pl = await api.op('plans.list', { outreach: o1.id });
  check('o1: a plan and a results analysis, newest first, both asks idle', pl.plans.length === 2 && pl.plans[0].kind === 'results' && pl.plans[1].kind === 'plan' && pl.results_ready.ready === true && pl.open_suggestions === 2, pl);
  const plan = await api.op('plans.get', { outreach: o1.id });
  check('the plan: six sections with items, its group, three applied (two by your AI agent, one a competitor; the daily share by you)', plan.plan.sections.length === 6 && plan.plan.sections.every((s) => s.body !== '') && plan.groups.length === 1 && plan.suggestions.filter((s) => s.status === 'applied').length === 3 && plan.suggestions.filter((s) => s.decided_by === 'agent').length === 2 && plan.suggestions.some((s) => s.action_text === 'Rule out the competitor Clipform' && s.decided_by === 'agent'), plan.suggestions.map((s) => s.status + ' ' + s.decided_by));
  const applied = plan.suggestions.find((s) => s.status === 'applied' && s.decided_by === 'you');
  check('the applied one says who and when', applied.decided_by === 'you' && applied.decided_at !== '' && applied.result === 'Set Daily share to 15', applied);
  const an = await api.op('plans.get', { outreach: o1.id, kind: 'results' });
  const res = await api.op('results.get', { outreach: o1.id, range: 'all' });
  check("the analysis rests on the app's own figures", an.plan.sections.find((s) => s.key === 'works').body.indexOf(res.figures.replied_people + ' of ' + res.figures.contacted + ' people contacted replied (' + res.figures.reply_rate + ' percent)') === 0, an.plan.sections[0].body);
  check('the analysis: the rewrite dismissed, the call to action applied by your AI agent, the wait open again (its change undone), the send window waiting for you; each with figures', an.suggestions.filter((s) => s.status === 'dismissed').length === 1 && an.suggestions.filter((s) => s.status === 'applied' && s.decided_by === 'agent').length === 1 && an.suggestions.filter((s) => s.status === 'open').map((s) => s.action.key).sort().join() === 'send_window,wait_days' && an.suggestions.every((s) => Object.keys(s.figures).length > 0), an.suggestions.map((s) => s.status));
  check('no en or em dashes in what the seed wrote', !DASH.test(JSON.stringify([plan, an, b1, g1])));
  const sl = await api.op('suggestions.list', { outreach: o1.id });
  check('suggestions.list counts: 2 open, 4 applied, 1 dismissed', sl.counts.open === 2 && sl.counts.applied === 4 && sl.counts.dismissed === 1, sl.counts);
  // The autopilot story: the change log, lead targets, an outreach out of people to find, an attachment.
  const ch1 = await api.op('changes.list', { outreach: o1.id });
  check('o1 change log: your AI agent changes, one undone by you, newest first', ch1.total >= 6 && ch1.changes.filter((c) => c.by === 'agent').length >= 5 && ch1.changes.filter((c) => c.undone_at !== '').length === 1 && ch1.changes.every((c, i, a) => i === 0 || a[i - 1].at >= c.at), ch1.changes.map((c) => c.by + ' ' + c.summary + (c.undone_at ? ' (undone)' : '')));
  check('o1 wait days back to the global value after the undo', !row(await api.op('outreach.settings-get', { outreach: o1.id }), 'wait_days').overridden);
  const ol = await api.op('outreach.list', {});
  const r1 = ol.outreaches.find((x) => x.id === o1.id);
  const r2 = ol.outreaches.find((x) => x.id === o2.id);
  check('lead targets and states in words: o1 40, o2 out of people to find', r1.autopilot.lead_target === 40 && r1.autopilot.label !== '' && r2.autopilot.lead_target === 20 && r2.autopilot.state === 'exhausted' && r2.autopilot.label === 'Out of people to find', [r1.autopilot, r2.autopilot]);
  check('the overview strip on the demo', ol.overview.total === 4 && ol.overview.running === 2 && ol.overview.leads === 70 && ol.overview.contacted > 10 && ol.overview.meetings === 3, ol.overview);
  const att = (await api.op('app.home', {})).attention;
  check('Home: Keep looking for the design partners outreach', att.length === 1 && att[0].outreach === o2.id && att[0].action === 'keep_looking', att);
  const al = await api.op('attachments.list', { outreach: o1.id });
  check('o1: the one-pager attached to first emails', al.attachments.length === 1 && al.attachments[0].name === 'Fieldnote one-pager.pdf' && al.attachments[0].attach_to === 'first', al.attachments);

  // The screen.
  const tg1 = (await api.op('targeting.get', { outreach: o1.id })).targeting;
  check('o1 targeting: two competitors of yours and one your AI agent added, threshold 60', tg1.competitors.map((c) => c.value).join() === 'fieldsnap.example,Snapforms,Clipform' && tg1.competitors[2].by === 'agent' && tg1.threshold === 60, tg1.competitors);
  const nf = await api.op('people.list', { outreach: o1.id, column: 'not_a_fit' });
  const reasonOf = (name) => (nf.people.find((x) => x.name === name) || {}).closed_reason || '';
  check('Not a fit: a competitor and a large company by code, an investor and a public figure by the screen', nf.total === 4 && reasonOf('Nils Krause') === 'Competitor on your list (fieldsnap.example)' && reasonOf('Ravi Menon') === 'Large AI lab or big tech company (amazon.com)' && reasonOf('Erik Holm').indexOf('Failed: No conflict') === 0 && reasonOf('Sara Lind').indexOf('Failed: Reachable') === 0, nf.people.map((x) => x.name + ': ' + x.closed_reason));
  const q1 = await api.op('people.list', { outreach: o1.id, column: 'qualify' });
  check('o1 Qualify: two kept and waiting for research, with scores', q1.total === 2 && q1.people.every((x) => x.stage === 'qualified' && x.score >= 60 && x.qualify.checks.uses_it.pass === true), q1.people.map((x) => x.score));
  const sorted = await api.op('people.list', { outreach: o1.id, sort: 'score' });
  check('people.list by score: highest first', sorted.people.filter((x) => x.score !== null).every((x, i, a) => i === 0 || a[i - 1].score >= x.score));
  const rvd = await api.op('emails.list', { status: 'review', outreach: o1.id });
  check('o1 Review sorted by score', rvd.cards.filter((c) => c.type === 'person').map((c) => c.person.score).every((v, i, a) => i === 0 || a[i - 1] >= v));
  check('o2: a screen batch out (Qualifying)', (await api.op('people.list', { outreach: o2.id, column: 'qualify' })).people.filter((x) => x.stage === 'qualifying').length === 2);
  const o3 = by('Podcast guests: operations leaders');
  const nc3 = await api.op('people.list', { outreach: o3.id });
  check('the podcast outreach: people from before the screen read Not checked', nc3.counts.not_checked === 2 && nc3.people.every((x) => x.qualify === null), nc3.counts);
  const scr = res.screen;
  check('results: screened, kept, dropped by check, reply rate by band', scr.screened === 32 && scr.kept === 28 && scr.dropped === 4 && scr.dropped_by.some((x) => x.key === 'code' && x.count === 2) && scr.by_band.filter((b) => b.contacted > 0).length >= 2, scr);
  const st1 = (await api.op('outreach.get', { outreach: o1.id })).steps.qualify;
  check('o1 steps: kept, dropped', st1.kept === 28 && st1.dropped === 4, st1);
  check('o2: a plan with one open suggestion', (await api.op('plans.get', { outreach: o2.id })).suggestions.length === 1);

  // Results: every chart has data.
  const f = res.figures;
  check('results figures', f.contacted > 10 && f.replies > 3 && f.reply_rate > 0 && f.meetings > 0 && f.bounced > 0 && f.median_first_reply_hours > 0, f);
  check('funnel: every step holds people', res.funnel.every((x) => x.count > 0), res.funnel.map((x) => x.key + ':' + x.count));
  check('daily: sends on several days, a cumulative reply rate', res.daily.filter((d) => d.sent > 0).length >= 5 && res.daily[res.daily.length - 1].cumulative_reply_rate === f.reply_rate, res.daily.length);
  check('by step: replies to the first email and to a follow-up', res.by_step.length >= 2 && res.by_step[0].replied > 0 && res.by_step.slice(1).some((s) => s.replied > 0), res.by_step);
  check('by group: the three groups (the one your AI agent added still empty) and Ungrouped, with contacts', res.by_group.length === 4 && res.by_group.filter((g) => g.contacted > 0).length >= 2, res.by_group);
  check('by label: at least four labels', res.by_label.length >= 4, res.by_label);
  check('heatmap: several weekday and hour cells', res.heatmap.cells.length >= 5 && res.heatmap.max_rate > 0, res.heatmap.cells.length);
  check('outcomes: several kinds', res.outcomes.filter((x) => x.count > 0).length >= 3, res.outcomes);
  const r4 = await api.op('results.get', { outreach: o4.id });
  check('the draft outreach: empty, the next action is Start', r4.empty === true && r4.next_action.kind === 'start' && r4.next_action.count === 4, r4.next_action);
  check('o2 results not empty', (await api.op('results.get', { outreach: o2.id, range: '14' })).empty === false);

  // Emails tab and exports.
  const el = await api.op('emails.list', { outreach: o1.id, by: 'person' });
  check('the Emails tab: review, scheduled, sent and writing all hold people', el.counts.review > 0 && el.counts.scheduled > 0 && el.counts.sent > 0 && el.counts.writing > 0 && el.people.length > 0, el.counts);
  const sentView = await api.op('emails.list', { outreach: o1.id, by: 'person', status: 'sent' });
  check('a contacted person: day 0 then the follow-up a few days later', sentView.people.some((x) => x.emails.length >= 2 && x.emails[0].day === 0 && x.emails[1].status === 'sent' && x.emails[1].day >= 4), sentView.people.slice(0, 3).map((x) => x.emails.map((e) => [e.status, e.day])));
  const xp = await api.op('results.export', { outreach: o1.id, kind: 'people' });
  check('people export: every person of o1', xp.rows === o1.people && xp.csv.indexOf('CTOs and engineering leads') > 0, xp.rows);
  check('emails export', (await api.op('results.export', { outreach: o1.id, kind: 'emails' })).rows > f.emails_sent - 1);

  // The feed.
  const feed = (await api.op('activity.list', { outreach: o1.id, limit: 200 })).activity.map((a) => a.text);
  check('the feed tells the workspace story', feed.includes('Your AI agent wrote a plan for ' + o1.name) && feed.includes('Your AI agent analysed the results of ' + o1.name) && feed.includes('You applied a suggestion: Set Daily share to 15') && feed.includes('Your AI agent added the group Fleet and depot managers to ' + o1.name) && feed.some((x) => x.indexOf('Changed the brief of ' + o1.name) === 0) && feed.some((x) => x.indexOf('Your AI agent changed ' + o1.name + ': ') === 0) && feed.some((x) => x.indexOf('Undid a change to ' + o1.name + ': ') === 0) && feed.includes('Attached Fieldnote one-pager.pdf to the emails of ' + o1.name), feed.filter((x) => /plan|analysed|suggest|brief|group|change|Attached/.test(x)));
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('workspace_demo');
