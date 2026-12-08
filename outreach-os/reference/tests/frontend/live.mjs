// Realtime: a change made elsewhere (the CLI, your AI agent, a cron) reaches an open Home without a
// reload, and the track's figure for that station changes. APP=<scratch app dir> node live.mjs
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { BASE, PORT, chromium, open, settle } from './lib.mjs';

const APP = process.env.APP;
if (!APP) throw new Error('APP=<scratch app dir> is required');
const { client } = await import(pathToFileURL(join(APP, 'tools/dev/api.mjs')).href);
const api = client({ port: PORT, app: APP });
const browser = await chromium.launch({ headless: true });
const { page } = await open(browser, { width: 1440, height: 900 });
await page.goto(BASE + '#/');
await settle(page, 2000);
const added = () => page.evaluate(() => document.querySelector('[data-oo-track] button[aria-label^="Added:"]')?.getAttribute('aria-label') ?? '');
const before = await added();
const o = (await api.op('outreach.list', {})).outreaches.find((x) => x.status === 'paused' || x.status === 'draft');
await api.op('people.add', { outreach: o.id, text: `Live Test <live.${Date.now()}@realtime.example>` });
const t0 = Date.now();
await page.waitForFunction((b) => (document.querySelector('[data-oo-track] button[aria-label^="Added:"]')?.getAttribute('aria-label') ?? '') !== b, before, { timeout: 5000 }).catch(() => undefined);
const after = await added();
console.log(after !== before ? `live ok: "${before}" became "${after}" in ${Date.now() - t0} ms without a reload` : 'FAIL: Home did not update');
await browser.close();
process.exit(after !== before ? 0 : 1);
