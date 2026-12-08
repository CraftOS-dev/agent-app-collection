/**
 * Plays your AI agent for scratch tests: reads the pending trigger requests
 * (the platform's agent_requests queue, as a reacting agent does), claims
 * each, does its task through the app's operations as the agent, and marks
 * it done. Never used against the live app.
 *
 *   import { simulate } from '<APP>/tools/dev/agent_sim.mjs';
 *   const done = await simulate({ port: 3201, app: '<scratch app dir>' }, { labelOf: (reply) => 'interested' });
 *
 *   node tools/dev/agent_sim.mjs <app dir> <port> [--loop] [--skip-every n]
 *
 * qualify_people: people.qualify for each person (opts.qualify(person)
 * answers {verdict, score, failed: [checks]}; default keep, score 80, all
 * four checks passed); prepare_people: research-save (3 facts with example
 * sources) and draft-save for every step people.get asks for (every n-th
 * person skipped with --skip-every); find_people: people.add with made-up
 * people at
 * example.com domains (in the group when the ask names group_id), then
 * people.find-done (opts.findCount(params, request) answers how many: 0 is
 * an empty find; with widen true it first adds a role to the group's
 * criteria through groups.update); redraft_email: draft-save again; handle_replies:
 * replies.label with the label opts.labelOf answers (default: a
 * "#label=<x>" marker in the reply body, else interested) and an answer for
 * the labels that get one; plan_outreach: plans.save with the six sections,
 * the brief's sample email, one group and two suggestions (opts.plan(o,
 * groups, request) may answer { groups, suggestions, brief } instead;
 * scope sample_email: brief.update of the sample only); review_results:
 * plans.save kind results with the figures of results.get and one
 * suggestion (opts.review(figures, request) may answer the suggestions).
 * Every save passes --request with the request id it answers (a replaced
 * one ends the run, marked rejected, as the trigger protocol says).
 */
import { client } from './api.mjs';

const ANSWERED = ['interested', 'question', 'meeting', 'referral'];
const LABELS = ['interested', 'question', 'meeting', 'referral', 'not_now', 'not_interested', 'unsubscribe', 'other'];

function markerLabel(body) {
  const m = /#label=([a-z_]+)/.exec(String(body || ''));
  return m && LABELS.includes(m[1]) ? m[1] : 'interested';
}

export async function simulate(conn, opts = {}) {
  const api = client(conn);
  const token = (await import('node:fs')).readFileSync((conn.app || api.app) + '/.agent-token', 'utf8').trim();
  const H = { 'X-A2App-Token': token, 'content-type': 'application/json' };
  const res = await fetch(api.base + "/api/collections/agent_requests/records?perPage=200&sort=created&filter=" + encodeURIComponent("status='pending'"), { headers: H });
  const list = (await res.json()).items || [];
  const done = [];
  let n = 0;
  for (const r of list) {
    // opts.only: answer only the requests it accepts (the rest stay pending, as for an agent that never came).
    if (opts.only && !opts.only(r)) continue;
    const patch = async (b) => {
      const x = await fetch(api.base + '/api/collections/agent_requests/records/' + r.id, { method: 'PATCH', headers: H, body: JSON.stringify(b) });
      if (x.status >= 400) throw new Error('agent_requests ' + r.id + ' -> ' + x.status + ' ' + (await x.text()));
    };
    await patch({ status: 'claimed', claimed_by: 'agent_sim' });
    const p = r.params || {};
    // Every save carries the request id it answers (a replaced request is refused: the run ends).
    const SAVES = ['people.qualify', 'people.research-save', 'emails.draft-save', 'people.add', 'people.find-done', 'replies.label', 'plans.save', 'brief.update', 'agent.cannot'];
    const a = (name, params) => api.op(name, SAVES.indexOf(name) >= 0 && !(name === 'people.add' && params.source) ? Object.assign({ request: r.id }, params) : params, { as: 'agent' });
    try {
      if (r.trigger === 'qualify_people') {
        for (const id of String(p.person_ids || '').split(',').filter(Boolean)) {
          const g = await a('people.get', { person: id });
          if (['not_a_fit', 'stopped', 'skipped'].includes(g.person.stage) || g.person.qualify) continue;
          const v = Object.assign({ verdict: 'keep', score: 80, failed: [] }, opts.qualify ? opts.qualify(g.person, g) || {} : {});
          const checks = {};
          for (const k of ['uses_it', 'reachable', 'no_conflict', 'email_ok']) checks[k] = { pass: !v.failed.includes(k), reason: (v.failed.includes(k) ? 'Fails: ' : 'Passes: ') + k.replace('_', ' ') + ' for ' + (g.person.name || g.person.email), url: 'https://example.com/check/' + id + '/' + k };
          await a('people.qualify', { person: id, verdict: v.verdict, score: v.score, checks: checks });
        }
      } else if (r.trigger === 'prepare_people') {
        for (const id of String(p.person_ids || '').split(',').filter(Boolean)) {
          n++;
          const g = await a('people.get', { person: id });
          // Already done or closed (skipped, stopped, removed meanwhile): nothing to do for this one.
          if (!['queued', 'researching', 'drafting'].includes(g.person.stage)) continue;
          const who = g.person.name || g.person.email;
          const company = g.person.company || 'their company';
          if (opts.skipEvery && n % opts.skipEvery === 0) {
            await a('people.research-save', { person: id, skip_reason: 'Not a fit: ' + company + ' does not run its own fleet' });
            continue;
          }
          await a('people.research-save', {
            person: id,
            summary: who + ' leads operations at ' + company + '. The company grew its team this year and is hiring.',
            facts: [
              { text: company + ' opened a new office this year.', url: 'https://example.com/news/' + id + '/office' },
              { text: who + ' spoke about scaling teams at a recent meetup.', url: 'https://example.com/talks/' + id },
              { text: company + ' lists 12 open roles on its site.', url: 'https://example.com/careers/' + id },
            ],
            hook: 'The new office means a second team to bring up to speed.',
          });
          const steps = [];
          for (let k = 0; k < g.steps_to_write; k++) {
            if (k === 0) steps.push({ step: 0, subject: 'Your new office at ' + company, body: 'Hi ' + (g.person.name || 'there') + ',\n\nI saw ' + company + ' opened a new office this year. ' + (opts.bodyExtra || '') + 'We help teams bring a second site up to speed in weeks.\n\nWould a 15 minute call next week be useful?' });
            else steps.push({ step: k, body: 'One more thought: teams like yours usually start with the onboarding checklist. Happy to send it over (' + k + ').' });
          }
          await a('emails.draft-save', { person: id, emails: steps });
        }
      } else if (r.trigger === 'find_people') {
        const count = opts.findCount ? Number(opts.findCount(p, r)) : Number(p.count || 3);
        // widen: the finds before came back empty; widen the group's criteria first (a logged change).
        if (p.widen === true && p.group_id) {
          const g = (await a('groups.get', { group: p.group_id })).group;
          const criteria = Object.assign({}, g.criteria || {}, { roles: ((g.criteria && g.criteria.roles) || []).concat(['Operations Lead ' + r.id.slice(0, 3)]) });
          await a('groups.update', { group: p.group_id, criteria: criteria });
        }
        if (count === 0) {
          await a('people.find-done', Object.assign({ outreach: p.outreach_id, found: 0 }, p.group_id ? { group: p.group_id } : {}));
          await patch({ status: 'done', result: 'Nobody new found' });
          done.push({ id: r.id, trigger: r.trigger, ok: true, found: 0 });
          continue;
        }
        const people = [];
        const pass = (k) => ({ pass: true, reason: 'Passes: ' + k.replace('_', ' '), url: 'https://example.com/check/' + k });
        for (let i = 0; i < count; i++) people.push({ name: 'Found Person ' + (i + 1), email: 'found' + (i + 1) + '.' + r.id.slice(0, 5) + '@found-co' + (i + 1) + '.example', company: 'Found Co ' + (i + 1), role: 'Head of Operations', source_url: 'https://example.com/team/' + i, qualify: { score: 70 + i, checks: { uses_it: pass('uses_it'), reachable: pass('reachable'), no_conflict: pass('no_conflict'), email_ok: pass('email_ok') } } });
        const added = await a('people.add', Object.assign({ outreach: p.outreach_id, people: people }, p.group_id ? { group: p.group_id } : {}));
        await a('people.find-done', Object.assign({ outreach: p.outreach_id, found: added.added }, p.group_id ? { group: p.group_id } : {}));
      } else if (r.trigger === 'plan_outreach' && p.scope === 'sample_email') {
        await a('brief.update', { outreach: p.outreach_id, sample_subject: 'A quicker way for {company}', sample_email: 'Hi {first_name},\n\n{hook}\n\nWe cut site reports from hours to minutes. Worth a 15 minute call? (rewritten ' + r.id.slice(0, 4) + ')' });
      } else if (r.trigger === 'plan_outreach') {
        const o = (await a('outreach.get', { outreach: p.outreach_id, brief: true })).outreach;
        const groups = (await a('groups.list', { outreach: p.outreach_id })).groups;
        const sections = [
          { key: 'goal', title: 'Goal', body: 'Calls booked from ' + o.name + '.', items: ['One clear ask: a 20 minute call'] },
          { key: 'audience', title: 'Audience', body: groups.length + ' groups so far.', items: groups.map((g) => g.name) },
          { key: 'method', title: 'Method', body: 'Email: the first email and ' + o.sending.followups + ' follow-ups, ' + o.sending.wait_days + ' days apart.' },
          { key: 'messaging', title: 'Messaging', body: 'Lead with the hours saved on site reports.' },
          { key: 'risks', title: 'Risks', body: 'Deliverability while the domain is new; lawful basis in each market.' },
          { key: 'success', title: 'Success measures', body: 'Reply rate of 8 percent, 3 meetings.' },
        ];
        const plan = Object.assign(
          {
            brief: { sample_subject: 'Site reports at {company}', sample_email: 'Hi {first_name},\n\n{hook}\n\nWe help teams cut site reports from hours to minutes. Would a 15 minute call next week be useful?' },
            groups: [{ name: 'Fleet managers ' + r.id.slice(0, 4), criteria: { roles: ['Fleet Manager'], seniority: ['manager'] }, angle: 'Fewer vehicle check forms', target: 20 }],
            suggestions: [
              { reason: 'A shorter wait keeps the thread fresh', figures: { wait_days: o.sending.wait_days }, action: { type: 'setting', key: 'wait_days', value: 3 } },
              { reason: 'People ask about offline use', figures: {}, action: { type: 'brief', field: 'must_mention', value: ['Works offline'] } },
            ],
          },
          opts.plan ? opts.plan(o, groups, r) || {} : {},
        );
        await a('plans.save', Object.assign({ outreach: p.outreach_id, kind: 'plan', sections: sections }, plan.brief ? { brief: plan.brief } : {}, plan.groups ? { groups: plan.groups } : {}, plan.suggestions ? { suggestions: plan.suggestions } : {}));
      } else if (r.trigger === 'review_results') {
        const res = await a('results.get', { outreach: p.outreach_id, range: 'all' });
        const f = res.figures;
        await a('plans.save', {
          outreach: p.outreach_id,
          kind: 'results',
          sections: [
            { key: 'works', title: 'What works', body: f.replied_people + ' of ' + f.contacted + ' contacted replied (' + f.reply_rate + '%).' },
            { key: 'not_working', title: 'What does not', body: f.bounced + ' bounced.' },
            { key: 'by_group', title: 'By group', body: res.by_group.map((g) => g.name + ' ' + g.rate + '%').join(', ') || 'No groups yet.' },
            { key: 'by_step', title: 'By step', body: res.by_step.map((s) => s.label + ' ' + s.replied + ' of ' + s.sent).join(', ') || 'Nothing sent yet.' },
          ],
          suggestions: opts.review ? opts.review(f, r) : [{ reason: 'Reply rate ' + f.reply_rate + '% after ' + f.emails_sent + ' emails', figures: { reply_rate: f.reply_rate, sent: f.emails_sent }, action: { type: 'setting', key: 'followups', value: 1 } }],
        });
      } else if (r.trigger === 'redraft_email') {
        const g = await a('people.get', { person: p.person_id });
        const unsent = g.emails.filter((e) => e.kind === 'step' && ['draft', 'waiting', 'scheduled'].includes(e.status));
        await a('emails.draft-save', { person: p.person_id, emails: unsent.map((e) => (e.step === 0 ? { step: 0, subject: e.subject, body: 'Shorter, as asked. ' + e.body.slice(0, 200) } : { step: e.step, body: 'Shorter follow-up ' + e.step + '.' })) });
      } else if (r.trigger === 'handle_replies') {
        for (const id of String(p.reply_ids || '').split(',').filter(Boolean)) {
          const g = await a('replies.get', { reply: id });
          const label = opts.labelOf ? opts.labelOf(g.reply, g) : markerLabel(g.reply.body);
          const params = { reply: id, label: label, summary: 'They said: ' + String(g.reply.body || '').split('\n')[0].slice(0, 80) };
          if (ANSWERED.includes(label)) params.answer_body = 'Thanks ' + (g.person.name || '') + '. Happy to share more: Tuesday or Wednesday afternoon both work for a short call.';
          await a('replies.label', params);
        }
      }
      await patch({ status: 'done', result: 'Done by agent_sim' });
      done.push({ id: r.id, trigger: r.trigger, ok: true });
    } catch (err) {
      await patch({ status: 'rejected', error: String(err.message || err).slice(0, 1900) });
      done.push({ id: r.id, trigger: r.trigger, ok: false, error: String(err.message || err) });
    }
  }
  return done;
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/tools/dev/agent_sim.mjs')) {
  const args = process.argv.slice(2);
  const app = args[0];
  const port = Number(args[1] || 3201);
  const loop = args.includes('--loop');
  const i = args.indexOf('--skip-every');
  const skipEvery = i >= 0 ? Number(args[i + 1]) : 0;
  if (port >= 3100 && port <= 3179) throw new Error('refusing live port ' + port);
  do {
    const r = await simulate({ port, app }, { skipEvery });
    if (r.length > 0) console.log(JSON.stringify(r));
    if (loop) await new Promise((res) => setTimeout(res, 3000));
  } while (loop);
}
