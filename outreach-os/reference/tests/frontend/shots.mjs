// Screenshots of every page at 1440, 1024, 480 (the chat panel) and 390 wide, light and dark.
// Console errors and 5xx answers are collected per page. SET (a name for this data set: empty, demo)
// prefixes the files. PAGES narrows the run (comma list of keys below). WIDTHS and SCHEMES too.
//   SET=demo node shots.mjs
import { BASE, chromium, open, settle, shot, tallShot, theme } from './lib.mjs';

const SET = process.env.SET ?? 'demo';
const ONE = process.env.ONE ?? '';
const pages = [
  ['home', ''],
  ['new', 'new'],
  ['outreach_all', 'outreach'],
  ['outreach_one', 'outreach/' + ONE],
  ['person', 'outreach/' + ONE + '?person=FIRST'],
  ['review', 'review'],
  ['replies', 'replies'],
  ['settings', 'settings'],
].filter(([k]) => !k.startsWith('outreach_one') || ONE !== '').filter(([k]) => k !== 'person' || ONE !== '');
const only = (process.env.PAGES ?? '').split(',').filter((x) => x !== '');
const widths = (process.env.WIDTHS ?? '1440,1024,480,390').split(',').map(Number);
const schemes = (process.env.SCHEMES ?? 'light,dark').split(',');

const browser = await chromium.launch({ headless: true });
let bad = 0;
for (const w of widths)
  for (const scheme of schemes) {
    const { ctx, page, errors } = await open(browser, { width: w, height: 900, scheme, mobile: w < 500 });
    for (const [key, route0] of pages) {
      if (only.length > 0 && !only.includes(key)) continue;
      let route = route0;
      if (route.includes('FIRST')) {
        await page.goto(BASE + '#/outreach/' + ONE);
        await settle(page, 600);
        const first = await page.evaluate(async () => {
          const r = await fetch('/api/ops/people/list?limit=1&outreach=' + location.hash.split('/')[2]);
          const j = await r.json();
          return j.people?.[0]?.id ?? '';
        });
        route = route.replace('FIRST', first);
      }
      errors.length = 0;
      await page.goto(BASE + '#/' + route);
      await settle(page, 300);
      await theme(page, 'craftbot', scheme);
      await page.waitForTimeout(1300);
      if (key === 'person') await shot(page, `${SET}_${key}_${w}_${scheme}`, false);
      else await tallShot(page, `${SET}_${key}_${w}_${scheme}`);
      if (errors.length > 0) {
        bad += errors.length;
        console.log(`${key} ${w} ${scheme}: ${errors.join(' | ')}`);
      }
    }
    await ctx.close();
  }
await browser.close();
console.log(bad === 0 ? `shots ok (${SET}): no console errors` : `${bad} console errors`);
