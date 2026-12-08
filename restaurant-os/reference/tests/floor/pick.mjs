// FloorLive as the register embeds it, through the shipped screens (no scratch page): the
// back-office Register in Tables mode is FloorLive in pick mode (a tap on an occupied table opens
// its check, a free one asks the guests and opens a check, a blocked one says so, no table actions
// or rail); Home's floor panel draws the floor in miniature and a tap opens the Floor on that table.
//   node pick.mjs <app dir> <port>   (on a freshly reset database; seeds the busy evening itself)
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { t, done, sleep } from './harness.mjs';
import { seed } from './seed.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3259);
const BASE = `http://127.0.0.1:${port}`;
const { api, token } = await seed(appDir, port);
const O = { as: 'owner' };
const live = await api.op('floor.live', {}, O);
const T2 = live.items.find((x) => x.label === 'T2');
const T4 = live.items.find((x) => x.label === 'T4');
const c2 = await api.op('checks.get', { check: T2.check.id }, O);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), token);

// The register's Tables mode: FloorLive in pick mode.
await page.goto(`${BASE}/#/register`, { waitUntil: 'load' });
await page.locator('button[title="Tables"]').first().click();
await page.waitForSelector('button[aria-label^="T2,"]');
await sleep(500);
const actions = (await page.getByRole('button', { name: 'Move', exact: true }).count()) + (await page.locator('main aside').count());
t('pick mode has no rail and no table actions', actions === 0, actions);
await page.locator('button[aria-label^="T2,"]').first().click();
await sleep(900);
const head = await page.locator('section[aria-label="Check"] header').first().innerText();
t('pick mode: a tap on an occupied table opens its check', head.includes('T2') && head.includes('#' + c2.number), { head, number: c2.number });
await page.locator('section[aria-label="Check"] button[aria-label="Close the check"]').first().click();
await sleep(700);
await page.locator('button[aria-label^="T7,"]').first().click();
await sleep(600);
t('a blocked table says so and opens nothing', (await page.getByText('T7 is blocked').count()) > 0 && (await page.locator('[role="dialog"]').count()) === 0);
await page.locator('button[aria-label^="T4,"]').first().click();
const ask = page.getByRole('dialog', { name: 'Guests at T4' });
await ask.waitFor();
t('a free table reports no check: the register asks the guests', (await ask.count()) === 1);
await ask.getByRole('button', { name: '3', exact: true }).first().click();
if ((await ask.count()) > 0) await ask.getByRole('button', { name: 'Open table' }).click();
await sleep(1200);
const live2 = await api.op('floor.live', {}, O);
const T4b = live2.items.find((x) => x.label === 'T4');
t('and opens a check at that table with the guests', T4b.check !== null && T4b.check !== undefined && T4b.check.covers === 3, T4b.check);

// Home's floor panel: the floor in miniature (compact); a tap opens the Floor on that table.
await page.evaluate(() => (window.location.hash = '#/'));
await page.waitForSelector('button[aria-label^="T2,"]');
await sleep(600);
await page.locator('button[aria-label^="T2,"]').first().click();
await sleep(900);
const hash = await page.evaluate(() => window.location.hash);
t('compact reports taps too: Home opens the Floor on the table', hash.startsWith('#/service') && hash.includes(T2.id), hash);
t('no console errors', errors.length === 0, errors);
await browser.close();
done('FloorLive pick');
