// Seed a realistic Malaysian restaurant AS THE PERSON (owner and a register device),
// through the app's operations. Run: node seed.mjs [stage...]  (default: all stages)
// The app, port and state file come from RO_APP, RO_PORT and RO_STATE (defaults: the languages scratch copy).
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const HERE = 'C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros/i18n';
const APP = process.env.RO_APP ?? HERE + '/app';
const { client } = await import(pathToFileURL(APP + '/tools/dev/api.mjs').href);
const api = client({ port: Number(process.env.RO_PORT ?? 3257), app: APP });
const STATE = process.env.RO_STATE ?? HERE + '/seed-state.json';
const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
const save = () => writeFileSync(STATE, JSON.stringify(st, null, 1));
const O = { as: 'owner' };
const log = (...a) => console.log('[seed]', ...a);

const stages = process.argv.slice(2);
const want = (s) => stages.length === 0 || stages.includes(s);

// ------------------------------------------------------------ setup
if (want('setup')) {
  const r = await api.op('setup.complete', {
    business_name: 'Rumah Makan Seri Bangsar',
    service_style: 'tables',
    outlet: JSON.stringify({ name: 'Bangsar', country: 'MY', region: '14', city: 'Kuala Lumpur', address: '12 Jalan Telawi 3, Bangsar Baru, 59100 Kuala Lumpur' }),
    owner: JSON.stringify({ name: 'Aisha Rahman', email: 'owner@restaurant.test', password: 'demo-pass-1' }),
    pin: '135792',
  }, { as: 'anon' });
  api.setToken('owner@restaurant.test', r.token);
  st.setup = { keys: Object.keys(r), device_pin: r.device_pin ?? r.pin_once ?? null };
  const outlets = await api.op('outlets.list', {}, O);
  st.outlet = outlets[0].id;
  log('setup done, outlet', st.outlet, 'answer keys', Object.keys(r).join(','));
  save();
}

// ------------------------------------------------------------ menu
const MENU = {
  'Rice & Noodles': [
    ['Nasi Lemak Ayam Goreng', '18.90', ['peanuts', 'fish', 'eggs'], true],
    ['Nasi Goreng Kampung', '15.90', ['fish', 'eggs', 'crustaceans'], true],
    ['Char Kway Teow', '16.90', ['eggs', 'crustaceans', 'soy'], true],
    ['Mee Goreng Mamak', '14.90', ['eggs', 'gluten', 'soy'], true],
    ['Nasi Kerabu', '17.90', ['fish'], true],
  ],
  'Curries & Mains': [
    ['Rendang Daging', '24.90', [], false],
    ['Ayam Masak Merah', '19.90', [], false],
    ['Kari Kepala Ikan', '38.00', ['fish'], false],
    ['Sambal Udang', '28.90', ['crustaceans'], false],
    ['Sayur Lodeh', '13.90', ['soy'], false],
  ],
  'Small Plates': [
    ['Satay Ayam (6 sticks)', '14.00', ['peanuts'], false],
    ['Roti Canai', '4.50', ['gluten', 'milk'], false],
    ['Popiah Basah', '9.90', ['gluten', 'peanuts'], false],
    ['Rojak Buah', '10.90', ['peanuts', 'crustaceans'], false],
    ['Kuih Platter', '12.00', ['milk', 'eggs'], false],
  ],
  Drinks: [
    ['Teh Tarik', '4.50', ['milk'], false],
    ['Kopi O', '3.80', [], false],
    ['Sirap Bandung', '5.50', ['milk'], false],
    ['Limau Ais', '4.90', [], false],
    ['Air Kelapa Muda', '8.90', [], false],
  ],
  Desserts: [
    ['Cendol', '7.90', ['milk'], false],
    ['ABC (Ais Kacang)', '8.90', ['milk', 'peanuts'], false],
    ['Pisang Goreng', '6.90', ['gluten'], false],
    ['Sago Gula Melaka', '7.50', [], false],
    ['Pulut Hitam', '6.50', ['milk'], false],
  ],
};

if (want('menu')) {
  const al = await api.op('allergens.list', {}, O);
  st.allergen_list = al;
  log('allergens.list', JSON.stringify(al).slice(0, 600));
  const codes = new Set((al.allergens ?? al.items ?? al).map?.((a) => a.code) ?? []);
  const g = await api.op('modifiers.add-group', {
    name: 'Spice level', kitchen_name: 'SPICE', min: 1, max: 1, free: 0,
    options: JSON.stringify([
      { name: 'Mild', price: '0.00', kitchen_label: 'MILD', default: true },
      { name: 'Medium', price: '0.00', kitchen_label: 'MED' },
      { name: 'Extra pedas', price: '0.00', kitchen_label: 'XHOT' },
    ]),
  }, O);
  const g2 = await api.op('modifiers.add-group', {
    name: 'Add on', kitchen_name: 'ADD', min: 0, max: 3, free: 0,
    options: JSON.stringify([
      { name: 'Telur mata (fried egg)', price: '2.00', kitchen_label: '+EGG', allergens: ['eggs'] },
      { name: 'Extra sambal', price: '1.50', kitchen_label: '+SAMBAL', allergens: ['fish'] },
      { name: 'Extra ayam', price: '6.00', kitchen_label: '+AYAM' },
    ]),
  }, O);
  st.groups = { spice: g.id ?? g.group?.id, addon: g2.id ?? g2.group?.id };
  log('groups', JSON.stringify(st.groups), Object.keys(g).join(','));
  st.items = {};
  for (const [cat, rows] of Object.entries(MENU)) {
    for (const [name, price, allergens, spicy] of rows) {
      const tax_class = cat === 'Drinks' ? 'drink' : 'food';
      const al2 = codes.size ? allergens.filter((c) => codes.has(c)) : allergens;
      const r = await api.op('items.add', {
        name, category: cat, price, tax_class, allergens: JSON.stringify(al2),
        modifier_groups: JSON.stringify(spicy ? [st.groups.spice, st.groups.addon] : []),
        status: 'live',
      }, O);
      st.items[name] = r.id ?? r.item?.id;
    }
  }
  log('items', Object.keys(st.items).length);
  save();
}

// ------------------------------------------------------------ floor: 8 tables
if (want('floor')) {
  const areas = await api.op('areas.list', { outlet: st.outlet }, O);
  log('areas', JSON.stringify(areas).slice(0, 400));
  const list = Array.isArray(areas) ? areas : areas.areas;
  const area = list[0];
  const fi = await api.op('floor.items', { outlet: st.outlet, area: area.id }, O);
  const version = fi.version ?? fi.area?.version;
  const edits = [];
  const seats = [2, 2, 4, 4, 4, 4, 6, 8];
  seats.forEach((s, i) => edits.push({ op: 'add', kind: 'table', label: 'T' + (i + 1), shape: s >= 6 ? 'rect' : 'round', seats: s, x: 100 + (i % 4) * 200, y: 100 + Math.floor(i / 4) * 220 }));
  const r = await api.op('floor.save', { area: area.id, expected_version: version, edits: JSON.stringify(edits) }, O);
  log('floor.save', JSON.stringify(r).slice(0, 300));
  const tl = await api.op('tables.list', { outlet: st.outlet }, O);
  const tlist = Array.isArray(tl) ? tl : tl.tables;
  st.tables = Object.fromEntries(tlist.map((t) => [t.label, t.id]));
  log('tables', JSON.stringify(st.tables));
  save();
}

// ------------------------------------------------------------ staff
if (want('staff')) {
  const people = [
    ['Farid Hassan', 'Farid', 'manager', '4811'],
    ['Mei Ling Tan', 'Mei Ling', 'server', '4822'],
    ['Ravi Kumar', 'Ravi', 'cook', '4833'],
    ['Nurul Izzah', 'Nurul', 'cashier', '4844'],
  ];
  st.staff = {};
  for (const [name, display_name, role, pin] of people) {
    const r = await api.op('staff.add', { name, display_name, role, pin, phone: '+6012' + pin + '000', pay: JSON.stringify({ type: 'hourly', rate_minor: 1200, currency: 'MYR' }) }, O);
    st.staff[display_name] = { id: r.id ?? r.staff?.id, pin, role };
  }
  log('staff', JSON.stringify(st.staff));
  save();
}

// ------------------------------------------------------------ fix soy allergens (first run used a wrong code)
if (stages.includes('fixsoy')) {
  for (const [cat, rows] of Object.entries(MENU)) for (const [name, , allergens] of rows) {
    if (!allergens.includes('soy')) continue;
    const r = await api.op('items.update', { item: st.items[name], allergens: JSON.stringify(allergens) }, O);
    log('fixsoy', name, JSON.stringify(r).slice(0, 120));
  }
}

// ------------------------------------------------------------ register: two trading days of sales
let SPICE, ADDON;
async function loadGroups() { const m = await api.op('modifiers.list', {}, O); const f = (n) => { const g = m.groups.find((x) => x.name === n); return { group: g.id, opts: g.options.map((o) => o.id) }; }; SPICE = f('Spice level'); ADDON = f('Add on'); }
const SPICY = new Set(MENU['Rice & Noodles'].map((r) => r[0]));
let seedRand = 7;
const rnd = (n) => { seedRand = (seedRand * 9301 + 49297) % 233280; return Math.floor((seedRand / 233280) * n); };
const pick = (a) => a[rnd(a.length)];

async function sellDay(label, count, staffName) {
  seedRand = label === 'day1' ? 7 : 101;
  await loadGroups();
  if (st.reg) api.devices.set('register', Object.assign({}, st.reg, { session: '' }));
  const reg = await api.device('register');
  st.reg = { id: reg.id, token: reg.token, outlet: reg.outlet, kind: reg.kind }; save();
  const u = await api.unlock('register', st.staff[staffName].id, st.staff[staffName].pin);
  if (u.status !== 200) throw new Error('unlock ' + JSON.stringify(u.body));
  const D = { as: 'device:register' };
  const cur = await api.call('shifts.current', { outlet: st.outlet }, D);
  let shift = cur.body && cur.body.shift && cur.body.shift.status === 'open' ? cur.body.shift : null;
  if (!shift) {
    const o = await api.op('shifts.open', { outlet: st.outlet, float: JSON.stringify({ 5000: 2, 1000: 5, 500: 6, 100: 20 }) }, D);
    shift = o.shift ?? o;
    log(label, 'shift opened', shift.id);
  }
  const tableIds = Object.values(st.tables);
  const names = Object.keys(st.items);
  const tenders = ['card', 'cash', 'duitnow_qr', 'tng', 'card', 'cash', 'grabpay'];
  let total = 0;
  for (let i = 0; i < count; i++) {
    const covers = 1 + rnd(5);
    const lines = [];
    for (let c = 0; c < covers; c++) {
      const main = pick(names.filter((n) => !MENU.Drinks.some((r) => r[0] === n) && !MENU.Desserts.some((r) => r[0] === n)));
      const ln = { item: st.items[main], qty: 1, seat: c + 1 };
      if (SPICY.has(main)) { ln.mods = [{ group: SPICE.group, option: pick(SPICE.opts) }]; if (rnd(3) === 0) ln.mods.push({ group: ADDON.group, option: pick(ADDON.opts) }); }
      lines.push(ln);
      lines.push({ item: st.items[pick(MENU.Drinks.map((r) => r[0]))], qty: 1, seat: c + 1 });
      if (rnd(3) === 0) lines.push({ item: st.items[pick(MENU.Desserts.map((r) => r[0]))], qty: 1, seat: c + 1 });
    }
    const takeaway = i % 5 === 4;
    const open = await api.op('checks.open', takeaway ? { outlet: st.outlet, mode: 'takeaway', name: 'Walk-in ' + (i + 1), lines: JSON.stringify(lines) } : { outlet: st.outlet, mode: 'dine_in', table: tableIds[i % tableIds.length], covers, lines: JSON.stringify(lines) }, D);
    const check = open.check ?? open;
    await api.op('checks.fire', { check: check.id }, D);
    const g = await api.op('checks.get', { check: check.id }, D);
    const due = g.balance_minor ?? g.total_minor;
    if (i === 0) log(label, 'check keys', Object.keys(g).join(','), JSON.stringify(g.totals ?? g.check?.totals ?? {}).slice(0, 300));
    const tender = pick(tenders);
    const pay = tender === 'cash' ? [{ tender: 'cash', tendered_minor: Math.ceil(due / 1000) * 1000 }] : [{ tender, amount_minor: due }];
    const p = await api.op('checks.pay', { check: check.id, payments: JSON.stringify(pay), key: label + '-' + i }, D);
    total += due;
    if (i === 0) log(label, 'pay answer keys', Object.keys(p).join(','));
  }
  log(label, count, 'checks paid, total minor', total);
  const x = await api.op('shifts.x', { shift: shift.id }, O);
  const expected = x.report?.expected_minor ?? x.report?.cash?.expected_minor;
  log(label, 'x keys', Object.keys(x).join(','), 'expected', expected);
  return { shift, expected, D };
}

if (want('day1')) {
  const { shift, expected, D } = await sellDay('day1', Number(process.env.DAY1_COUNT ?? 15), 'Nurul');
  const c = await api.op('shifts.close', { shift: shift.id, counted_minor: expected }, D);
  log('day1 shift closed', JSON.stringify(c).slice(0, 200));
  const d = await api.op('days.close', { outlet: st.outlet }, O);
  log('day1 closed', JSON.stringify(d).slice(0, 300));
  save();
}
if (want('day2')) {
  const { shift, expected, D } = await sellDay('day2', 15, 'Farid');
  const c = await api.op('shifts.close', { shift: shift.id, counted_minor: expected }, D);
  log('day2 shift closed', JSON.stringify(c).slice(0, 200));
  save();
}

// ------------------------------------------------------------ bookings: a booking shift setup
if (want('bookings')) {
  const r = await api.op('booking-shifts.defaults', { outlet: st.outlet }, O);
  log('booking-shifts.defaults', JSON.stringify(r).slice(0, 300));
}

// ------------------------------------------------------------ guests with consent
if (want('guests')) {
  const people = [
    ['Siti Aminah', '0123456001', 'siti.aminah@example.my', ['sms', 'email']],
    ['Jason Wong', '0167788002', 'jason.wong@example.my', ['whatsapp']],
    ['Priya Nair', '0198812003', 'priya.nair@example.my', ['email']],
  ];
  st.guests = {};
  for (const [name, phone, email, chans] of people) {
    const g = await api.op('guests.upsert', { name, phone, email, outlet: st.outlet, source: 'walk_in' }, O);
    const id = g.id ?? g.guest?.id;
    st.guests[name] = id;
    for (const channel of chans) {
      await api.op('consent.grant', { guest: id, channel, purpose: 'marketing', source: 'At the register', wording: 'Can we send you our offers and new dishes? Reply STOP any time.', proof: 'Recorded by Nurul at the register', outlet: st.outlet }, O);
    }
  }
  await api.op('guests.update', { guest: st.guests['Priya Nair'], allergies: JSON.stringify({ codes: ['peanuts'], note: 'severe' }) }, O);
  log('guests', JSON.stringify(st.guests));
  save();
}

// ------------------------------------------------------------ review source
if (want('reviews')) {
  const r = await api.op('reviews.source-save', { outlet: st.outlet, platform: 'google', name: 'Google Maps', public_url: 'https://g.page/r/seri-bangsar/review', listing_url: 'https://maps.google.com/?cid=1234567890', active: true }, O);
  st.review_source = r.id ?? r.source?.id;
  log('review source', JSON.stringify(r).slice(0, 300));
  save();
}

// ------------------------------------------------------------ suppliers, stock, recipes
if (want('stock')) {
  const s1 = await api.op('suppliers.add', { name: 'Pasar Borong Selayang Fresh', contact: 'Encik Rahim', phone: '+60123334455', whatsapp: '+60123334455', order_channel: 'whatsapp', lead_days: 1, order_days: JSON.stringify([1, 3, 5]), min_order: '150.00', terms: 'COD' }, O);
  const s2 = await api.op('suppliers.add', { name: 'Mydin Wholesale Dry Goods', contact: 'Ms Lee', phone: '+60355556666', email: 'orders@mydin-wholesale.example.my', order_channel: 'email', lead_days: 2, order_days: JSON.stringify([2, 4]), min_order: '300.00', terms: '30 days' }, O);
  st.suppliers = { fresh: s1.id ?? s1.supplier?.id, dry: s2.id ?? s2.supplier?.id };
  log('suppliers', JSON.stringify(st.suppliers), Object.keys(s1).join(','));
  const items = [
    // name, kind, category, unit, cost, storage, par, reorder, supplier, pack, pack_qty, price, allergens
    ['Chicken thigh', 'ingredient', 'meat', 'kg', '14.50', 'walk-in', 20, 8, 'fresh', 'Box 10 kg', 10, '145.00', []],
    ['Beef topside', 'ingredient', 'meat', 'kg', '38.00', 'walk-in', 10, 4, 'fresh', 'Pack 5 kg', 5, '190.00', []],
    ['Prawns (medium)', 'ingredient', 'seafood', 'kg', '42.00', 'freezer', 6, 2, 'fresh', 'Box 2 kg', 2, '84.00', ['crustaceans']],
    ['Coconut milk', 'ingredient', 'dairy', 'l', '9.00', 'dry', 12, 5, 'dry', 'Case 12 x 1 l', 12, '108.00', []],
    ['Jasmine rice', 'ingredient', 'dry goods', 'kg', '4.20', 'dry', 50, 20, 'dry', 'Bag 10 kg', 10, '42.00', []],
    ['Ikan bilis', 'ingredient', 'dry goods', 'kg', '36.00', 'dry', 3, 1, 'dry', 'Pack 1 kg', 1, '36.00', ['fish']],
    ['Roasted peanuts', 'ingredient', 'dry goods', 'kg', '16.00', 'dry', 4, 1.5, 'dry', 'Pack 1 kg', 1, '16.00', ['peanuts']],
    ['Eggs', 'ingredient', 'dairy', 'each', '0.45', 'walk-in', 180, 60, 'fresh', 'Tray 30', 30, '13.50', ['eggs']],
    ['Sambal base', 'ingredient', 'dry goods', 'kg', '22.00', 'walk-in', 5, 2, 'dry', 'Tub 2 kg', 2, '44.00', ['fish']],
    ['Evaporated milk', 'ingredient', 'dairy', 'l', '7.50', 'dry', 10, 4, 'dry', 'Case 12 x 0.39 l', 4.68, '35.10', ['milk']],
  ];
  st.stock = {};
  for (const [name, kind, category, count_unit, cost, storage, par, reorder_at, sup, pack, pack_qty, supplier_price, allergens] of items) {
    const r = await api.op('stock-edit.add', { name, kind, category, count_unit, cost, storage, par, reorder_at, outlet: st.outlet, supplier: st.suppliers[sup], pack, pack_qty, supplier_price, allergens: JSON.stringify(allergens) }, O);
    st.stock[name] = r.id ?? r.item?.id;
  }
  log('stock', JSON.stringify(st.stock).slice(0, 300));
  // a count so on hand is realistic: some items under their reorder point
  const onhand = { 'Chicken thigh': 6, 'Beef topside': 7, 'Prawns (medium)': 1.5, 'Coconut milk': 9, 'Jasmine rice': 18, 'Ikan bilis': 2, 'Roasted peanuts': 1, Eggs: 75, 'Sambal base': 3, 'Evaporated milk': 3 };
  const c = await api.op('counts.start', { outlet: st.outlet, name: 'Opening count' }, O);
  const cid = c.id ?? c.count?.id;
  const sheet = await api.op('counts.get', { count: cid }, O);
  const lineList = sheet.lines ?? (sheet.count && sheet.count.lines) ?? [];
  const units = Object.fromEntries(lineList.map((l) => [l.stock_item, l.count_unit ?? l.unit]));
  const unitOf = (n) => units[st.stock[n]] ?? items.find((i) => i[0] === n)[3];
  await api.op('counts.enter', { count: cid, lines: JSON.stringify(Object.entries(onhand).map(([n, q]) => ({ stock_item: st.stock[n], parts: [{ unit: unitOf(n), qty: q }] }))) }, O);
  const p = await api.op('counts.post', { count: cid }, O);
  log('count posted', JSON.stringify(p).slice(0, 200));
  const rec = [
    ['Nasi Lemak Ayam Goreng', [['Jasmine rice', 0.12, 'kg'], ['Coconut milk', 0.05, 'l'], ['Chicken thigh', 0.2, 'kg'], ['Ikan bilis', 0.015, 'kg'], ['Roasted peanuts', 0.015, 'kg'], ['Eggs', 1, 'each'], ['Sambal base', 0.04, 'kg']]],
    ['Rendang Daging', [['Beef topside', 0.18, 'kg'], ['Coconut milk', 0.08, 'l'], ['Jasmine rice', 0.12, 'kg']]],
    ['Teh Tarik', [['Evaporated milk', 0.04, 'l']]],
  ];
  for (const [item, lines] of rec) {
    const r = await api.op('recipes.save', { item: st.items[item], yield_qty: 1, status: 'live', outlet: st.outlet, lines: JSON.stringify(lines.map(([n, qty, unit]) => ({ stock_item: st.stock[n], qty, unit }))) }, O);
    log('recipe', item, JSON.stringify(r).slice(0, 160));
  }
  save();
}

// ------------------------------------------------------------ this week's schedule
if (want('schedule')) {
  // week of 2026-11-16 (Monday) to 2026-11-22
  const days = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'];
  const plan = [
    ['Farid', '10:00', '19:00', [0, 1, 2, 3, 4]],
    ['Mei Ling', '16:00', '23:00', [1, 2, 3, 4, 5, 6]],
    ['Ravi', '09:00', '17:00', [0, 1, 3, 4, 5]],
    ['Nurul', '11:00', '20:00', [2, 3, 4, 5, 6]],
  ];
  let n = 0;
  for (const [who, start, end, dIdx] of plan) for (const d of dIdx) {
    await api.op('roster.add', { outlet: st.outlet, staff: st.staff[who].id, day: days[d], start, end }, O);
    n++;
  }
  const p = await api.call('schedule.publish', { outlet: st.outlet, week: days[0] }, O);
  log('roster shifts', n, 'publish', p.status, JSON.stringify(p.body).slice(0, 300));
  save();
}
