// Tooltips on the pictures: a person's dot on the track (name, company and stage; a click opens the
// person), leaving clears it; a mark on Today's time axis (who and what).
import { BASE, chromium, open, settle, shot } from './lib.mjs';
const browser = await chromium.launch({ headless: true });
const { page, errors } = await open(browser, { width: 1440, height: 900 });
await page.goto(BASE + '#/');
await settle(page, 1800);
let fails = 0;
const fail = (m) => {
  fails++;
  console.log('FAIL ' + m);
};
const tipText = () => page.evaluate(() => document.querySelector('[data-oo-track] [role="tooltip"]')?.textContent ?? '');
// Sweep the band above the stations until a dot answers (the dots drift, so a small grid).
const box = await page.locator('[data-oo-track]').first().boundingBox();
let tip = '';
let at = null;
for (let y = box.y + 40; y < box.y + box.height * 0.7 && tip === ''; y += 4)
  for (let x = box.x + 10; x < box.x + box.width - 10 && tip === ''; x += 5) {
    await page.mouse.move(x, y);
    tip = await page.evaluate(() => document.querySelector('[data-oo-track] [role="tooltip"]')?.textContent ?? '');
    if (tip !== '') at = { x, y };
  }
if (tip === '') fail('no dot tooltip found on the track');
else console.log('dot tooltip ok: ' + tip);
await shot(page, 'tip_track_dot', false);
if (at !== null) {
  const cursor = await page.evaluate(() => getComputedStyle(document.querySelector('[data-oo-track]')).cursor);
  if (cursor !== 'pointer') fail('the dot does not show the hand: ' + cursor);
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(700);
  const sheet = await page.locator('[role="dialog"]').count();
  if (sheet === 0) fail('clicking a dot did not open the person');
  else console.log('click on a dot opens the person ok');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}
await page.mouse.move(700, 890);
await page.waitForTimeout(200);
if ((await tipText()) !== '') fail('stale tooltip after leaving the track');
else console.log('leaving clears the tooltip ok');
// Today's axis: hover the first mark.
const axis = page.locator('section', { has: page.locator('h2', { hasText: /^Today$/ }) }).locator('svg[role="img"]').first();
await axis.scrollIntoViewIfNeeded().catch(() => undefined);
if ((await axis.count()) > 0) {
  const ab = await axis.boundingBox();
  let t = '';
  for (let x = ab.x + 4; x < ab.x + ab.width && t === ''; x += 3) {
    await page.mouse.move(x, ab.y + 40);
    t = await page.evaluate(() => [...document.querySelectorAll('section [role="tooltip"]')].map((e) => e.textContent).join(' '));
  }
  if (t === '') console.log('Today axis: no marks to hover (skipped)');
  else if (!/Sent to|Goes to|Reply from/.test(t)) fail('Today tooltip: ' + t);
  else console.log('Today tooltip ok: ' + t);
  await shot(page, 'tip_today', false);
}
if (errors.length > 0) fail(errors.join(' | '));
await browser.close();
console.log(fails === 0 ? 'tips ok' : `${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
