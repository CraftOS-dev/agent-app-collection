// SCRATCH ONLY: declare every job of the triggers catalog in the scratch copy's events.json (framework.mjs is not run here).
import { readFileSync, writeFileSync } from 'node:fs';
const app = process.argv[2];
const ev = JSON.parse(readFileSync(app + '/events.json', 'utf8'));
const cat = JSON.parse(readFileSync(app + '/tools/triggers.catalog.json', 'utf8'));
const have = new Set(ev.events.map((x) => x.type));
const jobs = { channel_publish: ['channel_id', 'Publish the menu to a channel without an API'], payout_reconcile: ['payout_id', 'Reconcile a payout statement'] };
for (const [job, [param, desc]] of Object.entries(jobs)) {
  if (have.has(job)) continue;
  ev.events.push({ type: job, capability: job, description: desc, payload: { request: { type: 'string', required: true, description: "Id of the app's agent request record" }, [param]: { type: 'string', required: true, description: 'The record id' } }, cooldownSeconds: 15 });
}
writeFileSync(app + '/events.json', JSON.stringify(ev, null, 2));
console.log('events:', ev.events.map((x) => x.type).join(', '), '| catalog triggers:', Object.keys(cat.triggers || {}).length);
