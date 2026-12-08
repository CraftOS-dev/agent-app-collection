// After flows.mjs: a few records the screenshots need open (a draft order, a sent
// order to receive, an invoice read by the agent with a price alert).
//   node shotprep.mjs <app dir> <port>
import { open, upload } from './common.mjs';
import zlib from 'node:zlib';

const [appDir, portArg] = process.argv.slice(2);
const { api, base } = await open(appDir, Number(portArg || 3249));
const O = { as: 'owner' };
const A = { as: 'agent' };
await api.login('owner@restaurant.test', 'demo-pass-1');
const outlets = await api.op('outlets.list', {}, O);
const outlet = outlets[0].id;
const sups = (await api.op('suppliers.list', { outlet }, O)).suppliers;
const sup = (n) => sups.find((s) => s.name === n).id;
const items = (await api.op('stock.items', { outlet }, O)).items;
const item = (n) => items.find((s) => s.name === n).id;

await api.op('suppliers.update', { supplier: sup('Meat Co'), contact: 'Ravi', phone: '+60 3 7710 2200', lead_days: 2, min_order: '200.00', terms: '30 days' }, O);
await api.op('suppliers.item-save', { supplier: sup('Green Farm'), item: item('Lettuce'), pack: 'Box of 6', pack_qty: 6, price: '7.20' }, O);
await api.op('suppliers.item-save', { supplier: sup('Green Farm'), item: item('Cherry tomatoes'), pack: 'Tray 2 kg', pack_qty: 2, price: '15.00' }, O);
const draft = await api.op('orders.draft', { supplier: sup('Green Farm'), outlet, lines: JSON.stringify([{ item: item('Tomatoes'), qty_packs: 2, reason: 'Weekend covers up 20%' }, { item: item('Lettuce'), qty_packs: 3 }, { item: item('Cherry tomatoes'), qty_packs: 1 }]) }, A);
console.log('draft', draft.id);
const sent = await api.op('orders.draft', { supplier: sup('Meat Co'), outlet, lines: JSON.stringify([{ item: item('Beef mince'), qty_packs: 3 }, { item: item('Beef trim'), qty_packs: 1 }]) }, O);
await api.op('orders.approve', { order: sent.id }, O);
await api.op('orders.mark-sent', { order: sent.id, via: 'email' }, O);
console.log('sent', sent.id);

// A small PNG (an invoice photo stand-in drawn from bytes).
function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const line = y % 24 < 2 && y > 40;
      const v = line ? 200 : 250;
      raw[o] = v;
      raw[o + 1] = v;
      raw[o + 2] = v;
    }
  }
  const crc = (buf) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const up = await upload(api, base, 'invoices.upload', { outlet, supplier: sup('Green Farm') }, 'invoice-green-farm.png', 'image/png', png(420, 560));
console.log('invoice', up.status, up.body.id);
await api.op('invoices.read', { invoice: up.body.id, number: 'GF-20419', day: '2026-11-18', total: '133.20', lines: JSON.stringify([{ name: 'Tomatoes case 6 kg', qty: 2, pack: 'Case 6 kg', price: '27.60' }, { name: 'Lettuce box of 6', qty: 3, pack: 'Box of 6', price: '7.20' }, { name: 'Cherry tomatoes tray', qty: 1, pack: 'Tray 2 kg', price: '15.00' }, { name: 'Basil bunch', qty: 4, pack: 'Bunch', price: '3.00' }]) }, A);
const inv = await api.op('invoices.get', { invoice: up.body.id }, O);
const tomLink = inv.guide.find((g) => g.item_name === 'Tomatoes');
await api.op('invoices.match', { invoice: up.body.id, lines: JSON.stringify([{ key: inv.lines[0].key, supplier_item: tomLink.id }]) }, O);
console.log('ready');
