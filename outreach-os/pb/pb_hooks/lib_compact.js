/// <reference path="../pb_data/types.d.ts" />
/**
 * Compact answers for your AI agent (the CLI): the reads it makes on every
 * job answer only what a job uses, with ids for the next call; `--full
 * true` answers the whole thing (as the screens get it). The screens
 * (people) always get the full answer. Each shape is built from the full
 * answer of the op, so the two never disagree.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** A long text cut at n characters (the full answer has it whole). */
function cut(s, n) {
  const t = String(s === undefined || s === null ? '' : s);
  return t.length <= n ? t : t.slice(0, n) + ' [... --full true]';
}

/** An object without its empty values ('' and null; lists stay, even empty, so callers can count them). */
function lean(o) {
  const out = {};
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (v === '' || v === null || v === undefined) continue;
    if (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0) continue;
    out[k] = v;
  }
  return out;
}

/** An agent view { trigger: {request, at, done_at, error, pending, stale, queued, ...} } -> the asks that are out or refused, in one line each. */
function asks(agent) {
  const out = {};
  for (const k of Object.keys(agent || {})) {
    const e = agent[k];
    if (!e) continue;
    const state = e.pending ? 'working' : e.queued ? 'waiting' : e.stale ? 'not_picked_up' : e.error ? 'could_not' : '';
    if (state === '') continue;
    out[k] = lean({ state: state, request: e.request, error: e.error });
  }
  return out;
}

function changeLine(c) {
  return lean({ id: c.id, at: c.at, by: c.by, area: c.area, summary: c.summary, undone: c.undone_at !== '' ? true : '', can_undo: c.can_undo });
}

function head(o) {
  const a = o.autopilot || {};
  return lean({
    id: o.id,
    name: o.name,
    status: o.status,
    goal: cut(o.goal, 700),
    website: o.website,
    audience: o.audience,
    autopilot: lean({ state: a.state, label: a.label, lead_target: a.lead_target, kept: a.kept, progress: a.progress, note: a.note }),
    sending: o.sending ? lean({ review_before_send: o.sending.review_before_send, followups: o.sending.followups, wait_days: o.sending.wait_days, daily_share: o.sending.daily_share, review_every_sends: o.sending.review_every_sends }) : '',
    people: o.people,
    asks: asks(o.agent),
    changes: Array.isArray(o.changes) ? o.changes.map(changeLine) : '',
  });
}

const SHAPES = {
  /** outreach.get: the outreach in short, its totals and step status (no feed, track, flows or other outreaches). */
  'outreach.get': (b) => {
    const out = { outreach: head(b.outreach) };
    if (b.totals) out.totals = b.totals;
    if (b.steps) out.steps = b.steps;
    if (b.outcomes) out.outcomes = b.outcomes.filter((x) => x.count > 0).map((x) => ({ key: x.key, count: x.count }));
    return out;
  },
  /** outreach.list: one line per outreach. */
  'outreach.list': (b) => ({
    overview: b.overview,
    outreaches: (b.outreaches || []).map((o) =>
      lean({ id: o.id, name: o.name, status: o.status, state: (o.autopilot || {}).label, lead_target: (o.autopilot || {}).lead_target, kept: (o.figures || {}).kept, people: o.people, sent: o.sent, replied: o.replied, interested: o.interested, next_send_at: o.next_send_at, asks: asks(o.agent) }),
    ),
    total: b.total,
  }),
  /** results.get: the figures, funnel, steps, groups, labels, screen and outcomes (no daily series, heatmap or flows). */
  'results.get': (b) =>
    lean({
      outreach: b.outreach,
      range: b.range,
      empty: b.empty,
      next_action: b.next_action,
      figures: b.figures,
      funnel: (b.funnel || []).map((x) => x.key + ' ' + x.count),
      by_step: b.by_step,
      by_group: (b.by_group || []).map((g) => lean({ group: g.group, name: g.name, status: g.status, contacted: g.contacted, replied: g.replied, interested: g.interested, rate: g.rate })),
      by_label: b.by_label,
      screen: b.screen ? lean({ screened: b.screen.screened, kept: b.screen.kept, dropped: b.screen.dropped, not_checked: b.screen.not_checked, dropped_by: b.screen.dropped_by, by_band: (b.screen.by_band || []).filter((x) => x.contacted > 0) }) : '',
      outcomes: (b.outcomes || []).filter((x) => x.count > 0).map((x) => ({ key: x.key, count: x.count })),
      results_ready: b.results_ready,
    }),
  /** people.get: the person, their screen, research and emails (the brief: brief.get; the feed: --full true). */
  'people.get': (b) => {
    const p = b.person || {};
    const q = p.qualify || null;
    const unsent = ['draft', 'waiting', 'scheduled'];
    return lean({
      person: lean({ id: p.id, name: p.name, email: p.email, company: p.company, role: p.role, website: p.website, linkedin: p.linkedin, source: p.source, source_url: p.source_url, stage: p.stage, outreach_name: p.outreach_name, notes: p.notes, closed_reason: p.closed_reason }),
      screen: q ? lean({ verdict: q.verdict, score: q.score, failed: q.failed, reason: q.reason }) : null,
      research: b.research ? lean({ summary: b.research.summary, facts: (b.research.facts || []).map((f) => lean({ text: f.text, url: f.url })), hook: b.research.hook, skip_reason: b.research.skip_reason }) : null,
      emails: (b.emails || []).map((e) => (unsent.indexOf(e.status) >= 0 ? lean({ id: e.id, kind: e.kind, step: e.step, status: e.status, subject: e.subject, body: e.body, edited: e.edited || '' }) : lean({ id: e.id, kind: e.kind, step: e.step, status: e.status, subject: e.subject, sent_at: e.sent_at }))),
      replies: (b.replies || []).map((r) => lean({ id: r.id, label: r.label, summary: r.summary, received_at: r.received_at })),
      group: b.group ? lean({ id: b.group.id, name: b.group.name, angle: b.group.angle }) : null,
      brief: 'brief.get --outreach ' + (p.outreach || ''),
      steps_to_write: b.steps_to_write,
      wait_days: b.wait_days,
    });
  },
  /** replies.get: the reply, the thread before it, the person and the research (no screen, no repeated bodies). */
  'replies.get': (b) => {
    const r = b.reply || {};
    const p = b.person || {};
    return lean({
      reply: lean({ id: r.id, kind: r.kind, label: r.label, summary: r.summary, subject: r.subject, from: r.from_name ? r.from_name + ' <' + r.from_email + '>' : r.from_email, received_at: r.received_at, body: r.body, needs_you: r.needs_you, handled: r.handled }),
      thread: (b.thread || []).filter((m) => m.id !== r.id).map((m) => lean({ type: m.type, kind: m.kind, step: m.kind === 'step' ? m.step : '', at: m.at, label: m.label, body: cut(m.body, 350) })),
      answers: (b.answers || []).filter((a) => a.status !== 'sent').map((a) => lean({ id: a.id, status: a.status, body: a.body })),
      person: lean({ id: p.id, name: p.name, email: p.email, company: p.company, role: p.role, stage: p.stage }),
      research: b.research ? lean({ summary: b.research.summary, hook: b.research.hook, facts: (b.research.facts || []).map((f) => f.text) }) : null,
      outreach: b.outreach ? lean({ id: b.outreach.id, name: b.outreach.name, goal: cut(b.outreach.goal, 500) }) : null,
    });
  },
  /** replies.list: one line per reply. */
  'replies.list': (b) =>
    lean({
      replies: (b.replies || []).map((r) =>
        lean({ id: r.id, person: r.person ? (r.person.name || r.person.email) + ' (' + r.person.id + ')' : '', outreach: r.outreach ? r.outreach.name : '', kind: r.kind !== 'human' ? r.kind : '', label: r.label, summary: r.summary, received_at: r.received_at, needs_you: r.needs_you || '', answer: r.answer ? r.answer.status || 'yes' : '', asks: asks(r.agent) }),
      ),
      counts: b.counts,
      total: b.total,
      since: b.since,
      next_cursor: b.next_cursor,
    }),
  /** groups.list: each group's criteria, angle and figures. */
  'groups.list': (b) =>
    lean({
      outreach: b.outreach,
      groups: (b.groups || []).map((g) => lean({ id: g.id, name: g.name, status: g.status, criteria: g.criteria, angle: g.angle, target: g.target, figures: g.figures, asks: asks(g.agent) })),
      ungrouped: b.ungrouped,
      total: b.total,
    }),
  /** groups.get: the group with its criteria (as groups.update takes them) and its find ask. */
  'groups.get': (b) => {
    const g = b.group || {};
    return { group: lean({ id: g.id, outreach: g.outreach, name: g.name, status: g.status, criteria: g.criteria, angle: g.angle, target: g.target, figures: g.figures, stages: g.stages, asks: asks(g.agent) }) };
  },
  /** plans.get: the sections and the suggestions in words. */
  'plans.get': (b) =>
    lean({
      plan: b.plan ? lean({ id: b.plan.id, version: b.plan.version, kind: b.plan.kind, sections: b.plan.sections }) : null,
      suggestions: (b.suggestions || []).map((s) => lean({ id: s.id, status: s.status, action: s.action_text, reason: s.reason, by: s.decided_by })),
      groups: (b.groups || []).map((g) => lean({ id: g.id, name: g.name, status: g.status })),
      latest: b.latest,
    }),
  /** changes.list: one line per change (before and after: --full true). */
  'changes.list': (b) => lean({ outreach: b.outreach, changes: (b.changes || []).map(changeLine), total: b.total, next_cursor: b.next_cursor }),
  /** targeting.get: the threshold, the lists and the toggles once. */
  'targeting.get': (b) => {
    const t = b.targeting || {};
    const same = JSON.stringify(t.large_companies) === JSON.stringify(t.large_default);
    return { targeting: lean({ outreach: t.outreach, threshold: t.threshold, competitors: (t.competitors || []).map((c) => c.value + (c.by === 'agent' ? ' (agent)' : '')), exclude: t.exclude, large_companies: same ? 'the default list (' + (t.large_companies || []).length + ' domains of large AI labs and big tech; --full true lists them)' : t.large_companies }) };
  },
  /** brief.get: the fields that are set. */
  'brief.get': (b) => {
    const x = Object.assign({}, b.brief || {});
    delete x.global;
    delete x.updated_at;
    delete x.filled;
    delete x.outreach;
    delete x.sample_by;
    delete x.sample_at;
    return { brief: lean(x) };
  },
  /** results.export: where the file is (its text: --full true). */
  'results.export': (b) => {
    const x = Object.assign({}, b);
    delete x.csv;
    return x;
  },
};

/** The compact answer of an op for your AI agent (unchanged when the op has no compact shape). */
function shape(name, body) {
  const f = SHAPES[name];
  if (f === undefined || body === null || typeof body !== 'object') return body;
  return f(body);
}

module.exports = { shape: shape, has: (name) => SHAPES[name] !== undefined, asks: asks, lean: lean, cut: cut };
