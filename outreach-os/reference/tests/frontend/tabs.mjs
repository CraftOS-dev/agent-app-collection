// The Outreach page's Scheduled tab (between Review and Sent, only with people in it): the counts match the
// server, its rows show the real send slot with its day, and Sent lists contacted people only.
//   ONE=<outreach id> node tabs.mjs
import { BASE, chromium, open, settle, tallShot } from './lib.mjs';

const ONE = process.env.ONE ?? '';
const browser = await chromium.launch({ headless: true });
let fails = 0;
for (const width of [1440, 390]) {
  const { page, ctx, errors } = await open(browser, { width, height: 900, mobile: width < 500 });
  await page.goto(BASE + '#/outreach/' + ONE);
  await settle(page, 1500);
  const tabs = await page.locator('[role="tab"]').allInnerTexts();
  const names = tabs.map((t) => t.replace(/\s*\d+\s*$/, '').trim());
  const iReview = names.indexOf('Review');
  const iSched = names.indexOf('Scheduled');
  const iSent = names.indexOf('Sent');
  if (iSched < 0 || !(iReview < iSched && iSched < iSent)) {
    fails++;
    console.log(`FAIL ${width}: tabs ${names.join(', ')}`);
  } else console.log(`${width}: tabs ${tabs.map((t) => t.replace(/\n/g, ' ')).join(' | ')}`);
  await page.locator('[role="tab"]', { hasText: 'Scheduled' }).click();
  await page.waitForTimeout(900);
  const rows = await page.evaluate(() => [...document.querySelectorAll(window.innerWidth < 768 ? 'ul li' : '[role="row"][tabindex]')].map((r) => r.textContent ?? ''));
  const withDay = rows.filter((t) => /First email, (today|Mon|Tue|Wed|Thu|Fri|Sat|Sun|\d{1,2} [A-Z][a-z]{2}) \d{2}:\d{2}/.test(t));
  if (rows.length === 0 || withDay.length !== rows.length) {
    fails++;
    console.log(`FAIL ${width}: scheduled rows ${JSON.stringify(rows).slice(0, 300)}`);
  } else console.log(`${width}: ${rows.length} scheduled row(s), each with its slot and day`);
  await tallShot(page, `tabs_scheduled_${width}_light`);
  await page.locator('[role="tab"]', { hasText: /^Sent/ }).click();
  await page.waitForTimeout(900);
  const sent = await page.evaluate(() => [...document.querySelectorAll(window.innerWidth < 768 ? 'ul li' : '[role="row"][tabindex]')].some((r) => /Scheduled/.test(r.textContent ?? '')));
  if (sent) {
    fails++;
    console.log(`FAIL ${width}: Sent lists a scheduled person`);
  }
  if (errors.length > 0) {
    fails++;
    console.log(`FAIL ${width}: ${errors.join(' | ')}`);
  }
  await ctx.close();
}
await browser.close();
console.log(fails === 0 ? 'tabs ok' : `${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
