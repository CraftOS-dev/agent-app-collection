// The polish pass in a browser, on a seeded demo database (tools/dev/seed_demo.mjs --state <file>):
//   6. kitchen ticket heads: long table names, guest names and channel names wrap by words (never a
//      letter at a time) at every column count, at 1024 and 390 wide
//   3. the purchase order's Send: "I sent it myself" first when your AI agent has not called today,
//      "Send with your AI agent" first once it has; marking it sent from the dialog
//   9. the floor inside the host stand and the register's tables fits its panel at 1024, 1440 and 1920
//      (and right to left); the person's own zoom is kept on resize; Fit brings everything back
// Screenshots go to <out dir>.
//   node ui.mjs <app dir> <port> <seed state file> <out dir>
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';

const [appDir, portArg, stateFile, outDir] = process.argv.slice(2);
const PORT = Number(portArg);
const BASE = 'http://127.0.0.1:' + PORT;
mkdirSync(outDir, { recursive: true });
const st = JSON.parse(readFileSync(stateFile, 'utf8'));
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: PORT, app: appDir, owner: st.owner.email, password: st.owner.password });
const O = { as: 'owner' };
const A = st.outlets[0];
let pass = 0;
let fail = 0;
const t = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || detail === undefined ? '' : ' :: ' + JSON.stringify(detail).slice(0, 500)));
};
const errors = [];
const browser = await chromium.launch();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const staffOf = (role, outlet = 'A') => Object.entries(st.staff).find(([, s]) => s.role === role && s.outlet === outlet);

async function deviceContext(dev, w, h, o = {}) {
  let session = '';
  if (o.person) {
    const [, s] = o.person;
    const r = await api.call('devices.unlock', { staff: s.id, pin: s.pin }, { as: { device: dev.token } });
    session = r.body.session_token || '';
  }
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, locale: o.lang === 'ar' ? 'ar' : 'en-GB' });
  await ctx.addInitScript(([tok, ses, lang]) => {
    window.localStorage.setItem('ro.device', tok);
    if (ses) window.localStorage.setItem('ro.device.session', ses);
    if (lang) window.localStorage.setItem('ro.lang', lang);
  }, [dev.token, session, o.lang || '']);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  return { ctx, page };
}

async function ownerContext(w, h) {
  await api.op('app.shell', {}, O);
  const tok = api.tokens.get(st.owner.email);
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript((x) => window.localStorage.setItem('ro.session', x), tok);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  return { ctx, page };
}

/* ------------------------------------------------- 6. kitchen ticket heads */
{
  // Long names on the grill: a table, a named counter order and a delivery channel's order.
  const live = await api.op('floor.live', { outlet: A.id }, O);
  const area = live.areas.find((a) => a.tables > 0);
  const areaRec = (await api.op('areas.list', { outlet: A.id }, O)).find((a) => a.id === area.id);
  if (!live.items.some((x) => x.label === 'Garden window booth (left)')) await api.op('floor.save', { area: area.id, expected_version: areaRec.version || 0, edits: [{ op: 'add', kind: 'table', label: 'Garden window booth (left)', shape: 'rect', seats: 6, x: 40, y: 1040, w: 200, h: 90 }] }, O).catch((e) => console.log('table add', e.message));
  const live2 = await api.op('floor.live', { outlet: A.id }, O);
  const longTable = live2.items.find((x) => x.label === 'Garden window booth (left)');
  const grid = await api.op('menu.grid', { outlet: A.id }, O);
  const grillItem = grid.items.find((x) => /Satay|Percik|Short Rib/.test(x.name) && !(x.groups || []).length) || grid.items[0];
  const opened = [];
  if (longTable) opened.push(await api.op('checks.open', { outlet: A.id, mode: 'dine_in', table: longTable.id, covers: 4, lines: [{ item: grillItem.id, qty: 2 }], another: true }, O));
  opened.push(await api.op('checks.open', { outlet: A.id, mode: 'takeaway', name: 'Nurul Syafiqah binti Abdullah Rahman', lines: [{ item: grillItem.id, qty: 1 }] }, O));
  const chs = await api.op('channels.list', { outlet: A.id }, O);
  const ch = chs.channels.find((c) => c.name === 'Deliveroo Kensington Editions') || (await api.op('channels.connect', { outlet: A.id, provider: 'manual', kind: 'delivery', name: 'Deliveroo Kensington Editions' }, O));
  const co = await api.op('channel-orders.add', { channel: ch.id, lines: [{ item: grillItem.id, qty: 1 }], external_id: 'dlv-' + Date.now(), display_id: 'DLV-9F2K3QX', name: 'Wei Ling', paid: true }, O);
  for (const c of opened) await api.op('checks.fire', { check: c.id }, O);
  // Rushed, so they lead every screen (a phone screen shows one column of the newest first otherwise).
  for (const id of opened.map((c) => c.id).concat([co.check && typeof co.check === 'object' ? co.check.id : co.check])) if (id) await api.call('kitchen.rush', { check: id, outlet: A.id, rush: true }, O);
  const k1 = st.outlets[0].devices.K1;
  const cook = staffOf('cook');
  for (const [w, h] of [[1024, 768], [390, 844]]) {
    for (const cols of [1, 3, 6, 10]) {
      if (w === 390 && cols > 3) continue;
      const dev = (await api.op('devices.list', {}, O)).find((d) => d.id === k1.id);
      const lay = Object.assign(JSON.parse(dev.prefs.layout || '{}'), { cols });
      await api.op('devices.update', { device: k1.id, prefs: Object.assign({}, dev.prefs, { layout: JSON.stringify(lay) }) }, O);
      const { ctx, page } = await deviceContext(k1, w, h, { person: cook });
      await page.goto(BASE + '/#/');
      await page.locator('[data-flow-shown]').first().waitFor({ timeout: 15000 });
      await sleep(800);
      // Every head label: as wide as its longest word (or the whole ticket), so words never break.
      const bad = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('[data-flow-shown] span[title]')) {
          const text = el.getAttribute('title') || '';
          if (!/\s/.test(text) && text.length < 6) continue;
          const cs = getComputedStyle(el);
          const probe = document.createElement('span');
          probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:' + cs.font + ';letter-spacing:' + cs.letterSpacing;
          document.body.appendChild(probe);
          let longest = 0;
          for (const word of text.split(/\s+/)) {
            probe.textContent = word;
            longest = Math.max(longest, probe.getBoundingClientRect().width);
          }
          probe.remove();
          // The room: the head's own width (a word wider than the whole head has to break somewhere).
          const row = el.parentElement;
          const room = row ? row.clientWidth : 0;
          const width = el.getBoundingClientRect().width;
          if (width + 1 < Math.min(longest, room)) out.push({ text, width: Math.round(width), longest: Math.round(longest), room: Math.round(room) });
          // Cut off sideways only where it ends in an ellipsis with the whole text on hover (truncate).
          if (el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis') out.push({ text, clipped: el.scrollWidth - el.clientWidth });
        }
        // Nothing of a head (number, age, name) reaches past its card.
        for (const card of document.querySelectorAll('[data-flow-shown] article')) {
          const c = card.getBoundingClientRect();
          for (const x of card.querySelectorAll('span')) {
            const r = x.getBoundingClientRect();
            if (r.width > 0 && (r.right > c.right + 1 || r.left < c.left - 1)) {
              out.push({ outside: (x.textContent || '').slice(0, 30), by: Math.round(Math.max(r.right - c.right, c.left - r.left)) });
              break;
            }
          }
        }
        return out;
      });
      const shown = await page.locator('[data-flow-shown] span[title]').allTextContents();
      t('6 ticket heads at ' + w + ' wide, ' + cols + ' column' + (cols === 1 ? '' : 's') + ': no name split inside a word', bad.length === 0, bad);
      if (cols === (w === 390 ? 1 : 6)) t('6 the long names are on the screen at ' + w, shown.some((x) => /Garden window booth|Nurul Syafiqah|Deliveroo Kensington/.test(x)), shown.slice(0, 8));
      await page.screenshot({ path: join(outDir, 'kitchen-heads-' + w + '-cols' + cols + '.png') });
      await ctx.close();
    }
  }
  // Back to the screen's own layout.
  const dev = (await api.op('devices.list', {}, O)).find((d) => d.id === k1.id);
  const lay = JSON.parse(dev.prefs.layout || '{}');
  delete lay.cols;
  await api.op('devices.update', { device: k1.id, prefs: Object.assign({}, dev.prefs, { layout: JSON.stringify(lay) }) }, O);
  await api.call('channel-orders.done', { order: co.id, status: 'picked_up' }, O);
}

/* ----------------------------------------------- 3. purchase order Send */
{
  const sups = await api.op('suppliers.list', { outlet: A.id }, O);
  const sup = (sups.suppliers || sups)[0];
  const d = await api.op('orders.draft', { supplier: sup.id, outlet: A.id, lines: JSON.stringify([{ supplier_item: (await api.op('suppliers.get', { supplier: sup.id, outlet: A.id }, O)).guide[0].id, qty_packs: 2 }]) }, O);
  await api.op('orders.approve', { order: d.id }, O);
  // A settings write as the agent long ago is all the seed did; make sure it has not called today.
  const shell = await api.op('app.shell', {}, O);
  const away = shell.agent.last_seen === '' || Date.now() - Date.parse(shell.agent.last_seen) > 24 * 3600 * 1000;
  for (const [w, h] of [[1024, 768], [390, 844]]) {
    const { ctx, page } = await ownerContext(w, h);
    await page.goto(BASE + '/#/stock/orders?order=' + d.id);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: /^Send order/ });
    await dlg.waitFor();
    const radios = await dlg.getByRole('radio').allTextContents();
    if (away) t('3 agent not seen today: "I sent it myself" leads at ' + w, /I sent it myself/.test(radios[0] || '') && (await dlg.getByRole('radio').first().getAttribute('aria-checked')) === 'true', radios);
    await sleep(500);
    await page.screenshot({ path: join(outDir, 'po-send-person-first-' + w + '.png') });
    await ctx.close();
  }
  // Your AI agent calls the app: now it leads.
  await api.op('app.status', {}, { as: 'agent' });
  for (const [w, h] of [[390, 844], [1024, 768]]) {
    const { ctx, page } = await ownerContext(w, h);
    await page.goto(BASE + '/#/stock/orders?order=' + d.id);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: /^Send order/ });
    await dlg.waitFor();
    const radios = await dlg.getByRole('radio').allTextContents();
    t('3 agent seen today: "Send with your AI agent" leads at ' + w, /Send with your AI agent/.test(radios[0] || ''), radios);
    await sleep(500);
    await page.screenshot({ path: join(outDir, 'po-send-agent-first-' + w + '.png') });
    if (w === 1024) {
      await dlg.getByRole('radio', { name: /I sent it myself/ }).click();
      await dlg.getByRole('combobox').selectOption('phone');
      await dlg.getByRole('textbox').fill('Called Mr Lim, delivery Thursday');
      await sleep(400);
      const picked = await dlg.getByRole('radio', { name: /I sent it myself/ }).getAttribute('aria-checked');
      t('3 "I sent it myself" picked shows as picked', picked === 'true', picked);
      await page.screenshot({ path: join(outDir, 'po-send-filled-' + w + '.png') });
      await dlg.getByRole('button', { name: 'Mark as sent' }).click();
      await dlg.waitFor({ state: 'detached' });
      const po = await api.op('orders.get', { order: d.id }, O);
      t('3 marked sent from the dialog: by phone, the note, who', po.status === 'sent' && po.sent_via === 'phone' && /Mr Lim/.test(po.note) && po.sent_by !== '', { status: po.status, via: po.sent_via, by: po.sent_by });
      await sleep(500);
      await page.screenshot({ path: join(outDir, 'po-sent-' + w + '.png') });
    }
    await ctx.close();
  }
}

/* --------------------------------------------- 9. the floor fits its panel */
async function floorFits(page) {
  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll('[role="group"][aria-label]')].filter((g) => g.querySelector('[data-table]'));
    if (boxes.length === 0) return { boxes: 0 };
    const box = boxes[0].getBoundingClientRect();
    let n = 0;
    let out = 0;
    for (const tb of boxes[0].querySelectorAll('[data-table] > *')) {
      const r = tb.getBoundingClientRect();
      if (r.width === 0) continue;
      n++;
      if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1) out++;
    }
    return { boxes: boxes.length, tables: n, outside: out, box: { w: Math.round(box.width), h: Math.round(box.height) } };
  });
}
{
  const ho = st.outlets[0].devices.HO;
  const host = staffOf('host');
  const setLang = async (lang) => {
    const dev = (await api.op('devices.list', {}, O)).find((d) => d.id === ho.id);
    await api.op('devices.update', { device: ho.id, prefs: Object.assign({}, dev.prefs, { language: lang }) }, O);
  };
  for (const [w, h, lang] of [[1024, 768, ''], [1440, 900, ''], [1920, 1080, ''], [1440, 900, 'ar']]) {
    // Right to left: the host stand in Arabic (the device's own language).
    if (lang) await setLang(lang);
    const { ctx, page } = await deviceContext(ho, w, h, { person: host, lang });
    await page.goto(BASE + '/#/');
    await page.locator('[data-host-stand]').waitFor({ timeout: 15000 });
    await page.locator('[data-table]').first().waitFor();
    await sleep(700);
    const f = await floorFits(page);
    const dir = await page.evaluate(() => document.documentElement.dir);
    t('9 host stand ' + w + 'x' + h + (lang ? ' ' + lang + ' (dir ' + dir + ')' : '') + ': every table inside the floor panel', f.tables >= 20 && f.outside === 0 && (lang !== 'ar' || dir === 'rtl'), Object.assign({ dir }, f));
    if (lang) await setLang('');
    await page.screenshot({ path: join(outDir, 'host-' + w + (lang ? '-' + lang : '') + '.png') });
    if (w === 1440 && !lang) {
      // A party armed to seat: its strip takes its own room above the floor; every table is still there to tap.
      // Tapping an arriving booking arms it (so does a waiting party's Seat). An arriving booking's own Seat
      // seats it at once when its tables are free, which depends on the demo's minute, so it is not used here.
      const armBtn = page.locator('[data-host-stand] [data-arriving] > button:first-child, [data-host-stand] [data-wait] button:has-text("Seat")').first();
      if (await armBtn.count()) {
        await armBtn.click();
        await page.locator('[data-armed]').waitFor({ timeout: 5000 });
        await sleep(600);
        const hidden = await page.evaluate(() => {
          const out = [];
          for (const tb of document.querySelectorAll('[data-table] [data-top]')) {
            const r = tb.getBoundingClientRect();
            if (r.width === 0) continue;
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (!hit || !hit.closest('[data-table]')) out.push((tb.closest('[data-table]') || tb).getAttribute('data-table'));
          }
          return out;
        });
        const armedFit = await floorFits(page);
        t('9 a party armed to seat: no table under the strip, every table inside', hidden.length === 0 && armedFit.outside === 0, { hidden, armedFit });
        await page.screenshot({ path: join(outDir, 'host-1440-armed.png') });
        await page.locator('[data-armed] button', { hasText: 'Cancel' }).click();
        await sleep(400);
      }
      // Zoom in by hand, resize: the zoom is kept; Fit brings every table back.
      const zoomIn = page.getByRole('button', { name: 'Zoom in' });
      await zoomIn.click();
      await zoomIn.click();
      await sleep(300);
      const zoomed = await floorFits(page);
      await page.setViewportSize({ width: 1500, height: 900 });
      await sleep(600);
      const kept = await floorFits(page);
      t('9 zoomed by hand: kept through a resize', zoomed.outside > 0 && kept.outside > 0, { zoomed, kept });
      await page.getByRole('button', { name: 'Fit to screen' }).click();
      await sleep(400);
      const back = await floorFits(page);
      t('9 Fit: every table inside again', back.outside === 0, back);
    }
    await ctx.close();
  }
  // The register's tables mode in the back office.
  for (const [w, h] of [[1024, 768], [1440, 900]]) {
    const { ctx, page } = await ownerContext(w, h);
    await page.goto(BASE + '/#/register');
    const tablesTab = page.getByRole('radio', { name: /Tables/ }).first();
    await tablesTab.waitFor({ timeout: 15000 });
    await tablesTab.click();
    await page.locator('[data-table]').first().waitFor({ timeout: 15000 }).catch(() => null);
    await sleep(700);
    const f = await floorFits(page);
    t('9 register tables at ' + w + ': every table inside its panel', f.tables > 0 && f.outside === 0, f);
    await page.screenshot({ path: join(outDir, 'register-tables-' + w + '.png') });
    await ctx.close();
  }
}

await browser.close();
const errs = errors.filter((e) => !/favicon/.test(e));
t('no console errors', errs.length === 0, errs.slice(0, 5));
console.log('\npolish ui: ' + pass + '/' + (pass + fail) + ' passed');
process.exitCode = fail > 0 ? 1 : 0;
