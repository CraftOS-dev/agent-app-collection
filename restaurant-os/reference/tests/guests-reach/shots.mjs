// Screenshots of every guests and reach page, dialog and public page
// (BUILD_SPEC 14.3) in light and dark at 1440, 1024 (touch) and 390, the
// public pages also at 360, on an empty outlet and on seeded data.
// Console errors and anything wider than the window are reported.
//   node shots.mjs <app dir> <port> <out dir> [--widths=1440,1024,390] [--themes=light,dark] [--only=name,...] [--state=empty|seeded|both]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { seed } from './seed.mjs';

const [appDir, portArg, outArg] = process.argv.slice(2);
const port = Number(portArg || 3248);
const OUT = outArg || './shots';
const BASE = 'http://127.0.0.1:' + port;
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const WIDTHS = arg('widths', '1440,1024,390').split(',').map(Number);
const THEMES = arg('themes', 'light,dark').split(',');
const ONLY = arg('only', '').split(',').filter((x) => x !== '');
const STATE = arg('state', 'both');
fs.mkdirSync(OUT, { recursive: true });
const { client } = await import(pathToFileURL(path.join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });

const errors = [];
const browser = await chromium.launch();
const want = (n) => ONLY.length === 0 || ONLY.some((o) => n.startsWith(o));

async function shoot(state, list, opts = {}) {
  const tok = opts.anon ? '' : (await api.login('owner@restaurant.test')).token;
  for (const theme of THEMES) {
    for (const w of opts.widths ?? WIDTHS) {
      const tall = w <= 390 ? 4200 : w === 1024 ? 2600 : 2000;
      const ctx = await browser.newContext({ viewport: { width: w, height: opts.viewH ?? (w <= 390 ? 844 : 900) }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w <= 390, deviceScaleFactor: 1 });
      if (tok !== '') await ctx.addInitScript((t) => window.localStorage.setItem('ro.session', t), tok);
      const page = await ctx.newPage();
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`${state}.${w}.${theme}: ${m.text()}`);
      });
      page.on('pageerror', (e) => errors.push(`${state}.${w}.${theme}: pageerror ${e.message}`));
      for (const [name, route, act] of list) {
        if (!want(name)) continue;
        await page.goto(BASE + '/#' + route, { waitUntil: 'load' });
        await page.waitForTimeout(1500);
        if (act) {
          await act(page, w);
          await page.waitForTimeout(700);
        }
        const file = path.join(OUT, `${state}-${name}.${w}.${theme}.png`);
        const sheet = await page.$('[role="dialog"]');
        if (sheet !== null) {
          await page.setViewportSize({ width: w, height: Math.min(tall, w <= 390 ? 2400 : 1800) });
          await page.waitForTimeout(400);
          const hs = await page.evaluate(() => {
            const sc = document.querySelector('[role=dialog] .ro-scroll');
            const d = document.querySelector('[role=dialog]');
            const extra = sc !== null ? Math.max(0, sc.scrollHeight - sc.clientHeight) : 0;
            return Math.ceil((d ? d.getBoundingClientRect().bottom : 900) + extra);
          });
          if (hs > (w <= 390 ? 2400 : 1800)) {
            await page.setViewportSize({ width: w, height: Math.min(tall, hs) });
            await page.waitForTimeout(300);
          }
          await page.screenshot({ path: file, fullPage: false });
          await page.setViewportSize({ width: w, height: opts.viewH ?? (w <= 390 ? 844 : 900) });
        } else {
          await page.setViewportSize({ width: w, height: tall });
          await page.waitForTimeout(300);
          const hgt = await page.evaluate(() => {
            let m = 0;
            for (const el of document.querySelectorAll('main *, body > div *')) {
              const r = el.getBoundingClientRect();
              if (r.height > 0 && r.width > 0 && r.height < window.innerHeight - 2) m = Math.max(m, r.bottom);
            }
            return Math.ceil(m + 24);
          });
          await page.screenshot({ path: file, clip: { x: 0, y: 0, width: w, height: Math.min(tall, Math.max(480, hgt)) } });
          await page.setViewportSize({ width: w, height: opts.viewH ?? (w <= 390 ? 844 : 900) });
        }
        const over = await page.evaluate(() => {
          const out = [];
          const W = document.documentElement.clientWidth;
          for (const el of document.querySelectorAll('body *')) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.right > W + 1 && getComputedStyle(el).position !== 'fixed') {
              let p = el.parentElement;
              let clipped = false;
              while (p !== null) {
                const st = getComputedStyle(p);
                if (st.overflowX === 'auto' || st.overflowX === 'hidden' || st.overflowX === 'scroll') {
                  clipped = true;
                  break;
                }
                p = p.parentElement;
              }
              if (!clipped) out.push((el.className && String(el.className).slice(0, 70)) || el.tagName);
            }
          }
          return out.slice(0, 5);
        });
        if (over.length > 0) errors.push(`${state}-${name}.${w}.${theme}: overflow ${over.join(' | ')}`);
        const dash = await page.evaluate(() => /[\u2013\u2014]/.test(document.body.innerText));
        if (dash) errors.push(`${state}-${name}.${w}.${theme}: en or em dash on screen`);
      }
      await ctx.close();
    }
  }
}

const REACH = ['feedback', 'reviews', 'campaigns', 'journeys', 'loyalty', 'catering', 'messaging'];
const clickText = (text) => async (page) => {
  await page.getByRole('button', { name: text }).first().click({ timeout: 4000 }).catch(() => undefined);
};

if (STATE !== 'seeded') {
  await api.setup();
  await shoot('empty', [['guests', '/guests'], ...REACH.map((r) => ['reach-' + r, '/reach/' + r]), ['new-guest', '/guests', clickText('New guest')], ['new-campaign', '/reach/campaigns?campaign=new']]);
}
if (STATE !== 'empty') {
  const ids = await seed(api, BASE, STATE === 'seeded' ? {} : { setup: { outlet: (await api.op('outlets.list', {}, { as: 'owner' }))[0] } });
  const aisha = ids.guests[0].id;
  const low = ids.lows[0] ? ids.lows[0].id : '';
  const lead = (await api.op('catering.list', {}, { as: 'owner' })).leads.find((l) => l.quote && l.quote.lines && l.quote.lines.length > 0);
  const open = ids.fbTokens.filter((f) => f.guest === '').slice(-1)[0];
  const answeredLow = (await api.op('feedback.list', { filter: 'low', from: '2000-01-01' }, { as: 'owner' })).rows[0];
  const answeredHigh = ids.fbTokens[1];
  const tokOf = async (id) => (await api.op('test.get', { collection: 'feedback', field: 'id', value: id }, { as: 'owner' })).token;
  const unsub = (await api.op('test.get', { collection: 'guests', field: 'id', value: aisha }, { as: 'owner' })).unsub_token;
  await shoot('seeded', [
    ['guests', '/guests'],
    ['guests-regulars', '/guests?segment=regulars'],
    ['guest-profile', '/guests/' + aisha],
    ['guest-edit', '/guests/' + aisha, async (page) => page.getByRole('button', { name: 'Edit' }).first().click({ timeout: 4000 }).catch(() => undefined)],
    ['new-guest', '/guests', clickText('New guest')],
    ...REACH.map((r) => ['reach-' + r, '/reach/' + r]),
    ['feedback-low', '/reach/feedback?feedback=' + low],
    ['campaign-new', '/reach/campaigns?campaign=new'],
    ['campaign-agent', '/reach/campaigns?campaign=' + ids.campaigns.agent],
    ['campaign-sent', '/reach/campaigns?campaign=' + ids.campaigns.sent],
    ['catering-lead', '/reach/catering?lead=' + (lead ? lead.id : '')],
    ['review-site', '/reach/reviews', clickText('Add review site')],
    ['home', '/home'],
  ]);
  const pub = [
    ['pub-feedback-open', '/p/feedback/' + open.token],
    ['pub-feedback-low', '/p/feedback/' + (await tokOf(answeredLow.id))],
    ['pub-feedback-high', '/p/feedback/' + answeredHigh.token],
    ['pub-unsubscribe', '/p/unsubscribe/' + unsub],
    ['pub-catering', '/p/catering/demo-bangsar'],
    ['pub-ereceipt', '/register/receipt/' + open.receipt],
  ];
  await shoot('public', pub, { anon: true, widths: [...WIDTHS, 360] });
  await shoot('print', [['receipt', '/print/register/receipt/' + open.sale]], { widths: [1024] });
}

await browser.close();
console.log(errors.length === 0 ? 'shots: no console errors, nothing overflowing' : 'PROBLEMS:\n' + [...new Set(errors)].slice(0, 60).join('\n'));
process.exitCode = errors.length === 0 ? 0 : 1;
