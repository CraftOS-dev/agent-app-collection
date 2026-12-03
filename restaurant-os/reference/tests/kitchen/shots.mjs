// Screenshots of the kitchen (BUILD_SPEC 14.3) on a reset scratch database:
// a kitchen screen choosing its station, the station screen empty and busy
// (13 tickets: amber and red ages, allergies, voids, paced items, a rush, a
// recall, a long table running into the next column), the recall sheet, the
// screen settings, the expo, the order board (also at 1920), the Kitchen
// place (overview, pass, settings), Home, and the printed chit (80 mm text,
// 80 mm image, 58 mm). Light and dark at 1440, 1024 and 390. Console errors
// and anything wider than the window are reported.
//   node shots.mjs <app dir> <port> <out dir> [--only=a,b] [--widths=..] [--themes=..]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { api as mkApi, setup, seedMenu, devices } from './common.mjs';
import { seedBusy } from './busy.mjs';

const OUT = process.argv[4] || './shots';
const PORT = Number(process.argv[3] || 3245);
const BASE = 'http://127.0.0.1:' + PORT;
const arg = (k, d) => (process.argv.find((x) => x.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const ONLY = arg('only', '').split(',').filter((x) => x !== '');
const WIDTHS = arg('widths', '1440,1024,390').split(',').map(Number);
const THEMES = arg('themes', 'light,dark').split(',');
fs.mkdirSync(OUT, { recursive: true });
const want = (name) => ONLY.length === 0 || ONLY.some((o) => name.startsWith(o));

const a = await mkApi();
const base = await setup(a);
await a.op('outlets.update', { outlet: base.outlet, address: '1 Jalan Telawi, Bangsar' }, { as: 'owner' });
const seed = await seedMenu(a, base.outlet);
await devices(a, base, seed);
await a.op('stations.update', { station: seed.stations.fry, print: true }, { as: 'owner' });
const fresh = await a.device('kitchen', { key: 'fresh', name: 'Pass screen' });
const ownerTok = a.tokens.get('owner@restaurant.test');

const errors = [];
function watch(page, label) {
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${label}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`));
}

async function shot(page, name, w, theme, full) {
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, `${name}.${w}.${theme}.png`), fullPage: full === true });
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
          if (st.overflowX === 'auto' || st.overflowX === 'hidden' || st.overflowX === 'scroll' || st.visibility === 'hidden') {
            clipped = true;
            break;
          }
          p = p.parentElement;
        }
        if (!clipped && getComputedStyle(el).visibility !== 'hidden') out.push((el.className && String(el.className).slice(0, 60)) || el.tagName);
      }
    }
    return out.slice(0, 5);
  });
  if (over.length > 0) errors.push(`${name}.${w}.${theme}: overflow ${over.join(' | ')}`);
}

const browser = await chromium.launch();
const mk = async (w, theme, dev) => {
  const h = w === 390 ? 844 : w === 1024 ? 768 : w === 1920 ? 1080 : 900;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
  if (dev === 'owner') await ctx.addInitScript((t) => window.localStorage.setItem('ro.session', t), ownerTok);
  else await ctx.addInitScript(([tok, ses]) => {
    window.localStorage.setItem('ro.device', tok);
    if (ses) window.localStorage.setItem('ro.device.session', ses);
  }, [dev.token, dev.session]);
  const page = await ctx.newPage();
  watch(page, `${w}.${theme}`);
  return { ctx, page };
};

async function round(stage) {
  for (const theme of THEMES) {
    for (const w of WIDTHS) {
      if (stage === 'empty' && want('choose')) {
        const { ctx, page } = await mk(w, theme, fresh);
        await page.goto(BASE + '/#/');
        await shot(page, 'k-choose', w, theme);
        await ctx.close();
      }
      if (want('k-' + stage)) {
        const { ctx, page } = await mk(w, theme, a.devices.get('grill'));
        await page.goto(BASE + '/#/');
        await page.waitForSelector('text=Grill');
        await shot(page, 'k-' + stage, w, theme);
        if (stage === 'busy' && w === 1024) {
          await page.keyboard.press('2');
          await shot(page, 'k-busy-selected', w, theme);
          await page.getByRole('button', { name: /^Recall$/ }).first().click();
          await shot(page, 'k-recall', w, theme);
          await page.keyboard.press('Escape');
          await page.getByRole('button', { name: 'This screen' }).click();
          await shot(page, 'k-screen', w, theme);
          await page.keyboard.press('Escape');
          await page.getByRole('button', { name: 'All day' }).click();
          await shot(page, 'k-allday', w, theme);
        }
        if (stage === 'busy' && w === 1440) {
          const { ctx: c2, page: p2 } = await mk(w, theme, a.devices.get('fry'));
          await p2.goto(BASE + '/#/');
          await p2.waitForSelector('text=Fry');
          await shot(p2, 'k-fry', w, theme);
          await c2.close();
        }
        await ctx.close();
      }
      if (want('expo-' + stage)) {
        const { ctx, page } = await mk(w, theme, a.devices.get('expo'));
        await page.goto(BASE + '/#/');
        await shot(page, 'expo-' + stage, w, theme);
        await ctx.close();
      }
      if (want('board-' + stage)) {
        for (const bw of w === 1440 ? [1440, 1920] : [w]) {
          const { ctx, page } = await mk(bw, theme, a.devices.get('board'));
          await page.goto(BASE + '/#/');
          await shot(page, 'board-' + stage, bw, theme);
          await ctx.close();
        }
      }
      if (want('bo-' + stage) || want('home-' + stage) || (stage === 'busy' && want('print'))) {
        const { ctx, page } = await mk(w, theme, 'owner');
        if (want('bo-' + stage)) {
          await page.goto(BASE + '/#/kitchen');
          await shot(page, 'bo-overview-' + stage, w, theme, w === 390);
          await page.goto(BASE + '/#/kitchen?tab=pass&station=' + seed.stations.grill);
          await shot(page, 'bo-pass-' + stage, w, theme);
          if (stage === 'busy') {
            await page.goto(BASE + '/#/kitchen?tab=pass&station=expo');
            await shot(page, 'bo-pass-expo', w, theme);
            await page.goto(BASE + '/#/kitchen?tab=settings');
            await shot(page, 'bo-settings', w, theme, w === 390);
          }
        }
        if (want('home-' + stage)) {
          await page.goto(BASE + '/#/home');
          await shot(page, 'home-' + stage, w, theme, true);
        }
        if (stage === 'busy' && want('print')) {
          const g = await a.op('kitchen.board', { station: seed.stations.grill }, { as: 'owner' });
          const long = g.tickets.find((x) => x.items.length >= 8) ?? g.tickets[0];
          const fryT = (await a.op('kitchen.recent', { station: seed.stations.fry }, { as: 'owner' })).tickets[0];
          await page.goto(BASE + '/#/print/kitchen/ticket/' + long.id + '?paper=80');
          await shot(page, 'print-chit-80', w, theme, true);
          await page.goto(BASE + '/#/print/kitchen/ticket/' + long.id + '?paper=80&mode=image');
          await shot(page, 'print-chit-80-image', w, theme, true);
          await page.goto(BASE + '/#/print/kitchen/ticket/' + (fryT ?? long).id + '?paper=58');
          await shot(page, 'print-chit-58', w, theme, true);
        }
        await ctx.close();
      }
    }
  }
}

await round('empty');
await seedBusy(a, seed);
await round('busy');
await browser.close();
console.log(errors.length === 0 ? 'no console errors, nothing overflowing' : errors.join('\n'));
