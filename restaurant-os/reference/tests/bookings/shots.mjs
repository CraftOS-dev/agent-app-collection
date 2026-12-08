// Screenshots of every bookings page, the host stand and the public pages
// in light and dark at 1440, 1024 (touch) and 390, with checks for console
// errors and for anything wider than the window.
//   node shots.mjs <app dir> <port> <out dir>   (on a freshly reset database)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { uiSeed } from './uiseed.mjs';

const [appDir, portArg, OUT] = process.argv.slice(2);
const port = Number(portArg || 3247);
const BASE = `http://127.0.0.1:${port}`;
fs.mkdirSync(OUT, { recursive: true });
const problems = [];
const browser = await chromium.launch();
const THEMES = ['light', 'dark'];
const WIDTHS = [1440, 1024, 390];
const sizeOf = (w) => ({ width: w, height: w === 390 ? 844 : w === 1024 ? 768 : 900 });
let shots = 0;
let nth = 0;

async function check(page, name) {
  const over = await page.evaluate(() => {
    const out = [];
    const W = document.documentElement.clientWidth;
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > W + 1 && getComputedStyle(el).position !== 'fixed') {
        let p = el.parentElement;
        let clipped = false;
        while (p !== null) {
          const s = getComputedStyle(p);
          if (s.overflowX === 'auto' || s.overflowX === 'hidden' || s.overflowX === 'scroll' || s.overflow === 'hidden') {
            clipped = true;
            break;
          }
          p = p.parentElement;
        }
        if (!clipped) out.push(`${el.tagName}.${String(el.className).slice(0, 60)} right=${Math.round(r.right)}`);
      }
    }
    return out.slice(0, 3);
  });
  if (over.length > 0) problems.push(`${name}: overflow ${over.join(' | ')}`);
  const wide = await page.evaluate(() => [...document.querySelectorAll('.ro-panel, [role="dialog"]')].filter((el) => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)} ${el.scrollWidth}>${el.clientWidth}`).slice(0, 3));
  if (wide.length > 0) problems.push(`${name}: too wide ${wide.join(' | ')}`);
}

async function shot(page, name, w, theme, full = false) {
  await page.waitForTimeout(600);
  await check(page, `${name}.${w}.${theme}`);
  await page.screenshot({ path: path.join(OUT, `${name}.${w}.${theme}.png`), fullPage: full });
  shots++;
}

async function context(w, theme, init) {
  const ctx = await browser.newContext({ viewport: sizeOf(w), colorScheme: theme, hasTouch: w <= 1024, isMobile: w === 390 });
  if (init) await ctx.addInitScript(init[0], init[1]);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`${w}.${theme}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${w}.${theme}: pageerror ${e.message}`));
  return { ctx, page };
}

const ownerInit = (tok) => [(t) => window.localStorage.setItem('ro.session', t), tok];
const openMore = async (page, w) => {
  if (w === 390) await page.getByRole('button', { name: 'More', exact: true }).first().click();
};

// Empty: before any shift.
const world = await uiSeed(appDir, port, {
  beforeShifts: async (api) => {
    const tok = api.tokens.get('owner@restaurant.test');
    for (const theme of THEMES)
      for (const w of WIDTHS) {
        const { ctx, page } = await context(w, theme, ownerInit(tok));
        await page.goto(`${BASE}/#/bookings`, { waitUntil: 'load' });
        await page.getByText('No booking shifts yet').first().waitFor();
        await shot(page, 'empty', w, theme);
        await ctx.close();
      }
  },
});
const { api, made } = world;
const own = { as: 'owner' };
const tok = api.tokens.get('owner@restaurant.test');
await api.op('booking-settings.save', { public: { waitlist: true, note: 'Tables are held for 15 minutes.' } }, own);
const pubBooking = await api.op('book.create', { slug: 'bangsar', day: world.tomorrow, time: '18:15', party: 2, name: 'Pat Online', phone: '+60111000111', email: 'pat@example.com', occasion: 'anniversary' }, { as: 'anon' });
const joined = await api.call('wait.join', { slug: 'bangsar', name: 'Remote Rae', phone: '+60111000222', party: 2 }, { as: 'anon' });

for (const theme of THEMES) {
  for (const w of WIDTHS) {
    /* ---------------------------------------------------- back office */
    {
      const { ctx, page } = await context(w, theme, ownerInit(tok));
      await page.goto(`${BASE}/#/bookings`, { waitUntil: 'load' });
      await page.waitForSelector('[data-timeline] [data-booking]');
      await shot(page, 'timeline', w, theme);
      await page.goto(`${BASE}/#/bookings?tab=list`);
      await page.waitForSelector('[data-list-booking]');
      await shot(page, 'list', w, theme);
      await page.goto(`${BASE}/#/bookings?tab=waitlist`);
      await page.waitForSelector('[data-wait]');
      await shot(page, 'waitlist', w, theme);
      await openMore(page, w);
      await page.getByRole('button', { name: 'Add to waitlist' }).first().click();
      await page.getByRole('dialog', { name: 'Walk-in' }).waitFor();
      await shot(page, 'walkin-dialog', w, theme);
      await page.keyboard.press('Escape');
      await page.goto(`${BASE}/#/bookings?tab=settings`);
      await page.waitForSelector('[data-shift]');
      await shot(page, 'settings', w, theme, true);
      await page.locator('[data-shift="Dinner"] button').first().click();
      await page.getByRole('dialog', { name: 'Dinner' }).waitFor();
      await page.getByRole('button', { name: 'More options' }).last().click();
      await shot(page, 'shift-dialog', w, theme);
      await page.keyboard.press('Escape');
      if (made.tan) {
        await page.goto(`${BASE}/#/bookings?booking=${made.tan.id}`);
        await page.getByRole('dialog', { name: made.tan.name }).waitFor();
        await page.waitForTimeout(400);
        await shot(page, 'sheet', w, theme);
      }
      await page.goto(`${BASE}/#/bookings`);
      await page.waitForSelector('[data-timeline] [data-booking]');
      await openMore(page, w);
      await page.getByRole('button', { name: 'New booking' }).first().click();
      await page.getByRole('dialog', { name: 'New booking' }).waitFor();
      await page.waitForSelector('[data-time]');
      await shot(page, 'new-booking', w, theme);
      await page.keyboard.press('Escape');
      await page.goto(`${BASE}/#/home`);
      await page.waitForSelector('[data-today-shifts]');
      await page.locator('[data-today-shifts]').scrollIntoViewIfNeeded();
      await shot(page, 'home', w, theme);
      await ctx.close();
    }
    /* ------------------------------------------------------ host stand */
    {
      const { ctx, page } = await context(w, theme, [
        (d) => {
          window.localStorage.setItem('ro.device', d[0]);
          window.localStorage.setItem('ro.device.session', d[1]);
        },
        [world.host.token, world.host.session],
      ]);
      await page.goto(`${BASE}/#/`, { waitUntil: 'load' });
      await page.waitForSelector('[data-host-stand]');
      await page.waitForTimeout(800);
      await shot(page, 'host', w, theme);
      if (w !== 390) {
        const first = page.locator('[data-arriving] button').first();
        if ((await first.count()) > 0) {
          await first.click();
          await page.waitForSelector('[data-armed]');
          await shot(page, 'host-armed', w, theme);
          await page.getByRole('button', { name: 'Cancel' }).first().click();
        }
      } else {
        await page.getByRole('radio', { name: /^Waitlist/ }).click();
        await shot(page, 'host-waitlist', w, theme);
        await page.getByRole('radio', { name: 'Timeline' }).click();
        await shot(page, 'host-timeline', w, theme);
      }
      await ctx.close();
    }
    /* ---------------------------------------------------- public pages */
    {
      const { ctx, page } = await context(w, theme, null);
      await page.goto(`${BASE}/#/p/book/bangsar`, { waitUntil: 'load' });
      await page.waitForSelector('[data-day]');
      await page.locator(`[data-day="${world.tomorrow}"]`).click();
      await page.waitForSelector('[data-time]');
      await shot(page, 'pub-book', w, theme);
      await page.locator('[data-time]').nth(nth++).click();
      await page.getByRole('textbox', { name: 'Name' }).fill('Lina Hart');
      await page.getByRole('textbox', { name: 'Phone' }).fill('+60 12 3' + String(w) + (theme === 'light' ? '1' : '2'));
      await shot(page, 'pub-book-details', w, theme, true);
      await page.getByRole('button', { name: /^Book 2 on/ }).click();
      await page.waitForSelector('[data-booked]');
      await shot(page, 'pub-booked', w, theme);
      await page.goto(`${BASE}/#/p/booking/${pubBooking.token}`);
      await page.waitForSelector('[data-status]');
      await shot(page, 'pub-manage', w, theme);
      await page.goto(`${BASE}/#/p/wait/bangsar`);
      await page.locator('[data-wait-quotes]').or(page.getByText('The waitlist is closed now')).first().waitFor();
      await shot(page, 'pub-wait', w, theme);
      if (joined.status === 200) {
        await page.goto(`${BASE}/#/p/wait/status/${joined.body.token}`);
        await page.waitForSelector('[data-wait-status]');
        await shot(page, 'pub-wait-status', w, theme);
      }
      await ctx.close();
    }
  }
}

await browser.close();
console.log(shots + ' screenshots in ' + OUT);
console.log(problems.length === 0 ? 'no problems' : problems.join('\n'));
process.exitCode = problems.length === 0 ? 0 : 1;
