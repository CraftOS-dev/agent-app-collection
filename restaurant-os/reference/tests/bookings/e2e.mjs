// Bookings in the browser (Playwright), on a freshly reset database:
//   the timeline: drag a booking to another table and time (the API moves
//   it), the dragged bar follows the pointer within 2 px, a drop on a table
//   too small settles back and changes nothing;
//   the host stand (1024, touch): seat an arriving party in one tap, tap a
//   booking then a table, hold a free table and slide right to seat a
//   walk-in, mark a late party a no-show from the prompt;
//   the public pages on a 360 px phone: book, the confirmation with the
//   token and the calendar file, manage (confirm, change, cancel), join the
//   waitlist and see the place in line; nothing wider than the screen.
// The clock: the outlet and the browsers take a time zone where it is evening now (uiseed.mjs
// eveningZone), so the bookings around now fall in Dinner and the suite passes at any hour.
//   node e2e.mjs <app dir> <port>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { t, done } from './harness.mjs';
import { uiSeed } from './uiseed.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3247);
const BASE = `http://127.0.0.1:${port}`;
const w = await uiSeed(appDir, port);
const { api, T, made } = w;
const own = { as: 'owner' };
const errors = [];
const browser = await chromium.launch();
const ownerToken = api.tokens.get('owner@restaurant.test');
const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const listen = (page, name) => {
  page.on('console', (m) => m.type() === 'error' && !/status of (409|403|429)/.test(m.text()) && errors.push(name + ': ' + m.text()));
  page.on('pageerror', (e) => errors.push(name + ': ' + e.message));
};

/* --------------------------------------------------------- the timeline */
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: w.zone });
  await ctx.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), ownerToken);
  const page = await ctx.newPage();
  listen(page, 'timeline');
  await page.goto(BASE + '/#/bookings', { waitUntil: 'load' });
  await page.waitForSelector('[data-timeline] [data-booking]');
  const amy = made.amy;
  const bar = page.locator(`[data-booking="${amy.id}"]`).first();
  await bar.scrollIntoViewIfNeeded();
  const box = await bar.boundingBox();
  const row = page.locator(`[data-row="${T.T12}"]`);
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const rbox = await row.boundingBox();
  const box2 = await bar.boundingBox();
  // Drag: grab the bar 20 px in, move to T12 one slot (15 min) earlier, measuring the ghost against the pointer.
  const sx = box2.x + 20;
  const sy = box2.y + box2.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  const offsets = [];
  const W = 36;
  const tx = sx - W * 3;
  const ty = rbox.y + rbox.height / 2;
  const steps = 24;
  for (let i = 1; i <= steps; i++) {
    const x = sx + ((tx - sx) * i) / steps;
    const y = sy + ((ty - sy) * i) / steps;
    await page.mouse.move(x, y);
    const g = await page.locator('[data-ghost]').boundingBox().catch(() => null);
    if (g !== null && i > 2) offsets.push([x - g.x, y - g.y]);
  }
  const target = await page.locator('[data-target]').getAttribute('data-target').catch(() => null);
  t('the cell under the dragged bar is outlined as free', target === 'ok', target);
  const ox = offsets.map((o) => o[0]);
  const oy = offsets.map((o) => o[1]);
  const spread = Math.max(Math.max(...ox) - Math.min(...ox), Math.max(...oy) - Math.min(...oy));
  t('the dragged bar follows the pointer within 2 px', offsets.length > 10 && spread < 2, { spread, n: offsets.length });
  await page.mouse.up();
  await page.waitForTimeout(900);
  const after = await api.op('bookings.get', { booking: amy.id }, own);
  t('dropping moves the booking (table and time) through the API', after.tables.length === 1 && after.tables[0] === T.T12 && after.time === hm(mins(amy.time) - 45), [after.table_labels, after.time, amy.time]);
  const moved = await page.locator(`[data-row="${T.T12}"] [data-booking="${amy.id}"]`).count();
  t('the bar settles in its new row', moved === 1);
  // A drop on a two-top for a party of three: refused on the spot, nothing changes.
  await page.locator(`[data-row="${T.T7}"]`).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const bar2 = page.locator(`[data-booking="${amy.id}"]`).first();
  const b2 = await bar2.boundingBox();
  const t2 = await page.locator(`[data-row="${T.T2}"]`).boundingBox();
  await page.mouse.move(b2.x + 20, b2.y + b2.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(b2.x + 20, b2.y + b2.height / 2 + ((t2.y + t2.height / 2 - (b2.y + b2.height / 2)) * i) / 12);
  const bad = await page.locator('[data-target]').getAttribute('data-target').catch(() => null);
  t('a table too small is outlined in red', bad === 'bad', bad);
  await page.mouse.up();
  await page.waitForTimeout(700);
  const same = await api.op('bookings.get', { booking: amy.id }, own);
  t('a refused drop settles back and changes nothing', same.tables[0] === T.T12 && same.time === after.time);
  // A tap opens the booking; an empty cell opens New booking there.
  await page.locator(`[data-booking="${amy.id}"]`).first().click();
  await page.waitForSelector('[role="dialog"][aria-label="Amy Chen"]');
  t('a tap opens the booking sheet', true);
  await page.keyboard.press('Escape');
  // New booking: find the guest by name, a free time, Book.
  await page.getByRole('button', { name: 'New booking' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'New booking' });
  await dlg.getByRole('textbox', { name: 'Find a guest by name or phone' }).fill('Ravi');
  await dlg.getByRole('button', { name: /Ravi Kumar/ }).click();
  const filled = await dlg.getByRole('textbox', { name: 'Name', exact: true }).inputValue();
  t('the guest search fills the guest', filled === 'Ravi Kumar', filled);
  await dlg.locator('[data-time]:not([disabled])').last().click();
  await dlg.getByRole('button', { name: 'Book' }).click();
  await page.waitForTimeout(900);
  const rk = await api.op('bookings.list', { from: w.today, to: w.today, q: 'Ravi Kumar' }, own);
  t('a booking made in the dialog lands for the same guest', rk.length === 2 && rk[0].guest !== '' && rk[0].guest === rk[1].guest, rk.map((b) => b.guest));
  await ctx.close();
}

/* --------------------------------------------------------- the host stand */
{
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true, timezoneId: w.zone });
  await ctx.addInitScript((d) => {
    window.localStorage.setItem('ro.device', d[0]);
    window.localStorage.setItem('ro.device.session', d[1]);
  }, [w.host.token, w.host.session]);
  const page = await ctx.newPage();
  listen(page, 'host');
  await page.goto(BASE + '/#/', { waitUntil: 'load' });
  await page.waitForSelector('[data-host-stand]');
  await page.waitForSelector('[data-table]');
  const h = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('[data-host-stand] button, [data-host-stand] [role="tab"]')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.height < 44 && !el.closest('[data-timeline]') && !el.closest('[data-table]')) out.push(el.textContent.trim().slice(0, 20) + ':' + Math.round(r.height));
    }
    return out;
  });
  t('host stand controls are touch sized', h.length === 0, h);
  // One tap: Seat in Arriving sits Mr and Mrs Tan at their table.
  if (made.tan) {
    await page.locator(`[data-arriving="${made.tan.id}"] button:has-text("Seat")`).click();
    await page.waitForTimeout(900);
    const tan = await api.op('bookings.get', { booking: made.tan.id }, own);
    t('one tap seats an arriving party at its own table', tan.status === 'seated' && tan.tables[0] === T.T6, tan.status);
    const chk = await api.op('checks.get', { check: tan.check }, own);
    t('the booking allergies are marked on its check for the kitchen', JSON.stringify(chk.allergies || {}).includes('peanuts'), chk.allergies);
  }
  // Tap a booking, then a table: Sofia goes to T2 (not her own).
  if (made.sofia) {
    await page.locator(`[data-arriving="${made.sofia.id}"] button`).first().click();
    await page.waitForSelector(`[data-armed="${made.sofia.id}"]`);
    await page.locator(`[data-table="${T.T2}"] button`).first().click();
    await page.waitForTimeout(1000);
    const so = await api.op('bookings.get', { booking: made.sofia.id }, own);
    t('tap a booking then a table seats it there', so.status === 'seated' && so.tables[0] === T.T2, [so.status, so.table_labels]);
    const fl = await api.op('floor.live', {}, own);
    t('the floor shows the table seated', fl.items.find((x) => x.id === T.T2).state === 'seated');
  }
  // Hold a free table and slide right: a walk-in of four at T4.
  const t8 = await page.locator(`[data-table="${T.T4}"] [data-top]`).boundingBox();
  if (t8 !== null) {
    await page.mouse.move(t8.x + t8.width / 2, t8.y + t8.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(650);
    for (let i = 1; i <= 10; i++) await page.mouse.move(t8.x + t8.width / 2 + i * 9, t8.y + t8.height / 2);
    const slide = await page.locator('[data-slide]').getAttribute('data-slide').catch(() => null);
    await page.mouse.up();
    t('holding a free table and sliding counts guests', slide === '4', slide);
    await page.getByRole('dialog', { name: 'Walk-in at T4' }).getByRole('button', { name: 'Seat 4' }).click();
    await page.waitForTimeout(1000);
    const fl2 = await api.op('floor.live', {}, own);
    const t8s = fl2.items.find((x) => x.id === T.T4);
    t('the walk-in sits at the held table', t8s.state === 'seated' && t8s.covers === 4, [t8s.state, t8s.covers]);
    const rail = await page.locator('[role="dialog"]').count();
    t('the floor did not open the table under the gesture', rail === 0, rail);
  }
  // The late prompt: No-show.
  if (made.kim) {
    const kim0 = await api.op('bookings.get', { booking: made.kim.id }, own);
    if (kim0.status === 'late') {
      await page.locator('[data-prompt]').filter({ hasText: 'Kim Lee' }).getByRole('button', { name: 'No-show' }).click();
      await page.waitForTimeout(800);
      const kim = await api.op('bookings.get', { booking: made.kim.id }, own);
      t('the late prompt marks a no-show', kim.status === 'no_show', kim.status);
    }
  }
  // Waitlist: Seat Hiro by tapping Seat then a table.
  await page.locator(`[data-wait="${w.waitlist.w1.id}"] button:has-text("Seat")`).click();
  await page.waitForSelector(`[data-armed="${w.waitlist.w1.id}"]`);
  await page.locator(`[data-table="${T.T11}"] button`).first().click();
  await page.waitForTimeout(1000);
  const wl = await api.op('waitlist.list', { all: true }, own);
  const hiro = wl.find((x) => x.id === w.waitlist.w1.id);
  t('a waiting party is seated from the waitlist', hiro.status === 'seated' && hiro.table === T.T11, hiro.status);
  await ctx.close();
}

/* ------------------------------------------------------ the public pages */
await api.op('booking-settings.save', { public: { waitlist: true } }, own);
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true, timezoneId: w.zone });
  const page = await ctx.newPage();
  listen(page, 'public');
  const wide = async (name) => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    t(name + ': nothing wider than 360 px', !over);
  };
  await page.goto(BASE + '/#/p/book/bangsar', { waitUntil: 'load' });
  await page.waitForSelector('[data-day]');
  await wide('book');
  await page.getByRole('radio', { name: '3', exact: true }).click();
  await page.locator(`[data-day="${w.tomorrow}"]`).click();
  await page.waitForSelector('[data-time]');
  await page.locator('[data-time="18:00"]').click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Pat Guest');
  await page.getByRole('textbox', { name: 'Phone' }).fill('+60 12 999 8888');
  await page.getByRole('button', { name: /^Book 3 on/ }).click();
  await page.waitForSelector('[data-booked]');
  await wide('confirmation');
  const token = (await page.locator('[data-token]').textContent()).trim();
  t('the confirmation shows the booking token', token.length >= 20);
  const list = await api.op('bookings.list', { from: w.tomorrow, to: w.tomorrow, q: 'Pat Guest' }, own);
  t('the online booking is in the book', list.length === 1 && list[0].source === 'online' && list[0].party === 3 && list[0].time === '18:00');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Add to calendar' }).click()]);
  t('the calendar file downloads', /\.ics$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await page.getByRole('button', { name: 'Manage booking' }).click();
  await page.waitForSelector('[data-status="booked"]');
  await wide('manage');
  await page.getByRole('button', { name: "I'm coming" }).click();
  await page.waitForSelector('[data-status="confirmed"]');
  t('the guest confirms from the manage page', true);
  await page.getByRole('button', { name: 'Change' }).click();
  await page.getByRole('radio', { name: '2', exact: true }).click();
  await page.locator('[data-time="18:30"]').click();
  await page.getByRole('button', { name: 'Save change' }).click();
  await page.waitForTimeout(800);
  const ch = await api.op('bookings.list', { from: w.tomorrow, to: w.tomorrow, q: 'Pat Guest' }, own);
  t('the guest changes party and time', ch[0].party === 2 && ch[0].time === '18:30', [ch[0].party, ch[0].time]);
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('button', { name: 'Cancel booking' }).last().click();
  await page.waitForSelector('[data-status="cancelled"]');
  const cn = await api.op('bookings.list', { from: w.tomorrow, to: w.tomorrow, q: 'Pat Guest' }, own);
  t('the guest cancels within the policy', cn[0].status === 'cancelled');
  // The waitlist from outside.
  await page.goto(BASE + '/#/p/wait/bangsar', { waitUntil: 'load' });
  await page.locator('[data-wait-quotes]').or(page.getByText('The waitlist is closed now')).first().waitFor();
  const on = await page.locator('[data-wait-quotes]').count();
  if (on > 0) {
    await wide('wait join');
    await page.getByRole('textbox', { name: 'Name' }).fill('Remote Rae');
    await page.getByRole('textbox', { name: 'Phone' }).fill('+60 12 777 6666');
    await page.getByRole('button', { name: 'Join the waitlist' }).click();
    await page.waitForSelector('[data-wait-status="waiting"]');
    await wide('wait status');
    const pos = await page.locator('[data-position]').getAttribute('data-position');
    t('the status page shows the place in line', Number(pos) >= 1, pos);
    await page.getByRole('button', { name: 'Leave the list' }).click();
    await page.getByRole('button', { name: 'Leave the list' }).last().click();
    await page.waitForSelector('[data-wait-status="left"]');
    t('the guest leaves the waitlist', true);
  } else console.log('skip: no shift running now for the remote waitlist');
  await ctx.close();
}

await browser.close();
t('no console errors', errors.length === 0, errors);
done('bookings e2e');
