// Tiny test harness for the kernel-backend tests.
//   import { t, done } from './harness.mjs';
//   t('name', condition, detail);  ...  done();
const results = [];

export function t(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : ''));
  return !!ok;
}

export function done(label) {
  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (label || 'tests') + ': ' + (results.length - failed.length) + '/' + results.length + ' passed');
  if (failed.length > 0) {
    console.log('failed: ' + failed.map((f) => f.name).join('; '));
    process.exitCode = 1;
  }
  return { passed: results.length - failed.length, total: results.length, failed: failed.map((f) => f.name) };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
