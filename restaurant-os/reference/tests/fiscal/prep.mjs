// SCRATCH ONLY: point a scratch copy's fiscal providers at the mock (or back with --undo).
//   node prep.mjs <app dir> <mock port> | node prep.mjs <app dir> --undo
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [app, arg] = process.argv.slice(2);
const H = join(app, 'pb', 'pb_hooks');
const REAL = [
  ['lib_fiscal_fiskaly.js', "const BASE = 'https://kassensichv-middleware.fiskaly.com';", (p) => "const BASE = 'http://127.0.0.1:" + p + "/fiskaly';", /const BASE = 'http:\/\/127\.0\.0\.1:\d+\/fiskaly';/],
  ['lib_fiscal_myinvois.js', "const API = { sandbox: 'https://preprod-api.myinvois.hasil.gov.my', production: 'https://api.myinvois.hasil.gov.my' };", (p) => "const API = { sandbox: 'http://127.0.0.1:" + p + "/myinvois', production: 'http://127.0.0.1:" + p + "/myinvois' };", /const API = \{ sandbox: 'http:\/\/127\.0\.0\.1:\d+\/myinvois', production: 'http:\/\/127\.0\.0\.1:\d+\/myinvois' \};/],
];
for (const [f, real, , mocked] of REAL) {
  const s = readFileSync(join(H, f), 'utf8');
  writeFileSync(join(H, f), s.replace(mocked, real));
}
if (arg !== '--undo') {
  for (const [f, real, mock] of REAL) {
    const s = readFileSync(join(H, f), 'utf8');
    if (!s.includes(real)) throw new Error(f + ': base address not found');
    writeFileSync(join(H, f), s.replace(real, mock(Number(arg))));
  }
  console.log('fiscal providers point at the mock on ' + arg);
} else console.log('fiscal providers point at the real services');
