// The outreach page's tabs (OUTREACH_PAGE.md checks): every tab at the widths and schemes asked, console clean,
// keyboard on the tabs (arrow or Tab, Enter), and a tall screenshot of each.
//   ONE=<outreach id> PREFIX=<name> WIDTHS=1440,390 SCHEMES=light,dark [TABS=overview,...] node tabs_page.mjs
import { BASE, chromium, open, settle, tallShot, theme } from './lib.mjs';

const ONE = process.env.ONE ?? '';
const PREFIX = process.env.PREFIX ?? 'page';
const widths = (process.env.WIDTHS ?? '1440,390').split(',').map(Number);
const schemes = (process.env.SCHEMES ?? 'light,dark').split(',');
const TABS = (process.env.TABS ?? 'overview,people,groups,brief,emails,replies,plan,results,settings').split(',');
const browser = await chromium.launch({ headless: true });
let bad = 0;
for (const w of widths)
  for (const scheme of schemes) {
    const { ctx, page, errors } = await open(browser, { width: w, height: 900, scheme, mobile: w < 500 });
    for (const t of TABS) {
      errors.length = 0;
      await page.goto(BASE + '#/outreach/' + ONE + (t === 'overview' ? '' : '?tab=' + t));
      await settle(page, 300);
      await theme(page, 'craftbot', scheme);
      await page.waitForTimeout(1200);
      const on = await page.getAttribute('[data-oo-tab]', 'data-oo-tab').catch(() => null);
      if (on !== t) {
        bad++;
        console.log(`${t} ${w} ${scheme}: the tab did not open (${on})`);
      }
      await tallShot(page, `${PREFIX}_${t}_${w}_${scheme}`);
      if (errors.length > 0) {
        bad += errors.length;
        console.log(`${t} ${w} ${scheme}: ${errors.join(' | ')}`);
      }
    }
    await ctx.close();
  }
// Keyboard: focus the selected tab, Tab to the next, Enter opens it.
{
  const { ctx, page } = await open(browser, { width: 1440, height: 900 });
  await page.goto(BASE + '#/outreach/' + ONE);
  await settle(page, 1000);
  await page.locator('[role="tab"][aria-selected="true"]').first().focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const on = await page.getAttribute('[data-oo-tab]', 'data-oo-tab');
  if (on !== 'people') {
    bad++;
    console.log('keyboard: Tab then Enter opened ' + on);
  } else console.log('keyboard ok: Tab, Enter opens People');
  await ctx.close();
}
await browser.close();
console.log(bad === 0 ? `tabs ok (${PREFIX}): every tab opens, no console errors` : `${bad} problems`);
process.exit(bad === 0 ? 0 : 1);
