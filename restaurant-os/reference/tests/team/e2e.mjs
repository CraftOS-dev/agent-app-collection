/**
 * Team e2e (Playwright) on a fresh seeded database:
 *   node e2e.mjs <app dir> <port>
 * The week grid: drag a shift to another person and day (the ghost follows
 * the pointer within 2 px), Alt-drag to copy, drag an edge to resize, tap an
 * empty cell to add, publish; the time clock: tile, PIN, Clock in, Start
 * break, End break, Clock out; /me at 390 px: give away, request time off.
 */
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { D, seed } from './seed.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3251);
const BASE = `http://127.0.0.1:${port}`;
let pass = 0;
let fail = 0;
const errors = [];
function t(name, ok, data) {
  if (ok) pass++;
  else {
    fail++;
    console.log('FAIL', name, data === undefined ? '' : JSON.stringify(data).slice(0, 600));
  }
}

const w = await seed(appDir, port);
const { api, my, next, S, ids } = w;
const owner = await api.login('owner@restaurant.test');
const browser = await chromium.launch();

async function ctxFor(init, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  await ctx.addInitScript(init[0], init[1]);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && !/the server responded with a status of 4\d\d/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  return { ctx, page };
}

/* ---------------------------------------------------------- the grid */
{
  const { ctx, page } = await ctxFor([(tk) => window.localStorage.setItem('ro.session', tk), owner.token], { width: 1440, height: 900 });
  await page.goto(`${BASE}/#/team?week=${next}`, { waitUntil: 'load' });
  await page.locator('[data-grid]').waitFor();
  await page.locator(`[data-shift="${ids.nBen0}"]`).waitFor();

  // Move Ben's Monday shift to Eve on Tuesday.
  const card = page.locator(`[data-shift="${ids.nBen0}"]`);
  const cb = await card.boundingBox();
  const target = page.locator(`[data-cell="${S.Eve}|${D(next, 1)}"]`);
  const tb = await target.boundingBox();
  const sx = cb.x + cb.width / 2;
  const sy = cb.y + 12;
  const dx = sx - cb.x;
  const dy = sy - cb.y;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  const ex = tb.x + tb.width / 2;
  const ey = tb.y + tb.height / 2;
  let worst = 0;
  const steps = 24;
  for (let i = 1; i <= steps; i++) {
    const x = sx + ((ex - sx) * i) / steps;
    const y = sy + ((ey - sy) * i) / steps;
    await page.mouse.move(x, y);
    if (i >= 3) {
      const m = await page.evaluate(() => {
        const g = document.querySelector('[data-ghost]');
        if (g === null) return null;
        const mm = new DOMMatrix(getComputedStyle(g).transform);
        return { tx: mm.e, ty: mm.f };
      });
      if (m === null) worst = 999;
      else worst = Math.max(worst, Math.abs(x - dx - m.tx), Math.abs(y - dy - m.ty));
    }
  }
  t('the lifted shift follows the pointer within 2 px', worst < 2, worst);
  t('the target cell makes room', (await page.locator(`[data-cell="${S.Eve}|${D(next, 1)}"] [data-slot]`).count()) === 1);
  t('the original stays as a faded placeholder while lifted', (await card.evaluate((el) => getComputedStyle(el).opacity)) < 0.5);
  await page.mouse.up();
  await page.waitForTimeout(700);
  let moved = await api.op('roster.get', { shift: ids.nBen0 }, { as: 'owner' });
  t('drop moves the shift (API: Eve, Tuesday)', moved.staff === S.Eve && moved.day === D(next, 1), moved);
  t('a published shift moved shows as changed', moved.changed === true);
  await page.locator(`[data-cell="${S.Eve}|${D(next, 1)}"] [data-shift="${ids.nBen0}"]`).waitFor();

  // Alt-drag copies Eve's Wednesday to Farid on Wednesday.
  await page.waitForTimeout(1800);
  const before = (await api.op('schedule.week', { outlet: my, week: next }, { as: 'owner' })).shifts.length;
  const posts = [];
  page.on('request', (rq) => rq.method() === 'POST' && rq.url().includes('/api/ops/roster') && posts.push(rq.url().split('/api/ops/')[1] + ' ' + rq.postData()));
  const eve = page.locator(`[data-shift="${ids.nEve2}"]`);
  const eb = await eve.boundingBox();
  const fcell = await page.locator(`[data-cell="${S.Farid}|${D(next, 2)}"]`).boundingBox();
  await page.mouse.move(eb.x + eb.width / 2, eb.y + 12);
  await page.mouse.down();
  await page.keyboard.down('Alt');
  for (let i = 1; i <= 12; i++) await page.mouse.move(eb.x + eb.width / 2 + ((fcell.x + fcell.width / 2 - eb.x - eb.width / 2) * i) / 12, eb.y + 12 + ((fcell.y + fcell.height / 2 - eb.y - 12) * i) / 12);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await page.waitForTimeout(800);
  const after = await api.op('schedule.week', { outlet: my, week: next }, { as: 'owner' });
  t('Alt-drag copies (one more shift, the original stays)', after.shifts.length === before + 1 && after.shifts.some((s) => s.staff === S.Farid && s.day === D(next, 2) && s.start === '17:00') && after.shifts.some((s) => s.id === ids.nEve2 && s.staff === S.Eve), { n: after.shifts.length, before, posts, farid: S.Farid, eve: after.shifts.find((s) => s.id === ids.nEve2), copy: after.shifts.filter((s) => s.day === D(next, 2) && s.start === "17:00").map((s) => s.staff + s.status) });

  // Resize: drag Hana's Monday end edge down 4 steps (24 px = 1 hour later).
  const hana = page.locator(`[data-shift="${ids.nHana0}"]`);
  await hana.hover();
  const edge = hana.locator('[data-edge="end"]');
  const hb = await edge.boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + 3 * i);
  const liveText = await hana.locator('[data-times]').innerText();
  t('the edge shows the new end live while dragging', /18:00/.test(liveText), liveText);
  await page.mouse.up();
  await page.waitForTimeout(700);
  const resized = await api.op('roster.get', { shift: ids.nHana0 }, { as: 'owner' });
  t('drag the end edge: 17:00 becomes 18:00 (API)', resized.end === '18:00' && resized.start === '09:00', resized);

  // Tap an empty cell to add a shift there.
  await page.locator(`[data-cell="${S.Kai}|${D(next, 0)}"]`).click();
  await page.getByRole('dialog').waitFor();
  await page.locator('[data-field="start"]').fill('12:00');
  await page.locator('[data-field="end"]').fill('16:00');
  await page.getByRole('dialog').getByRole('button', { name: 'Add shift' }).click();
  await page.waitForTimeout(700);
  const added = (await api.op('schedule.week', { outlet: my, week: next }, { as: 'owner' })).shifts.find((s) => s.staff === S.Kai && s.day === D(next, 0));
  t('tap an empty cell and add (API: Kai Monday 12:00 to 16:00, a draft)', added && added.start === '12:00' && added.end === '16:00' && added.status === 'draft', added);

  // The strip and warnings are on screen.
  t('labour strip with labour % per day', (await page.locator('[data-metric]').count()) === 7);
  t('rule warnings as icons on shifts', (await page.locator('[data-shift] [data-warn]').count()) > 0);
  await page.locator('[data-shift] [data-warn]').first().hover();
  t('a warning shows its reason on hover', (await page.getByRole('tooltip').count()) === 1);

  // Publish (the one primary).
  await page.locator('[data-publish]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
  await page.waitForTimeout(900);
  const pubd = await api.op('schedule.week', { outlet: my, week: next }, { as: 'owner' });
  t('publish from the page', pubd.status === 'published' && pubd.unpublished === 0, pubd.status);

  // Draft with agent fires once.
  const wk3 = D(next, 7);
  await page.goto(`${BASE}/#/team?week=${wk3}`, { waitUntil: 'load' });
  await page.locator(`[data-week="${wk3}"]`).waitFor();
  await page.locator('[data-agent-draft]').click();
  await page.locator('[data-agent-working]').waitFor();
  const asked = await api.op('schedule.week', { outlet: my, week: wk3 }, { as: 'owner' });
  t('Draft with agent asks once and shows the agent working', asked.record !== null && asked.record.ask !== null && asked.record.ask.open === true);
  await ctx.close();
}

/* ------------------------------------------------------- the time clock */
{
  const k = api.devices.get('kiosk');
  const { ctx, page } = await ctxFor([(d) => window.localStorage.setItem('ro.device', d), k.token], { width: 1024, height: 768 }, { hasTouch: true });
  await page.goto(`${BASE}/#/`, { waitUntil: 'load' });
  await page.getByRole('button', { name: /Eve/ }).first().click();
  for (const d of '7254') await page.getByRole('button', { name: d, exact: true }).click();
  // The kernel's PIN pad sends a 4-digit PIN on Enter only (no on-screen OK key yet).
  await page.keyboard.press('Enter');
  await page.locator('[data-kiosk-primary="in"]').waitFor();
  t('after the PIN: Clock in is the one big action', (await page.locator('[data-kiosk-primary]').getAttribute('data-kiosk-primary')) === 'in');
  await page.locator('[data-kiosk-primary]').click();
  await page.locator('[data-kiosk-done="in"]').waitFor();
  let st = await api.op('clock.punches', { outlet: my, staff: S.Eve, from: w.today, to: w.today }, { as: 'owner' });
  t('clocked in from the kiosk (API)', Object.values(st.days).some((d) => d.punches.some((p) => p.kind === 'in' && p.source === 'kiosk')));
  await page.getByRole('button', { name: /Eve/ }).first().waitFor({ timeout: 8000 });
  t('the clock hands over to the next person by itself', true);
  for (const [kind, label] of [
    ['break_start', 'break_start'],
    ['break_end', 'break_end'],
    ['out', 'out'],
  ]) {
    await page.getByRole('button', { name: /Eve/ }).first().click();
    for (const d of '7254') await page.getByRole('button', { name: d, exact: true }).click();
    await page.keyboard.press('Enter');
    await page.locator('[data-kiosk-primary]').waitFor();
    const prim = await page.locator('[data-kiosk-primary]').getAttribute('data-kiosk-primary');
    if (prim === kind) await page.locator('[data-kiosk-primary]').click();
    else await page.locator(`[data-kiosk-other="${kind}"]`).click();
    await page.locator(`[data-kiosk-done="${label}"]`).waitFor();
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: /Eve/ }).first().waitFor();
  }
  st = await api.op('clock.punches', { outlet: my, staff: S.Eve, from: w.today, to: w.today }, { as: 'owner' });
  const kinds = Object.values(st.days).flatMap((d) => d.punches.map((p) => p.kind));
  t('kiosk flow: in, break start, break end, out', ['in', 'break_start', 'break_end', 'out'].every((x) => kinds.includes(x)), kinds);
  await ctx.close();
}

/* ------------------------------------------------------- /me at 390 px */
{
  const chloe = await api.login('chloe@restaurant.test');
  const { ctx, page } = await ctxFor([(tk) => window.localStorage.setItem('ro.session', tk), chloe.token], { width: 390, height: 844 }, { hasTouch: true, isMobile: true });
  await ctx.grantPermissions(['geolocation']);
  await ctx.setGeolocation({ latitude: 3.1405, longitude: 101.69, accuracy: 15 });
  await page.goto(`${BASE}/#/me`, { waitUntil: 'load' });
  await page.locator('[data-me]').waitFor();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  t('/me fits 390 px', !wide);
  await page.locator('[data-me-primary="in"]').click();
  await page.waitForTimeout(900);
  const st = await api.op('clock.punches', { outlet: my, staff: S.Chloe, from: w.today, to: w.today }, { as: 'owner' });
  const p = Object.values(st.days).flatMap((d) => d.punches).find((x) => x.kind === 'in');
  t('phone clock-in outside the geofence is taken and flagged', p && p.source === 'phone' && p.flagged === true, p);
  const first = page.locator('[data-my-shift]').first();
  await first.getByRole('button', { name: 'Give away' }).click();
  await page.waitForTimeout(800);
  const sw = await api.op('swaps.list', { outlet: my }, { as: 'owner' });
  t('give away from /me', sw.some((x) => x.kind === 'give_away' && x.from && x.from.id === S.Chloe));
  await page.getByRole('button', { name: 'Request time off' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send request' }).click();
  await page.waitForTimeout(800);
  const offs = await api.op('time-off.list', { outlet: my, status: 'requested' }, { as: 'owner' });
  t('request time off from /me', offs.some((x) => x.staff === S.Chloe));
  t('/me still fits 390 px', !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));
  await ctx.close();
}

await browser.close();
t('no console errors', errors.length === 0, errors);
console.log(`team e2e: ${pass}/${pass + fail}`);
process.exit(fail > 0 ? 1 : 0);
