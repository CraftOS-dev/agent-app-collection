// SCRATCH ONLY: declare schedule_draft in the scratch copy's events.json (framework.mjs is not run here).
import { readFileSync, writeFileSync } from 'node:fs';
const app = process.argv[2];
const ev = JSON.parse(readFileSync(app + '/events.json', 'utf8'));
const have = new Set(ev.events.map((x) => x.type));
for (const [job, param, desc] of [['schedule_draft', 'week_id', 'Draft the schedule of a week']]) {
  if (have.has(job)) continue;
  ev.events.push({ type: job, capability: job, description: desc, payload: { request: { type: 'string', required: true, description: "Id of the app's agent request record" }, [param]: { type: 'string', required: true, description: 'The record id' } }, cooldownSeconds: 30 });
}
writeFileSync(app + '/events.json', JSON.stringify(ev, null, 2));
console.log('events:', ev.events.map((x) => x.type).join(', '));
