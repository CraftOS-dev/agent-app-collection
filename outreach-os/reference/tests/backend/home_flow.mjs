/**
 * The Sankey flow (owner request 2026-11-16): app.home.flow (sources: lead
 * source), app.home.flow_outreach (sources: outreaches), results.get flow
 * (lead source) and flow_group (target groups and Ungrouped). Every person
 * is one path: source -> leads -> the steps reached -> one end (a closed
 * stage, a meeting after Interested, or In progress). Checked: flow is
 * conserved (in = out at every step), sources and ends add up to the
 * people, no zero nodes or links, outcome nodes shared across steps, the
 * steps agree with the funnel; on an empty database, the demo seed and a
 * COPY of the live database (the original is only read).
 *
 *   node reference/tests/backend/home_flow.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { boot, check, summary, PORT, BRIDGE } from './harness.mjs';

const LIVE_COPY_FROM = process.argv[2] || 'C:/Users/zfoong/Desktop/agent/code/git/CraftBot/_agentapp_migration_backup/outreach_os_before_qualify_20261116/data.db';
const STEPS = ['leads', 'qualified', 'contacted', 'replied', 'interested'];
const KINDS = ['source', 'stage', 'outcome', 'progress'];
const DASH = /[\u2013\u2014]/;

/** Every structural rule of a flow; answers the problems found ([] = sound). */
function problems(f, people) {
  const out = [];
  const byId = {};
  for (const n of f.nodes) {
    if (byId[n.id]) out.push('node twice: ' + n.id);
    byId[n.id] = n;
    if (!(n.count > 0)) out.push('zero node: ' + n.id);
    if (KINDS.indexOf(n.kind) < 0) out.push('kind: ' + n.id + ' ' + n.kind);
    if (typeof n.label !== 'string' || n.label === '' || DASH.test(n.label) || /_/.test(n.label)) out.push('label: ' + n.id + ' "' + n.label + '"');
  }
  const inOf = (id) => f.links.filter((l) => l.target === id).reduce((a, l) => a + l.count, 0);
  const outOf = (id) => f.links.filter((l) => l.source === id).reduce((a, l) => a + l.count, 0);
  for (const l of f.links) {
    if (!(l.count > 0)) out.push('zero link: ' + l.source + '>' + l.target);
    if (!byId[l.source] || !byId[l.target]) out.push('link to a missing node: ' + l.source + '>' + l.target);
  }
  for (const n of f.nodes) {
    if (n.kind === 'source') {
      if (inOf(n.id) !== 0 || outOf(n.id) !== n.count) out.push('source ' + n.id + ' in ' + inOf(n.id) + ' out ' + outOf(n.id) + ' count ' + n.count);
      if (f.links.some((l) => l.source === n.id && l.target !== 'leads')) out.push('source not into leads: ' + n.id);
    } else if (n.kind === 'stage') {
      if (n.id !== 'leads' && inOf(n.id) !== outOf(n.id)) out.push('not conserved at ' + n.id + ': in ' + inOf(n.id) + ' out ' + outOf(n.id));
      if (n.id === 'leads' && inOf(n.id) !== outOf(n.id)) out.push('not conserved at leads: in ' + inOf(n.id) + ' out ' + outOf(n.id));
      if (inOf(n.id) !== n.count) out.push('stage count ' + n.id);
    } else {
      if (outOf(n.id) !== 0 || inOf(n.id) !== n.count) out.push('end ' + n.id + ' in ' + inOf(n.id) + ' out ' + outOf(n.id));
    }
  }
  const sources = f.nodes.filter((n) => n.kind === 'source').reduce((a, n) => a + n.count, 0);
  const ends = f.nodes.filter((n) => n.kind === 'outcome' || n.kind === 'progress').reduce((a, n) => a + n.count, 0);
  if (people !== undefined && (sources !== people || ends !== people || (byId.leads ? byId.leads.count : 0) !== people)) out.push('totals: people ' + people + ', sources ' + sources + ', ends ' + ends);
  // Steps link only forward to the next step or to an end.
  for (const l of f.links) {
    const a = STEPS.indexOf(l.source);
    const b = STEPS.indexOf(l.target);
    if (a >= 0 && b >= 0 && b !== a + 1) out.push('skips a step: ' + l.source + '>' + l.target);
    if (byId[l.target] && byId[l.target].kind === 'source') out.push('into a source: ' + l.target);
  }
  return out;
}

const count = (f, id) => (f.nodes.find((n) => n.id === id) || { count: 0 }).count;

let t = await boot({ name: 'home_flow' });
try {
  const h0 = await t.api.op('app.home');
  check('empty: no nodes and no links (flow and flow_outreach)', h0.flow.nodes.length === 0 && h0.flow.links.length === 0 && h0.flow_outreach.nodes.length === 0, h0.flow);
  const d = (await t.api.op('outreach.create', { goal: 'A draft' })).outreach;
  await t.api.op('people.add', { outreach: d.id, text: 'a@one.example\nb@two.example' });
  const h1 = await t.api.op('app.home');
  check('two people just added: Added by you -> Leads -> In progress', problems(h1.flow, 2).length === 0 && h1.flow.nodes.map((n) => n.id).join() === 'src_added,leads,in_progress' && h1.flow.links.length === 2 && h1.flow.nodes[0].label === 'Added by you', h1.flow);
  const r1 = await t.api.op('results.get', { outreach: d.id });
  check('results.get: flow and flow_group (Ungrouped) on a new outreach', problems(r1.flow, 2).length === 0 && r1.flow_group.nodes[0].label === 'Ungrouped' && problems(r1.flow_group, 2).length === 0, r1.flow_group);

  // The demo seed.
  execFileSync('node', [join(t.dir, 'tools', 'dev', 'seed_demo.mjs'), t.dir, String(PORT), String(BRIDGE), '--fresh'], { stdio: 'ignore' });
  const h = await t.api.op('app.home');
  const people = h.totals.people;
  const p1 = problems(h.flow, people);
  check('demo flow (lead source): conserved, adds up, no zeros', p1.length === 0, p1);
  const p2 = problems(h.flow_outreach, people);
  check('demo flow_outreach: conserved, adds up, no zeros', p2.length === 0, p2);
  const srcs = h.flow.nodes.filter((n) => n.kind === 'source').map((n) => n.label);
  check('demo sources by lead source, plain words', srcs.includes('Added by you') && srcs.every((x) => ['Found by your AI agent', 'Added by you', 'Imported', 'Referral'].includes(x)), srcs);
  check('demo sources by outreach: the four not archived, by name', h.flow_outreach.nodes.filter((n) => n.kind === 'source').length === 4 && h.flow_outreach.nodes.some((n) => n.label === 'Logistics CTOs in Europe'), h.flow_outreach.nodes.filter((n) => n.kind === 'source'));
  check('demo: the steps agree with the funnel', ['qualified', 'contacted', 'replied', 'interested'].every((k) => count(h.flow, k) === h.funnel.find((x) => x.key === k).count) && count(h.flow, 'leads') === h.funnel[0].count, { flow: STEPS.map((k) => k + ':' + count(h.flow, k)), funnel: h.funnel.map((x) => x.key + ':' + x.count) });
  const naf = h.flow.links.filter((l) => l.target === 'not_a_fit').map((l) => l.source);
  check('one Not a fit node collects from Leads (the screen) and later', h.flow.nodes.filter((n) => n.id === 'not_a_fit').length === 1 && naf.includes('leads'), naf);
  check('meetings end after Interested; no reply ends after Contacted', h.flow.links.some((l) => l.source === 'interested' && l.target === 'meeting') && h.flow.links.some((l) => l.source === 'contacted' && l.target === 'no_reply'), h.flow.links.filter((l) => ['meeting', 'no_reply'].includes(l.target)));
  check('one In progress node, shared by every step it collects from', h.flow.nodes.filter((n) => n.kind === 'progress').length === 1 && h.flow.links.filter((l) => l.target === 'in_progress').length >= 3, h.flow.links.filter((l) => l.target === 'in_progress'));
  check('closed stages end in their outcome node', h.outcomes.filter((x) => x.count > 0).every((x) => count(h.flow, x.key) === x.count), { outcomes: h.outcomes, nodes: h.flow.nodes.filter((n) => n.kind === 'outcome') });
  for (const o of (await t.api.op('outreach.list')).outreaches) {
    const r = await t.api.op('results.get', { outreach: o.id });
    const pr = problems(r.flow, o.people).concat(problems(r.flow_group, o.people));
    check('results.get ' + o.name + ': flow and flow_group conserved, ' + o.people + ' people', pr.length === 0, pr);
  }
  const o1 = (await t.api.op('outreach.list')).outreaches.find((o) => o.name === 'Logistics CTOs in Europe');
  const rg = await t.api.op('results.get', { outreach: o1.id });
  check('flow_group sources: the two groups and Ungrouped', rg.flow_group.nodes.filter((n) => n.kind === 'source').map((n) => n.label).sort().join() === 'CTOs and engineering leads,Operations heads,Ungrouped', rg.flow_group.nodes.filter((n) => n.kind === 'source'));
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}

// A COPY of the live database (taken before the screen; every migration runs on the copy).
if (existsSync(LIVE_COPY_FROM)) {
  t = await boot({ name: 'home_flow_live', db: LIVE_COPY_FROM });
  try {
    const h = await t.api.op('app.home');
    const people = h.totals.people;
    const p1 = problems(h.flow, people).concat(problems(h.flow_outreach, people));
    check('live copy: flow and flow_outreach conserved, adding up to the ' + people + ' people', people > 0 && p1.length === 0, p1);
    check('live copy: the steps agree with the funnel', ['qualified', 'contacted', 'replied', 'interested'].every((k) => count(h.flow, k) === h.funnel.find((x) => x.key === k).count), { flow: STEPS.map((k) => k + ':' + count(h.flow, k)), funnel: h.funnel.map((x) => x.count) });
    for (const o of (await t.api.op('outreach.list')).outreaches) {
      const r = await t.api.op('results.get', { outreach: o.id });
      const pr = problems(r.flow, o.people).concat(problems(r.flow_group, o.people));
      check('live copy results.get: flow and flow_group conserved', pr.length === 0, pr);
    }
  } catch (err) {
    check('live copy: no exception', false, String(err.stack || err));
  } finally {
    t.stop();
  }
} else console.log('home_flow: no live copy at ' + LIVE_COPY_FROM + ' (skipped)');
summary('home_flow');
