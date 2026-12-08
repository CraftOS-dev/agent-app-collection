/**
 * The Outreach OS demo (scratch copies only; never the live app):
 *
 *   node tools/dev/seed_demo.mjs <app dir> <port> [bridge port] [--fresh]
 *
 * Sets demo on (nothing is sent, Gmail is never read, your AI agent is never
 * asked) and builds four outreaches, 70 people, in realistic states across
 * every stage: research with sources, emails, replies with labels, answers,
 * bounces and auto-replies, and about three weeks of history, so Home looks
 * alive; the screen (QUALIFY.md): everyone researched passed it with a
 * score and four checks; people ruled out by code (a competitor, a large
 * company), by the screen (an investor, a public figure, no sign of need),
 * people kept and waiting for research, a screen batch out, and the
 * paused podcast outreach as people from before the screen (Not checked);
 * and the outreach workspace: target groups with criteria and
 * angles (one suggested by your AI agent), briefs, one outreach's own
 * settings, a plan and a results analysis written from the seeded figures
 * with suggestions open, applied and dismissed; the autopilot (AUTOPILOT.md):
 * lead targets, the Brief sample emails written by your AI agent, its
 * changes in the change log (one undone), the design partners outreach out
 * of people to find (Keep looking) and an attachment. Every date is
 * relative to now, so the story holds whenever it runs.
 *
 * How: what the app's operations can make is made through them (outreaches,
 * people, research, drafts, approvals, answer drafts); what only time and
 * the mailbox make (emails sent days ago, replies, the feed's history) is
 * written into the scratch database with SQL (node:sqlite) in the shapes the
 * app's code writes, the feed lines built by lib_activity.line itself.
 * --fresh stops the scratch server (and mock bridge), wipes the scratch
 * database and starts both again (refused on a live port).
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { client } from './api.mjs';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const FRESH = process.argv.includes('--fresh');
const APP = resolve(args[0] ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..'));
const PORT = Number(args[1] ?? 3201);
const BRIDGE = args[2] !== undefined ? Number(args[2]) : null;
for (const p of [PORT, BRIDGE]) if (p !== null && ((p >= 3100 && p <= 3179) || p === 7925 || p === 7926 || p >= 3900)) throw new Error('refusing port ' + p + ' (live, CraftBot or shadow)');
const DEV = join(APP, 'tools', 'dev');
const require = createRequire(import.meta.url);
const D = require(join(APP, 'pb', 'pb_hooks', 'lib_eng_days.js'));
const A = require(join(APP, 'pb', 'pb_hooks', 'lib_activity.js'));

if (FRESH) {
  execFileSync('bash', [join(DEV, 'stop.sh'), String(PORT)], { stdio: 'inherit' });
  if (BRIDGE !== null) execFileSync('bash', [join(DEV, 'stop.sh'), String(BRIDGE)], { stdio: 'inherit' });
  execFileSync('bash', [join(DEV, 'reset.sh'), APP], { stdio: 'inherit' });
  execFileSync('bash', [join(DEV, 'serve.sh'), APP, String(PORT)].concat(BRIDGE !== null ? [String(BRIDGE)] : []), { stdio: 'inherit' });
}

const api = client({ port: PORT, app: APP });
const you = (name, params) => api.op(name, params);
const agent = (name, params) => api.op(name, params, { as: 'agent' });

/* ------------------------------------------------------------------ time */

const machineZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONE = D.isZone(machineZone) ? machineZone : 'Europe/London';
const NOW = Date.now();
const MIN = 60000;
const HOUR = 3600000;
const DAY = 86400000;
const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri'];
const W = { zone: ZONE, start: '09:00', end: '17:00', days: WEEK };
const today = D.localAt(ZONE, NOW).day;

let seed = 20261115;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const pick = (list) => list[Math.floor(rnd() * list.length)];

/** A send day `n` send days before today (0: today), at a local time `minutesPast9` minutes after 09:00. */
function slot(n, minutesPast9) {
  let d = today;
  let left = n;
  while (left > 0) {
    d = D.addDays(d, -1);
    if (WEEK.includes(D.WEEKDAYS[D.weekday(d)])) left--;
  }
  const m = Math.max(20, Math.min(470, minutesPast9));
  return D.utcOf(ZONE, d, D.hhmmOf(9 * 60 + m));
}
const iso = (ms) => new Date(ms).toISOString();
const db = (ms) => (ms ? new Date(ms).toISOString().replace('T', ' ') : '');

/* ---------------------------------------------------------------- people */

const O = [
  {
    key: 'o1',
    name: 'Logistics CTOs in Europe',
    goal: 'Logistics CTOs in Europe\nI run Fieldnote: field teams record a site visit on their phone and get a structured report in two minutes. Mid-size logistics firms use it for warehouse audits and carrier checks.\nThe ask: a 20 minute call with CTOs and heads of operations to see if it fits their sites. fieldnote.example',
    website: 'https://fieldnote.example',
    audience: 'CTOs and heads of operations at logistics companies in Europe with 200 to 2,000 staff',
    leadTarget: 40,
    startedDays: 18,
    status: 'running',
    people: [
      ['Aiko Tanaka', 'CTO', 'Kestrel Freight', 'kestrelfreight.eu', 'interested_draft'],
      ['Jonas Weber', 'Head of Operations', 'Nordhafen Logistik', 'nordhafen-logistik.de', 'meeting'],
      ['Claire Dubois', 'VP Engineering', 'Transvia', 'transvia.fr', 'interested_sent'],
      ['Marco Rossi', 'COO', 'Portolano Shipping', 'portolano.it', 'following_up'],
      ['Sofia Lindqvist', 'CTO', 'Fjord Cargo', 'fjordcargo.se', 'contacted'],
      ['Tom Becker', 'Head of Logistics IT', 'Kestrel Freight', 'kestrelfreight.eu', 'stopped'],
      ['Elena Garcia', 'Director of Operations', 'Ruta Norte', 'rutanorte.es', 'replied_other'],
      ['Pieter de Vries', 'CTO', 'Havenlijn', 'havenlijn.nl', 'following_up'],
      ['Anna Kowalska', 'Head of Operations', 'Wisla Transport', 'wislatransport.pl', 'question'],
      ['Liam Byrne', 'CTO', 'Shannon Haulage', 'shannonhaulage.ie', 'contacted'],
      ['Nina Petrova', 'VP Operations', 'Danube Line', 'danubeline.eu', 'no_reply'],
      ['Oskar Nilsson', 'Head of Fleet', 'Fjord Cargo', 'fjordcargo.se', 'review'],
      ['Hugo Martin', 'CTO', 'Ligne Bleue', 'lignebleue.fr', 'following_up'],
      ['Greta Vogel', 'COO', 'Alpenroute', 'alpenroute.at', 'not_interested'],
      ['Daniel Costa', 'Head of Operations', 'Atlantica Cargo', 'atlanticacargo.pt', 'bounced'],
      ['Isabel Moreno', 'CTO', 'Meseta Logistica', 'mesetalogistica.es', 'meeting'],
      ['James Holt', 'Operations Director', 'Pennine Freight', 'penninefreight.co.uk', 'contacted'],
      ['Katarina Horvat', 'CTO', 'Adria Hub', 'adriahub.hr', 'scheduled'],
      ['Lukas Novak', 'Head of IT', 'Vltava Cargo', 'vltavacargo.cz', 'scheduled'],
      ['Mia Schulz', 'VP Engineering', 'Elbe Express', 'elbeexpress.de', 'review'],
      ['Noah Jensen', 'CTO', 'Kattegat Freight', 'kattegatfreight.dk', 'review'],
      ['Olivia Brown', 'Head of Operations', 'Severn Logistics', 'severnlogistics.co.uk', 'drafting'],
      ['Paul Lefevre', 'COO', 'Meuse Transport', 'meusetransport.be', 'researching'],
      ['Rita Santos', 'CTO', 'Douro Cargo', 'dourocargo.pt', 'researching'],
      ['Stefan Bauer', 'Head of Operations', 'Isar Logistik', 'isarlogistik.de', 'following_up'],
      ['Tessa Visser', 'Director of Engineering', 'Polder Freight', 'polderfreight.nl', 'contacted'],
      ['Hanna Berg', 'Head of Operations', 'Vasa Logistik', 'vasalogistik.se', 'qualified'],
      ['Tobias Engel', 'CTO', 'Rhein Cargo', 'rheincargo.de', 'qualified'],
      ['Nils Krause', 'Founder', 'Fieldsnap', 'fieldsnap.example', 'code_drop'],
      ['Ravi Menon', 'Director of Logistics', 'Amazon', 'amazon.com', 'code_drop'],
      ['Erik Holm', 'Partner', 'Nordic Freight Ventures', 'nfventures.example', 'not_a_fit'],
      ['Sara Lind', 'Keynote speaker', 'Logistics Futures', 'logisticsfutures.example', 'not_a_fit'],
    ],
    competitors: ['fieldsnap.example', 'Snapforms'],
  },
  {
    key: 'o2',
    name: 'Design partners for the reporting API',
    goal: 'Design partners for the reporting API\nFieldnote is opening its reporting API to five design partners: they get early access and a say in the roadmap, we get honest feedback. Looking for product leads at field service software companies.',
    website: '',
    audience: 'Product leads at field service and inspection software companies',
    leadTarget: 20,
    startedDays: 16,
    status: 'running',
    people: [
      ['Ben Carter', 'Head of Product', 'Sitewise', 'sitewise.io', 'interested_sent'],
      ['Chloe Adams', 'Product Lead', 'Inspecta', 'inspecta.app', 'meeting'],
      ['Dev Patel', 'VP Product', 'Crewline', 'crewline.io', 'interested_draft'],
      ['Emma Wilson', 'Product Manager', 'Fieldmate', 'fieldmate.co', 'replied_other'],
      ['Felix Hoffmann', 'CPO', 'Wartung Cloud', 'wartungcloud.de', 'later'],
      ['Grace Lee', 'Head of Product', 'Tidy Ops', 'tidyops.com', 'opted_out'],
      ['Henry Clarke', 'Product Lead', 'Route Ready', 'routeready.io', 'following_up'],
      ['Iris Kim', 'VP Product', 'Checkpoint HQ', 'checkpointhq.com', 'following_up'],
      ['Jack Turner', 'Director of Product', 'Jobsite Kit', 'jobsitekit.com', 'following_up'],
      ['Kara Singh', 'Product Lead', 'Patrolly', 'patrolly.io', 'contacted'],
      ['Leo Fischer', 'Head of Product', 'Prüfwerk', 'pruefwerk.de', 'contacted'],
      ['Maya Ito', 'CPO', 'Genba Systems', 'genba.jp', 'contacted'],
      ['Nora Hansen', 'Product Manager', 'Feltdata', 'feltdata.no', 'scheduled'],
      ['Omar Haddad', 'VP Product', 'Siteflow', 'siteflow.ae', 'review'],
      ['Priya Rao', 'Head of Product', 'AuditPal', 'auditpal.in', 'review'],
      ['Quinn Murphy', 'Product Lead', 'Walkround', 'walkround.ie', 'review'],
      ['Rosa Alvarez', 'CPO', 'Inspekto', 'inspekto.mx', 'researching'],
      ['Sam Okafor', 'Product Lead', 'Fieldbase', 'fieldbase.ng', 'qualifying'],
      ['Tara Quinn', 'Head of Product', 'Snaglist', 'snaglist.com', 'qualifying'],
      ['Uma Reddy', 'VP Product', 'Opscan', 'opscan.io', 'no_reply'],
      ['Victor Laurent', 'Product Manager', 'Chantier Plus', 'chantierplus.fr', 'no_reply'],
      ['Wendy Zhou', 'Head of Product', 'Gridcheck', 'gridcheck.com', 'not_a_fit'],
    ],
  },
  {
    key: 'o3',
    name: 'Podcast guests: operations leaders',
    goal: 'Podcast guests: operations leaders\nI host Field Notes, a 30 minute podcast about running teams that work on site. Looking for operations leaders with a story about a hard rollout. Remote recording, one hour of their time.',
    website: '',
    audience: 'Operations leaders with a public story about a rollout',
    startedDays: 24,
    status: 'paused',
    people: [
      ['Adam Price', 'VP Operations', 'Northgate Facilities', 'northgatefm.com', 'interested_sent'],
      ['Bella Romano', 'COO', 'Cantiere Group', 'cantieregroup.it', 'referral'],
      ['Carl Svensson', 'Head of Field Ops', 'Byggstad', 'byggstad.se', 'no_reply'],
      ['Diana Popescu', 'Operations Director', 'Carpat Build', 'carpatbuild.ro', 'no_reply'],
      ['Ethan Brooks', 'VP Field Services', 'Brightline Utilities', 'brightlineutil.com', 'no_reply'],
      ['Fiona Walsh', 'COO', 'Liffey Works', 'liffeyworks.ie', 'following_up'],
      ['George Mills', 'Head of Operations', 'Mills and Sons', 'millsandsons.co.uk', 'following_up'],
      ['Hana Sato', 'Operations Lead', 'Kaizen Field', 'kaizenfield.jp', 'contacted'],
      ['Ivan Horak', 'COO', 'Morava Servis', 'moravaservis.cz', 'review'],
      ['Julia Berg', 'VP Operations', 'Nordlicht Energie', 'nordlicht-energie.de', 'review'],
      ['Kofi Mensah', 'Head of Operations', 'Volta Grid', 'voltagrid.gh', 'skipped'],
      ['Lena Fischer', 'Ops Director', 'Rhein Service', 'rheinservice.de', 'replied_other'],
    ],
  },
  {
    key: 'o4',
    name: 'Retail operations leaders',
    goal: 'Retail operations leaders\nFieldnote for store visits: area managers record a visit and the report writes itself. Looking for heads of retail operations at chains with 50 or more stores.',
    website: 'https://fieldnote.example/retail',
    audience: 'Heads of retail operations at chains with 50 or more stores',
    startedDays: 0,
    status: 'draft',
    people: [
      ['Alice Monroe', 'Head of Retail Operations', 'Corner Market', 'cornermarket.co.uk', 'queued'],
      ['Bruno Keller', 'Director of Stores', 'Alpin Sport', 'alpinsport.ch', 'queued'],
      ['Cara Nolan', 'VP Store Operations', 'Harbour Home', 'harbourhome.ie', 'queued'],
      ['Dmitri Volkov', 'Head of Operations', 'Baltic Fresh', 'balticfresh.lt', 'queued'],
    ],
  },
];

const emailOf = (name, domain) => name.toLowerCase().split(' ')[0].normalize('NFD').replace(/[^a-z]/g, '') + '@' + domain;
const RANK = ['queued', 'qualifying', 'qualified', 'researching', 'drafting', 'review', 'scheduled', 'contacted', 'following_up'];
const needs = (target, stage) => {
  const t = { interested_draft: 'contacted', interested_sent: 'contacted', question: 'contacted', meeting: 'contacted', replied_other: 'contacted', later: 'contacted', not_interested: 'contacted', referral: 'contacted', opted_out: 'contacted', bounced: 'contacted', stopped: 'review', no_reply: 'following_up', skipped: 'researching' }[target] || target;
  return RANK.indexOf(t) >= RANK.indexOf(stage);
};

/* ------------------------------------------------------------------ main */

const status0 = await you('outreach.list', {});
if (status0.total > 0) {
  console.error('The scratch database already has outreaches; run with --fresh to start over.');
  process.exit(1);
}
await you('setup.init', { timezone: ZONE });
await you('settings.update', { sender_name: 'Maya Chen', signature: 'Maya Chen\nFounder, Fieldnote' });

const sqlite = new DatabaseSync(join(APP, 'pb', 'pb_data', 'data.db'));
sqlite.exec('PRAGMA busy_timeout = 10000');
sqlite.prepare('UPDATE settings SET demo = 1').run();

const plan = [];
for (const o of O) {
  const created = (await you('outreach.create', Object.assign({ goal: o.goal, website: o.website, audience: o.audience }, o.leadTarget ? { lead_target: o.leadTarget } : {}))).outreach;
  o.id = created.id;
  if (o.competitors) await you('targeting.update', { outreach: o.id, competitors: o.competitors });
  const list = o.people.map(([name, role, company, domain]) => ({ name, role, company, email: emailOf(name, domain), website: 'https://' + domain }));
  const added = await you('people.add', { outreach: o.id, people: list });
  if (added.skipped.length > 0) throw new Error('seed people skipped: ' + JSON.stringify(added.skipped));
  o.people.forEach((p, i) => plan.push({ o, i, id: added.people[i], name: p[0], role: p[1], company: p[2], domain: p[3], target: p[4], email: list[i].email }));
  if (o.status !== 'draft') await you('outreach.start', { outreach: o.id });
}

const SUBJECT = { o1: (p) => 'Site visit reports at ' + p.company, o2: (p) => 'Early access to the Fieldnote reporting API', o3: (p) => 'Guest spot on Field Notes?' };
const OPEN = {
  o1: (p) => 'Hi ' + p.name.split(' ')[0] + ',\n\nI saw ' + p.company + ' added two new cross-dock sites this year. Teams in that spot usually lose a day a week to writing up site visits.\n\nFieldnote turns a phone walk-through into a structured report in two minutes. Kestrel and Transvia use it for warehouse audits.\n\nWould a 20 minute call next week be worth it to see if it fits your sites?',
  o2: (p) => 'Hi ' + p.name.split(' ')[0] + ',\n\n' + p.company + "'s customers already send photos from the field; our reporting API turns those into structured reports.\n\nWe are taking five design partners: early access, a direct line to the roadmap, and no cost while we build.\n\nWould you be open to a 20 minute call to see if it fits " + p.company + '?',
  o3: (p) => 'Hi ' + p.name.split(' ')[0] + ',\n\nYour talk about rolling out new tools to ' + p.company + "'s field teams stuck with me. I host Field Notes, a 30 minute podcast about running teams that work on site.\n\nWould you join as a guest? Remote recording, one hour of your time, any week that suits you.",
};
const FOLLOW = [
  (p) => 'Hi ' + p.name.split(' ')[0] + ', one more thought: the first report usually lands in under a week, since it runs on the phones your team already has. Happy to send a sample report first.',
  (p) => 'Last note from me, ' + p.name.split(' ')[0] + '. If now is not the right time, a one-line reply saying so helps, and I will not follow up again.',
];

// Phase A: the screen, research, drafts and approvals through the operations.
const NEED = { o1: 'runs warehouse audits and carrier checks on site', o2: 'ships software to field teams who already send photos', o3: 'runs teams that work on site and talks about it' };
const SCORE = (k) => 62 + ((k * 13) % 33);
const checksOf = (p, failed) => {
  const fails = failed || {};
  const c = (key, ok, url) => (fails[key] ? { pass: false, reason: fails[key], url: url } : { pass: true, reason: ok, url: url });
  return {
    uses_it: c('uses_it', p.role + ' at ' + p.company + ', which ' + NEED[p.o.key], 'https://' + p.domain + '/about'),
    reachable: c('reachable', 'Posts a few times a month; not swamped with inbound', 'https://' + p.domain + '/team'),
    no_conflict: c('no_conflict', 'Not a competitor, a large company, an investor or press', 'https://' + p.domain + '/about'),
    email_ok: c('email_ok', 'Published on the team page', 'https://' + p.domain + '/team'),
  };
};
const DROPS = {
  'Erik Holm': { no_conflict: 'An investor in logistics startups, not an operator' },
  'Sara Lind': { reachable: 'A keynote speaker with a large following, swamped with inbound' },
  'Wendy Zhou': { uses_it: 'Gridcheck builds for utilities only; no field reports' },
};
let kq = 0;
for (const p of plan) {
  kq++;
  p.score = SCORE(kq);
  if (p.target === 'code_drop' || p.target === 'queued' || p.target === 'qualifying') continue;
  if (p.target === 'not_a_fit') {
    p.score = 20 + (kq % 20);
    await agent('people.qualify', { person: p.id, verdict: 'drop', score: p.score, checks: checksOf(p, DROPS[p.name]) });
    continue;
  }
  await agent('people.qualify', { person: p.id, verdict: 'keep', score: p.score, checks: checksOf(p) });
  if (p.target === 'qualified') continue;
  if (p.target === 'skipped') {
    await agent('people.research-save', { person: p.id, skip_reason: 'Not a fit: no public story about a rollout' });
    continue;
  }
  if (!needs(p.target, 'drafting')) continue;
  await agent('people.research-save', {
    person: p.id,
    summary: p.name + ' is ' + p.role + ' at ' + p.company + '. The company grew its field operations this year and is hiring for its new sites.',
    facts: [
      { text: p.company + ' announced two new sites this year.', url: 'https://' + p.domain + '/news/new-sites' },
      { text: p.name + ' spoke about rolling out tools to field teams at a 2026 industry meetup.', url: 'https://' + p.domain + '/blog/rollout-talk' },
      { text: p.company + ' lists 14 open roles, 6 of them on site.', url: 'https://' + p.domain + '/careers' },
    ],
    hook: 'New sites mean more site visits to write up, by people who are new to it.',
  });
  if (!needs(p.target, 'review') || p.target === 'drafting') continue;
  await agent('emails.draft-save', { person: p.id, emails: [{ step: 0, subject: SUBJECT[p.o.key](p), body: OPEN[p.o.key](p) }, { step: 1, body: FOLLOW[0](p) }, { step: 2, body: FOLLOW[1](p) }] });
  if (p.target === 'review' || p.target === 'stopped') continue;
  await you('emails.approve', { person: p.id });
}

// Phase B: what time and the mailbox made, in the shapes the app writes.
const rid = () => {
  let s = '';
  for (let i = 0; i < 15; i++) s += 'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(rnd() * 36));
  return s;
};
const q = (sql) => sqlite.prepare(sql);
const events = [];
const ev = (at, actor, verb, p, from, to, x) => events.push({ at, actor, verb, p, o: p ? p.o : x && x.o, from: from || '', to: to || '', x: x || {} });
const stepsOf = (pid) => q("SELECT id, step, subject FROM emails WHERE person = ? AND kind = 'step' ORDER BY step").all(pid);
const setEmail = (id, fields) => {
  const keys = Object.keys(fields);
  q('UPDATE emails SET ' + keys.map((k) => k + ' = ?').join(', ') + ' WHERE id = ?').run(...keys.map((k) => fields[k]), id);
};
const LABEL_STAGE = { interested: 'interested', question: 'interested', meeting: 'meeting', referral: 'referred', not_now: 'later', not_interested: 'not_interested', unsubscribe: 'opted_out', other: 'replied' };
const REPLY = {
  interested: (p) => 'Hi Maya,\n\nGood timing, we are writing up audits by hand at the two new sites. Happy to talk. What does pricing look like for around 40 people in the field?\n\n' + p.name.split(' ')[0],
  question: (p) => 'Hi Maya, does it work offline? Half our warehouses have no signal on the floor.\n\n' + p.name.split(' ')[0],
  meeting: (p) => 'Hi Maya, sounds useful. Thursday at 14:00 works for me, send an invite.\n\n' + p.name.split(' ')[0],
  referral: (p) => 'Hi Maya, I am not the right person for this. Our head of site operations, Paolo Neri, runs the rollouts: paolo@' + p.domain + '.\n\n' + p.name.split(' ')[0],
  other: (p) => 'Hi, I moved to a new role last month. Not sure who owns this now at ' + p.company + '.\n\n' + p.name.split(' ')[0],
  not_now: (p) => 'Hi Maya, interesting, but we are in a system freeze until Q2. Try me again in March.\n\n' + p.name.split(' ')[0],
  not_interested: (p) => 'Thanks, but we built our own reporting tool last year. Not for us.\n\n' + p.name.split(' ')[0],
  unsubscribe: () => 'Please remove me from your list.',
};
const SUMMARY = { referral: 'Not the right person; points to Paolo Neri, head of site operations', interested: 'Wants to talk; asks about pricing for 40 field staff', question: 'Asks whether it works offline in warehouses', meeting: 'Proposes Thursday 14:00 for a call', other: 'Moved to a new role; unsure who owns this now', not_now: 'System freeze until Q2; try again in March', not_interested: 'Built their own reporting tool; not interested', unsubscribe: 'Asked to be removed' };
const ANSWER = { referral: (p) => 'Thank you, ' + p.name.split(' ')[0] + '. I will write to Paolo directly.', interested: (p) => 'Thanks ' + p.name.split(' ')[0] + '. Pricing depends on the number of field staff; for around 40 I can walk you through it on a short call. Would Tuesday or Wednesday afternoon work?', question: (p) => 'Good question, ' + p.name.split(' ')[0] + '. Yes: reports are recorded offline and sync when the phone is back online. Happy to show it on a 20 minute call.', meeting: (p) => 'Thursday at 14:00 works, ' + p.name.split(' ')[0] + '. I will send an invite with a short agenda.' };

const answerDrafts = [];
let k = 0;
for (const p of plan) {
  k++;
  const start = NOW - p.o.startedDays * DAY;
  const tAdd = start - 20 * MIN;
  q('UPDATE people SET created = ?, updated = ? WHERE id = ?').run(db(tAdd), db(tAdd), p.id);
  if (p.target === 'queued') continue;
  // The screen: asked right after Start, then each person kept (with the score) or ruled out.
  const legacy = p.o.key === 'o3';
  const tScreenAsk = start + MIN;
  const tScreen = start + (4 + (k % 7)) * MIN;
  const askFrom = legacy ? 'queued' : 'qualified';
  if (p.target === 'code_drop') {
    q('UPDATE people SET stage_at = ?, qualify = json_set(qualify, \'$.at\', ?) WHERE id = ?').run(db(tAdd + MIN), iso(tAdd + MIN), p.id);
    ev(tAdd + MIN, 'app', 'not_a_fit', p, 'queued', 'not_a_fit', { reason: p.domain === 'amazon.com' ? 'Large AI lab or big tech company (amazon.com)' : 'Competitor on your list (' + p.domain + ')' });
    continue;
  }
  if (p.target === 'qualifying') {
    // A screen batch out now (the demo never asks: nobody answers it).
    const t = NOW - 6 * MIN;
    q("UPDATE people SET stage = 'qualifying', stage_at = ? WHERE id = ?").run(db(t), p.id);
    ev(t, 'app', 'screen_asked', p, 'queued', 'qualifying');
    continue;
  }
  if (!legacy) {
    ev(tScreenAsk, 'app', 'screen_asked', p, 'queued', 'qualifying');
    q('UPDATE people SET qualify = json_set(qualify, \'$.at\', ?) WHERE id = ?').run(iso(tScreen), p.id);
  }
  if (p.target === 'not_a_fit') {
    q('UPDATE people SET stage_at = ? WHERE id = ?').run(db(tScreen), p.id);
    ev(tScreen, 'agent', 'not_a_fit', p, 'qualifying', 'not_a_fit', { reason: 'Failed: ' + Object.keys(DROPS[p.name]).map((x) => ({ uses_it: 'Uses it', reachable: 'Reachable', no_conflict: 'No conflict' })[x]).join(', ') });
    continue;
  }
  if (!legacy) {
    q('UPDATE people SET qualified_at = ? WHERE id = ?').run(db(tScreen), p.id);
    ev(tScreen, 'agent', 'qualified', p, 'qualifying', 'qualified', { label: String(p.score) });
  }
  if (p.target === 'qualified') {
    q('UPDATE people SET stage_at = ? WHERE id = ?').run(db(tScreen), p.id);
    continue;
  }
  const tAsk = start + 12 * MIN + (k % 3) * 4 * MIN + 2 * MIN;
  const tRes = tAsk + (18 + (k % 5) * 7) * MIN;
  const tDraft = tRes + 6 * MIN;
  const pf = { asked_at: db(tAsk) };
  if (p.target === 'researching') {
    // Your AI agent is on it now (asked minutes ago).
    const t = NOW - (8 + (k % 4) * 3) * MIN;
    q("UPDATE people SET stage = 'researching', stage_at = ?, asked_at = ? WHERE id = ?").run(db(t), db(t), p.id);
    ev(t, 'app', 'asked', p, askFrom, 'researching');
    continue;
  }
  if (p.target === 'skipped') {
    q("UPDATE people SET stage_at = ?, asked_at = ?, closed_from = 'research' WHERE id = ?").run(db(tRes), db(tAsk), p.id);
    ev(tAsk, 'app', 'asked', p, askFrom, 'researching');
    ev(tRes, 'agent', 'skipped', p, 'researching', 'skipped', { reason: 'Not a fit' });
    continue;
  }
  if (p.target === 'drafting') {
    const t = NOW - 25 * MIN;
    q('UPDATE people SET stage_at = ?, asked_at = ?, researched_at = ? WHERE id = ?').run(db(t), db(t - 30 * MIN), db(t), p.id);
    ev(t - 30 * MIN, 'app', 'asked', p, askFrom, 'researching');
    ev(t, 'agent', 'researched', p, 'researching', 'drafting');
    continue;
  }
  if (p.target === 'review' || p.target === 'stopped') {
    // Written recently: waiting for you in Review.
    const t = p.o.key === 'o3' ? NOW - 3 * DAY : NOW - (2 + (k % 9) * 3) * HOUR;
    const ta = t - 50 * MIN;
    const tr = t - 12 * MIN;
    q('UPDATE people SET stage_at = ?, asked_at = ?, researched_at = ?, drafted_at = ? WHERE id = ?').run(db(t), db(ta), db(tr), db(t), p.id);
    for (const s0 of stepsOf(p.id)) setEmail(s0.id, { created: db(t), updated: db(t) });
    ev(ta, 'app', 'asked', p, askFrom, 'researching');
    ev(tr, 'agent', 'researched', p, 'researching', 'drafting');
    ev(t, 'agent', 'drafted', p, 'drafting', 'review', { count: 3 });
    if (p.target === 'stopped') {
      const tStop = NOW - 90 * MIN;
      q("UPDATE emails SET status = 'cancelled', error = 'A colleague replied' WHERE person = ?").run(p.id);
      q("UPDATE people SET stage = 'stopped', stage_at = ?, closed_from = 'review', closed_reason = 'A colleague replied' WHERE id = ?").run(db(tStop), p.id);
      ev(tStop, 'app', 'stopped', p, 'review', 'stopped', { reason: 'A colleague replied' });
    }
    continue;
  }
  if (p.target === 'scheduled') {
    // Approved this morning: the first email waits for the next free slot.
    const t = NOW - 40 * MIN;
    const td = t - 5 * HOUR;
    q('UPDATE people SET stage_at = ?, asked_at = ?, researched_at = ?, drafted_at = ?, approved_at = ? WHERE id = ?').run(db(t), db(td - 40 * MIN), db(td - 8 * MIN), db(td), db(t), p.id);
    for (const s0 of stepsOf(p.id)) setEmail(s0.id, { created: db(td), updated: db(t) });
    setEmail(stepsOf(p.id)[0].id, { due_at: db(t) });
    ev(td - 40 * MIN, 'app', 'asked', p, askFrom, 'researching');
    ev(td - 8 * MIN, 'agent', 'researched', p, 'researching', 'drafting');
    ev(td, 'agent', 'drafted', p, 'drafting', 'review', { count: 3 });
    ev(t, 'you', 'approved', p, 'review', 'scheduled');
    continue;
  }
  ev(tAsk, 'app', 'asked', p, askFrom, 'researching');
  ev(tRes, 'agent', 'researched', p, 'researching', 'drafting');
  const steps = stepsOf(p.id);
  for (const s of steps) setEmail(s.id, { created: db(tDraft), updated: db(tDraft) });
  ev(tDraft, 'agent', 'drafted', p, 'drafting', 'review', { count: 3 });
  const tAppr = start + 20 * HOUR + (k % 6) * 3 * MIN;
  Object.assign(pf, { researched_at: db(tRes), drafted_at: db(tDraft), approved_at: db(tAppr) });
  ev(tAppr, 'you', 'approved', p, 'review', 'scheduled');
  // First email: sent n send days ago (recent for contacted, older for the rest).
  const n0 = { contacted: 1 + (k % 3), following_up: 6 + (k % 3), no_reply: 14 + (k % 3), replied_other: 3, interested_draft: 4, interested_sent: 7, question: 3, meeting: 6, later: 5, not_interested: 5, referral: 5, opted_out: 4, bounced: 6 }[p.target];
  const t0 = Math.max(tAppr + 30 * MIN, slot(Math.min(n0, Math.floor((NOW - tAppr) / DAY * 5 / 7)), 30 + (k * 11) % 400));
  const thread = 'demo-thread-' + p.id;
  const mid0 = '<demo-' + p.id + '-0@demo.invalid>';
  setEmail(steps[0].id, { status: 'sent', sent_at: db(t0), due_at: db(tAppr), gmail_id: 'demo-' + p.id + '-0', thread_id: thread, message_id: mid0, to_email: p.email, updated: db(t0) });
  ev(t0, 'app', 'sent', p, 'scheduled', 'contacted');
  let stage = 'contacted';
  let stageAt = t0;
  let last = t0;
  let followAt = '';
  const sendFollow = (i) => {
    const due = D.followupDue(W, last, 4);
    if (due > NOW) return false;
    const t = due + (k % 7) * MIN;
    setEmail(steps[i].id, { status: 'sent', sent_at: db(t), due_at: db(due), gmail_id: 'demo-' + p.id + '-' + i, thread_id: thread, message_id: '<demo-' + p.id + '-' + i + '@demo.invalid>', to_email: p.email, in_reply_to: mid0, refs: mid0, updated: db(t) });
    if (stage === 'contacted') {
      ev(t, 'app', 'followup_sent', p, 'contacted', 'following_up', { step: i });
      stage = 'following_up';
      stageAt = t;
      followAt = db(t);
    } else ev(t, 'app', 'followup_sent', p, '', '', { step: i });
    last = t;
    return true;
  };
  let replyAt = 0;
  const label = { interested_draft: 'interested', interested_sent: 'interested', question: 'question', meeting: 'meeting', referral: 'referral', replied_other: 'other', later: 'not_now', not_interested: 'not_interested', opted_out: 'unsubscribe' }[p.target];
  if (p.target === 'bounced') {
    const tb = t0 + 3 * MIN;
    q("INSERT INTO replies (id, person, outreach, gmail_id, thread_id, message_id, from_email, from_name, received_at, subject, snippet, body, kind, label, summary, needs_you, handled, agent, created, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'bounce', '', '', 0, 1, '{}', ?, ?)").run(rid(), p.id, p.o.id, 'demo-' + p.id + '-b', thread, '<demo-bounce-' + p.id + '@googlemail.com>', 'mailer-daemon@googlemail.com', 'Mail Delivery Subsystem', db(tb), 'Delivery Status Notification (Failure)', 'Address not found', 'Address not found: ' + p.email, db(tb), db(tb));
    q("UPDATE emails SET status = 'cancelled', error = 'The address bounced' WHERE person = ? AND status != 'sent'").run(p.id);
    q("INSERT INTO dnc (id, value, kind, reason, created, updated) VALUES (?, ?, 'email', 'Bounced', ?, ?)").run(rid(), p.email, db(tb), db(tb));
    q("UPDATE people SET stage = 'bounced', stage_at = ?, closed_from = 'sent', closed_reason = 'The address bounced', thread_id = ?, first_message_id = ?, asked_at = ?, researched_at = ?, drafted_at = ?, approved_at = ?, first_sent_at = ? WHERE id = ?").run(db(tb), thread, mid0, pf.asked_at, pf.researched_at, pf.drafted_at, pf.approved_at, db(t0), p.id);
    ev(tb, 'app', 'bounced', p, 'contacted', 'bounced');
    ev(tb, 'app', 'dnc', null, '', '', { value: p.email, reason: 'Bounced', o: p.o });
    continue;
  }
  if (label) {
    if (['interested_sent', 'meeting', 'not_interested', 'later'].includes(p.target)) sendFollow(1);
    replyAt = Math.min(NOW - 2 * HOUR, last + (20 + (k % 30)) * HOUR);
    if (replyAt <= last) replyAt = last + 2 * HOUR;
  } else if (p.target === 'following_up') {
    sendFollow(1);
  } else if (p.target === 'no_reply') {
    sendFollow(1);
    sendFollow(2);
  }
  // A couple of out-of-office answers on the way.
  if (p.target === 'contacted' && k % 2 === 0) {
    const ta = t0 + 4 * MIN;
    q("INSERT INTO replies (id, person, outreach, gmail_id, thread_id, message_id, from_email, from_name, received_at, subject, snippet, body, kind, label, summary, needs_you, handled, agent, created, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'auto_reply', '', '', 0, 1, '{}', ?, ?)").run(rid(), p.id, p.o.id, 'demo-' + p.id + '-a', thread, '<demo-auto-' + p.id + '@' + p.domain + '>', p.email, p.name, db(ta), 'Automatic reply: ' + SUBJECT[p.o.key](p), 'I am out of the office until Monday', 'I am out of the office until Monday with limited access to email.', db(ta), db(ta));
    ev(ta, 'app', 'auto_reply', p);
  }
  // The follow-ups still to go: the next one scheduled after its wait, the rest waiting.
  const sentSteps = q("SELECT COUNT(*) AS n FROM emails WHERE person = ? AND kind = 'step' AND status = 'sent'").get(p.id).n;
  if (!label && p.target !== 'no_reply') {
    for (const s of steps) {
      if (s.step < sentSteps) continue;
      if (s.step === sentSteps) setEmail(s.id, { status: 'scheduled', due_at: db(D.followupDue(W, last, 4)) });
      else setEmail(s.id, { status: 'waiting', due_at: '' });
    }
  } else q("UPDATE emails SET status = 'cancelled', error = ? WHERE person = ? AND kind = 'step' AND status != 'sent'").run(label ? 'They replied' : '', p.id);
  q('UPDATE people SET thread_id = ?, first_message_id = ?, asked_at = ?, researched_at = ?, drafted_at = ?, approved_at = ?, first_sent_at = ?, followup_sent_at = ? WHERE id = ?').run(thread, mid0, pf.asked_at, pf.researched_at, pf.drafted_at, pf.approved_at, db(t0), followAt, p.id);
  if (p.target === 'no_reply') {
    const tn = D.followupDue(W, last, 4) + 10 * MIN;
    q("UPDATE people SET stage = 'no_reply', stage_at = ?, closed_from = 'followup', closed_reason = 'No reply after 3 emails' WHERE id = ?").run(db(Math.min(tn, NOW - HOUR)), p.id);
    ev(Math.min(tn, NOW - HOUR), 'app', 'no_reply', p, 'following_up', 'no_reply', { count: 3 });
    continue;
  }
  if (!label) {
    q('UPDATE people SET stage = ?, stage_at = ? WHERE id = ?').run(stage, db(stageAt), p.id);
    continue;
  }
  // A person's reply, labelled by your AI agent.
  const rId = rid();
  const from = stage;
  const body = REPLY[label](p);
  q("INSERT INTO replies (id, person, outreach, gmail_id, thread_id, message_id, from_email, from_name, received_at, subject, snippet, body, kind, label, summary, needs_you, handled, agent, created, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'human', ?, ?, ?, ?, '{}', ?, ?)").run(
    rId, p.id, p.o.id, 'demo-' + p.id + '-r', thread, '<demo-reply-' + p.id + '@' + p.domain + '>', p.email, p.name, db(replyAt), 'Re: ' + SUBJECT[p.o.key](p), body.split('\n').filter(Boolean)[1] || body.slice(0, 120), body, label, SUMMARY[label], label === 'other' ? 1 : 0, ['not_interested', 'unsubscribe', 'not_now', 'referral'].includes(label) || p.target === 'interested_sent' || p.target === 'meeting' ? 1 : 0, db(replyAt), db(replyAt),
  );
  ev(replyAt, 'app', 'replied', p, from, 'replied');
  const tl = replyAt + 6 * MIN;
  const to = LABEL_STAGE[label];
  const closedStage = ['later', 'not_interested', 'opted_out', 'referred'].includes(to);
  if (to !== 'replied') ev(tl, 'agent', 'labelled', p, 'replied', to, { label });
  else ev(tl, 'agent', 'labelled', p, '', '', { label });
  if (label === 'unsubscribe') {
    q("INSERT INTO dnc (id, value, kind, reason, created, updated) VALUES (?, ?, 'email', 'Asked not to be contacted', ?, ?)").run(rid(), p.email, db(tl), db(tl));
  }
  q('UPDATE people SET stage = ?, stage_at = ?, replied_at = ?, won_at = ?, closed_from = ?, closed_reason = ? WHERE id = ?').run(to, db(tl), db(replyAt), to === 'interested' || to === 'meeting' ? db(tl) : '', closedStage ? 'replied' : '', closedStage ? 'Reply labelled ' + A.LABELS[label] : '', p.id);
  if (ANSWER[label]) {
    if (p.target === 'interested_draft' || p.target === 'question') answerDrafts.push({ p, reply: rId, body: ANSWER[label](p), at: tl });
    else {
      const ts = Math.min(NOW - 30 * MIN, tl + 3 * HOUR);
      q("INSERT INTO emails (id, person, outreach, reply, kind, step, subject, body, status, due_at, sent_at, claimed_at, to_email, gmail_id, thread_id, message_id, in_reply_to, refs, send_key, written_by, edited, error, test_sent_at, created, updated) VALUES (?,?,?,?, 'answer', 0, '', ?, 'sent', ?, ?, '', ?, ?, ?, ?, ?, ?, ?, 'agent', 0, '', '', ?, ?)").run(
        rid(), p.id, p.o.id, rId, ANSWER[label](p), db(ts), db(ts), p.email, 'demo-' + p.id + '-ans', thread, '<demo-' + p.id + '-ans@demo.invalid>', '<demo-reply-' + p.id + '@' + p.domain + '>', mid0 + ' <demo-reply-' + p.id + '@' + p.domain + '>', 'demo-ans-' + p.id, db(tl), db(ts),
      );
      ev(tl + MIN, 'agent', 'answer_drafted', p);
      ev(ts - MIN, 'you', 'approved', p, '', '', { answer: true });
      ev(ts, 'app', 'answer_sent', p);
    }
  }
}

// Phase C: answers waiting for review, through the operation.
for (const a of answerDrafts) {
  const r = await agent('emails.draft-save', { reply: a.reply, body: a.body });
  q('UPDATE emails SET created = ?, updated = ? WHERE id = ?').run(db(a.at + MIN), db(a.at + MIN), r.email.id);
  ev(a.at + MIN, 'agent', 'answer_drafted', a.p);
}

// The podcast outreach ran before the screen existed: its people have no record (Not checked).
q("UPDATE people SET qualify = '', qualified_at = '' WHERE outreach = ?").run(O.find((o) => o.key === 'o3').id);

// Phase W: the outreach workspace (groups, briefs, settings, plans, suggestions), through the operations.
const byKey = (key) => O.find((o) => o.key === key);
const GROUPS = {
  o1: [
    {
      name: 'CTOs and engineering leads',
      roles: ['CTO', 'VP Engineering', 'Head of IT', 'Head of Logistics IT', 'Director of Engineering'],
      criteria: { roles: ['CTO', 'VP Engineering', 'Head of IT', 'Director of Engineering'], seniority: ['c_level', 'vp', 'director'], industries: ['Logistics', 'Freight'], company_size: { min: 200, max: 2000 }, locations: ['Germany', 'France', 'Netherlands', 'Nordics', 'Iberia', 'UK and Ireland'], languages: ['English', 'German'], include_keywords: ['warehouse', 'cross-dock'], exclude_companies: ['dhl.com'], signals: ['new_office', 'hiring'], lawful_basis: [{ market: 'EU', note: 'Legitimate interest: a role based business contact; an opt out line in every email' }, { market: 'UK', note: 'PECR corporate subscriber; an opt out line in every email' }] },
      angle: 'They own the tools: lead with how it runs on the phones the teams already have, no new hardware, and the export to their own systems.',
      target: 15,
    },
    {
      name: 'Operations heads',
      roles: ['Head of Operations', 'COO', 'Director of Operations', 'Operations Director', 'VP Operations'],
      criteria: { roles: ['Head of Operations', 'COO', 'Director of Operations', 'VP Operations'], seniority: ['c_level', 'vp', 'director'], departments: ['Operations'], industries: ['Logistics'], company_size: { min: 200, max: 2000 }, locations: ['Germany', 'France', 'Netherlands', 'Nordics', 'Iberia', 'UK and Ireland'], signals: ['new_office'] },
      angle: 'They feel the audit backlog: lead with the hours saved on every site visit and reports their managers read the same day.',
      target: 15,
    },
  ],
  o2: [
    { name: 'Product leads', roles: ['Head of Product', 'Product Lead', 'Product Manager', 'Director of Product'], criteria: { roles: ['Head of Product', 'Product Lead', 'Product Manager'], seniority: ['director', 'manager'], departments: ['Product'], industries: ['Field service software', 'Inspection software'], company_size: { min: 10, max: 500 } }, angle: 'They decide what ships next: lead with what their customers could do with structured reports, and the say in our roadmap.', target: 12 },
    { name: 'Product executives', roles: ['CPO', 'VP Product'], criteria: { roles: ['CPO', 'VP Product'], seniority: ['c_level', 'vp'], industries: ['Field service software'], company_size: { min: 50, max: 1000 } }, angle: 'They weigh partnerships: lead with early access at no cost and a direct line to our team.', target: 6 },
  ],
  o4: [{ name: 'Store operations leaders', roles: ['Head of Retail Operations', 'Director of Stores', 'VP Store Operations', 'Head of Operations'], criteria: { roles: ['Head of Retail Operations', 'Director of Stores', 'VP Store Operations'], seniority: ['director', 'vp'], industries: ['Retail'], locations: ['UK and Ireland', 'DACH', 'Baltics'], signals: ['new_office'] }, angle: 'Area managers lose evenings to visit reports: lead with the report that writes itself during the visit.', target: 20 }],
};
const groupIds = {};
for (const key of Object.keys(GROUPS)) {
  const o = byKey(key);
  for (const g of GROUPS[key]) {
    const made = (await you('groups.create', { outreach: o.id, name: g.name, criteria: g.criteria, angle: g.angle, target: g.target })).group;
    groupIds[key + ':' + g.name] = made.id;
    const ids = plan.filter((p) => p.o === o && g.roles.includes(p.role)).map((p) => p.id);
    if (ids.length > 0) await you('people.set-group', { people: ids, group: made.id });
    q('UPDATE groups SET created = ?, updated = ? WHERE id = ?').run(db(NOW - o.startedDays * DAY - 25 * MIN), db(NOW - o.startedDays * DAY - 25 * MIN), made.id);
    ev(NOW - o.startedDays * DAY - 25 * MIN, 'you', 'group_added', null, '', '', { o, value: g.name, label: 'active' });
  }
}
const BRIEFS = {
  o1: { offer: 'Fieldnote turns a phone walk-through into a structured site report in two minutes.', proof_points: ['Kestrel Freight and Transvia use it for warehouse audits', 'A report in two minutes, on the phones teams already carry', 'Exports to the tools they already use'], call_to_action: 'A 20 minute call next week to see if it fits your sites', tone: 'direct', language: 'auto', length: 'short', must_mention: ['the two minute report'], never_say: ['revolutionary', 'game changer', 'synergy'] },
  o2: { offer: 'Early access to the Fieldnote reporting API for five design partners, at no cost while we build.', proof_points: ['Structured reports from field photos', 'A direct line to the roadmap'], call_to_action: 'A 20 minute call to see if it fits', tone: 'warm', language: 'auto', length: 'medium', must_mention: ['five design partners'], never_say: ['free forever'] },
  o3: { offer: 'A guest spot on Field Notes, a 30 minute podcast about running teams that work on site.', call_to_action: 'One hour, recorded remotely, any week that suits them', tone: 'casual', language: 'auto', length: 'short' },
  o4: { offer: 'Store visit reports that write themselves while the area manager walks the store.', call_to_action: 'A 20 minute call', tone: 'direct', language: 'auto', length: 'short', must_mention: ['works on the phone they carry'] },
};
for (const key of Object.keys(BRIEFS)) {
  const o = byKey(key);
  await you('brief.update', Object.assign({ outreach: o.id }, BRIEFS[key]));
  ev(NOW - o.startedDays * DAY - 15 * MIN, 'you', 'brief_changed', null, '', '', { o, value: Object.keys(BRIEFS[key]).join(', ') });
}
// The design partners outreach runs on its own: a smaller share of the day and a longer wait.
const o2 = byKey('o2');
await you('outreach.settings-update', { outreach: o2.id, daily_share: 10, wait_days: 5 });
ev(NOW - o2.startedDays * DAY - 10 * MIN, 'you', 'settings_changed', null, '', '', { o: o2, value: 'daily_share, wait_days' });

// The plan of the logistics outreach, written by your AI agent the day it started.
const o1 = byKey('o1');
const ctoGroup = groupIds['o1:CTOs and engineering leads'];
const opsGroup = groupIds['o1:Operations heads'];
// The change log: rows written now are moved to the time of the story, with their feed lines.
const changeMark = () => db(Date.now() - 1000);
const dateChanges = (oid, mark, at) => {
  const rows = q('SELECT id, summary, by, source FROM changes WHERE outreach = ? AND at >= ? ORDER BY at, id').all(oid, mark);
  q('UPDATE changes SET at = ?, created = ?, updated = ? WHERE outreach = ? AND at >= ?').run(db(at), db(at), db(at), oid, mark);
  return rows;
};
const SAMPLE = {
  o1: { sample_subject: 'Site visit reports at {company}', sample_email: OPEN.o1({ name: '{first_name}', company: '{company}' }) },
  o2: { sample_subject: 'Early access to the Fieldnote reporting API', sample_email: OPEN.o2({ name: '{first_name}', company: '{company}' }) },
};
let mark = changeMark();
const plan1 = await agent('plans.save', {
  outreach: o1.id,
  kind: 'plan',
  brief: SAMPLE.o1,
  sections: [
    { key: 'goal', title: 'Goal', body: 'Book 20 minute calls with technology and operations leaders at mid size European logistics firms, to see if Fieldnote fits their site visits.', items: ['Offer: a structured site report in two minutes from a phone walk-through', 'Success: 6 calls from the first 30 people'] },
    { key: 'audience', title: 'Audience', body: 'Firms with 200 to 2,000 staff that opened new sites this year: more site visits, often by people new to them.', items: ['CTOs and engineering leads: they own the tools', 'Operations heads: they feel the audit backlog', 'Fleet and depot managers: a third group worth testing'] },
    { key: 'method', title: 'Method', body: 'Email only, from your own address. Three emails: the first, then two follow-ups four working days apart, inside 09:00 to 17:00 on weekdays.', items: ['Review every first email before it goes', 'Stop the company when someone there replies'] },
    { key: 'messaging', title: 'Messaging', body: 'One sourced detail about their company, one line on the two minute report, one ask.', items: ['CTOs: runs on the phones they have, exports to their systems', 'Operations heads: hours saved per visit, reports managers read the same day', 'Proof: Kestrel Freight and Transvia'] },
    { key: 'risks', title: 'Risks', body: 'A new sending address: keep to the daily limit and watch bounces in the first week.', items: ['EU: legitimate interest for role based business contacts; an opt out line in every email', 'UK: PECR corporate subscribers; the same opt out line', 'Data: role titles from company sites can be out of date'] },
    { key: 'success', title: 'Success measures', body: 'Measured after 30 people were contacted.', items: ['Reply rate: 15 percent', 'Interested: 5 people', 'Meetings: 3'] },
  ],
  groups: [{ name: 'Fleet and depot managers', criteria: { roles: ['Fleet Manager', 'Depot Manager'], seniority: ['manager'], industries: ['Logistics'], company_size: { min: 200, max: 2000 } }, angle: 'Vehicle and depot checks done on the phone, with the report filed before they leave the yard.', target: 10 }],
  suggestions: [
    { reason: 'Keep part of the daily limit for the other outreaches while this one ramps up', figures: { daily_limit: 25 }, action: { type: 'setting', key: 'daily_share', value: 15 } },
    { reason: 'Warehouse floors often have no signal; say it works offline before they ask', figures: {}, action: { type: 'brief', field: 'must_mention', value: ['the two minute report', 'it works offline'] } },
    { reason: 'Clipform sells site reports to the same firms; its staff and partners are not buyers', figures: {}, action: { type: 'add_competitor', value: 'Clipform' } },
  ],
});
const tPlan = NOW - o1.startedDays * DAY + HOUR;
for (const c of dateChanges(o1.id, mark, tPlan)) ev(tPlan, 'agent', 'changed', null, '', '', { o: o1, value: c.summary, label: 'agent' });
const planSugg = (await you('plans.get', { outreach: o1.id, plan: plan1.plan })).suggestions;
// The daily share waits for the owner (a change to sending); the owner applied it two hours later.
mark = changeMark();
await you('suggestions.apply', { suggestion: planSugg.find((x) => x.action.type === 'setting').id });
dateChanges(o1.id, mark, tPlan + 2 * HOUR);
q('UPDATE plans SET created = ?, updated = ? WHERE id = ?').run(db(tPlan), db(tPlan), plan1.plan);
q('UPDATE suggestions SET created = ?, updated = ? WHERE plan = ?').run(db(tPlan), db(tPlan), plan1.plan);
q("UPDATE suggestions SET decided_at = ? WHERE plan = ? AND status = 'applied'").run(db(tPlan + 2 * HOUR), plan1.plan);
q('UPDATE groups SET created = ?, updated = ? WHERE plan = ?').run(db(tPlan), db(tPlan), plan1.plan);
ev(tPlan, 'agent', 'planned', null, '', '', { o: o1 });
ev(tPlan, 'agent', 'group_added', null, '', '', { o: o1, value: 'Fleet and depot managers', label: 'active' });
ev(tPlan + 2 * HOUR, 'you', 'suggestion_applied', null, '', '', { o: o1, value: 'Set Daily share to 15' });

// Yesterday: its analysis of the results, from the figures the app counts.
const R = await you('results.get', { outreach: o1.id, range: 'all' });
const F = R.figures;
const gRow = (id) => R.by_group.find((g) => g.group === id) || { name: '', contacted: 0, replied: 0, rate: 0 };
const cto = gRow(ctoGroup);
const ops = gRow(opsGroup);
const weaker = cto.rate <= ops.rate ? cto : ops;
const stronger = weaker === cto ? ops : cto;
const step = (n) => R.by_step.find((x) => x.step === n) || { sent: 0, replied: 0, rate: 0 };
const questions = (R.by_label.find((x) => x.label === 'question') || { count: 0 }).count;
const pct = (a, b) => (b > 0 ? Math.round((a * 1000) / b) / 10 : 0);
const bandRate = (b) => (R.screen.by_band.find((x) => x.band === b) || { rate: 0 }).rate;
mark = changeMark();
const analysis = await agent('plans.save', {
  outreach: o1.id,
  kind: 'results',
  sections: [
    { key: 'works', title: 'What works', body: F.replied_people + ' of ' + F.contacted + ' people contacted replied (' + F.reply_rate + ' percent), ' + F.interested + ' are interested and ' + F.meetings + ' booked a meeting.', items: ['Median time to the first reply: ' + F.median_first_reply_hours + ' hours', 'Sourced openers about new sites get the replies'] },
    { key: 'not_working', title: 'What does not', body: F.bounced + ' address bounced and ' + F.opted_out + ' opted out; the no reply group is the largest outcome.', items: ['Bounce rate ' + F.bounce_rate + ' percent: check addresses found on old pages'] },
    { key: 'by_group', title: 'By group', body: stronger.name + ': ' + stronger.replied + ' of ' + stronger.contacted + ' replied (' + stronger.rate + ' percent). ' + weaker.name + ': ' + weaker.replied + ' of ' + weaker.contacted + ' (' + weaker.rate + ' percent).', items: ['Small numbers: read as a direction, not proof'] },
    { key: 'by_step', title: 'By step', body: 'First email: ' + step(0).replied + ' replies from ' + step(0).sent + ' sent. First follow-up: ' + step(1).replied + ' from ' + step(1).sent + '.', items: ['The second follow-up has not earned a reply yet'] },
  ],
  suggestions: [
    { reason: weaker.name + ' reply at ' + weaker.rate + ' percent against ' + stronger.rate + ' percent: rewrite their drafts in Review to the angle that works', figures: { group_rate: weaker.rate, other_rate: stronger.rate, contacted: weaker.contacted }, action: { type: 'redraft_group', group: weaker === cto ? ctoGroup : opsGroup, instruction: 'Open with the hours saved per site visit, then one line on how it fits their own systems' } },
    { reason: 'Half of the replies came within ' + Math.max(1, Math.round(F.median_first_reply_hours / 24)) + ' days; a shorter wait keeps the thread warm', figures: { median_first_reply_hours: F.median_first_reply_hours || 0 }, action: { type: 'setting', key: 'wait_days', value: 3 } },
    { reason: questions + ' of ' + F.replies + ' replies asked a question before agreeing to a call; offer a sample report as the softer ask', figures: { questions: questions, replies: F.replies, rate: pct(questions, F.replies) }, action: { type: 'brief', field: 'call_to_action', value: 'A 20 minute call, or a sample report by email if a call is too much' } },
    { reason: 'Replies come in the morning: send between 08:00 and 11:00', figures: { replies: F.replies }, action: { type: 'setting', key: 'send_window', value: { start: '08:00', end: '11:00' } } },
  ],
});
const tAn = NOW - DAY;
for (const c of dateChanges(o1.id, mark, tAn)) ev(tAn, 'agent', 'changed', null, '', '', { o: o1, value: c.summary, label: 'agent' });
const anSugg = (await you('plans.get', { outreach: o1.id, plan: analysis.plan })).suggestions;
await you('suggestions.dismiss', { suggestion: anSugg.find((x) => x.action.type === 'redraft_group').id });
// The owner put the wait back to four days (Undo in the change log).
const waitChange = q("SELECT id, summary FROM changes WHERE outreach = ? AND area = 'settings' AND by = 'agent' ORDER BY at DESC").get(o1.id);
await you('changes.undo', { change: waitChange.id });
q('UPDATE changes SET undone_at = ? WHERE id = ?').run(db(tAn + 4 * HOUR), waitChange.id);
ev(tAn + 4 * HOUR, 'you', 'change_undone', null, '', '', { o: o1, value: waitChange.summary });
// The autopilot reviewed the results then: the sends counted at that time.
const sentAtReview = q("SELECT COUNT(*) AS n FROM emails WHERE outreach = ? AND status = 'sent' AND sent_at <= ?").get(o1.id, db(tAn)).n;
const ap = (oid, fields) => {
  const cur = JSON.parse(q('SELECT autopilot FROM outreaches WHERE id = ?').get(oid).autopilot || '{}');
  q('UPDATE outreaches SET autopilot = ? WHERE id = ?').run(JSON.stringify(Object.assign(cur, fields)), oid);
};
ap(o1.id, { since: db(NOW - 3 * DAY), last_review_at: new Date(tAn).toISOString(), last_review_sends: sentAtReview });
q('UPDATE plans SET created = ?, updated = ? WHERE id = ?').run(db(tAn), db(tAn), analysis.plan);
q('UPDATE suggestions SET created = ?, updated = ? WHERE plan = ?').run(db(tAn), db(tAn), analysis.plan);
q("UPDATE suggestions SET decided_at = ? WHERE plan = ? AND status = 'dismissed'").run(db(tAn + 3 * HOUR), analysis.plan);
ev(tAn, 'agent', 'analysed', null, '', '', { o: o1 });
ev(tAn + 3 * HOUR, 'you', 'suggestion_dismissed', null, '', '', { o: o1, value: anSugg.find((x) => x.action.type === 'redraft_group').action_text });

// The one-pager every first email of the logistics outreach carries.
const pdfPath = join(tmpdir(), 'Fieldnote one-pager.pdf');
writeFileSync(pdfPath, '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
await agent('attachments.add', { outreach: o1.id, paths: [pdfPath], attach_to: 'first' });
q('UPDATE attachments SET created = ?, updated = ? WHERE outreach = ?').run(db(NOW - o1.startedDays * DAY - 12 * MIN), db(NOW - o1.startedDays * DAY - 12 * MIN), o1.id);
ev(NOW - o1.startedDays * DAY - 12 * MIN, 'you', 'attached', null, '', '', { o: o1, value: 'Fieldnote one-pager.pdf' });

// The design partners outreach: its plan, one suggestion open.
mark = changeMark();
const plan2 = await agent('plans.save', {
  outreach: o2.id,
  kind: 'plan',
  brief: SAMPLE.o2,
  sections: [
    { key: 'goal', title: 'Goal', body: 'Five design partners for the reporting API within six weeks.', items: ['Offer: early access at no cost and a say in the roadmap'] },
    { key: 'audience', title: 'Audience', body: 'Product people at field service and inspection software companies whose customers already send photos from the field.', items: ['Product leads', 'Product executives'] },
    { key: 'method', title: 'Method', body: 'Three emails, five days apart, at most 10 a day so replies get a same day answer.' },
    { key: 'messaging', title: 'Messaging', body: 'What their customers could build with structured reports; the design partner terms in one line.' },
    { key: 'risks', title: 'Risks', body: 'Small companies change roles often: confirm the product owner before writing.', items: ['EU and UK: legitimate interest, an opt out line in every email'] },
    { key: 'success', title: 'Success measures', body: 'Five partners signed.', items: ['Reply rate: 20 percent', 'Calls: 8'] },
  ],
  suggestions: [{ reason: 'Founders of small inspection tools decide alone and fast; try them as a third group', figures: {}, action: { type: 'add_group', group: { name: 'Founders of inspection tools', criteria: { roles: ['Founder', 'CEO'], seniority: ['owner', 'c_level'], industries: ['Inspection software'], company_size: { max: 50 } }, angle: 'A partner shapes the API around their product; no cost while we build.', target: 8 } } }],
});
const tPlan2 = NOW - o2.startedDays * DAY + 2 * HOUR;
for (const c of dateChanges(o2.id, mark, tPlan2)) ev(tPlan2, 'agent', 'changed', null, '', '', { o: o2, value: c.summary, label: 'agent' });
q('UPDATE groups SET created = ?, updated = ? WHERE plan = ?').run(db(tPlan2), db(tPlan2), plan2.plan);
ev(tPlan2, 'agent', 'group_added', null, '', '', { o: o2, value: 'Founders of inspection tools', label: 'active' });
// The design partners outreach ran out of people to find (a niche): Keep looking waits on Home.
ap(o2.id, { since: db(NOW - 2 * DAY), empty_finds: 3, note: '' });
ev(NOW - 2 * DAY, 'app', 'exhausted', null, '', '', { o: o2 });
q('UPDATE plans SET created = ?, updated = ? WHERE id = ?').run(db(tPlan2), db(tPlan2), plan2.plan);
q('UPDATE suggestions SET created = ?, updated = ? WHERE plan = ?').run(db(tPlan2), db(tPlan2), plan2.plan);
ev(tPlan2, 'agent', 'planned', null, '', '', { o: o2 });

// Phase D: the feed, rebuilt from the story (the operations above wrote "now").
q('DELETE FROM activity').run();
for (const o of O) {
  const start = NOW - o.startedDays * DAY;
  const n = o.people.length;
  events.push({ at: start - 30 * MIN, actor: 'you', verb: 'created', p: null, o, from: '', to: '', x: {} });
  events.push({ at: start - 20 * MIN, actor: 'you', verb: 'added', p: null, o, from: '', to: '', x: { count: n } });
  if (o.status !== 'draft') events.push({ at: start, actor: 'you', verb: 'started', p: null, o, from: '', to: '', x: {} });
  if (o.status === 'paused') events.push({ at: NOW - 2 * DAY, actor: 'you', verb: 'paused', p: null, o, from: '', to: '', x: {} });
  q('UPDATE outreaches SET created = ?, updated = ?, started_at = ? WHERE id = ?').run(db(start - 30 * MIN), db(start), o.status !== 'draft' ? db(start) : '', o.id);
}
const ins = q('INSERT INTO activity (id, at, actor, verb, outreach, person, from_stage, to_stage, text, moved, created, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
events.sort((a, b) => a.at - b.at);
// As the app writes them: one "Asked your AI agent to research n people" line per batch (asks of an outreach within 30 minutes).
const merged = [];
for (const e of events) {
  const last = merged.length > 0 ? merged[merged.length - 1] : null;
  const batchOf = { asked: 3, screen_asked: 10 };
  if (batchOf[e.verb] && last && last.verb === e.verb && last.o === e.o && e.at - last.first <= 30 * MIN && last.n < batchOf[e.verb]) {
    last.n++;
    last.p = null;
    continue;
  }
  merged.push(Object.assign({}, e, { n: batchOf[e.verb] ? 1 : 0, first: e.at }));
}
for (const e of merged) {
  if (e.at > NOW) continue;
  const personText = e.p ? e.p.name + ' (' + e.p.company + ')' : '';
  const count = e.verb === 'asked' || e.verb === 'screen_asked' ? e.n : e.x.count;
  const text = A.line(e.actor, e.verb, { personText, outreachText: e.o ? e.o.name : '', count: count, label: e.x.label, reason: e.x.reason, step: e.x.step, to: e.to, value: e.x.value, answer: e.x.answer === true });
  ins.run(rid(), db(e.at), e.actor, e.verb, e.o ? e.o.id : '', e.p ? e.p.id : '', e.from, e.to, text, e.verb === 'asked' || e.verb === 'screen_asked' ? e.n : 0, db(e.at), db(e.at));
}

// The paused outreach, and next_at of everyone.
const paused = O.find((o) => o.status === 'paused');
await you('outreach.pause', { outreach: paused.id });
q("DELETE FROM activity WHERE verb = 'paused' AND at > ?").run(db(NOW - HOUR));
q("UPDATE people SET next_at = COALESCE((SELECT MIN(due_at) FROM emails e WHERE e.person = people.id AND e.status = 'scheduled'), '')").run();
q("DELETE FROM audit").run();
sqlite.close();

const home = await you('app.home', {});
const fires = BRIDGE !== null ? await (await fetch('http://127.0.0.1:' + BRIDGE + '/__mock/fires')).json() : null;
console.log('Demo seeded on ' + PORT + ' (' + ZONE + '): ' + home.totals.people + ' people in ' + O.length + ' outreaches; ' + home.totals.sent + ' emails sent, ' + home.totals.replies + ' replies (' + home.totals.reply_rate + '%), ' + home.totals.interested + ' interested, ' + home.totals.meetings + ' meetings; review ' + home.steps.review.people + '; ' + (fires !== null ? fires.fires.length + ' agent fires' : 'no bridge') + '.');
