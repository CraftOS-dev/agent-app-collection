// The guests-reach seed (their shipped seed.mjs: an outlet with review sites, guests, loyalty)
// run on its own, so their feedback_e2e.mjs can run without the 224 screenshots of shots.mjs.
// Needs the guests-reach test hooks (cat_test_gr.js, lib_test_gr.js, testmock.pb.js).
//   node gr_seed.mjs <app dir> <port>
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const appDir = resolve(process.argv[2] ?? '.');
const port = Number(process.argv[3] ?? 3256);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const { seed } = await import(pathToFileURL(join(appDir, 'reference', 'tests', 'guests-reach', 'seed.mjs')).href);
await seed(client({ port, app: appDir }), 'http://127.0.0.1:' + port);
console.log('seeded: 1/1 passed');
