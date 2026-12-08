// The register's exceptions list takes the team's kinds (missed_clock_out, overtime_risk) as a
// filter, through the operation and on the Cash and day page's Exceptions view (with hooks/).
//   node exceptions.mjs <app dir> <port>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const appDir = resolve(process.argv[2] ?? '.');
const port = Number(process.argv[3] ?? 3256);
const BASE = 'http://127.0.0.1:' + port;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const results = [];
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 400) : ''));
};
const O = { as: 'owner' };
await api.setup();
await api.op('test.i2-exception', { kind: 'missed_clock_out', label: 'Ben Tan did not clock out' }, O);
await api.op('test.i2-exception', { kind: 'overtime_risk', label: 'Cara Lim heads to 48 h' }, O);
await api.op('test.i2-exception', { kind: 'no_sale', label: 'No sale' }, O);
for (const kind of ['missed_clock_out', 'overtime_risk', 'no_sale']) {
  const r = await api.op('exceptions.list', { kind }, O);
  t(`exceptions.list kind ${kind} lists exactly that kind`, r.exceptions.length === 1 && r.exceptions[0].kind === kind, r.exceptions.map((x) => x.kind));
}
const bad = await api.call('exceptions.list', { kind: 'nonsense' }, O);
t('an unknown kind is refused', bad.status === 400, bad.body);

const browser = await chromium.launch();
const errors = [];
for (const [w, h] of [[1024, 768], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true });
  await ctx.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), api.tokens.get([...api.tokens.keys()][0]));
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(BASE + '/#/money?tab=exceptions', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const chip = page.locator('[role="radiogroup"][aria-label="Kind"] button:has-text("Missed clock-outs")');
  t(`${w}: the filter offers Missed clock-outs and Overtime risks`, (await chip.count()) === 1 && (await page.locator('[role="radiogroup"][aria-label="Kind"] button:has-text("Overtime risks")').count()) === 1);
  await chip.tap();
  await page.waitForTimeout(1000);
  const body = await page.locator('main').innerText();
  t(`${w}: picking it lists the missed clock-out with its tag, not the others`, body.includes('MISSED CLOCK-OUT') && body.includes('Ben Tan did not clock out') && !body.includes('Cara Lim'), body.slice(0, 400));
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  t(`${w}: nothing wider than the screen`, wide <= w + 2, wide);
  await page.screenshot({ path: join(appDir, '..', `exceptions-${w}.png`) });
  await ctx.close();
}
await browser.close();
t('no console errors', errors.length === 0, errors);
const failed = results.filter((r) => !r.ok);
console.log('\nintegration-2 exceptions: ' + (results.length - failed.length) + '/' + results.length + ' passed');
if (failed.length > 0) {
  console.log('failed: ' + failed.map((f) => f.name).join('; '));
  process.exitCode = 1;
}
