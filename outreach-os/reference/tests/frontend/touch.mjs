// Phone touch audit (390 px, touch, coarse pointer): every control is at least 24 px both ways (40 px
// for most, the .oo-tap rules), nothing is hidden behind a hover, fields are not under 16 px on iOS
// (checked in the built CSS), and no page scrolls sideways.
import { BASE, chromium, open, settle } from './lib.mjs';

const ONE = process.env.ONE ?? '';
const browser = await chromium.launch({ headless: true });
const { page } = await open(browser, { width: 390, height: 844, mobile: true });
let fails = 0;
const TABS = ['people', 'groups', 'brief', 'emails', 'replies', 'plan', 'results', 'settings'];
for (const r of ['', 'new', 'outreach', ONE !== '' ? 'outreach/' + ONE : 'outreach', ...(ONE !== '' ? TABS.map((t) => 'outreach/' + ONE + '?tab=' + t) : []), 'review', 'replies', 'settings']) {
  await page.goto(BASE + '#/' + r);
  await settle(page, 1000);
  const bad = await page.evaluate(() => {
    const out = [];
    const sel = 'button:not(:disabled), a[href], [role=button], [role=tab], [role=radio], [role=switch], [role=checkbox], input, textarea, select';
    for (const el of document.querySelectorAll(sel)) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden') continue;
      if (Number(st.opacity) === 0) out.push(`hover-only: ${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}`);
      // .hit gives a small mark a 40 x 40 touch area through ::after.
      const after = getComputedStyle(el, '::after');
      const hit = el.classList.contains('hit') && after.content !== 'none';
      if (!hit && (b.width < 24 || b.height < 24)) out.push(`${Math.round(b.width)}x${Math.round(b.height)} ${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`);
    }
    const main = document.querySelector('#oo-main');
    if (main !== null && main.scrollWidth - main.clientWidth > 1) out.push(`scrolls sideways ${main.scrollWidth - main.clientWidth}px`);
    return out.slice(0, 8);
  });
  if (bad.length > 0) {
    fails += bad.length;
    console.log(`${r || 'home'}: ${bad.join('; ')}`);
  }
}
await browser.close();
console.log(fails === 0 ? 'touch audit ok: every control 24 px or more, none hover-only, no sideways scroll' : `${fails} touch problems`);
process.exit(fails === 0 ? 0 : 1);
