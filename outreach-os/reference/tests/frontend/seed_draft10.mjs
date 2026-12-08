// The live-like state (OUTREACH_PAGE.md checks): a fresh database, one draft outreach with 10 queued people,
// nothing sent, no plan, no groups. Through the real operations; prints the outreach id.
//   node seed_draft10.mjs <app dir>      (server on 3202, mock bridge 3302, database just wiped)
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const APP = process.argv[2];
const { client } = await import(pathToFileURL(join(APP, 'tools/dev/api.mjs')).href);
const api = client({ port: 3202, app: APP });
await api.op('setup.init', { timezone: 'Asia/Tokyo' });
await api.op('settings.update', { sender_name: 'Maya Chen', signature: 'Maya Chen\nFounder, Fieldnote' });
const o = (await api.op('outreach.create', { goal: 'Design partners for the reporting API: early access and a say in the roadmap for product leads at field service software companies.', website: 'https://fieldnote.example', audience: 'Product leads at field service software companies' })).outreach;
const names = [
  ['Aiko Tanaka', 'Head of Product', 'Routewise', 'routewise.jp'],
  ['Ben Carter', 'Product Lead', 'Sitewise', 'sitewise.io'],
  ['Chloe Adams', 'VP Product', 'Inspecta', 'inspecta.app'],
  ['Dev Patel', 'CPO', 'Crewline', 'crewline.io'],
  ['Emma Wilson', 'Product Manager', 'Fieldmate', 'fieldmate.co'],
  ['Felix Hoffmann', 'Head of Product', 'Wartung Cloud', 'wartungcloud.de'],
  ['Grace Lee', 'Product Lead', 'Tidy Ops', 'tidyops.com'],
  ['Henry Clarke', 'VP Product', 'Route Ready', 'routeready.co.uk'],
  ['Iris Kim', 'Head of Product', 'Checkpoint HQ', 'checkpointhq.com'],
  ['Jack Turner', 'Director of Product', 'Jobsite Kit', 'jobsitekit.com'],
];
const people = names.map(([name, role, company, domain]) => ({ name, role, company, email: name.split(' ')[0].toLowerCase() + '@' + domain, website: 'https://' + domain }));
const added = await api.op('people.add', { outreach: o.id, people: JSON.stringify(people) });
console.log(o.id, 'added', added.people.length);
