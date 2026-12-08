// Export the pipeline (owner request): Home's Export menu (every outreach), the outreach page's More menu, the
// People tab's Export (its stage tab) and the all-people list's. The menu shows Excel (.xlsx) and CSV; the file
// downloads (saved here and checked: not empty, "PK" first for xlsx, the UTF-8 BOM first for csv); a toast names
// the count and the file. Shots of the open menu at the widths and schemes asked; console clean.
//   ONE=<outreach id> [WIDTHS=1440,390] [SCHEMES=light,dark] node export.mjs
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT, chromium, open, settle, shot, theme } from './lib.mjs';

const ONE = process.env.ONE ?? '';
const widths = (process.env.WIDTHS ?? '1440,390').split(',').map(Number);
const schemes = (process.env.SCHEMES ?? 'light,dark').split(',');
const browser = await chromium.launch({ headless: true });
let bad = 0;
const check = (ok, what) => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

/** Press an item, catch the download, save it and check its first bytes. */
async function take(page, click, format, what) {
  const dl = page.waitForEvent('download', { timeout: 30000 }).catch(() => null);
  await click();
  const d = await dl;
  if (d === null) return check(false, `${what}: a ${format} file downloads`);
  const path = join(OUT, `export_${what.replace(/\W+/g, '_')}.${format}`);
  await d.saveAs(path);
  const bytes = readFileSync(path);
  const size = statSync(path).size;
  const head = format === 'xlsx' ? bytes.subarray(0, 2).toString('latin1') === 'PK' : bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  check(size > 0 && head, `${what}: ${d.suggestedFilename()} (${size} bytes, ${format === 'xlsx' ? 'PK' : 'BOM'} first)`);
  await page.waitForTimeout(400);
  const t = (await page.locator('[role="status"], [data-sonner-toast], [data-oo-toast]').allTextContents().catch(() => [])).join(' ');
  check(/Exported \d+ leads?/.test(t), `${what}: the toast names the count and the file (${t.slice(0, 90)})`);
}

for (const w of widths)
  for (const scheme of schemes) {
    const { ctx, page, errors } = await open(browser, { width: w, height: 900, scheme, mobile: w < 500 });
    const tag = `${w} ${scheme}`;
    await page.goto(BASE + '#/');
    await settle(page, 300);
    await theme(page, 'craftbot', scheme);
    await page.waitForTimeout(1200);
    const btn = page.getByRole('button', { name: 'Export' }).locator('visible=true').first();
    check((await btn.count()) === 1, `${tag}: Home has Export`);
    await btn.click();
    await page.waitForTimeout(300);
    const items = await page.getByRole('menuitem').allTextContents();
    check(items.some((x) => /Excel \(\.xlsx\)/.test(x)) && items.some((x) => /^CSV$/.test(x.trim())), `${tag}: the menu offers Excel (.xlsx) and CSV`);
    await shot(page, `export_home_menu_${w}_${scheme}`, false);
    if (w >= 1000 && scheme === 'light') {
      await take(page, () => page.getByRole('menuitem', { name: 'Excel (.xlsx)' }).click(), 'xlsx', 'home xlsx');
      await page.getByRole('button', { name: 'Export' }).locator('visible=true').first().click();
      await page.waitForTimeout(250);
      await take(page, () => page.getByRole('menuitem', { name: 'CSV' }).click(), 'csv', 'home csv');
      // The outreach page's More menu.
      await page.goto(BASE + '#/outreach/' + ONE);
      await settle(page, 1200);
      await page.getByRole('button', { name: 'More' }).first().click();
      await page.waitForTimeout(250);
      await take(page, () => page.getByRole('menuitem', { name: 'Export as CSV' }).click(), 'csv', 'outreach csv');
      // The People tab, on its Sent tab.
      await page.goto(BASE + '#/outreach/' + ONE + '?tab=people&col=sent');
      await settle(page, 1200);
      await page.locator('section[aria-label="People"]').getByRole('button', { name: 'Export' }).click();
      await page.waitForTimeout(250);
      await take(page, () => page.getByRole('menuitem', { name: 'Excel (.xlsx)' }).click(), 'xlsx', 'people sent xlsx');
      // The Results tab's People CSV keeps working (from the export folder).
      await page.goto(BASE + '#/outreach/' + ONE + '?tab=results');
      await settle(page, 1500);
      {
        const dl = page.waitForEvent('download', { timeout: 30000 }).catch(() => null);
        await page.getByRole('button', { name: 'People CSV' }).click();
        const d = await dl;
        const path = join(OUT, 'export_results_people.csv');
        if (d !== null) await d.saveAs(path);
        check(d !== null && statSync(path).size > 0 && d.suggestedFilename().endsWith('.csv'), `results People CSV: ${d?.suggestedFilename() ?? 'no download'}`);
      }
      // The all-people list (the All leads tab of the Outreach page).
      await page.goto(BASE + '#/outreach?view=leads');
      await settle(page, 1200);
      await page.locator('section[aria-label="People"]').getByRole('button', { name: 'Export' }).click();
      await page.waitForTimeout(250);
      await take(page, () => page.getByRole('menuitem', { name: 'CSV' }).click(), 'csv', 'all people csv');
    }
    if (errors.length > 0) {
      bad += errors.length;
      console.log(`${tag}: ${errors.join(' | ')}`);
    }
    await ctx.close();
  }
await browser.close();
console.log(bad === 0 ? 'export ok' : `${bad} problems`);
process.exit(bad === 0 ? 0 : 1);
