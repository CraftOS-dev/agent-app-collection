// Shared test helpers of the channels builder: the client, the mock, the hook route, the test menu.
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const APPDIR = process.argv[2];
const api0 = await import('file:///' + join(APPDIR, 'tools', 'dev', 'api.mjs').replace(/\\/g, '/'));

export function make(port) {
  const api = api0.client({ port, app: APPDIR });
  let mockPort = '';
  try {
    mockPort = readFileSync(join(here, 'mock.port'), 'utf8').trim();
  } catch {
    mockPort = '';
  }
  const MOCK = 'http://127.0.0.1:' + mockPort;
  const mock = {
    url: MOCK,
    calls: async () => (await fetch(MOCK + '/_calls')).json(),
    reset: async () => fetch(MOCK + '/_reset', { method: 'POST' }),
    fail: async (x) => fetch(MOCK + '/_fail', { method: 'POST', body: JSON.stringify(x) }),
  };
  async function hook(ch, body, headers = {}, action = '', method = 'POST') {
    const raw = typeof body === 'string' ? body : JSON.stringify(body);
    const r = await fetch(api.base + '/api/channels/hook/' + ch + (action ? '/' + action : ''), { method, headers: Object.assign({ 'content-type': 'application/json' }, headers), body: method === 'GET' ? undefined : raw });
    const text = await r.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: r.status, body: json };
  }
  const hmac = (secret, raw) => crypto.createHmac('sha256', secret).update(raw).digest('hex');
  return { api, mock, hook, hmac };
}

/** The test menu, through the menu module's own operations; PLUs for the platforms. */
export async function seedMenu(api, outlet) {
  const o = { as: 'owner' };
  const st = await api.op('stations.list', { outlet }, o);
  const list = st.stations ?? st;
  const kitchen = list.find((s) => s.kind === 'prep');
  const bar = list.find((s) => s.kind === 'bar');
  const cat = {};
  for (const [name, station, course] of [
    ['Starters', kitchen.id, 'starters'],
    ['Mains', kitchen.id, 'mains'],
    ['Desserts', kitchen.id, 'desserts'],
    ['Drinks', bar.id, 'drinks'],
  ])
    cat[name] = (await api.op('categories.add', { name, station, course }, o)).id;
  const doneness = await api.op('modifiers.add-group', { name: 'Doneness', min: 1, max: 1, options: [{ name: 'Rare', price: '0' }, { name: 'Medium', price: '0' }, { name: 'Well done', price: '0' }] }, o);
  const extras = await api.op('modifiers.add-group', { name: 'Extras', min: 0, max: 3, options: [{ name: 'Cheese', price: '1.50' }, { name: 'Bacon', price: '2.50' }] }, o);
  const options = {};
  for (const g of [doneness, extras]) for (const x of g.group.options) options[x.name] = x.id;
  const items = {};
  const plu = {};
  const add = async (name, category, price, extra = {}) => {
    const r = await api.op('items.add', { name, category, price, ...extra }, o);
    items[name] = r.id;
    if (extra.plu) plu[name] = extra.plu;
  };
  await add('Tomato soup', cat.Starters, '12.90', { prep_min: 6, tax_class: 'food', plu: 'P100', allergens: ['milk', 'celery'], description: 'Roasted tomato, basil, cream' });
  await add('Satay', cat.Starters, '15.90', { prep_min: 10, allergens: ['peanuts'], tax_class: 'food', plu: 'P101', description: 'Chicken skewers with peanut sauce' });
  await add('Ribeye', cat.Mains, '68.90', { prep_min: 22, modifier_groups: [doneness.id, extras.id], tax_class: 'food', plu: 'P200' });
  await add('Burger', cat.Mains, '32.90', { prep_min: 14, modifier_groups: [doneness.id, extras.id], tax_class: 'food', plu: 'P201', allergens: ['gluten', 'milk', 'eggs'], description: 'Beef patty, brioche bun' });
  await add('Nasi lemak', cat.Mains, '21.90', { prep_min: 8, tax_class: 'food', plu: 'P202', allergens: ['peanuts', 'fish'] });
  await add('Cheesecake', cat.Desserts, '16.90', { prep_min: 2, tax_class: 'food', plu: 'P300', allergens: ['milk', 'eggs', 'gluten'] });
  await add('Iced tea', cat.Drinks, '6.50', { prep_min: 1, tax_class: 'drink', plu: 'P400' });
  await add('Beer', cat.Drinks, '18.00', { prep_min: 1, tax_class: 'alcohol', plu: 'P401' });
  const tb = await api.op('test.tables', { outlet }, o);
  return { items, options, plu, groups: { doneness: doneness.id, extras: extras.id }, tables: tb.tables, stations: { kitchen: kitchen.id, bar: bar.id }, categories: cat };
}
