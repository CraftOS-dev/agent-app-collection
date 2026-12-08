// The screen on every surface (QUALIFY.md Q4): the track's Qualify station (figure, Not a fit ring), people rows
// (score chip, verdict, checks on hover), the Not a fit tab, the person sheet's Fit section (a dropped competitor),
// Review cards (score and checks, sorted by score), the Exclusions card, Results and Overview. At the widths and
// schemes asked, console clean, with shots.
//   ONE=<outreach id> PREFIX=<name> [WIDTHS=1440,390] [SCHEMES=light,dark] [PERSON=<name>] node qualify.mjs
import { join } from 'node:path';
import { BASE, OUT, chromium, open, settle, tallShot, shot, theme } from './lib.mjs';

const ONE = process.env.ONE ?? '';
const PREFIX = process.env.PREFIX ?? 'qf';
const PERSON = process.env.PERSON ?? 'Peter Steinberger';
const widths = (process.env.WIDTHS ?? '1440,390').split(',').map(Number);
const schemes = (process.env.SCHEMES ?? 'light,dark').split(',');
const browser = await chromium.launch({ headless: true });
let bad = 0;
const check = (ok, what) => {
  if (!ok) bad++;
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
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
    // The track: the Qualify station with its figure and the Not a fit ring.
    await go('outreach/' + ONE);
    const track = (await page.locator('[data-oo-track]').first().textContent()) ?? '';
    check(/Qualify/.test(track) && /kept, \d+ dropped/.test(track), `${tag}: the track has Qualify with "kept, dropped" (${track.slice(0, 80)})`);
    check(/Not a fit/.test(track), `${tag}: the Not a fit ring sits on the track`);
    await shot(page, `${PREFIX}_track_${w}_${scheme}`, false);
    await tallShot(page, `${PREFIX}_overview_${w}_${scheme}`);
    // People: score chips and verdicts; hover shows the checks.
    await go('outreach/' + ONE + '?tab=people');
    const chips = await page.locator('[data-oo-fit]:visible').count();
    check(chips > 0, `${tag}: people rows carry score chips (${chips})`);
    if (w >= 1000 && chips > 0) {
      await page.locator('[data-oo-fit="drop"]').first().hover();
      await page.waitForTimeout(300);
      const tip = (await page.locator('[role="tooltip"]').first().textContent().catch(() => '')) ?? '';
      check(/No conflict|Reachable|Would use it|Email published/.test(tip), `${tag}: hover shows the four checks (${tip.slice(0, 60)})`);
      await shot(page, `${PREFIX}_people_hover_${w}_${scheme}`, false);
      await page.mouse.move(2, 890);
    }
    await tallShot(page, `${PREFIX}_people_${w}_${scheme}`);
    await go('outreach/' + ONE + '?tab=people&col=not_a_fit');
    await tallShot(page, `${PREFIX}_notafit_${w}_${scheme}`);
    // The person sheet: the Fit section of the dropped competitor.
    await page.locator('[role="row"]:visible, li:visible').filter({ hasText: PERSON }).last().click();
    await page.waitForSelector('[data-oo-fit-section]', { timeout: 6000 }).catch(() => undefined);
    await page.waitForTimeout(700);
    const fit = (await page.locator('[data-oo-fit-section]').first().textContent().catch(() => '')) ?? '';
    check(/Not a fit/.test(fit) && /No conflict/.test(fit) && /Keep anyway/.test(fit), `${tag}: the sheet's Fit section shows the dropped competitor (${fit.slice(0, 90)})`);
    await shot(page, `${PREFIX}_sheet_${w}_${scheme}`, false);
    await page.keyboard.press('Escape');
    // The Exclusions card.
    await go('outreach/' + ONE + '?tab=groups');
    const ex = (await page.locator('[data-oo-exclusions]').textContent().catch(() => '')) ?? '';
    check(/Keep people scoring \d+\+/.test(ex) && /Competitors/.test(ex) && /Large companies/.test(ex), `${tag}: the Exclusions card (${ex.slice(0, 60)})`);
    const box = await page.locator('[data-oo-exclusions]').boundingBox();
    if (box !== null) await page.screenshot({ path: join(OUT, `${PREFIX}_exclusions_${w}_${scheme}.png`), clip: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: Math.min(w, box.width + 16), height: box.height + 16 } }).catch(() => undefined);
    await tallShot(page, `${PREFIX}_groups_${w}_${scheme}`);
    // Results and Review.
    await go('outreach/' + ONE + '?tab=results');
    check((await page.locator('[data-oo-results-screen]').count()) === 1, `${tag}: Results has the screen`);
    await tallShot(page, `${PREFIX}_results_${w}_${scheme}`);
    await go('review');
    // Answer cards come first when replies wait; step to the first person card.
    for (let i = 0; i < 10 && (await page.locator('[data-oo-review-fit]').count()) === 0; i++) {
      await page.keyboard.press('j');
      await page.waitForTimeout(350);
    }
    const rf = await page.locator('[data-oo-review-fit]').count();
    check(rf >= 1, `${tag}: the Review card shows the fit (${rf})`);
    await tallShot(page, `${PREFIX}_review_${w}_${scheme}`);
    await go('');
    await tallShot(page, `${PREFIX}_home_${w}_${scheme}`);
    if (errors.length > 0) {
      bad += errors.length;
      console.log(`${tag}: ${errors.join(' | ')}`);
    }
    await ctx.close();
  }
await browser.close();
console.log(bad === 0 ? `qualify ok (${PREFIX}): every surface shows the screen, no console errors` : `${bad} problems`);
process.exit(bad === 0 ? 0 : 1);
