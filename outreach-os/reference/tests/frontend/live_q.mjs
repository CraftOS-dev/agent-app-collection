// The owner's live state for the screen (QUALIFY.md Q5, seed_review10.mjs): 10 people drafted before the screen,
// in Review, never checked. Every surface shows "Not checked" and offers Check fit; Check fit screens them and the
// competitor is dropped out of Review. Shots of every surface at the widths and schemes asked, console clean.
// Writes (Check fit) at the end.   ONE=<outreach id> [WIDTHS=1440,390] [SCHEMES=light,dark] node live_q.mjs
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { BASE, PORT, chromium, open, settle, tallShot, shot, theme } from './lib.mjs';

const APP = process.env.APP ?? '../app';
const { simulate } = await import(pathToFileURL(join(APP, 'tools/dev/agent_sim.mjs')).href);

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
      await page.waitForTimeout(1100);
    };
    const tag = `${w} ${scheme}`;
    await go('outreach/' + ONE);
    const track = (await page.locator('[data-oo-track]').first().textContent()) ?? '';
    check(/Qualify/.test(track) && /10 not checked/.test(track), `${tag}: the track's Qualify shows 10 not checked`);
    await shot(page, `lq_track_${w}_${scheme}`, false);
    await tallShot(page, `lq_overview_${w}_${scheme}`);
    await go('outreach/' + ONE + '?tab=people');
    const not = await page.getByText('Not checked', { exact: true }).count();
    check(not >= 10 || w < 500, `${tag}: People rows say Not checked (${not})`);
    check((await page.getByRole('button', { name: /^Check fit 10/ }).count()) === 1, `${tag}: People offers Check fit 10`);
    await tallShot(page, `lq_people_${w}_${scheme}`);
    await go('review');
    check((await page.locator('[data-oo-review-fit]').getByText('Not checked').count()) === 1, `${tag}: the Review card says Not checked`);
    check((await page.locator('[data-oo-review-fit]').getByRole('button', { name: 'Check fit' }).count()) === 1, `${tag}: the Review card offers Check fit`);
    await tallShot(page, `lq_review_${w}_${scheme}`);
    if (errors.length > 0) {
      bad += errors.length;
      console.log(`${tag}: ${errors.join(' | ')}`);
    }
    await ctx.close();
  }
// Check fit from the People tab: the scores arrive, the competitor is dropped and leaves Review.
{
  const { ctx, page, errors } = await open(browser, { width: 1440, height: 900 });
  await page.goto(BASE + '#/outreach/' + ONE + '?tab=people');
  await settle(page, 1200);
  await page.getByRole('button', { name: /^Check fit 10/ }).click();
  await page.waitForTimeout(800);
  // Your AI agent screens them (the simulator): the competitor fails No conflict and Reachable.
  const peter = (p) => (p.name === 'Peter Steinberger' ? { verdict: 'drop', score: 22, failed: ['no_conflict', 'reachable'] } : { verdict: 'keep', score: 60 + ((p.name.length * 7) % 35), failed: [] });
  for (let i = 0; i < 3; i++) await simulate({ port: PORT, app: APP }, { only: (r) => r.trigger === 'qualify_people', qualify: peter });
  await page.waitForTimeout(2000);
  const chips = await page.locator('[data-oo-fit]').count();
  check(chips >= 1, `Check fit: the rows carry scores (${chips})`);
  await tallShot(page, 'lq_people_checked_1440_light');
  await page.goto(BASE + '#/outreach/' + ONE + '?tab=people&col=not_a_fit');
  await settle(page, 1200);
  check((await page.locator('[role="row"]').filter({ hasText: 'Peter Steinberger' }).count()) === 1, 'Check fit: Peter Steinberger is in Not a fit');
  await tallShot(page, 'lq_notafit_1440_light');
  await page.goto(BASE + '#/review');
  await settle(page, 1200);
  const body = (await page.locator('main').textContent()) ?? '';
  check(!body.includes('Peter Steinberger'), 'Check fit: the competitor left Review');
  await tallShot(page, 'lq_review_checked_1440_light');
  if (errors.length > 0) {
    bad += errors.length;
    console.log('check fit: ' + errors.join(' | '));
  }
  await ctx.close();
}
await browser.close();
console.log(bad === 0 ? 'live screen ok' : `${bad} problems`);
process.exit(bad === 0 ? 0 : 1);
