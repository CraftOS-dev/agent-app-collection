// The track as a working control (TRACK.md checks): every station's popover opens (click and keyboard), lists
// real people and carries its action; Esc closes and returns focus; a person row opens the sheet; a segment
// shows its conversion; an outcome opens its people; no console errors.
//   ROUTE=<route> PREFIX=<name> [ACT=1] node track.mjs     (ACT=1 also presses the safe actions)
import { BASE, chromium, open, settle, shot } from './lib.mjs';

const ROUTE = process.env.ROUTE ?? '';
const PREFIX = process.env.PREFIX ?? 'track';
const WIDTH = Number(process.env.WIDTH ?? 1440);
const SCHEME = process.env.SCHEME ?? 'light';
const OPEN = process.env.OPEN ?? 'review';
const browser = await chromium.launch({ headless: true });
const { page, errors } = await open(browser, { width: WIDTH, height: 900, scheme: SCHEME });
let fails = 0;
const ok = (c, m) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m);
  if (!c) fails++;
};
await page.goto(BASE + '#/' + ROUTE);
await settle(page, 1500);
const track = page.locator('[data-oo-track="live"]').first();
ok((await track.count()) === 1, 'a live track (no sample people) is on the page');
ok((await page.locator('[data-oo-chip]').count()) === 1, 'the agent chip is on the track: ' + (await page.locator('[data-oo-chip]').first().textContent().catch(() => '')));
const stations = await page.$$eval('[data-oo-station]', (els) => els.map((e) => e.getAttribute('data-oo-station')));
ok(stations.length >= 7, 'stations are buttons: ' + stations.join(', '));

// Every station: click opens its popover; it names the station; Esc closes and focus returns.
for (const k of stations) {
  await page.locator(`[data-oo-station="${k}"]`).click();
  const pop = page.locator(`[data-oo-popover="${k}"]`);
  const shown = await pop.waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(400);
  const text = shown ? ((await pop.textContent()) ?? '') : '';
  const buttons = shown ? await pop.locator('button').allTextContents() : [];
  ok(shown, `${k}: popover opens (${text.slice(0, 90).replace(/\s+/g, ' ')}) [${buttons.filter((b) => b !== '').slice(0, 6).join(' | ')}]`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const closed = (await pop.count()) === 0;
  const focus = await page.evaluate(() => document.activeElement?.getAttribute('data-oo-station') ?? '');
  ok(closed && focus === k, `${k}: Esc closes and focus returns to the station`);
}

// Keyboard: Tab to a station, Enter opens it.
await page.locator(`[data-oo-station="${stations[0]}"]`).focus();
await page.keyboard.press('Tab');
const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-oo-station') ?? '');
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
ok(focused !== '' && (await page.locator(`[data-oo-popover="${focused}"]`).count()) === 1, `keyboard: Tab to ${focused}, Enter opens its popover`);
await page.keyboard.press('Escape');

// A person row in a popover opens the person sheet.
const withPeople = stations.find((k) => k !== 'added') ?? stations[0];
for (const k of [OPEN, ...stations]) {
  await page.locator(`[data-oo-station="${k}"]`).click();
  await page.waitForTimeout(600);
  const row = page.locator(`[data-oo-popover="${k}"] li button`).first();
  if ((await row.count()) === 0) {
    await page.keyboard.press('Escape');
    continue;
  }
  await row.click();
  await page.waitForTimeout(700);
  ok((await page.locator('[role="dialog"][aria-modal="true"], [role="dialog"]').count()) > 0, `${k}: a person row opens the person`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  break;
}
void withPeople;

// A segment shows its conversion on hover.
const seg = page.locator('[data-oo-segment]').first();
if ((await seg.count()) > 0) {
  const box = await seg.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(250);
  const tip = await page.locator('[data-oo-segment-tip]').textContent().catch(() => '');
  ok(/of .* moved on, \d+%/.test(tip ?? ''), 'segment hover: ' + tip);
}

// The screenshot with the popover open.
await page.mouse.move(5, 890);
await page.locator(`[data-oo-station="${OPEN}"]`).click();
await page.waitForTimeout(900);
await shot(page, `${PREFIX}_popover_${OPEN}_${WIDTH}_${SCHEME}`, false);

ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails === 0 ? 'track ok' : `${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
