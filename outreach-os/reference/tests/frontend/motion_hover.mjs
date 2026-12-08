// 1. Reduced motion: the track hero is a still frame (its canvas does not change, data-oo-motion="still").
// 2. Motion on: the hero's canvas changes frame to frame, and the loop pauses while the tab is hidden.
// 3. Hover sweep, light and dark: every kind of hoverable element changes on hover to a fill that
//    differs from its container and from its children (the owner's hover rule), with crops saved.
// 4. The narrow chat panel (480 px): the track runs top to bottom, the bottom bar shows, no sideways scroll.
import { BASE, OUT, chromium, open, settle, theme } from './lib.mjs';
import { join } from 'node:path';

const ONE = process.env.ONE ?? '';
const browser = await chromium.launch({ headless: true });
let fails = 0;
const fail = (m) => {
  fails++;
  console.log('FAIL ' + m);
};
const frame = (page) => page.evaluate(() => document.querySelector('[data-oo-track] canvas')?.toDataURL() ?? '');

/* 1. reduced motion */
{
  const { page, ctx } = await open(browser, { width: 1440, height: 900, reduced: true });
  await page.goto(BASE + '#/');
  await settle(page, 1500);
  const motion = await page.getAttribute('[data-oo-track]', 'data-oo-motion').catch(() => null);
  const a = await frame(page);
  await page.waitForTimeout(700);
  const b = await frame(page);
  if (motion === null) fail('reduced motion: no track on Home');
  else if (motion !== 'still' || a !== b) fail(`reduced motion: the track moves (${motion})`);
  else console.log('reduced motion ok: the track is a still frame');
  await ctx.close();
}

/* 2. motion on: the hero moves, and stops while hidden */
{
  const { page, ctx } = await open(browser, { width: 1440, height: 900 });
  await page.goto(BASE + '#/');
  await settle(page, 1500);
  const a = await frame(page);
  await page.waitForTimeout(500);
  const b = await frame(page);
  if (a === '' || a === b) fail('motion: the track did not move');
  else console.log('motion ok: the track moves');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);
  const c = await frame(page);
  await page.waitForTimeout(500);
  const d = await frame(page);
  if (c !== d) fail('motion: the loop kept running while the tab was hidden');
  else console.log('hidden tab ok: the loop paused');
  await ctx.close();
}

/* 3. hover sweep */
const TARGETS = [
  ['', 'nav[aria-label="Main"] a[href="#/review"]', 'sidebar row'],
  ['', '[data-oo-track] button', 'track station'],
  ['', 'section[aria-label="Outreaches"] li button', 'outreach card'],
  ['', 'ul[aria-label="Latest activity"] button', 'activity row'],
  ['', 'main li button', 'waiting button'],
  ['', 'main header button', 'header button'],
  ['', '[data-oo-flow-node="contacted"]', 'flow node'],
  ['outreach' + (ONE ? '/' + ONE : ''), '[role="listitem"] button', 'step card button'],
  ['outreach' + (ONE ? '/' + ONE : ''), '[role="tab"][aria-selected="false"]', 'people tab'],
  ['outreach' + (ONE ? '/' + ONE + '?tab=people' : ''), '[role="row"][tabindex]', 'people row'],
  ['outreach' + (ONE ? '/' + ONE + '?tab=people' : ''), '[role="row"] input[type="checkbox"]', 'people select'],
  ['outreach/' + ONE + '?tab=groups', 'article[data-oo-group] button[aria-label^="More for"]', 'group menu'],
  ['outreach/' + ONE + '?tab=groups', 'article[data-oo-group="active"] div > span > button', 'find people'],
  ['outreach/' + ONE + '?tab=brief', '[data-oo-brief] button[aria-label^="Remove"]', 'brief chip remove'],
  ['outreach/' + ONE + '?tab=emails', '[data-oo-email-person] button[aria-expanded]', 'email row'],
  ['outreach/' + ONE + '?tab=plan', 'aside[aria-label="Versions"] button', 'plan version'],
  ['outreach/' + ONE + '?tab=plan', '[data-oo-suggestion="open"] button', 'suggestion apply'],
  ['outreach/' + ONE + '?tab=results', '[data-oo-results] [role="radio"][aria-checked="false"]', 'results range'],
  ['outreach/' + ONE + '?tab=results', '[data-oo-results] > div > span > button', 'csv button'],
  ['outreach/' + ONE + '?tab=settings', '[data-oo-outreach-settings] button', 'outreach setting'],
  ['outreach/' + ONE + '?tab=people', '[data-oo-fit]', 'fit cell'],
  ['outreach/' + ONE + '?tab=groups', '[data-oo-exclusions] [role="switch"]', 'exclusion toggle'],
  ['outreach/' + ONE + '?tab=groups', '[data-oo-competitor] button', 'competitor remove'],
  ['review', '[data-oo-review-fit] button', 'review fit action'],
  ['review', '[data-oo-card] footer button', 'review action'],
  ['review', '[data-oo-card] [role="button"]', 'editable email'],
  ['review', '[data-oo-card] ul[aria-label="Sources"] a', 'source card'],
  ['replies', 'nav[aria-label="Reply groups"] button', 'reply group'],
  ['replies?bucket=all', 'ul[aria-label="Replies"] button', 'reply row'],
  ['replies?bucket=all', '[role="radiogroup"] button[aria-checked="false"]', 'label chip'],
  ['settings', '[role="radio"]', 'segment'],
  ['settings', '[data-oo-window] button[aria-pressed]', 'send day'],
  ['settings', '[data-oo-handle]', 'window handle'],
];
const fillCheck = (sel) => {
  const el = document.querySelector(sel);
  if (el === null) return null;
  const bgOf = (e) => {
    for (let x = e; x !== null; x = x.parentElement) {
      const c = getComputedStyle(x).backgroundColor;
      if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c;
    }
    return 'rgb(255, 255, 255)';
  };
  const kids = [...el.querySelectorAll('*')].map((k) => getComputedStyle(k).backgroundColor).filter((c) => c !== 'rgba(0, 0, 0, 0)');
  return { own: getComputedStyle(el).backgroundColor, under: bgOf(el.parentElement), kids, outline: getComputedStyle(el).boxShadow + ' ' + getComputedStyle(el).borderColor + ' ' + getComputedStyle(el).textDecorationColor + ' ' + getComputedStyle(el).color + ' ' + getComputedStyle(el).filter };
};
for (const scheme of ['light', 'dark']) {
  const { page, ctx } = await open(browser, { width: 1440, height: 900, scheme });
  let route = null;
  for (const [r, sel, name] of TARGETS) {
    if (r !== route) {
      await page.goto(BASE + '#/' + r);
      await settle(page, 900);
      await theme(page, 'craftbot', scheme);
      await page.waitForTimeout(300);
      route = r;
    }
    await page.mouse.move(2, 890);
    await page.waitForTimeout(220);
    const rest = await page.evaluate(fillCheck, sel);
    if (rest === null) {
      console.log(`hover ${scheme} ${name}: not on the page (skipped)`);
      continue;
    }
    await page.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => undefined);
    await page.mouse.move(2, 890);
    await page.waitForTimeout(150);
    const box = await page.locator(sel).first().boundingBox();
    if (box === null) continue;
    await page.mouse.move(box.x + Math.min(box.width / 2, 40), box.y + box.height / 2);
    await page.waitForTimeout(260);
    const on = await page.evaluate(fillCheck, sel);
    await page.screenshot({ path: join(OUT, `hover_${scheme}_${name.replace(/ /g, '_')}.png`), clip: { x: Math.max(0, box.x - 12), y: Math.max(0, box.y - 10), width: Math.min(420, box.width + 24), height: box.height + 20 } });
    const changed = on.own !== rest.own || on.outline !== rest.outline;
    const sameAsContainer = on.own !== 'rgba(0, 0, 0, 0)' && on.own === on.under && on.own !== rest.own;
    const sameAsChild = on.own !== 'rgba(0, 0, 0, 0)' && on.kids.includes(on.own);
    if (!changed) fail(`hover ${scheme} ${name}: nothing changes on hover`);
    else if (sameAsContainer) fail(`hover ${scheme} ${name}: the hover fill equals its container`);
    else if (sameAsChild) fail(`hover ${scheme} ${name}: the hover fill equals a child`);
  }
  await ctx.close();
}
if (fails === 0) console.log('hover sweep ok');

/* 4. the chat panel width */
{
  const { page, ctx } = await open(browser, { width: 480, height: 900 });
  for (const r of ['', 'outreach' + (ONE ? '/' + ONE : ''), 'review', 'replies', 'new', 'settings']) {
    await page.goto(BASE + '#/' + r);
    await settle(page, 900);
    const s = await page.evaluate(() => {
      const main = document.querySelector('#oo-main');
      const track = document.querySelector('[data-oo-track]');
      const bar = document.querySelector('nav[aria-label="Quick"]');
      return { over: main !== null ? main.scrollWidth - main.clientWidth : 0, flowTall: track === null ? null : track.getBoundingClientRect().height > track.getBoundingClientRect().width * 0.6, bar: bar !== null && getComputedStyle(bar).display !== 'none' };
    });
    if (s.over > 1) fail(`480 ${r || 'home'}: scrolls sideways by ${s.over}px`);
    if (!s.bar) fail(`480 ${r || 'home'}: no bottom bar`);
    if (s.flowTall === false) fail(`480 ${r || 'home'}: the track did not turn vertical`);
    await page.screenshot({ path: join(OUT, `chat480_${r.replace(/\//g, '_') || 'home'}.png`), fullPage: false });
  }
  console.log('chat panel width checked (480)');
  await ctx.close();
}

await browser.close();
console.log(fails === 0 ? 'motion, hover and narrow checks ok' : `${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
