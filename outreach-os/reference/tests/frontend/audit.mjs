// Theme audit (POPOVER=<station> opens a track popover first): every CraftBot theme pack in light and dark (the host ThemeBridge message), on every
// page. 1. the --oo-* token pairs the screens use (text 4.5:1 on every surface, the flow ramp on the
// page, hover apart from page, panel and raised, lines visible); 2. every visible text node against
// the surface really under it (4.5:1; 3:1 for 18px+ or bold 14px+); 3. pointer cursor on everything
// clickable; 4. no em or en dash in the copy.
//   ONE=<outreach id> node audit.mjs
import { BASE, PACKS, chromium, open, settle, theme } from './lib.mjs';
import { cursorCheck, dashCheck, textCheck, tokenCheck } from './checks.mjs';

const ONE = process.env.ONE ?? '';
const PAGES = (process.env.PAGES ?? ['', 'new', 'outreach', ONE !== '' ? 'outreach/' + ONE : '', 'review', 'replies', 'settings'].filter((p, i) => i === 0 || p !== '').join(',')).split(',');
const browser = await chromium.launch({ headless: true });
const { page } = await open(browser, { width: 1440, height: 900 });
let fails = 0;
let checks = 0;
// POPOVER=<station>: open that station's popover on every page with a track, so its text is checked too.
const POPOVER = process.env.POPOVER ?? '';
for (const p of PAGES) {
  await page.goto(BASE + '#/' + p);
  await settle(page, 1000);
  if (POPOVER !== '' && (await page.locator(`[data-oo-station="${POPOVER}"]`).count()) > 0) {
    await page.locator(`[data-oo-station="${POPOVER}"]`).first().click();
    await page.waitForTimeout(700);
  }
  const cur = await page.evaluate(cursorCheck);
  const dash = await page.evaluate(dashCheck);
  if (cur.length + dash.length > 0) {
    fails += cur.length + dash.length;
    console.log(`${p || 'home'}: ${[...cur, ...dash].join('; ')}`);
  }
  for (const pack of PACKS) {
    for (const mode of ['light', 'dark']) {
      await theme(page, pack, mode);
      await page.waitForTimeout(260);
      const t = p === PAGES[0] ? await page.evaluate(tokenCheck) : [];
      const x = await page.evaluate(textCheck);
      checks++;
      if (t.length + x.length > 0) {
        fails += t.length + x.length;
        console.log(`${p || 'home'} ${pack}/${mode}: ${[...t, ...x].join('; ')}`);
      }
    }
  }
}
await browser.close();
console.log(fails === 0 ? `audit ok: ${PACKS.length} packs x 2 modes x ${PAGES.length} pages (${checks} runs), every pairing passes` : `${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
