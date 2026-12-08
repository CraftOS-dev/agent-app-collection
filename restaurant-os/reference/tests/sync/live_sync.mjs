// Live sync across people, devices and the agent: open screens update on their own, no refresh.
// Four owner tabs stay open (Home, Menu, Bookings, Inbox); the agent (a2app CLI) and a manager (another
// session) make changes; each tab must show them within a few seconds. A realtime listener also records
// every "ro" message the server sends, to time the agent's task claim and completion.
//   node live_sync.mjs <app dir> <port>   (a copy seeded with tools/dev/seed_demo.mjs; its manifest.json given "port" and
//   .a2app/serve.json written so the a2app client finds it; tools/dev/live_service.mjs may run alongside)
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg] = process.argv.slice(2);
const BASE = 'http://127.0.0.1:' + portArg;
const A2 = 'C:/Users/zfoong/Desktop/agent/code/git/craftbot/runtime/agent-app/304ba3aee272a4fbfdbad41c36370d50423f4e60386d64d3c8f6395adaf0bc2d/dist/a2app.js';
const { client } = await import(pathToFileURL(path.join(appDir, 'tools', 'dev', 'api.mjs')).href);
const owner = client({ port: Number(portArg), app: appDir, owner: 'aisha@selasih-kitchen.example', password: 'selasih-demo-1' });
const mgr = client({ port: Number(portArg), app: appDir, owner: 'farid.hassan@selasih-kitchen.example', password: 'selasih-manager-1' });
const results = [];
const t = (name, ok, detail) => {
  results.push({ name, ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  ' + detail : ''));
};

function agent(...args) {
  const r = spawnSync('node', [A2, appDir, ...args], { encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  try {
    const j = JSON.parse(r.stdout);
    return j.result ?? j;
  } catch {
    return { raw: out.slice(0, 400) };
  }
}

/* ------------------------------------------------ realtime listener */
const messages = [];
const ownerTok = (await owner.login('aisha@selasih-kitchen.example', 'selasih-demo-1')).token;
const ctl = new AbortController();
(async () => {
  const res = await fetch(BASE + '/api/realtime', { headers: { Accept: 'text/event-stream' }, signal: ctl.signal });
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const ev = /^event:(.*)$/m.exec(block)?.[1]?.trim();
      const data = /^data:(.*)$/m.exec(block)?.[1]?.trim();
      if (ev === 'PB_CONNECT') {
        const id = JSON.parse(data).clientId;
        await fetch(BASE + '/api/realtime', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: ownerTok }, body: JSON.stringify({ clientId: id, subscriptions: ['ro'] }) });
      } else if (ev === 'ro') messages.push({ at: Date.now(), c: JSON.parse(data).c });
    }
  }
})().catch(() => undefined);
const heard = (name, since, ms) =>
  new Promise((resolve) => {
    const end = Date.now() + ms;
    const tick = () => {
      const m = messages.find((x) => x.at >= since && x.c.includes(name));
      if (m) return resolve(m.at - since);
      if (Date.now() > end) return resolve(-1);
      setTimeout(tick, 50);
    };
    tick();
  });

/* ------------------------------------------------ open screens */
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await ctx.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), ownerTok);
const pages = {};
for (const [k, route] of Object.entries({ home: '/home', menu: '/menu', bookings: '/bookings', inbox: '/inbox' })) {
  const p = await ctx.newPage();
  await p.goto(BASE + '/#' + route);
  await p.waitForSelector('main', { timeout: 15000 });
  pages[k] = p;
}
await new Promise((r) => setTimeout(r, 2500));
const shows = async (page, test, ms) => {
  const t0 = Date.now();
  try {
    await page.waitForFunction(test.fn, test.arg, { timeout: ms, polling: 100 });
    return Date.now() - t0;
  } catch {
    return -1;
  }
};
const text = (s) => ({ fn: (x) => document.body.innerText.includes(x), arg: s });

/* 1. The agent adds a draft item: the Menu tab shows it. */
const stamp = Date.now().toString(36).slice(-4);
const itemName = 'Sync Check Tea ' + stamp;
let s0 = Date.now();
const made = agent('items', 'items.add', '--name', itemName, '--price', '6.50', '--category', 'Drinks');
let ms = await shows(pages.menu, text(itemName), 8000);
t('agent adds a draft item: the open Menu shows it', ms >= 0, ms >= 0 ? `${ms} ms after the CLI returned (${Date.now() - s0} ms from the call)` : JSON.stringify(made).slice(0, 200));

/* 2. A manager marks a table dirty: the open Home floor shows it. */
const OUTLET = (await owner.op('outlets.list', {}, { as: 'owner' }))[0].id;
const fl = await owner.op('floor.live', { outlet: OUTLET }, { as: 'owner' });
const area = fl.areas.find((a) => a.tables > 0);
const free = fl.items.find((l) => l.kind === 'table' && l.area === area.id && l.state === 'free' && !l.check);
await mgr.op('tables.status', { table: free.id, status: 'dirty' }, { as: 'farid.hassan@selasih-kitchen.example' });
ms = await shows(pages.home, { fn: (lab) => [...document.querySelectorAll('[data-home-floor] button[aria-label]')].some((b) => b.getAttribute('aria-label').startsWith(lab + ',') && /dirty/i.test(b.getAttribute('aria-label'))), arg: free.label }, 8000);
t(`manager marks ${free.label} dirty from another session: the open Home floor shows it`, ms >= 0, ms >= 0 ? `${ms} ms` : '');

/* 3. The agent takes a phone booking: the open Bookings page shows it. */
const guest = 'Sync Guest ' + stamp;
const today = fl.now ? (await owner.op('app.shell', {}, { as: 'owner' })).today : '';
const bk = agent('bookings', 'bookings.create', '--outlet', 'Bangsar', '--day', today, '--time', '21:00', '--party', '2', '--name', guest, '--phone', '+60123456789');
ms = await shows(pages.bookings, text(guest), 8000);
t('agent takes a phone booking: the open Bookings page shows it', ms >= 0, ms >= 0 ? `${ms} ms` : JSON.stringify(bk).slice(0, 240));

/* 4. The agent proposes a sold-out: the open Inbox shows the proposal. */
const grid = await owner.op('menu.grid', { outlet: OUTLET, mode: 'dine_in' }, { as: 'owner' });
const dish = (Array.isArray(grid.items) ? grid.items : Object.values(grid.items)).find((x) => x.name === 'Teh Tarik') ?? (Array.isArray(grid.items) ? grid.items : Object.values(grid.items))[3];
const prop = agent('eighty-six', 'eighty-six.set', '--item', dish.id, '--reason', 'Sync test', '--why', 'Testing live sync');
ms = await shows(pages.inbox, text(dish.name), 8000);
t('agent proposes a sold-out: the open Inbox shows it', ms >= 0, ms >= 0 ? `${ms} ms` : JSON.stringify(prop).slice(0, 240));

/* 5. The agent claims and completes a task: the server tells open screens at once. */
await owner.op('days.ask-briefing', { outlet: OUTLET }, { as: 'owner' });
await new Promise((r) => setTimeout(r, 1500));
const next = agent('tasks', 'next');
const task = next?.task ?? next?.tasks?.[0] ?? next;
const taskId = task?.id ?? task?.taskId ?? '';
if (taskId === '') t('a task waits for the agent', false, JSON.stringify(next).slice(0, 300));
else {
  s0 = Date.now();
  agent('tasks', 'progress', taskId, '--step', 'Reading the day');
  let h = await heard('agent_requests', s0, 5000);
  t('agent claims a task: the server announces it at once', h >= 0, h >= 0 ? `${h} ms after the call began` : 'no message within 5 s');
  s0 = Date.now();
  agent('tasks', 'complete', taskId, '--summary', 'Sync test: nothing written');
  const rec = task?.payload?.day_id ?? task?.payload?.record ?? '';
  if (rec !== '') agent('agent', 'agent.ask-end', '--job', 'briefing_requested', '--record', String(rec), '--reason', 'A live-sync test, not a real request: no briefing was written.');
  h = await heard('agent_requests', s0, 5000);
  t('agent completes the task: the server announces it at once', h >= 0, h >= 0 ? `${h} ms after the call began` : 'no message within 5 s');
}

/* Clean up what the test made. */
try {
  const it = (await owner.op('items.list', { q: itemName }, { as: 'owner' }));
  const row = (Array.isArray(it) ? it : it.items).find((x) => x.name === itemName);
  if (row) await owner.call('items.delete', { item: row.id }, { as: 'owner' });
  await owner.call('tables.status', { table: free.id, status: 'free' }, { as: 'owner' });
  const day = await owner.op('bookings.day', { outlet: OUTLET }, { as: 'owner' });
  const b = day.bookings.find((x) => x.name === guest);
  if (b) await owner.call('bookings.cancel', { booking: b.id, reason: 'Sync test', notify: false }, { as: 'owner' });
  const pl = await owner.op('proposals.list', {}, { as: 'owner' });
  for (const p of (pl.proposals ?? pl.items ?? pl).filter?.((x) => x.status === 'pending' && JSON.stringify(x).includes('Sync test')) ?? []) await owner.call('proposals.dismiss', { proposal: p.id }, { as: 'owner' });
} catch (err) {
  console.log('cleanup:', err.message);
}
ctl.abort();
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\nlive sync: ${results.length - failed}/${results.length} passed; ${messages.length} realtime messages heard`);
process.exit(failed > 0 ? 1 : 0);
