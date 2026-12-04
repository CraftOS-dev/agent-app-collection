/// <reference path="../pb_data/types.d.ts" />
/**
 * The pipeline (SPEC 3): person stages, the flow columns they show in, the
 * milestones a move sets, and the one function every stage change goes
 * through (move), which also writes the feed row and tells open screens
 * which band moved.
 *
 *   column of a stage: queued added | qualifying, qualified qualify |
 *   researching research | drafting draft | review review | scheduled,
 *   contacted sent | following_up followup | replied replied | interested,
 *   meeting interested; a closed stage is its own outcome key (closed_from
 *   keeps the column it left from; not_a_fit from the screen: qualify).
 *
 * Milestones (set once, the first time): qualified_at (passed the screen), asked_at (entered Research),
 * researched_at (Draft), drafted_at (Review), approved_at (Sent), first_sent_at,
 * followup_sent_at (Follow-up), replied_at (Replied), won_at (Interested).
 * "Reached column X" is the milestone, never the current stage.
 */

const STAGES = ['queued', 'qualifying', 'qualified', 'researching', 'drafting', 'review', 'scheduled', 'contacted', 'following_up', 'replied', 'interested', 'meeting', 'not_interested', 'later', 'no_reply', 'bounced', 'opted_out', 'skipped', 'stopped', 'not_a_fit', 'referred'];
const CLOSED = ['not_interested', 'later', 'no_reply', 'bounced', 'opted_out', 'skipped', 'stopped', 'not_a_fit', 'referred'];
/** Stages before any reply: the pipeline still works on them. */
const ACTIVE = ['queued', 'qualifying', 'qualified', 'researching', 'drafting', 'review', 'scheduled', 'contacted', 'following_up'];
/** Stages before the first email went out. */
const UNSENT = ['queued', 'qualifying', 'qualified', 'researching', 'drafting', 'review', 'scheduled'];
const TALKING = ['replied', 'interested', 'meeting'];

const COLUMNS = [
  { key: 'added', label: 'Added', stages: ['queued'], milestone: '' },
  { key: 'qualify', label: 'Qualify', stages: ['qualifying', 'qualified'], milestone: 'qualified_at' },
  { key: 'research', label: 'Research', stages: ['researching'], milestone: 'asked_at' },
  { key: 'draft', label: 'Draft', stages: ['drafting'], milestone: 'researched_at' },
  { key: 'review', label: 'Review', stages: ['review'], milestone: 'drafted_at' },
  { key: 'sent', label: 'Sent', stages: ['scheduled', 'contacted'], milestone: 'first_sent_at' },
  { key: 'followup', label: 'Follow-up', stages: ['following_up'], milestone: 'followup_sent_at' },
  { key: 'replied', label: 'Replied', stages: ['replied'], milestone: 'replied_at' },
  { key: 'interested', label: 'Interested', stages: ['interested', 'meeting'], milestone: 'won_at' },
];
const OUTCOMES = [
  { key: 'no_reply', label: 'No reply' },
  { key: 'not_interested', label: 'Not interested' },
  { key: 'later', label: 'Later' },
  { key: 'bounced', label: 'Bounced' },
  { key: 'opted_out', label: 'Opted out' },
  { key: 'skipped', label: 'Skipped' },
  { key: 'stopped', label: 'Stopped' },
  { key: 'not_a_fit', label: 'Not a fit' },
  { key: 'referred', label: 'Referred' },
];
const MILESTONES = ['qualified_at', 'asked_at', 'researched_at', 'drafted_at', 'approved_at', 'first_sent_at', 'followup_sent_at', 'replied_at', 'won_at'];

/** The milestone a stage reaches (set once). */
const REACH = { qualified: ['qualified_at'], researching: ['asked_at'], drafting: ['asked_at', 'researched_at'], review: ['drafted_at'], scheduled: ['drafted_at', 'approved_at'], contacted: ['first_sent_at'], following_up: ['followup_sent_at'], replied: ['replied_at'], interested: ['won_at'], meeting: ['won_at'] };

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

function isClosed(stage) {
  return CLOSED.indexOf(stage) >= 0;
}

/** The flow column key of a stage; a closed stage answers its outcome key. */
function columnOf(stage) {
  for (const c of COLUMNS) if (c.stages.indexOf(stage) >= 0) return c.key;
  return isClosed(stage) ? stage : '';
}

/**
 * Is the Review column on the flow (review on, or someone waiting in it)?
 * For one outreach: its own setting (an override, or the global one).
 * App-wide: the global setting, any outreach that reviews on its own, or
 * anyone in Review.
 */
function reviewShown(app, oid) {
  const u = L('lib_util');
  if (oid) {
    if (L('lib_settings').forOutreach(app, oid).review_before_send) return true;
    return u.count(app, "SELECT COUNT(*) AS n FROM people WHERE stage = 'review' AND outreach = {:o}", { o: oid }) > 0;
  }
  if (L('lib_settings').current(app).review_before_send) return true;
  if (u.count(app, "SELECT COUNT(*) AS n FROM outreaches WHERE status != 'archived' AND json_valid(settings) AND json_extract(settings, '$.review_before_send') = 1") > 0) return true;
  return u.count(app, "SELECT COUNT(*) AS n FROM people WHERE stage = 'review'") > 0;
}

/**
 * The flow column a stage stands in for the bands and the outcomes: as
 * columnOf, except that a scheduled person (approved, the first email not
 * sent yet) still stands before Sent: in Review, or Draft when Review is
 * not on the flow. Only a sent email moves a person into Sent.
 */
function flowColumnOf(stage, shown) {
  if (stage === 'scheduled') return shown ? 'review' : 'draft';
  return columnOf(stage);
}

/** The column a person shows in (closed people: their outcome). */
function columnOfPerson(person) {
  return columnOf(person.getString('stage'));
}

/**
 * Move a person to a stage and say so in the feed. opts: { verb, reason,
 * label, step, count, task, quiet (no feed row) }. Answers true when the
 * stage changed. A closed person keeps where it left from (closed_from); a
 * person reopened from a closed stage (a relabel) loses it.
 */
function move(ctx, person, to, opts) {
  const o = opts || {};
  const u = L('lib_util');
  if (STAGES.indexOf(to) < 0) throw new Error('unknown stage ' + to);
  const from = person.getString('stage');
  const now = u.nowIso();
  if (from === to && !o.force) return false;
  const shown = from === 'scheduled' || to === 'scheduled' ? reviewShown(ctx.app, person.getString('outreach')) : true;
  person.set('stage', to);
  person.set('stage_at', now);
  for (const m of REACH[to] || []) if (person.getString(m) === '') person.set(m, now);
  if (isClosed(to)) {
    if (!isClosed(from)) person.set('closed_from', flowColumnOf(from, shown));
    person.set('closed_reason', u.clip(o.reason || '', 300));
    person.set('next_at', '');
  } else if (isClosed(from)) {
    person.set('closed_from', '');
    person.set('closed_reason', '');
  }
  ctx.app.save(person);
  if (!o.quiet) {
    L('lib_activity').write(ctx, { verb: o.verb || 'marked', person: person, from: from, to: to, reason: o.reason, label: o.label, step: o.step, count: o.count, task: o.task });
  }
  L('lib_bus').move(flowColumnOf(from, shown), flowColumnOf(to, shown), person.id);
  return true;
}

/** The person's milestones as one object (ISO text, '' when not reached). */
function milestones(person) {
  const u = L('lib_util');
  const out = {};
  for (const m of MILESTONES) out[m] = u.iso(person.getString(m));
  return out;
}

module.exports = { reviewShown: reviewShown, flowColumnOf: flowColumnOf, STAGES: STAGES, CLOSED: CLOSED, ACTIVE: ACTIVE, UNSENT: UNSENT, TALKING: TALKING, COLUMNS: COLUMNS, OUTCOMES: OUTCOMES, MILESTONES: MILESTONES, isClosed: isClosed, columnOf: columnOf, columnOfPerson: columnOfPerson, move: move, milestones: milestones };
