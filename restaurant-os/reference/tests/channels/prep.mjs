// SCRATCH ONLY: point the Deliverect and GrabFood adapters of a scratch copy at the mock, or back (--undo).
//   node prep.mjs <app dir> <mock port> | --undo
import { readFileSync, writeFileSync } from 'node:fs';
const app = process.argv[2];
const arg = process.argv[3];
const H = app + '/pb/pb_hooks/';
const REAL = [
  ['lib_channels_adapters_deliverect.js', "const PROD = 'https://api.deliverect.com';", (p) => "const PROD = 'http://127.0.0.1:" + p + "/deliverect';", /const PROD = 'http:\/\/127\.0\.0\.1:\d+\/deliverect';/],
  ['lib_channels_adapters_grabfood.js', "const AUTH = 'https://api.grab.com/grabid/v1/oauth2/token';", (p) => "const AUTH = 'http://127.0.0.1:" + p + "/grab-auth/grabid/v1/oauth2/token';", /const AUTH = 'http:\/\/127\.0\.0\.1:\d+\/grab-auth\/grabid\/v1\/oauth2\/token';/],
  ['lib_channels_adapters_grabfood.js', "const API = 'https://partner-api.grab.com/grabfood';", (p) => "const API = 'http://127.0.0.1:" + p + "/grab';", /const API = 'http:\/\/127\.0\.0\.1:\d+\/grab';/],
];
for (const [f, real, , mocked] of REAL) {
  const s = readFileSync(H + f, 'utf8');
  writeFileSync(H + f, s.replace(mocked, real));
}
if (arg !== '--undo') {
  for (const [f, real, mock] of REAL) {
    const s = readFileSync(H + f, 'utf8');
    if (!s.includes(real)) throw new Error('literal not found in ' + f + ': ' + real);
    writeFileSync(H + f, s.replace(real, mock(Number(arg))));
  }
  console.log('adapters point at the mock on ' + arg);
} else console.log('adapters restored');
