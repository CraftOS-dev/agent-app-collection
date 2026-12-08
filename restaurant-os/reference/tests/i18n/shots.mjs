// Every page, print view, device view and guest page in a language, with checks.
//   node shots.mjs <lang> <out dir> [--widths=1440,390] [--themes=light] [--only=a,b] [--port=3257]
// Checks per shot: console errors, page overflow (nothing wider than the window), raw catalog keys
// on screen, <html lang dir>. Writes <out>/report.json and prints a summary.
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const HERE = 'C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros/i18n';
const LANG = process.argv[2] ?? 'ar';
const OUT = process.argv[3] ?? `${HERE}/shots/${LANG}`;
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const WIDTHS = arg('widths', '1440,390').split(',').map(Number);
const THEMES = arg('themes', 'light').split(',');
const ONLY = arg('only', '').split(',').filter((x) => x !== '');
const PORT = Number(arg('port', '3257'));
const BASE = `http://127.0.0.1:${PORT}`;
fs.mkdirSync(OUT, { recursive: true });
const st = JSON.parse(fs.readFileSync(process.env.RO_STATE ?? `${HERE}/seed-state.json`, 'utf8'));

async function api(name, params = {}, headers = {}) {
  const [g, v] = name.split('.');
  const cat = JSON.parse(fs.readFileSync(`${process.env.RO_APP ?? HERE + '/app'}/tools/operations.catalog.json`, 'utf8'));
  const method = cat.operations.find((o) => o.name === name)?.executor.method ?? 'POST';
  const url = new URL(`${BASE}/api/ops/${g}/${v}`);
  if (method === 'GET') for (const [k, val] of Object.entries(params)) url.searchParams.set(k, typeof val === 'object' ? JSON.stringify(val) : String(val));
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', Origin: BASE, ...headers }, body: method === 'GET' ? undefined : JSON.stringify(params) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${name}: ${res.status} ${JSON.stringify(j).slice(0, 200)}`);
  return j;
}

const login = await api('auth.login', { email: 'owner@restaurant.test', password: 'demo-pass-1' });
const OWNER = { Authorization: login.token };
await api('auth.update-profile', { prefs: { language: LANG === 'en' ? '' : LANG } }, OWNER);
const sh = await api('app.shell', {}, OWNER);
const outlet = sh.outlet;
// Guest pages, texts and receipts read in the outlet's language.
await api('outlets.update', { outlet, language: LANG }, OWNER);
const devs = await api('devices.list', { outlet }, OWNER);
const devList = Array.isArray(devs) ? devs : devs.devices;
for (const d of devList) {
  if (d.status === 'removed') continue;
  await api('devices.update', { device: d.id, prefs: JSON.stringify({ ...(d.prefs ?? {}), language: LANG === 'en' ? '' : LANG }) }, OWNER).catch((e) => console.log('prefs', d.kind, e.message));
}
const sales = (await api('sales.list', { outlet }, OWNER)).sales ?? [];
const sale = sales[0]?.id ?? st.sale_ids?.[0] ?? '';
const saleTok = st.sale_tokens?.[0] ?? '';
const checks = await api('checks.list', { outlet }, OWNER).catch(() => ({ checks: [] }));
const checkId = (checks.checks ?? checks.items ?? checks)[0]?.id ?? "";
const shifts = await api('shifts.list', { outlet }, OWNER).catch(() => ({ shifts: [] }));
const shift = (shifts.shifts ?? shifts)[0]?.id ?? '';
const guest = Object.values(st.guests ?? {})[0] ?? '';
const item = Object.values(st.items ?? {})[0] ?? '';

const pages = [
  ['home', '#/home'],
  ['inbox', '#/inbox'], ['inbox-agent', '#/inbox?view=agent'], ['inbox-alerts', '#/inbox?view=alerts'], ['inbox-done', '#/inbox?view=done'],
  ['service', '#/service'], ['service-edit', '#/service/edit'],
  ['register', '#/register'],
  ['money', '#/money'], ['money-shifts', '#/money?tab=shifts'], ['money-receipts', '#/money?tab=receipts'], ['money-exceptions', '#/money?tab=exceptions'], ['money-history', '#/money?tab=history'], ['money-einvoices', '#/money?tab=einvoices'], ['money-close', '#/money?tab=close'], ['money-sale', `#/money/sales/${sale}`],
  ['kitchen', '#/kitchen'], ['kitchen-pass', '#/kitchen?tab=pass'], ['kitchen-settings', '#/kitchen?tab=settings'],
  ['bookings', '#/bookings'], ['bookings-list', '#/bookings?tab=list'], ['bookings-waitlist', '#/bookings?tab=waitlist'], ['bookings-settings', '#/bookings?tab=settings'],
  ['guests', '#/guests'], ['guest', `#/guests/${guest}`],
  ['reach', '#/reach/feedback'], ['reach-reviews', '#/reach/reviews'], ['reach-campaigns', '#/reach/campaigns'], ['reach-journeys', '#/reach/journeys'], ['reach-loyalty', '#/reach/loyalty'], ['reach-catering', '#/reach/catering'], ['reach-messaging', '#/reach/messaging'],
  ['menu', '#/menu'], ['menu-item', `#/menu/items/${item}`], ['menu-modifiers', '#/menu?tab=modifiers'], ['menu-hours', '#/menu?tab=hours'], ['menu-routing', '#/menu?tab=routing'], ['menu-86', '#/menu?tab=86'],
  ['stock', '#/stock'], ['stock-items', '#/stock/items'], ['stock-recipes', '#/stock/recipes'], ['stock-suppliers', '#/stock/suppliers'], ['stock-orders', '#/stock/orders'], ['stock-invoices', '#/stock/invoices'], ['stock-counts', '#/stock/counts'], ['stock-waste', '#/stock/waste'], ['stock-variance', '#/stock/variance'], ['stock-engineering', '#/stock/engineering'], ['stock-prep', '#/stock/prep'],
  ['safety', '#/safety'], ['safety-checklists', '#/safety/checklists'], ['safety-temps', '#/safety/temps'], ['safety-labels', '#/safety/labels'], ['safety-haccp', '#/safety/haccp'], ['safety-certs', '#/safety/certificates'], ['safety-allergens', '#/safety/allergens'], ['safety-records', '#/safety/records'],
  ['team', '#/team'], ['team-requests', '#/team?tab=requests'], ['team-timesheets', '#/team?tab=timesheets'], ['team-tips', '#/team?tab=tips'], ['team-settings', '#/team?tab=settings'], ['me', '#/me'],
  ['channels', '#/channels'], ['channels-orders', '#/channels/orders'], ['channels-payouts', '#/channels/payouts'], ['channels-online', '#/channels/online'], ['channels-qr', '#/channels/qr'],
  ['reports', '#/reports'], ['reports-exceptions', '#/reports/exceptions'], ['reports-tax', '#/reports/tax'], ['reports-z', '#/reports/z'], ['reports-kitchen', '#/reports/kitchen'], ['reports-labour', '#/reports/labour'],
  ['packs', '#/packs'],
  ['settings-business', '#/settings/business'], ['settings-outlets', '#/settings/outlets'], ['outlet-details', `#/settings/outlets/${outlet}`], ['outlet-tax', `#/settings/outlets/${outlet}?tab=tax`], ['outlet-payments', `#/settings/outlets/${outlet}?tab=payments`], ['outlet-receipt', `#/settings/outlets/${outlet}?tab=receipt`], ['outlet-hours', `#/settings/outlets/${outlet}?tab=hours`], ['outlet-kitchen', `#/settings/outlets/${outlet}?tab=kitchen`], ['outlet-fiscal', `#/settings/outlets/${outlet}?tab=fiscal`],
  ['settings-staff', '#/settings/staff'], ['settings-roles', '#/settings/staff?view=roles'], ['settings-devices', '#/settings/devices'], ['settings-agent', '#/settings/agent'], ['settings-members', '#/settings/members'], ['settings-data', '#/settings/data'], ['settings-account', '#/settings/account'],
  ['print-receipt', `#/print/register/receipt/${sale}`], ['print-receipt-tse', `#/print/register/receipt/${st.tse_sale ?? sale}`], ['print-receipt-a4', `#/print/register/receipt/${sale}?paper=a4`], ['print-check', `#/print/register/check/${checkId}`], ['print-shift', `#/print/register/shift/${shift}`],
  ['print-labels', '#/print/safety/labels'], ['print-allergens', '#/print/safety/allergens'], ['print-records', '#/print/safety/records'], ['print-haccp', '#/print/safety/haccp'], ['print-qr', '#/print/channels/qr'],
];
const publicPages = [
  ['pub-book', `#/p/book/${st.slug}`], ['pub-booking', `#/p/booking/${st.booking_tokens?.[0] ?? ''}`], ['pub-wait', `#/p/wait/${st.slug}`], ['pub-wait-status', `#/p/wait/status/${st.wait_tokens?.[0] ?? ''}`],
  ['pub-order', `#/p/order/${st.slug}`], ['pub-feedback', `#/p/feedback/${st.feedback_tokens?.[3] ?? st.feedback_tokens?.[0] ?? ''}`], ['pub-feedback-done', `#/p/feedback/${st.feedback_tokens?.[0] ?? ''}`],
  ['pub-unsub', `#/p/unsubscribe/${st.unsub_tokens?.[0] ?? ''}`], ['pub-catering', `#/p/catering/${st.slug}`], ['pub-ereceipt', `#/register/receipt/${saleTok}`], ['pub-einvoice', `#/p/einvoice/${saleTok}`],
];
const deviceKinds = ['register', 'handheld', 'kitchen', 'expo', 'board', 'display', 'host', 'kiosk'];
const personFor = { register: 'Mei Ling', handheld: 'Mei Ling', host: 'Farid' };

const report = [];
const want = (name) => ONLY.length === 0 || ONLY.some((o) => name.startsWith(o));
async function check(page, name, errors) {
  const r = await page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const over = [];
    for (const el of document.querySelectorAll('body *')) {
      const b = el.getBoundingClientRect();
      if (b.width > 0 && (b.right > W + 1 || b.left < -1) && getComputedStyle(el).position !== 'fixed') {
        let p = el.parentElement;
        let clipped = false;
        while (p !== null) {
          const s = getComputedStyle(p);
          if (s.overflowX === 'auto' || s.overflowX === 'hidden' || s.overflowX === 'scroll' || s.overflowX === 'clip') {
            clipped = true;
            break;
          }
          p = p.parentElement;
        }
        if (!clipped) over.push(`${el.tagName}.${String(el.className).slice(0, 50)} ${Math.round(b.left)}..${Math.round(b.right)}`);
      }
    }
    const text = document.body.innerText;
    const keys = [...new Set(text.match(/\b[a-z][a-z0-9]*(?:\.[a-z0-9_]+){2,}\b/g) ?? [])].filter((k) => !/^(www|https?)\./.test(k) && !k.includes('@') && !/\.(test|my|com|example)\b/.test(k));
    return { over: over.slice(0, 3), keys: keys.slice(0, 8), lang: document.documentElement.lang, dir: document.documentElement.dir, scrollW: document.documentElement.scrollWidth, W };
  });
  report.push({ name, errors: errors.splice(0), ...r });
}

const browser = await chromium.launch();
for (const theme of THEMES)
  for (const w of WIDTHS) {
    const h = w === 390 ? 844 : 900;
    const tag = `${w}.${theme}`;
    const mk = async (init) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, isMobile: w === 390, hasTouch: w <= 1024, reducedMotion: 'reduce' });
      await ctx.addInitScript(init.fn, init.arg);
      const page = await ctx.newPage();
      const errors = [];
      page.on('console', (m) => m.type() === 'error' && !/status of (401|403|404|409)/.test(m.text()) && errors.push(m.text()));
      page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
      return { ctx, page, errors };
    };
    // Back office.
    {
      const { ctx, page, errors } = await mk({ fn: (tok) => window.localStorage.setItem('ro.session', tok), arg: login.token });
      await page.goto(BASE + '/#/home', { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      for (const [name, hash] of pages) {
        if (!want(name)) continue;
        await page.evaluate((x) => (window.location.hash = x), hash);
        await page.waitForTimeout(name.startsWith('print') ? 2200 : 1500);
        await page.mouse.move(2, h - 2);
        await page.screenshot({ path: path.join(OUT, `${name}.${tag}.png`), fullPage: w === 390 });
        await check(page, `${name}.${tag}`, errors);
      }
      await ctx.close();
    }
    // Devices.
    for (const kind of deviceKinds) {
      const name = `device-${kind}`;
      if (!want(name) || !st.devtokens?.[kind]) continue;
      const tok = st.devtokens[kind];
      let session = '';
      const who = personFor[kind];
      if (who) {
        const s = st.staff[who];
        const u = await api('devices.unlock', { staff: s.id, pin: s.pin }, { 'X-RO-Device': tok }).catch((e) => (console.log('unlock', kind, e.message), null));
        session = u?.session_token ?? '';
      }
      const { ctx, page, errors } = await mk({ fn: ([d, s]) => { window.localStorage.setItem('ro.device', d); if (s) window.localStorage.setItem('ro.device.session', s); }, arg: [tok, session] });
      await page.goto(BASE + '/#/', { waitUntil: 'load' });
      await page.waitForTimeout(3000);
      await page.screenshot({ path: path.join(OUT, `${name}.${tag}.png`) });
      await check(page, `${name}.${tag}`, errors);
      if (kind === 'register' && w === 1440) {
        // The lock view with its PIN pad.
        await api('devices.lock', {}, { 'X-RO-Device': tok, 'X-RO-Session': session }).catch(() => null);
        await page.evaluate(() => window.localStorage.removeItem('ro.device.session'));
        await page.reload({ waitUntil: 'load' });
        await page.waitForTimeout(2000);
        await page.screenshot({ path: path.join(OUT, `device-lock.${tag}.png`) });
        await check(page, `device-lock.${tag}`, errors);
        const tile = page.locator('button:has-text("Mei Ling")').first();
        if ((await tile.count()) > 0) {
          await tile.click();
          await page.waitForTimeout(600);
          await page.screenshot({ path: path.join(OUT, `device-pin.${tag}.png`) });
          await check(page, `device-pin.${tag}`, errors);
        }
      }
      await ctx.close();
    }
    // Guest pages (no session: the outlet's language decides).
    {
      const { ctx, page, errors } = await mk({ fn: () => undefined, arg: null });
      for (const [name, hash] of publicPages) {
        if (!want(name)) continue;
        await page.goto(BASE + '/' + hash, { waitUntil: 'load' });
        await page.waitForTimeout(2200);
        await page.screenshot({ path: path.join(OUT, `${name}.${tag}.png`), fullPage: w === 390 });
        await check(page, `${name}.${tag}`, errors);
      }
      await ctx.close();
    }
  }
await browser.close();
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
const bad = report.filter((r) => r.errors.length > 0 || r.over.length > 0 || r.keys.length > 0 || r.scrollW > r.W + 1);
console.log(`${report.length} shots, ${bad.length} with findings`);
for (const r of bad) console.log(`${r.name}: ${r.errors.length ? 'errors ' + r.errors.slice(0, 2).join(' | ') + ' ' : ''}${r.over.length ? 'overflow ' + r.over.join(' | ') + ' ' : ''}${r.scrollW > r.W + 1 ? 'scrollW ' + r.scrollW + ' ' : ''}${r.keys.length ? 'keys ' + r.keys.join(',') : ''}`);
const dirs = [...new Set(report.map((r) => `${r.lang}/${r.dir}`))];
console.log('lang/dir seen:', dirs.join(' '));
