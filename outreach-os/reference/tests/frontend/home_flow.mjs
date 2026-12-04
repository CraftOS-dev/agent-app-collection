// The lead flow (owner request): Home's figure column and the Lead flow panel (Source / Outreach), and the same
// diagram on an outreach's Results tab (Source / Group). Nodes are labelled "Name: count", a band's hover reads
// "12 people, Contacted to No reply", a node opens its people, the panel is hidden while there are no leads.
// At the widths and schemes asked, console clean, with shots.
//   PREFIX=<name> STATE=demo|empty|live [ONE=<outreach id>] [WIDTHS=1440,390] [SCHEMES=light,dark] node home_flow.mjs
import { BASE, chromium, open, settle, tallShot, theme } from './lib.mjs';

const PREFIX = process.env.PREFIX ?? 'lf';
const STATE = process.env.STATE ?? 'demo';
const ONE = process.env.ONE ?? '';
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
    const go = async (route) => {
      await page.goto(BASE + '#/' + route);
      await settle(page, 300);
      await theme(page, 'craftbot', scheme);
      await page.waitForTimeout(1800);
    };
    const tag = `${w} ${scheme}`;
    await go('');
    const flows = await page.locator('[data-oo-lead-flow]').count();
    if (STATE === 'empty') check(flows === 0, `${tag}: no Lead flow panel without leads`);
    else {
      check(flows === 1, `${tag}: Home has the Lead flow`);
      const nodes = await page.locator('[data-oo-flow-node]').count();
      const text = (await page.locator('[data-oo-lead-flow]').textContent()) ?? '';
      check(nodes >= 3 && /Leads:\s*\d/.test(text), `${tag}: nodes labelled Name: count (${nodes})`);
      if (w >= 1000) {
        const link = page.locator('[data-oo-flow-link]').last();
        const box = await link.boundingBox();
        if (box !== null) {
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.waitForTimeout(250);
        }
        const tip = (await page.locator('[data-oo-flow-canvas] [role="tooltip"]').textContent().catch(() => '')) ?? '';
        check(/\d+ (people|person), .+ to .+/.test(tip), `${tag}: a band's hover reads "N people, A to B" (${tip})`);
        await page.mouse.move(2, 890);
      }
      await tallShot(page, `${PREFIX}_home_${STATE}_${w}_${scheme}`);
      if (STATE === 'demo') {
        await page.getByRole('radio', { name: 'Outreach' }).or(page.getByRole('button', { name: 'Outreach', exact: true })).first().click();
        await page.waitForTimeout(900);
        const sources = await page.locator('[data-oo-flow-node^="src_"]').count();
        check(sources >= 2, `${tag}: Outreach shows the outreaches as sources (${sources})`);
        await tallShot(page, `${PREFIX}_home_outreach_${w}_${scheme}`);
      }
      if (ONE !== '') {
        await go('outreach/' + ONE + '?tab=results');
        check((await page.locator('[data-oo-lead-flow]').count()) === 1, `${tag}: Results has the Lead flow`);
        await tallShot(page, `${PREFIX}_results_${STATE}_${w}_${scheme}`);
      }
    }
    if (errors.length > 0) {
      bad += errors.length;
      console.log(`${tag}: ${errors.join(' | ')}`);
    }
    await ctx.close();
  }
// A click on a node opens its people.
if (STATE !== 'empty') {
  const { ctx, page } = await open(browser, { width: 1440, height: 900 });
  await page.goto(BASE + '#/');
  await settle(page, 1800);
  const key = STATE === 'demo' ? 'contacted' : 'qualified';
  await page.locator(`[data-oo-flow-node="${key}"]`).click();
  await page.waitForTimeout(700);
  const hash = await page.evaluate(() => location.hash);
  check(hash.startsWith('#/outreach') && hash.includes(key === 'contacted' ? 'col=sent' : 'col=research'), `a click on ${key} opens its people (${hash})`);
  await ctx.close();
}
await browser.close();
console.log(bad === 0 ? `lead flow ok (${PREFIX} ${STATE})` : `${bad} problems`);
process.exit(bad === 0 ? 0 : 1);
