// The parked redraft card (after flows.mjs asked for changes), then the agent simulator lands the redraft
// and the card must come back unlocked. APP=<scratch app dir> node parked.mjs
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { BASE, PORT, chromium, open, settle, shot } from './lib.mjs';
const APP = process.env.APP;
const { simulate } = await import(pathToFileURL(join(APP, 'tools/dev/agent_sim.mjs')).href);
const browser = await chromium.launch({ headless: true });
const { page } = await open(browser, { width: 1440, height: 900 });
await page.goto(BASE + '#/review');
await settle(page, 1200);
for (let i = 0; i < 25 && !(await page.locator('[data-oo-card]').innerText()).includes('rewriting'); i++) {
  await page.keyboard.press('j');
  await page.waitForTimeout(120);
}
await shot(page, 'review_parked_1440_light', false);
const name = (await page.locator('[data-oo-card] .oo-wrap').first().innerText()).trim();
await simulate({ port: PORT, app: APP });
await page.waitForTimeout(1500);
const back = await page.evaluate((n) => {
  const t = document.querySelector('[data-oo-card]')?.textContent ?? '';
  return { here: t.includes(n), rewriting: t.includes('rewriting') };
}, name);
for (let i = 0; i < 25 && !(await page.locator('[data-oo-card]').innerText()).includes(name); i++) {
  await page.keyboard.press('k');
  await page.waitForTimeout(120);
}
const approve = await page.locator('[data-oo-card] footer button', { hasText: 'Approve' }).first().isDisabled({ timeout: 3000 }).catch(() => true);
const still = (await page.locator('[data-oo-card]').innerText()).includes('rewriting');
console.log(!still && !approve ? `redraft landed: ${name} is back, unlocked` : `FAIL: still parked=${still}, approve disabled=${approve} (${JSON.stringify(back)})`);
await shot(page, 'review_redraft_landed_1440_light', false);
await browser.close();
process.exit(!still && !approve ? 0 : 1);
