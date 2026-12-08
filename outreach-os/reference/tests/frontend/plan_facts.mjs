// Plan and analysis never looks like loading (owner request): before your AI agent's plan, the six sections show
// facts from your settings (solid cards tagged "From your settings", empty fields left out); with a plan, its
// sections; no skeleton anywhere on the tab, also while it loads; before 10 sends one line "N of 10 sent".
//   ONE=<outreach id> PREFIX=<name> STATE=noplan|plan [WIDTHS=1440,390] [SCHEMES=light,dark] node plan_facts.mjs
import { BASE, chromium, open, tallShot, theme } from './lib.mjs';

const ONE = process.env.ONE ?? '';
const PREFIX = process.env.PREFIX ?? 'pf';
const STATE = process.env.STATE ?? 'noplan';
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
    const tag = `${w} ${scheme}`;
    await page.goto(BASE + '#/outreach/' + ONE + '?tab=plan');
    // Sample the tab as it opens: no skeleton at any moment.
    let skel = 0;
    for (let i = 0; i < 12; i++) {
      skel += await page.locator('[data-oo-tab="plan"] .oo-skel').count();
      await page.waitForTimeout(100);
    }
    await theme(page, 'craftbot', scheme);
    await page.waitForTimeout(900);
    check(skel === 0, `${tag}: no skeleton while the tab opens (${skel})`);
    const facts = await page.locator('[data-oo-plan-facts]').count();
    const text = (await page.locator('[data-oo-tab="plan"]').textContent()) ?? '';
    if (STATE === 'noplan') {
      check(facts >= 5 && /From your settings/.test(text), `${tag}: the sections show facts from your settings (${facts})`);
      check(/Email from your Gmail/.test(text) && /Leads|lead/.test(text), `${tag}: Method and Audience carry real facts`);
      check(/\d+ of 10 sent/.test(text), `${tag}: before 10 sends, one line "N of 10 sent"`);
      check((await page.locator('[data-oo-plan-facts]').evaluateAll((els) => els.filter((e) => getComputedStyle(e).borderStyle === 'dashed').length)) === 0, `${tag}: the cards are solid, not dashed`);
    } else check(facts === 0 && (await page.locator('[data-oo-plan-section]').count()) >= 6, `${tag}: the plan's own sections show`);
    await tallShot(page, `${PREFIX}_${STATE}_${w}_${scheme}`);
    if (errors.length > 0) {
      bad += errors.length;
      console.log(`${tag}: ${errors.join(' | ')}`);
    }
    await ctx.close();
  }
await browser.close();
console.log(bad === 0 ? `plan facts ok (${PREFIX} ${STATE})` : `${bad} problems`);
process.exit(bad === 0 ? 0 : 1);
