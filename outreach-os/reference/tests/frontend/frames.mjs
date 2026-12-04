// The track hero moves: two frames of Home's hero 1 s apart (and the same with reduced motion: a still frame).
//   node frames.mjs [prefix] [route]   writes <prefix>_frame_a.png, <prefix>_frame_b.png (the hero only)
import { BASE, chromium, open, settle } from './lib.mjs';
import { join } from 'node:path';
import { OUT } from './lib.mjs';

const [prefix = 'home', route = ''] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true });
let fail = 0;
for (const reduced of [false, true]) {
  const { page, errors, ctx } = await open(browser, { width: 1440, height: 900, reduced });
  await page.goto(BASE + '#/' + route);
  await settle(page, 1200);
  const hero = page.locator('[data-oo-track]').first();
  await hero.waitFor({ timeout: 8000 });
  const grab = () => page.evaluate(() => document.querySelector('[data-oo-track] canvas')?.toDataURL() ?? '');
  const a = await grab();
  if (!reduced) await hero.screenshot({ path: join(OUT, `${prefix}_frame_a.png`) });
  await page.waitForTimeout(1000);
  const b = await grab();
  if (!reduced) await hero.screenshot({ path: join(OUT, `${prefix}_frame_b.png`) });
  const moved = a !== '' && a !== b;
  const motion = await hero.getAttribute('data-oo-motion');
  const ok = reduced ? !moved && motion === 'still' : moved && motion === 'on';
  if (!ok) fail++;
  console.log(`${reduced ? 'reduced motion' : 'motion'}: canvas ${moved ? 'changed' : 'unchanged'} in 1 s, data-oo-motion=${motion} ${ok ? 'OK' : 'FAIL'}`);
  if (errors.length > 0) {
    fail++;
    console.log(errors.join('\n'));
  }
  await ctx.close();
}
await browser.close();
console.log(fail === 0 ? 'frames: all OK' : `frames: ${fail} failures`);
process.exit(fail === 0 ? 0 : 1);
