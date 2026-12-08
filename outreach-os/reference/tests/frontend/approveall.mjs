// Approve all (n) from the Review header: the confirm, then the result line "Approved n." (and the people
// being rewritten, when any are skipped). Writes: scratch only. ONE=<outreach id> node approveall.mjs
import { BASE, chromium, open, settle } from './lib.mjs';
const ONE = process.env.ONE ?? '';
const browser = await chromium.launch({ headless: true });
const { page, errors } = await open(browser, { width: 1440, height: 900 });
await page.goto(BASE + '#/review?outreach=' + ONE);
await settle(page, 1200);
const btn = page.getByRole('button', { name: /^Approve all \(\d+\)$/ }).first();
const label = await btn.innerText();
await btn.click();
await page.getByRole('dialog').getByRole('button', { name: 'Approve all' }).click();
await page.waitForTimeout(1200);
const note = await page.locator('[role="status"]').innerText();
const ok = /^Approved \d+\./.test(note.trim()) && errors.length === 0;
console.log(ok ? `approve all ok: "${label}" then "${note.trim().split('\n')[0]}"` : `FAIL: "${note}" ${errors.join(' | ')}`);
await browser.close();
process.exit(ok ? 0 : 1);
