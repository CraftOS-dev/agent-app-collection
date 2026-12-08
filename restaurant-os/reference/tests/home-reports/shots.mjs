// Screenshots of Home and every report (BUILD_SPEC 14.3, home-reports) on a
// freshly reset scratch database, in light and dark at 1440, 1024 (touch)
// and 390 (phone), in three states:
//   empty   setup done, nothing sold yet (zeros and empty axes)
//   busy    one outlet in the evening of a busy day, 90 days of history,
//           a briefing with a suggested action
//   two     a second outlet in another time zone and currency (the strip)
// The busy outlet's time zone is picked so that it is evening there now.
// Console errors and anything wider than the window are reported.
//   node shots.mjs <app dir> <port> <out dir> [--widths=1440,1024,390] [--themes=light,dark] [--only=home,rep]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { seedMenu } from './menuseed.mjs';

const [appDir, portArg, outArg] = process.argv.slice(2);
const port = Number(portArg || 3246);
const OUT = outArg || './shots';
const BASE = 'http://127.0.0.1:' + port;
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const WIDTHS = arg('widths', '1440,1024,390').split(',').map(Number);
const THEMES = arg('themes', 'light,dark').split(',');
const ONLY = arg('only', '').split(',').filter((x) => x !== '');
fs.mkdirSync(OUT, { recursive: true });
const { client } = await import(pathToFileURL(path.join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const O = { as: 'owner' };

// Where it is evening now (local 19:00 to 22:00), with a country and a test tax rate.
const PLACES = [
  { country: 'US', zone: 'America/New_York', currency: 'USD', locale: 'en-US', name: 'Hudson Street', city: 'New York', rate: 887.5, off: (ms) => (new Date(ms).getUTCMonth() >= 2 && new Date(ms).getUTCMonth() <= 9 ? -4 : -5) },
  { country: 'MX', zone: 'America/Mexico_City', currency: 'MXN', locale: 'es-MX', name: 'Roma Norte', city: 'Ciudad de México', rate: 1600, off: () => -6 },
  { country: 'GB', zone: 'Europe/London', currency: 'GBP', locale: 'en-GB', name: 'Soho', city: 'London', rate: 2000, off: () => 0 },
  { country: 'DE', zone: 'Europe/Berlin', currency: 'EUR', locale: 'de-DE', name: 'Mitte', city: 'Berlin', rate: 1900, off: () => 1 },
  { country: 'ZA', zone: 'Africa/Johannesburg', currency: 'ZAR', locale: 'en-ZA', name: 'Sea Point', city: 'Cape Town', rate: 1500, off: () => 2 },
  { country: 'AE', zone: 'Asia/Dubai', currency: 'AED', locale: 'en-AE', name: 'Jumeirah', city: 'Dubai', rate: 500, off: () => 4 },
  { country: 'MY', region: '14', zone: 'Asia/Kuala_Lumpur', currency: 'MYR', locale: 'en-MY', name: 'Bangsar', city: 'Kuala Lumpur', rate: 600, off: () => 8 },
  { country: 'JP', zone: 'Asia/Tokyo', currency: 'JPY', locale: 'ja-JP', name: 'Ebisu', city: 'Tokyo', rate: 1000, off: () => 9 },
];
const now = Date.now();
const localHour = (p) => (new Date(now).getUTCHours() + new Date(now).getUTCMinutes() / 60 + p.off(now) + 48) % 24;
const ranked = [...PLACES].sort((a, b) => Math.abs(localHour(a) - 20.25) - Math.abs(localHour(b) - 20.25));
const A = ranked[0];
const B = ranked.find((p) => p.currency !== A.currency && Math.abs(p.off(now) - A.off(now)) >= 5) ?? ranked[1];
console.log('busy outlet ' + A.name + ' (' + A.zone + ', ' + localHour(A).toFixed(1) + 'h), second ' + B.name + ' (' + B.zone + ')');
const outletFields = (p) => ({ name: p.name, country: p.country, ...(p.region ? { region: p.region } : {}), city: p.city, currency: p.currency, timezone: p.zone, locale: p.locale, taxes: [{ class: 'food', name: p.country === 'US' ? 'Sales tax' : 'VAT', label: p.country === 'US' ? 'Tax' : 'VAT', rate_bp: p.rate, mode: 'all', stack_order: 1 }] });

/* ---------------------------------------------------------- browser */

const errors = [];
const browser = await chromium.launch();
const token = async () => (await api.login('owner@restaurant.test')).token;
const want = (n) => ONLY.length === 0 || ONLY.some((o) => n.startsWith(o));

async function shoot(state, list) {
  const tok = await token();
  for (const theme of THEMES) {
    for (const w of WIDTHS) {
      const tall = w === 390 ? 4600 : w === 1024 ? 2600 : 2100;
      const ctx = await browser.newContext({ viewport: { width: w, height: tall }, colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390, deviceScaleFactor: 1 });
      await ctx.addInitScript((t) => window.localStorage.setItem('ro.session', t), tok);
      const page = await ctx.newPage();
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`${state}.${w}.${theme}: ${m.text()}`);
      });
      page.on('pageerror', (e) => errors.push(`${state}.${w}.${theme}: pageerror ${e.message}`));
      for (const [name, route, act] of list) {
        if (!want(name)) continue;
        await page.goto(BASE + '/#' + route);
        await page.waitForSelector('main, [data-ready]', { timeout: 15000 }).catch(() => undefined);
        if (route.startsWith('/reports')) await page.waitForFunction(() => document.querySelector('[data-ready]') !== null && document.querySelector('[aria-busy="true"]') === null, null, { timeout: 30000 }).catch(() => errors.push(state + '-' + name + ': report did not settle'));
        await page.waitForTimeout(1200);
        if (act) {
          await act(page, w);
          await page.waitForTimeout(500);
        }
        const file = path.join(OUT, `${state}-${name}.${w}.${theme}.png`);
        // The page scrolls inside the shell: crop to what the content uses.
        const hgt = await page.evaluate(() => {
          let m = 0;
          for (const el of document.querySelectorAll('main *, [data-ready] *')) {
            const r = el.getBoundingClientRect();
            if (r.height > 0) m = Math.max(m, r.bottom);
          }
          return Math.ceil(m + 32);
        });
        await page.screenshot({ path: file, clip: { x: 0, y: 0, width: w, height: Math.min(tall, Math.max(500, hgt)) } });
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
              if (!clipped) out.push((el.className && String(el.className).slice(0, 60)) || el.tagName);
            }
          }
          return out.slice(0, 5);
        });
        if (over.length > 0) errors.push(`${state}-${name}.${w}.${theme}: overflow ${over.join(' | ')}`);
      }
      await ctx.close();
    }
  }
}

const REPORTS = [
  ['rep-sales-hour', '/reports'],
  ['rep-sales-week', '/reports?period=this_week&compare=1'],
  ['rep-sales-day', '/reports?period=this_month&by=day&compare=1'],
  ['rep-sales-category', '/reports?period=this_month&by=category&compare=1'],
  ['rep-sales-item', '/reports?period=this_week&by=item'],
  ['rep-sales-mode', '/reports?period=this_week&by=mode'],
  ['rep-sales-tender', '/reports?period=this_month&by=tender'],
  ['rep-sales-drill', '/reports?period=this_week&by=item&hour=19&mode=dine_in'],
  ['rep-exceptions', '/reports/exceptions?period=this_month&compare=1'],
  ['rep-tax', '/reports/tax'],
  ['rep-z', '/reports/z'],
  ['rep-kitchen', '/reports/kitchen?period=this_week&compare=1'],
];

/* ------------------------------------------------------------- empty */

const s = await api.setup({ outlet: outletFields(A) });
const outlet = s.outlet.id;
await api.op('outlets.update', { outlet, code: A.country + '1', address: '12 ' + A.city + ' Road', hours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dow: d, open: '10:00', close: '23:00' })) }, O);
await seedMenu(api, outlet);
const roles = await api.op('roles.list', {}, O);
const roleId = (code) => roles.filter((r) => r.code === code)[0].id;
for (const [n, d, role, pin] of [['Sam Lee', 'Sam', 'server', '2468'], ['Nur Aziz', 'Nur', 'server', '1357'], ['Raj Kumar', 'Raj', 'server', '8642'], ['Mia Tan', 'Mia', 'manager', '9753']]) await api.op('staff.add', { name: n, display_name: d, role: roleId(role), pin }, O);
await api.device('register', { name: 'Register 1' });
await shoot('empty', [['home', '/home'], ['rep-sales', '/reports'], ['rep-exceptions', '/reports/exceptions'], ['rep-kitchen', '/reports/kitchen']]);

/* -------------------------------------------------------------- busy */

for (let from = 90; from >= 0; from -= 15) await api.op('test.rseed', { outlet, from_ago: from, to_ago: Math.max(0, from - 14), per_day: 400, seed: 3 }, O);
const h = await api.op('home.today', { outlet }, O);
// Work out the facts of the closed days once (they were seeded without a day close).
await api.op('reports.sales', { outlet, from: new Date(Date.now() - 125 * 86400000).toISOString().slice(0, 10), to: h.day, by: 'mode' }, O);
const yNet = (await api.op('reports.day', { outlet, day: h.briefing.target.day }, O)).net_minor;
const yText = new Intl.NumberFormat(A.locale, { style: 'currency', currency: A.currency, maximumFractionDigits: 0 }).format(yNet / (A.currency === 'JPY' ? 1 : 100));
await api.op('days.briefing-save', { day: h.briefing.target.id, text: 'Yesterday closed at ' + yText + ' in net sales, about level with the same day last week. Dinner carried the day: seven to nine in the evening made up nearly half of it. Comps ran higher than usual on the burger, all for long waits at the grill between eight and nine. Put a second cook on the grill for Friday dinner and keep an eye on burger waits.' }, { as: 'agent' });
const items = await api.op('menu.grid', { outlet }, O);
const burger = items.items.find((i) => i.name === 'Burger');
await api.op('eighty-six.set', { outlet, item: burger.id, back: 'in_4h', reason: 'Buns running low' }, { as: 'agent' });
await shoot('busy', [['home', '/home']].concat(REPORTS));

/* --------------------------------------------------------------- two */

const second = await api.op('outlets.add', Object.assign(outletFields(B), { code: B.country + '2', address: '3 ' + B.city + ' Lane' }), O);
for (let from = 90; from >= 0; from -= 30) await api.op('test.rseed', { outlet: second.id, from_ago: from, to_ago: Math.max(0, from - 29), per_day: 160, seed: 9 }, O);
await api.op('reports.sales', { outlet: second.id, from: new Date(Date.now() - 125 * 86400000).toISOString().slice(0, 10), to: (await api.op('home.today', { outlet: second.id }, O)).day, by: 'mode' }, O);
await shoot('two', [['home', '/home']]);

await browser.close();
console.log(errors.length === 0 ? 'no console errors, nothing wider than the window' : errors.join('\n'));
console.log('screenshots in ' + OUT);
