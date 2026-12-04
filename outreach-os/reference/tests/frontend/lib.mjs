// Shared helpers for the Outreach OS frontend checks (playwright-core, headless Chromium).
// PORT (default 3202, the frontend builder's scratch port), OUT (screenshots dir, default ./shots).
// playwright-core comes from CraftBot's browser frontend (no install here).
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('C:/Users/zfoong/Desktop/agent/code/git/CraftBot/app/ui_layer/browser/frontend/package.json');
export const { chromium } = require('playwright-core');

export const PORT = Number(process.env.PORT ?? 3202);
if (PORT >= 3100 && PORT <= 3179) throw new Error('refusing a live port');
export const BASE = `http://127.0.0.1:${PORT}/`;
export const OUT = process.env.OUT ?? fileURLToPath(new URL('./shots/', import.meta.url));
mkdirSync(OUT, { recursive: true });

/** A page with console errors and 5xx responses collected. */
export async function open(browser, { width = 1440, height = 900, scheme = 'light', mobile = false, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${decodeURIComponent(r.url()).slice(0, 220)}`);
  });
  return { ctx, page, errors };
}

/** Apply a host theme the way CraftBot does (ThemeBridge postMessage). */
export async function theme(page, themeId, mode) {
  await page.evaluate(([id, m]) => window.postMessage({ type: 'livingui-theme', themeId: id, mode: m }, '*'), [themeId, mode]);
  await page.waitForTimeout(200);
}

export async function settle(page, ms = 900) {
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => undefined);
  await page.waitForTimeout(ms);
}

export async function shot(page, name, full = true) {
  await page.screenshot({ path: join(OUT, name + '.png'), fullPage: full });
}

/** Grow the viewport to the page's full height (width unchanged, so no media query flips), then shoot. */
export async function tallShot(page, name) {
  const vp = page.viewportSize();
  const h = await page.evaluate(() => {
    const main = document.querySelector('#oo-main');
    return main === null ? document.body.scrollHeight : main.scrollHeight + main.getBoundingClientRect().top;
  });
  if (h > vp.height + 4) {
    await page.setViewportSize({ width: vp.width, height: Math.min(6000, Math.ceil(h)) });
    await page.waitForTimeout(450);
  }
  await page.screenshot({ path: join(OUT, name + '.png') });
  if (h > vp.height + 4) await page.setViewportSize(vp);
}

export const PACKS = ['craftbot', 'normal', 'ocean', 'forest', 'pastel', 'glass', 'classic', 'velvet', 'ink', 'acid', 'blueprint', 'modern', 'brutalist', 'drafting', 'clay', 'atelier'];
