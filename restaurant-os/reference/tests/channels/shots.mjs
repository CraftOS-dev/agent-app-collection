// Screenshots of every channels page, sheet, dialog and public page in light and dark at 1440, 1024
// (touch) and 390, the public pages also at 360. Console errors and anything wider than the window
// are reported. Run on a fresh database (it seeds).
//   node shots.mjs <app dir> <port> <out dir> [--state=seeded|empty] [--widths=...] [--themes=...] [--only=a,b]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { make } from './common.mjs';
import { seedAll } from './seed.mjs';

const [, portArg, outArg] = process.argv.slice(2);
const port = Number(portArg || 3252);
const OUT = outArg || './shots';
const BASE = 'http://127.0.0.1:' + port;
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const WIDTHS = arg('widths', '1440,1024,390').split(',').map(Number);
const THEMES = arg('themes', 'light,dark').split(',');
const ONLY = arg('only', '').split(',').filter((x) => x !== '');
const STATE = arg('state', 'seeded');
fs.mkdirSync(OUT, { recursive: true });
const h = make(port);
const s = await seedAll(h, { empty: STATE === 'empty' });
const tok = (await h.api.login('owner@restaurant.test')).token;
const errors = [];
const overflow = [];
const browser = await chromium.launch();
const want = (n) => ONLY.length === 0 || ONLY.some((o) => n.startsWith(o));

// On a phone the header actions sit behind the header's More button.
async function reveal(page, loc) {
  if (await loc.isVisible()) return;
  await page.locator('header button[aria-label="More"]').first().click();
  await page.waitForTimeout(300);
}
const click = (sel) => async (page) => {
  const loc = page.locator(sel).first();
  await reveal(page, loc);
  await loc.click();
};
const clickText = (text) => async (page) => {
  const loc = page.getByRole('button', { name: text }).first();
  await reveal(page, loc);
  await loc.click();
};

const back = STATE === 'empty'
  ? [
      ['channels-empty', '/channels'],
      ['orders-empty', '/channels/orders'],
      ['payouts-empty', '/channels/payouts'],
      ['online-empty', '/channels/online'],
      ['qr-empty', '/channels/qr'],
      ['connect', '/channels', clickText('Connect channel')],
    ]
  : [
      ['channels', '/channels'],
      ['orders', '/channels/orders'],
      ['order-sheet', '/channels/orders?order=' + s.grabOrder],
      ['incoming', '/channels/orders', click('button[aria-label^="Incoming"]')],
      ['keyin', '/channels/orders', clickText('Key in order')],
      ['connect', '/channels', clickText('Connect channel')],
      [
        'connect-grab',
        '/channels',
        async (page) => {
          await clickText('Connect channel')(page);
          await page.waitForTimeout(300);
          await page.locator('[role=radio]').filter({ hasText: 'GrabFood' }).first().click();
        },
      ],
      ['channel-grab', '/channels/c/' + s.channels.gf.id],
      ['channel-tablet', '/channels/c/' + s.channels.man.id],
      ['channel-own', '/channels/c/' + s.channels.own.id],
      ['payouts', '/channels/payouts'],
      ['payout-sheet', '/channels/payouts?payout=' + s.payout],
      ['payout-import', '/channels/payouts', clickText('Import statement')],
      ['online', '/channels/online'],
      ['qr', '/channels/qr'],
      ['home', '/home'],
      ['print-order', '/print/channels/order/' + s.grabOrder],
      ['print-qr', '/print/channels/qr'],
    ];

const pub = STATE === 'empty'
  ? [['pub-order-off', '/p/order/' + s.slug]]
  : [
      ['pub-order', '/p/order/' + s.slug],
      ['pub-item', '/p/order/' + s.slug, async (page) => page.getByRole('button', { name: /Burger/ }).first().click()],
      [
        'pub-checkout',
        '/p/order/' + s.slug,
        async (page) => {
          await page.getByRole('button', { name: /Satay/ }).first().click();
          await page.waitForTimeout(300);
          await page.getByRole('button', { name: /^Add/ }).first().click();
          await page.waitForTimeout(300);
          await page.getByRole('button', { name: /View order/ }).first().click();
          await page.waitForTimeout(800);
        },
      ],
      ['pub-status', '/p/order/status/' + s.status_token],
      ['pub-table', '/p/t/' + s.table.token],
      ['pub-table-bill', '/p/t/' + s.table.token, async (page) => page.getByRole('radio', { name: /Bill/ }).first().click()],
    ];

async function shoot(list, opts) {
  for (const theme of THEMES) {
    for (const w of opts.widths) {
      const viewH = w <= 390 ? 844 : 900;
      const ctx = await browser.newContext({ viewport: { width: w, height: viewH }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w <= 390, deviceScaleFactor: 1 });
      if (!opts.anon) await ctx.addInitScript((t) => {
        try {
          window.localStorage.setItem('ro.session', t);
        } catch {
          /* about:blank */
        }
      }, tok);
      const page = await ctx.newPage();
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`${w}.${theme}: ${m.text()}`);
      });
      page.on('pageerror', (e) => errors.push(`${w}.${theme}: pageerror ${e.message}`));
      for (const [name, route, act] of list) {
        if (!want(name)) continue;
        await page.goto('about:blank');
        await page.goto(BASE + '/#' + route, { waitUntil: 'load' });
        await page.waitForTimeout(1200);
        if (act) {
          try {
            await act(page);
          } catch (e) {
            errors.push(`${name}.${w}.${theme}: action failed ${e.message.split('\n')[0]}`);
          }
          await page.waitForTimeout(700);
        }
        const file = path.join(OUT, `${STATE}-${name}.${w}.${theme}.png`);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (over > 1) overflow.push(`${name}.${w}.${theme}: ${over}px wider`);
        const dialog = await page.$('[role="dialog"]');
        if (dialog !== null) await page.screenshot({ path: file, fullPage: false });
        else await page.screenshot({ path: file, fullPage: true });
      }
      await ctx.close();
    }
  }
}

await shoot(back, { widths: WIDTHS, anon: false });
await shoot(pub, { widths: [...new Set([...WIDTHS, 360])], anon: true });
await browser.close();
console.log('shots in ' + OUT);
console.log('console errors: ' + errors.length);
for (const e of errors.slice(0, 40)) console.log('  ' + e);
console.log('overflow: ' + overflow.length);
for (const e of overflow.slice(0, 40)) console.log('  ' + e);
