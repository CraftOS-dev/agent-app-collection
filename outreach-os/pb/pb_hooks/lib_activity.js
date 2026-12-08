/// <reference path="../pb_data/types.d.ts" />
/**
 * The feed (SPEC 7.2 activity): one row per thing that happened, its line
 * built by code from structured fields (actor, verb, the person, the
 * outreach, a count, a label), never by a model. Stage moves carry
 * from_stage and to_stage, so the Home flow counts moves of the last 24
 * hours and pulses the band of each new one.
 *
 *   write(ctx, { verb, outreach, person, group, from, to, count, label, reason, step })
 */

const VERBS = ['created', 'started', 'paused', 'resumed', 'archived', 'done', 'renamed', 'added', 'imported', 'found', 'asked', 'researched', 'drafted', 'approved', 'edited', 'redraft', 'skipped', 'stopped', 'marked', 'scheduled', 'sent', 'followup_sent', 'answer_sent', 'test_sent', 'failed', 'replied', 'auto_reply', 'bounced', 'labelled', 'opted_out', 'no_reply', 'cannot', 'retried', 'removed', 'answer_drafted', 'answered', 'dnc', 'group_added', 'group_changed', 'grouped', 'planned', 'analysed', 'suggestion_applied', 'suggestion_dismissed', 'brief_changed', 'settings_changed', 'screen_asked', 'qualified', 'not_a_fit', 'kept', 'dropped', 'targeting_changed', 'changed', 'change_undone', 'exhausted', 'keep_looking', 'attached', 'detached'];

const LABELS = { interested: 'Interested', question: 'Question', meeting: 'Meeting', referral: 'Referral', not_now: 'Not now', not_interested: 'Not interested', unsubscribe: 'Unsubscribe', other: 'Other' };
const STAGE_WORDS = { interested: 'interested', meeting: 'meeting', not_interested: 'not interested', later: 'later', no_reply: 'no reply' };
const GROUP_WORDS = { edited: 'Changed the group ', paused: 'Paused the group ', resumed: 'Resumed the group ', accepted: 'Accepted the group ', dismissed: 'Dismissed the suggested group ', deleted: 'Deleted the group ' };

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** "Aiko Tanaka (Acme)", the email when there is no name. */
function who(person) {
  if (!person) return 'someone';
  const name = person.getString('name') || person.getString('email') || 'someone';
  const company = person.getString('company');
  return company !== '' ? name + ' (' + company + ')' : name;
}

function plural(n, one, many) {
  return n + ' ' + (n === 1 ? one : many);
}

/** The feed line of an entry (actor: you | agent | app). */
function line(actor, verb, x) {
  const p = x.personText || '';
  const o = x.outreachText || '';
  const agent = actor === 'agent';
  const you = actor === 'you';
  const reason = x.reason ? ': ' + x.reason : '';
  switch (verb) {
    case 'created':
      return 'Created ' + o;
    case 'started':
      return 'Started ' + o;
    case 'paused':
      return 'Paused ' + o;
    case 'resumed':
      return 'Resumed ' + o;
    case 'archived':
      return 'Archived ' + o;
    case 'done':
      return o + ' is done';
    case 'renamed':
      return 'Renamed the outreach to ' + o;
    case 'added':
      return (agent ? 'Your AI agent added ' : 'Added ') + (p !== '' ? p : plural(x.count || 0, 'person', 'people')) + ' to ' + o;
    case 'imported':
      return 'Imported ' + plural(x.count || 0, 'person', 'people') + ' to ' + o;
    case 'found':
      return 'Your AI agent found ' + plural(x.count || 0, 'person', 'people') + ' for ' + o;
    case 'asked':
      return 'Asked your AI agent to research ' + (p !== '' ? p : plural(x.count || 0, 'person', 'people') + ' in ' + o);
    case 'researched':
      return (agent ? 'Your AI agent researched ' : 'Saved the research for ') + p;
    case 'drafted':
      return (agent ? 'Your AI agent wrote ' : 'You wrote ') + plural(x.count || 1, 'email', 'emails') + ' for ' + p;
    case 'approved':
      if (x.answer) return (you ? 'You approved the answer to ' : 'Answer approved for ') + p;
      return (you ? 'You approved the emails for ' : 'Emails approved for ') + p;
    case 'edited':
      return 'You edited ' + (x.step ? 'follow-up ' + x.step : 'the first email') + ' for ' + p;
    case 'redraft':
      return 'Asked your AI agent to rewrite the emails for ' + p;
    case 'skipped':
      return (agent ? 'Your AI agent skipped ' : you ? 'You skipped ' : 'Skipped ') + p + reason;
    case 'stopped':
      return (you ? 'You stopped ' : 'Stopped ') + p + reason;
    case 'marked':
      return (you ? 'You marked ' : 'Marked ') + p + ' as ' + (STAGE_WORDS[x.to] || x.to || '');
    case 'scheduled':
      return 'Emails for ' + p + ' are scheduled';
    case 'sent':
      return 'Email sent to ' + p;
    case 'followup_sent':
      return 'Follow-up ' + (x.step || 1) + ' sent to ' + p;
    case 'answer_sent':
      return 'Answer sent to ' + p;
    case 'test_sent':
      return 'Test email for ' + p + ' sent to you';
    case 'failed':
      return 'Email to ' + p + ' failed' + reason;
    case 'replied':
      return 'Reply from ' + p;
    case 'auto_reply':
      return 'Auto-reply from ' + p;
    case 'bounced':
      return 'Email to ' + p + ' bounced';
    case 'labelled':
      return 'Reply from ' + p + ' labelled ' + (LABELS[x.label] || x.label || '');
    case 'opted_out':
      return p + ' opted out';
    case 'no_reply':
      return 'No reply from ' + p + ' after ' + plural(x.count || 1, 'email', 'emails');
    case 'cannot':
      return 'Your AI agent could not ' + (x.task || 'do this') + (p !== '' ? ' for ' + p : '') + reason;
    case 'retried':
      return 'Asked your AI agent again' + (p !== '' ? ' about ' + p : o !== '' ? ' about ' + o : '');
    case 'removed':
      return 'Removed ' + p + ' from ' + o;
    case 'answer_drafted':
      return (agent ? 'Your AI agent drafted an answer to ' : 'Answer drafted for ') + p;
    case 'answered':
      return 'You answered ' + p;
    case 'dnc':
      return 'Added ' + (x.value || '') + ' to do not contact' + reason;
    case 'group_added':
      if (x.label === 'suggested') return 'Your AI agent suggested the group ' + (x.value || '') + ' for ' + o;
      return (agent ? 'Your AI agent added the group ' : 'Added the group ') + (x.value || '') + ' to ' + o;
    case 'group_changed':
      return (GROUP_WORDS[x.label] || 'Changed the group ') + (x.value || '');
    case 'grouped':
      return (agent ? 'Your AI agent moved ' : 'Moved ') + plural(x.count || 0, 'person', 'people') + ' to ' + (x.value || 'Ungrouped');
    case 'planned':
      return 'Your AI agent wrote a plan for ' + o;
    case 'analysed':
      return 'Your AI agent analysed the results of ' + o;
    case 'suggestion_applied':
      return (you ? 'You applied a suggestion: ' : 'Suggestion applied: ') + (x.value || '');
    case 'suggestion_dismissed':
      return (you ? 'You dismissed a suggestion: ' : 'Suggestion dismissed: ') + (x.value || '');
    case 'brief_changed':
      return (agent ? 'Your AI agent changed the brief of ' : 'Changed the brief of ') + o + (x.value ? ': ' + x.value : '');
    case 'settings_changed':
      return 'Changed the settings of ' + o + (x.value ? ': ' + x.value : '');
    case 'screen_asked':
      return 'Asked your AI agent to check ' + (p !== '' ? p : plural(x.count || 0, 'person', 'people') + ' in ' + o);
    case 'qualified':
      return (agent ? 'Your AI agent kept ' : 'Kept ') + p + (x.label ? ' (score ' + x.label + ')' : '');
    case 'not_a_fit':
      return (agent ? 'Your AI agent ruled out ' : 'Not a fit: ') + p + reason;
    case 'kept':
      return 'You kept ' + p + ' anyway';
    case 'dropped':
      return 'You dropped ' + p;
    case 'targeting_changed':
      return (agent ? 'Your AI agent changed the targeting of ' : 'Changed the targeting of ') + o + (x.value ? ': ' + x.value : '');
    case 'changed':
      return (x.label === 'agent' ? 'Your AI agent changed ' : 'Changed ') + o + ': ' + (x.value || '');
    case 'change_undone':
      return 'Undid a change to ' + o + ': ' + (x.value || '');
    case 'exhausted':
      return 'Your AI agent has run out of people to find for ' + o;
    case 'keep_looking':
      return 'Asked your AI agent to keep looking for people for ' + o;
    case 'attached':
      return (agent ? 'Your AI agent attached ' : 'Attached ') + (x.value || 'a file') + ' to the emails of ' + o;
    case 'detached':
      return (agent ? 'Your AI agent removed the attachment ' : 'Removed the attachment ') + (x.value || '') + ' from ' + o;
    default:
      return verb;
  }
}

/**
 * Write one feed row. e: { verb, outreach (record or id), person (record),
 * from, to (stages), moved (people this one row moved, a batch; default 1),
 * count, label, reason, step, task, value, answer }. Answers the row.
 */
function write(ctx, e) {
  const u = L('lib_util');
  const app = ctx.app;
  if (VERBS.indexOf(e.verb) < 0) throw new Error('unknown activity verb ' + e.verb);
  const actor = L('lib_audit').actorOf(ctx);
  let outreach = e.outreach || null;
  if (typeof outreach === 'string') outreach = u.byId(app, 'outreaches', outreach);
  const person = e.person || null;
  if (outreach === null && person !== null) outreach = u.byId(app, 'outreaches', person.getString('outreach'));
  const rec = u.newRecord(app, 'activity');
  rec.set('at', u.nowIso());
  rec.set('actor', actor);
  rec.set('verb', e.verb);
  rec.set('outreach', outreach !== null ? outreach.id : '');
  rec.set('person', person !== null ? person.id : '');
  rec.set('from_stage', e.from || '');
  rec.set('to_stage', e.to || '');
  rec.set('moved', e.moved || 0);
  const group = e.group || null;
  rec.set('group', group === null ? '' : typeof group === 'string' ? group : group.id);
  const text = line(actor, e.verb, {
    personText: person !== null ? who(person) : e.personName || '',
    outreachText: outreach !== null ? outreach.getString('name') : '',
    count: e.count,
    label: e.label,
    reason: e.reason ? u.clip(u.squash(e.reason), 200) : '',
    step: e.step,
    to: e.to,
    task: e.task,
    value: e.value ? u.clip(u.squash(String(e.value)), 200) : '',
    answer: e.answer === true,
  });
  rec.set('text', u.clip(text, 500));
  app.save(rec);
  return rec;
}

function out(r) {
  const u = L('lib_util');
  return { id: r.id, at: u.iso(r.getString('at')), actor: r.getString('actor'), verb: r.getString('verb'), text: r.getString('text'), person: r.getString('person'), outreach: r.getString('outreach'), from_stage: r.getString('from_stage'), to_stage: r.getString('to_stage'), moved: Math.max(1, r.getInt('moved')), group: r.getString('group') };
}

/** activity.list: the feed, newest first; by outreach or person; scroll with cursor. */
function list(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const limit = u.int(p, 'limit', 30, 1, 200);
  const offset = u.cursor(p);
  const where = [];
  const bind = {};
  const outreach = u.str(p, 'outreach', '');
  if (outreach !== '') {
    where.push('outreach = {:o}');
    bind.o = L('lib_outreach').ref(app, outreach).id;
  }
  const person = u.str(p, 'person', '');
  if (person !== '') {
    where.push('person = {:p}');
    bind.p = L('lib_people').ref(app, person).id;
  }
  const w = where.length > 0 ? ' WHERE ' + where.join(' AND ') : '';
  const total = u.count(app, 'SELECT COUNT(*) AS n FROM activity' + w, bind);
  const ids = u.rows(app, 'SELECT id FROM activity' + w + ' ORDER BY at DESC, id DESC LIMIT ' + limit + ' OFFSET ' + offset, { id: '' }, bind);
  const items = ids.map((r) => out(app.findRecordById('activity', r.id)));
  return { activity: items, total: total, next_cursor: offset + items.length < total ? String(offset + items.length) : '' };
}

/** The latest n rows (Home's feed). */
function latest(app, n, outreachId) {
  const u = L('lib_util');
  const ids = outreachId ? u.rows(app, 'SELECT id FROM activity WHERE outreach = {:o} ORDER BY at DESC, id DESC LIMIT ' + n, { id: '' }, { o: outreachId }) : u.rows(app, 'SELECT id FROM activity ORDER BY at DESC, id DESC LIMIT ' + n, { id: '' });
  return ids.map((r) => out(app.findRecordById('activity', r.id)));
}

module.exports = { VERBS: VERBS, LABELS: LABELS, who: who, line: line, write: write, out: out, list: list, latest: latest };
