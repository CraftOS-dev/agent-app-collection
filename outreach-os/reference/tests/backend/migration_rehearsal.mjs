/**
 * The migration rehearsed on a COPY of the live database taken before the
 * workspace and the screen (QUALIFY.md Q5): every migration runs, the 10
 * people keep their stages and their emails, the ones not contacted read
 * "Not checked" with nothing lost, targeting is written for the outreach,
 * and Check fit can screen them. The original file is only read (copied by
 * the harness into the throwaway test folder).
 *
 *   node reference/tests/backend/migration_rehearsal.mjs [path to the copied-from data.db]
 */
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { boot, check, summary } from './harness.mjs';

const SOURCE = process.argv[2] || 'C:/Users/zfoong/Desktop/agent/code/git/CraftBot/_agentapp_migration_backup/outreach_os_before_workspace_20261116/data.db';
if (!existsSync(SOURCE)) {
  console.log('migration_rehearsal: no database at ' + SOURCE + ' (skipped)');
  console.log('\nmigration_rehearsal: 0 passed, 0 failed');
  process.exit(0);
}

// What the copy holds before the migration (read only).
const before = (() => {
  const db = new DatabaseSync(SOURCE, { readOnly: true });
  const people = db.prepare('SELECT id, stage, name FROM people ORDER BY id').all();
  const emails = db.prepare('SELECT id, person, status, subject, body FROM emails ORDER BY id').all();
  const outreaches = db.prepare('SELECT id, name, status FROM outreaches').all();
  db.close();
  return { people, emails, outreaches };
})();

const t = await boot({ name: 'migration_rehearsal', db: SOURCE });
const { api } = t;
try {
  const db = t.sql();
  const files = db.prepare("SELECT file FROM _migrations WHERE file LIKE '1750%' ORDER BY file").all().map((r) => r.file);
  check('every app migration ran on the copy', files.join() === '1750000000_outreach.js,1750000001_limits.js,1750000002_workspace.js,1750000003_qualify.js,1750000004_autopilot.js,1750000005_referred.js', files);
  const people = db.prepare('SELECT id, stage, name, qualify FROM people ORDER BY id').all();
  const emails = db.prepare('SELECT id, person, status, subject, body FROM emails ORDER BY id').all();
  const targeting = db.prepare('SELECT targeting FROM outreaches').all().map((r) => JSON.parse(r.targeting));
  db.close();
  check('the same ' + before.people.length + ' people, each in the same stage', people.length === before.people.length && people.every((p, i) => p.id === before.people[i].id && p.stage === before.people[i].stage), people.map((p) => p.stage));
  check('the same ' + before.emails.length + ' emails, every subject, body and status kept', emails.length === before.emails.length && emails.every((e, i) => e.id === before.emails[i].id && e.status === before.emails[i].status && e.subject === before.emails[i].subject && e.body === before.emails[i].body));
  check('nobody has a screen record yet', people.every((p) => !p.qualify || p.qualify === 'null' || p.qualify === ''), people.map((p) => p.qualify));
  check('targeting written for every outreach (threshold 60, exclusions on, the large company list)', targeting.length === before.outreaches.length && targeting.every((x) => x.threshold === 60 && x.exclude.competitors === true && x.large_companies.includes('openai.com')), targeting);
  const o = before.outreaches[0];
  const list = await api.op('people.list', { outreach: o.id });
  const review = before.people.filter((p) => p.stage === 'review').length;
  check('the people not contacted read Not checked', list.counts.not_checked === review && list.people.every((p) => p.qualify === null), list.counts);
  const og = await api.op('outreach.get', { outreach: o.id });
  check('the outreach page loads, with a Qualify step showing them', og.steps.qualify.not_checked === review && og.columns.some((c) => c.key === 'qualify'), og.steps.qualify);
  const rv = await api.op('emails.list', { status: 'review', outreach: o.id });
  check('their drafts still wait in Review', rv.cards.filter((c) => c.type === 'person').length === review && rv.cards.every((c) => c.type !== 'person' || c.emails.every((e) => e.status === 'draft')), rv.total);
  const nc = await api.op('people.list', { outreach: o.id, fit: 'unchecked' });
  const res = await api.op('results.get', { outreach: o.id });
  check('results read them as not checked', res.screen.not_checked === review && res.screen.screened === 0, res.screen);
  check('every read of the page answers', nc.total >= review && (await api.op('groups.list', { outreach: o.id })).groups.length === 0 && (await api.op('brief.get', { outreach: o.id })).brief.goal !== '');
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('migration_rehearsal');
