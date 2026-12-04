/**
 * Run every backend test in order (each boots its own throwaway copy on
 * 3201 with a fresh mock bridge on 3301; demo_gate waits three real minutes).
 *
 *   node reference/tests/backend/run_all.mjs [--skip-slow]
 *   OO_TEST_DIR=<scratch folder> keeps the test copies there (default: the system temp folder).
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const tests = ['units', 'empty_reads', 'migration_rehearsal', 'qualify', 'flow', 'mail_rules', 'agent_rules', 'qa_probes', 'home_v2', 'home_funnel', 'home_flow', 'pipeline_export', 'find_start', 'reask', 'track_t5', 'workspace', 'workspace_demo', 'autopilot', 'autopilot_rehearsal', 'attachments', 'cli_final', 'final_rehearsal', 'bh_dup_prepare', 'bh_refire', 'bh_clock'].concat(process.argv.includes('--skip-slow') ? [] : ['demo_gate']);
const results = [];
for (const name of tests) {
  const t0 = Date.now();
  const r = spawnSync('node', [join(here, name + '.mjs')], { encoding: 'utf8', env: process.env });
  const out = (r.stdout || '') + (r.stderr || '');
  const line = out.trim().split('\n').reverse().find((l) => /: \d+ passed, \d+ failed/.test(l)) || name + ': no summary';
  results.push({ name, ok: r.status === 0, line, secs: Math.round((Date.now() - t0) / 1000) });
  console.log((r.status === 0 ? 'PASS ' : 'FAIL ') + line + ' (' + Math.round((Date.now() - t0) / 1000) + ' s)');
  if (r.status !== 0) console.log(out.split('\n').filter((l) => l.indexOf('FAIL') >= 0 || l.indexOf('  - ') === 0).join('\n'));
}
const failed = results.filter((r) => !r.ok);
console.log('\n' + (results.length - failed.length) + ' of ' + results.length + ' test files passed');
process.exitCode = failed.length > 0 ? 1 : 0;
