// Home (owner request): no lead names on the track, the figure column (Leads, Outreaches, Running, Stopped, Reply rate),
// and the funnel under the track (bands top to bottom, counts, conversions, drop-offs; hover shows the figures; a
// click opens the people of that step). At the widths and schemes asked, console clean, with shots.
//   PREFIX=<name> [STATE=demo|empty] [WIDTHS=1440,390] [SCHEMES=light,dark] node home_funnel.mjs
import { BASE, chromium, open, settle, tallShot, theme } from './lib.mjs';

const PREFIX = process.env.PREFIX ?? 'home';
const STATE = process.env.STATE ?? 'demo';
const widths = (process.env.WIDTHS ?? '1440,390').split(',').map(Number);
const schemes = (process.env.SCHEMES ?? 'light,dark').split(',');
const browser = await chromium.launch({ headless: true });
let bad = 0;
const check = (ok, what) => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
for (const w of widths)
  for (const scheme of schemes) {
    const { ctx, page, errors } = await open(browser, { width: w, height: 900, scheme, mobile: w < 500 });
    await page.goto(BASE + '#/');
    await settle(page, 300);
    await theme(page, 'craftbot', scheme);
    await page.waitForTimeout(1600);
    const tag = `${w} ${scheme}`;
    const figs = await page.locator('[data-oo-figures]').first().textContent().catch(() => '');
    if (STATE === 'demo') {
      check(/Leads/.test(figs ?? '') && /Outreaches/.test(figs ?? '') && /Running/.test(figs ?? '') && /Stopped/.test(figs ?? '') && /Reply rate/.test(figs ?? ''), `${tag}: the figure column reads Leads, Outreaches, Running, Stopped, Reply rate (${figs})`);
      check(!/Emails sent|Interested|Meetings/.test(figs ?? ''), `${tag}: no Emails sent, Interested or Meetings in the column`);
    } else check((await page.locator('[data-oo-first-run]').count()) === 1, `${tag}: the first run shows`);
    const bands = await page.locator('[data-oo-funnel-band]').count();
    check(bands === 8, `${tag}: the funnel has its 8 bands (${bands})`);
    const drops = (await page.locator('[data-oo-funnel]').first().textContent().catch(() => '')) ?? '';
    check(/not a fit/.test(drops) && /no reply/.test(drops), `${tag}: the funnel names the drop-offs`);
    if (w >= 1000) {
      await page.locator('[data-oo-funnel-band="contacted"]').hover();
      await page.waitForTimeout(300);
      const tip = (await page.locator('[role="tooltip"]').first().textContent().catch(() => '')) ?? '';
      check(/contacted/.test(tip) && /%/.test(tip), `${tag}: hovering a band shows its figures (${tip})`);
      await page.mouse.move(2, 890);
    }
    await tallShot(page, `${PREFIX}_${STATE}_${w}_${scheme}`);
    if (errors.length > 0) {
      bad += errors.length;
      console.log(`${tag}: ${errors.join(' | ')}`);
    }
    await ctx.close();
  }
// A click on a band opens the people of that step (data Home only; the sample explains instead).
if (STATE === 'demo') {
  const { ctx, page } = await open(browser, { width: 1440, height: 900 });
  await page.goto(BASE + '#/');
  await settle(page, 1500);
  await page.locator('[data-oo-funnel-band="replied"]').click();
  await page.waitForTimeout(700);
  const hash = await page.evaluate(() => location.hash);
  check(hash.startsWith('#/outreach') && hash.includes('col=replied'), `a click on Replied opens its people (${hash})`);
  await ctx.close();
}
await browser.close();
console.log(bad === 0 ? `home ok (${PREFIX} ${STATE})` : `${bad} problems`);
process.exit(bad === 0 ? 0 : 1);
