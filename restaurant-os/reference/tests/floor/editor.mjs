// Floor editor gestures in a real browser (BUILD_SPEC 14.3), each checked
// through the API afterwards: add by drag, add by tap, move (with measured
// smoothness), resize, rotate, box select, shift-click, restack in Layers,
// lock, hide, rename, undo and redo, duplicate, delete, arrow nudge, areas.
//   node editor.mjs <app dir> <port>   (on a freshly reset database)
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import { t, done, sleep } from './harness.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3259);
const BASE = `http://127.0.0.1:${port}`;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });

const s = await api.setup();
const outlet = s.outlet.id;
const token = s.token;
const items = async () => (await api.op('floor.items', { outlet }, { as: 'owner' })).items;
const byLabel = async (label) => (await items()).find((x) => x.label === label);
const settle = () => sleep(1300);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
await page.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), token);
await page.goto(`${BASE}/#/service/edit`, { waitUntil: 'load' });
await page.waitForSelector('[role="application"]');
await sleep(600);

const canvas = page.locator('[role="application"]');
const box = await canvas.boundingBox();
/** The canvas view: { z, x, y } from the world layer's transform. */
const view = async () =>
  page.evaluate(() => {
    const w = document.querySelector('[role="application"] > div');
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(w.style.transform);
    return { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) };
  });
/** Screen point of a room point. */
const screen = async (wx, wy) => {
  const v = await view();
  return { x: box.x + v.x + wx * v.z, y: box.y + v.y + wy * v.z };
};
const centreOf = async (id) => {
  const r = await page.locator(`[data-id="${id}"]`).boundingBox();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};

// 1. Add a round table by dragging it from the palette onto the floor.
const roundTile = page.getByRole('button', { name: 'Add Round' });
const rt = await roundTile.boundingBox();
const drop = await screen(400, 300);
await page.mouse.move(rt.x + rt.width / 2, rt.y + rt.height / 2);
await page.mouse.down();
for (let i = 1; i <= 12; i++) await page.mouse.move(rt.x + rt.width / 2 + ((drop.x - rt.x - rt.width / 2) * i) / 12, rt.y + rt.height / 2 + ((drop.y - rt.y - rt.height / 2) * i) / 12);
await page.mouse.up();
await settle();
let list = await items();
let t1 = list.find((x) => x.label === 'T1');
t('drag from the palette adds a round table T1 where it was dropped', list.length === 1 && t1 && t1.shape === 'round' && Math.abs(t1.x + t1.w / 2 - 400) <= 10 && Math.abs(t1.y + t1.h / 2 - 300) <= 10, list);

// 2. Tap a square: it lands in the middle of the view.
await page.getByRole('button', { name: 'Add Square' }).click();
await settle();
list = await items();
const t2 = list.find((x) => x.label === 'T2');
t('tap on a palette shape adds T2', list.length === 2 && t2 && t2.shape === 'square', list.map((x) => x.label));

// 3. Move T1 with snap off, measuring the pointer-to-table offset each frame.
await page.getByRole('button', { name: 'Snap' }).click();
const c1 = await centreOf(t1.id);
await page.mouse.move(c1.x, c1.y);
await page.mouse.down();
let worst = 0;
let first = null;
for (let i = 1; i <= 30; i++) {
  const px = c1.x + i * 7;
  const py = c1.y + i * 3;
  await page.mouse.move(px, py);
  const c = await centreOf(t1.id);
  // The lifted table grows 2% about its centre, so the centre stays put under the pointer.
  const off = { x: c.x - px, y: c.y - py };
  if (first === null) first = off;
  worst = Math.max(worst, Math.hypot(off.x - first.x, off.y - first.y));
}
await page.mouse.up();
await settle();
t('drag smoothness: the table stays within 2 px of the pointer', worst < 2, { worst });
const v1 = await view();
const moved = await byLabel('T1');
t('move saved: T1 moved by the drag distance', Math.abs(moved.x - t1.x - Math.round(210 / v1.z)) <= 2 && Math.abs(moved.y - t1.y - Math.round(90 / v1.z)) <= 2, { before: t1, after: moved, z: v1.z });
await page.getByRole('button', { name: 'Snap' }).click();

// 4. Resize T2 from its south-east handle.
const c2 = await centreOf(t2.id);
await page.mouse.click(c2.x, c2.y);
await sleep(150);
const se = await page.locator('[data-handle="se"]').boundingBox();
await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
await page.mouse.down();
const z = (await view()).z;
for (let i = 1; i <= 10; i++) await page.mouse.move(se.x + se.width / 2 + (60 * z * i) / 10, se.y + se.height / 2 + (30 * z * i) / 10);
await page.mouse.up();
await settle();
const r2 = await byLabel('T2');
t('resize: T2 is 60 cm wider and 30 cm deeper, its top left kept', r2.w === t2.w + 60 && r2.h === t2.h + 30 && r2.x === t2.x && r2.y === t2.y, { before: t2, after: r2 });

// 5. Turn T2 a quarter with the round handle (15 degree steps).
const rot = await page.locator('[data-handle="rot"]').boundingBox();
const c2b = await centreOf(t2.id);
await page.mouse.move(rot.x + rot.width / 2, rot.y + rot.height / 2);
await page.mouse.down();
for (let i = 1; i <= 12; i++) {
  const a = (-90 + (90 * i) / 12) * (Math.PI / 180);
  await page.mouse.move(c2b.x + Math.cos(a) * 120, c2b.y + Math.sin(a) * 120);
}
await page.mouse.up();
await settle();
const rr = await byLabel('T2');
t('rotate: T2 turned to 90 degrees', rr.rotation === 90, rr);

// 6. Box select both tables, then shift-click one out.
const a0 = await screen(-30, -30);
const v6 = await view();
await page.mouse.move(box.x + 8, box.y + 8);
await page.mouse.down();
await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20, { steps: 6 });
await page.mouse.up();
await sleep(200);
let selText = await page.locator('aside').last().innerText();
t('box select picks both tables', selText.toLowerCase().includes('2 selected'), selText.slice(0, 80));
await page.keyboard.down('Shift');
const c1b = await centreOf(t1.id);
await page.mouse.click(c1b.x, c1b.y);
await page.keyboard.up('Shift');
await sleep(200);
selText = await page.locator('aside').last().innerText();
t('shift-click takes one out of the selection', !selText.toLowerCase().includes('selected') && selText.includes('T2'), selText.slice(0, 120));
void a0;
void v6;

// 7. Arrow keys nudge (one undo step for the burst).
const beforeNudge = await byLabel('T2');
await page.locator('[role="application"]').focus();
for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
await settle();
const nudged = await byLabel('T2');
t('arrow keys nudge T2 by 3 grid steps', nudged.x === beforeNudge.x + 30, { before: beforeNudge.x, after: nudged.x });
await page.getByRole('button', { name: 'Undo' }).click();
await settle();
t('one undo takes back the whole nudge burst', (await byLabel('T2')).x === beforeNudge.x);
await page.getByRole('button', { name: 'Redo' }).click();
await settle();
t('redo puts the nudge back', (await byLabel('T2')).x === beforeNudge.x + 30);

// 8. Add a wall, then restack it to the top through the Layers list.
await page.getByRole('button', { name: 'Add Wall' }).click();
await settle();
list = await items();
const wall = list.find((x) => x.kind === 'wall');
// Shift and the arrow keys take it 50 cm a press, well away from the tables.
await page.locator('[role="application"]').focus();
for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowDown');
await settle();
t('shift and arrow nudge the wall 50 cm a press', (await items()).find((x) => x.id === wall.id).y === wall.y + 400);
// Send the wall to the back first so the drag has somewhere to go.
await page.getByRole('button', { name: 'Send to back' }).click();
await settle();
const rows = page.locator('[data-row]');
const n = await rows.count();
const lastGrip = rows.nth(n - 1).getByRole('button', { name: 'Drag to restack' });
const gb = await lastGrip.boundingBox();
const firstRow = await rows.nth(0).boundingBox();
await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
await page.mouse.down();
await page.mouse.move(gb.x + gb.width / 2, firstRow.y + 2, { steps: 10 });
await page.mouse.up();
await settle();
list = await items();
const zs = list.map((x) => x.z);
t('restack: the wall dragged to the top of Layers is on top', list.find((x) => x.id === wall.id).z === Math.max(...zs), list.map((x) => x.kind + ':' + x.z));

// 9. Lock T1 in Layers; a drag on it then moves nothing.
const t1row = page.locator(`[data-row="${t1.id}"]`);
await t1row.hover();
await t1row.getByRole('button', { name: 'Lock' }).click();
await settle();
t('lock saved', (await byLabel('T1')).locked === true);
const diag = async () => ({ badge: await page.locator('[role="status"]').first().innerText().catch(() => ''), undo: await page.getByRole('button', { name: 'Undo' }).isDisabled(), body: (await page.locator('body').innerText()).slice(-300), errors: errors.slice(-5) });
console.log('before undo', JSON.stringify(await diag()));
await page.getByRole('button', { name: 'Undo' }).click();
await settle();
t('undo unlocks T1', (await byLabel('T1')).locked === false, await diag());
await page.getByRole('button', { name: 'Redo' }).click();
await settle();
t('redo locks T1 again', (await byLabel('T1')).locked === true);
const lockedBefore = await byLabel('T1');
await page.keyboard.press('Escape');
await sleep(100);
const cl = await centreOf(t1.id);
await page.mouse.move(cl.x, cl.y);
await page.mouse.down();
await page.mouse.move(cl.x + 80, cl.y + 40, { steps: 6 });
await page.mouse.up();
await settle();
const lockedAfter = await byLabel('T1');
t('a locked table does not move', lockedAfter.x === lockedBefore.x && lockedAfter.y === lockedBefore.y);

// 10. Rename T2 by double-click in Layers.
await page.locator(`[data-row="${t2.id}"]`).dblclick();
const ren = page.getByRole('textbox', { name: 'Rename' });
t('double-click opens the name in Layers', (await ren.count()) === 1);
await ren.fill('Window 2');
await ren.press('Enter');
await settle();
t('rename in Layers saved', (await items()).some((x) => x.id === t2.id && x.label === 'Window 2'), await items());

// 11. Duplicate with Ctrl D, then delete it with the Delete key.
await page.locator(`[data-row="${t2.id}"]`).click();
await page.keyboard.press('Control+d');
await settle();
list = await items();
const copy = list.find((x) => x.kind === 'table' && x.id !== t1.id && x.id !== t2.id);
t('Ctrl D duplicates Window 2 as the next free table number (T2)', copy !== undefined && copy.label === 'T2' && copy.x === (await byLabel('Window 2')).x + 20, list.map((x) => x.label));
await page.keyboard.press('Delete');
await settle();
t('Delete removes the copy', !(await items()).some((x) => x.id === copy.id));
await page.getByRole('button', { name: 'Undo' }).click();
await settle();
t('undo brings the deleted copy back (same id)', (await items()).some((x) => x.id === copy.id));

// 12. Hide the wall.
const wrow = page.locator(`[data-row="${wall.id}"]`);
await wrow.hover();
await wrow.getByRole('button', { name: 'Hide' }).click();
await settle();
t('hide saved', (await items()).find((x) => x.id === wall.id).hidden === true);

// 13. Add an area, draw in it, come back.
await page.getByRole('button', { name: 'Add area' }).click();
await page.getByRole('dialog', { name: 'Add area' }).getByRole('textbox').fill('Patio');
await page.getByRole('button', { name: 'Add area' }).last().click();
await sleep(1200);
const areas = await api.op('areas.list', { outlet }, { as: 'owner' });
t('area added and opened', areas.some((a) => a.name === 'Patio'), areas);
await page.getByRole('button', { name: 'Add Booth' }).click();
await settle();
const patio = areas.find((a) => a.name === 'Patio');
const pItems = (await api.op('floor.items', { outlet, area: patio.id }, { as: 'owner' })).items;
t('a booth on the patio', pItems.length === 1 && pItems[0].shape === 'booth' && pItems[0].label === 'T3', pItems);
await page.getByRole('tab', { name: 'Main' }).click();
await sleep(900);
t('back on Main: its layers are there', (await page.locator('[data-row]').count()) === 4);

// 14. Done saves and goes to the floor.
await page.getByRole('button', { name: 'Done' }).click();
await sleep(1200);
t('Done opens the floor', page.url().endsWith('#/service'));
const errs = errors.filter((e) => !/status of 40[49]/.test(e));
t('no console errors', errs.length === 0, errs);
await browser.close();
done('floor editor');
