#!/usr/bin/env node
/**
 * Demo seed: a believable, fictional two-outlet restaurant business, made
 * through the app's own operations, for showing the app to clients, taking
 * the marketplace screenshots and running agent trials on realistic data.
 *
 *   node tools/dev/seed_demo.mjs <app dir> <port> [--country MY|US|GB|AU|DE|JP]
 *        [--days 60] [--scale 1] [--seed 7] [--state <file>] [--quick]
 *
 * --quick: 14 days of history at half the volume (the second outlet opened 7
 * days ago), for a demo in minutes; --days and --scale still win when given.
 *
 * --state writes the owner's sign-in, the outlets, the paired devices'
 * tokens and the staff PINs to a JSON file (for screenshots and trials).
 *
 * The database must be empty (it refuses once setup is done). Run it against
 * a scratch copy served with tools/dev/serve.sh. Every record is made by an
 * operation; nothing is written raw.
 *
 * History needs a clock. When the scratch clock helper is installed in the
 * app copy (route /api/zzdemo/replay, kept outside this app; see
 * reference/notes/demo.md) each call of the past runs through the app's own
 * dispatcher at its moment in the past. Without it the seed makes the
 * business and today's service at the real time and skips the history.
 *
 * Countries: MY Kuala Lumpur + Singapore (default), US New York + Toronto,
 * GB London + Dublin, AU Sydney + Auckland, DE Berlin + London, JP Tokyo +
 * Seoul. The second outlet opened 30 days ago in another currency.
 *
 * The crew is a real casual restaurant's: 26 people at the first outlet (3
 * managers, 2 hosts, 8 servers, 3 bartenders, 2 cashiers, an expo, 2 chefs
 * and 5 cooks) and 10 at the second, each on a weekly pattern, rostered and
 * published every week, punching in and out on the time clock, paid the
 * country's going hourly rates (CREW, RATES): labour comes to about 13 to 15%
 * of net sales in Malaysia and about 20 to 27% elsewhere.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/* ------------------------------------------------------------- arguments */

const argv = process.argv.slice(2);
const APP = argv[0];
const PORT = Number(argv[1]);
if (!APP || !PORT) {
  console.error('usage: node tools/dev/seed_demo.mjs <app dir> <port> [--country MY|US|GB|AU|DE|JP] [--days 60] [--scale 1] [--seed 7] [--state <file>] [--quick]');
  process.exit(2);
}
const flag = (name, dflt) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : dflt;
};
const COUNTRY = String(flag('country', 'MY')).toUpperCase();
const QUICK = argv.includes('--quick');
const DAYS = Math.max(1, Math.min(90, Number(flag('days', QUICK ? 14 : 60))));
const SCALE = Math.max(0.05, Math.min(2, Number(flag('scale', QUICK ? 0.5 : 1))));
// The second outlet opened 30 days ago (7 in the quick preset).
const B_DAYS = QUICK ? 7 : 30;
const SEED = Number(flag('seed', 7));
const STATE = flag('state', '');
const T_START = Date.now();

/* ------------------------------------------------------------------ random */

let _rs = SEED >>> 0;
function rnd() {
  _rs = (_rs + 0x6d2b79f5) >>> 0;
  let t = _rs;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;
function wpick(pairs) {
  const total = pairs.reduce((s, p) => s + p[1], 0);
  let x = rnd() * total;
  for (const p of pairs) {
    x -= p[1];
    if (x <= 0) return p[0];
  }
  return pairs[pairs.length - 1][0];
}
const pad = (n) => String(n).padStart(2, '0');
const hm = (min) => pad(Math.floor(min / 60) % 24) + ':' + pad(Math.round(min % 60));

/* ---------------------------------------------------------------- content */

// Base prices are Malaysian ringgit; other currencies convert by fx and round to their menu step.
const CUR = {
  MYR: { fx: 1, step: 0.1 },
  SGD: { fx: 0.75, step: 0.5 },
  USD: { fx: 0.8, step: 0.5 },
  CAD: { fx: 1.0, step: 0.5 },
  GBP: { fx: 0.6, step: 0.5 },
  EUR: { fx: 0.68, step: 0.5 },
  AUD: { fx: 1.15, step: 0.5 },
  NZD: { fx: 1.25, step: 0.5 },
  JPY: { fx: 95, step: 10 },
  KRW: { fx: 950, step: 500 },
};
function money(myr, cur) {
  const c = CUR[cur] || CUR.MYR;
  const v = myr === 0 ? 0 : Math.max(c.step, Math.round((myr * c.fx) / c.step) * c.step);
  return c.step >= 1 ? String(Math.round(v)) : v.toFixed(2);
}

// [key, name, base price, station, course, allergens, prep min, diets, groups]
const MENU = [
  ['Small Plates', 'starters', 'grill', 'utensils', [
    ['satay_chicken', 'Chicken Satay (6 sticks)', 16.9, 'grill', ['peanuts'], 10, ['halal'], []],
    ['satay_beef', 'Beef Satay (6 sticks)', 19.9, 'grill', ['peanuts'], 10, ['halal'], []],
    ['squid_sp', 'Salt and Pepper Squid', 21.9, 'wok', ['molluscs', 'gluten'], 8, [], []],
    ['spring_rolls', 'Crispy Spring Rolls', 13.9, 'wok', ['gluten', 'soy'], 7, ['vegetarian'], []],
    ['otak', 'Otak-otak Parcels', 15.9, 'grill', ['fish', 'eggs'], 9, [], []],
    ['wings', 'Sambal Honey Wings', 18.9, 'grill', ['soy'], 12, ['spicy'], []],
    ['crackers', 'Prawn Crackers and Sambal', 9.9, 'cold', ['crustaceans'], 2, [], []],
    ['tofu_bites', 'Tofu Bites, Peanut Sauce', 12.9, 'wok', ['soy', 'peanuts'], 7, ['vegan'], []],
  ]],
  ['Salads', 'starters', 'cold', 'salad', [
    ['kerabu', 'Kerabu Mango Salad', 17.9, 'cold', ['peanuts', 'fish'], 6, ['spicy'], []],
    ['pomelo', 'Pomelo and Prawn Salad', 22.9, 'cold', ['crustaceans', 'fish', 'peanuts'], 7, [], []],
    ['rojak', 'Rojak Buah', 14.9, 'cold', ['peanuts', 'crustaceans'], 5, [], []],
    ['ulam', 'Herb Rice Salad (Nasi Ulam)', 18.9, 'cold', ['fish'], 6, [], []],
    ['cucumber', 'Smashed Cucumber and Chilli', 10.9, 'cold', ['sesame', 'soy'], 4, ['vegan', 'spicy'], []],
  ]],
  ['Grill', 'mains', 'grill', 'flame', [
    ['percik', 'Ayam Percik Half Chicken', 32.9, 'grill', [], 18, ['halal'], []],
    ['lamb_rack', 'Lamb Rack, Rendang Glaze', 58.0, 'grill', [], 20, ['halal'], ['doneness']],
    ['seabass', 'Ikan Bakar Sea Bass', 46.0, 'grill', ['fish'], 18, [], ['spice']],
    ['short_rib', 'Black Pepper Beef Short Rib', 54.0, 'grill', ['soy', 'gluten'], 20, [], ['doneness']],
    ['king_prawns', 'Grilled King Prawns', 49.0, 'grill', ['crustaceans'], 12, [], []],
    ['squid_grill', 'Charred Squid Sambal', 34.0, 'grill', ['molluscs'], 10, ['spicy'], []],
    ['tofu_skewers', 'Tofu and Eggplant Skewers', 24.9, 'grill', ['soy'], 12, ['vegan'], []],
  ]],
  ['Wok and Noodles', 'mains', 'wok', 'soup', [
    ['ckt', 'Char Kway Teow', 24.9, 'wok', ['eggs', 'crustaceans', 'soy'], 9, [], ['spice', 'addons']],
    ['mee_goreng', 'Mee Goreng Mamak', 21.9, 'wok', ['gluten', 'eggs', 'soy'], 8, ['halal'], ['spice', 'addons']],
    ['nasi_goreng', 'Nasi Goreng Kampung', 22.9, 'wok', ['fish', 'eggs'], 8, [], ['spice', 'addons']],
    ['hokkien', 'Hokkien Prawn Mee', 26.9, 'wok', ['crustaceans', 'gluten', 'eggs'], 10, [], ['addons']],
    ['wat_tan', 'Wat Tan Hor', 23.9, 'wok', ['eggs', 'soy'], 9, [], ['addons']],
    ['kung_pao', 'Kung Pao Chicken and Rice', 25.9, 'wok', ['peanuts', 'soy'], 9, ['spicy'], ['spice']],
    ['lo_mein', 'Vegetable Lo Mein', 19.9, 'wok', ['gluten', 'soy', 'sesame'], 8, ['vegan'], ['spice']],
  ]],
  ['Rice and Curry', 'mains', 'wok', 'utensils', [
    ['nasi_lemak', 'Nasi Lemak Ayam Goreng', 24.9, 'wok', ['peanuts', 'fish', 'eggs'], 10, ['halal'], ['addons']],
    ['rendang', 'Beef Rendang and Rice', 29.9, 'wok', [], 6, ['halal'], []],
    ['kapitan', 'Chicken Curry Kapitan', 26.9, 'wok', [], 7, ['halal'], ['spice']],
    ['varuval', 'Lamb Varuval and Rice', 31.9, 'wok', [], 8, ['halal', 'spicy'], []],
    ['dalca', 'Vegetable Dalca and Rice', 18.9, 'wok', [], 6, ['vegan'], []],
    ['fish_head', 'Fish Head Curry Pot (to share)', 68.0, 'wok', ['fish'], 16, ['spicy'], []],
    ['set_lunch', 'Weekday Set Lunch', 29.9, 'wok', [], 8, [], ['set_main', 'set_drink', 'set_dessert']],
  ]],
  ['Desserts', 'desserts', 'cold', 'cake', [
    ['cendol', 'Cendol', 11.9, 'cold', [], 4, ['vegan'], []],
    ['pulut', 'Pulut Hitam and Coconut Cream', 10.9, 'cold', [], 4, ['vegan'], []],
    ['panna', 'Pandan Panna Cotta', 14.9, 'cold', ['milk'], 3, ['vegetarian'], []],
    ['sago', 'Sago Gula Melaka', 9.9, 'cold', [], 3, ['vegan'], []],
    ['pisang', 'Goreng Pisang and Ice Cream', 13.9, 'wok', ['gluten', 'milk'], 7, ['vegetarian'], []],
    ['durian', 'Durian Creme Brulee', 18.9, 'cold', ['milk', 'eggs'], 4, ['vegetarian'], []],
  ]],
  ['Drinks', 'drinks', 'bar', 'coffee', [
    ['teh_tarik', 'Teh Tarik', 6.9, 'bar', ['milk'], 2, [], ['hot_iced', 'sugar']],
    ['kopi_o', 'Kopi O', 5.9, 'bar', [], 2, ['vegan'], ['hot_iced', 'sugar']],
    ['lemongrass', 'Iced Lemongrass Tea', 8.9, 'bar', [], 2, ['vegan'], ['sugar']],
    ['limau', 'Limau Ais (Lime Juice)', 7.9, 'bar', [], 2, ['vegan'], ['sugar']],
    ['bandung', 'Sirap Bandung', 7.5, 'bar', ['milk'], 2, [], []],
    ['coconut', 'Young Coconut', 12.9, 'bar', [], 2, ['vegan'], []],
    ['calamansi', 'Calamansi Soda', 8.9, 'bar', [], 2, ['vegan'], []],
    ['watermelon', 'Watermelon Juice', 10.9, 'bar', [], 3, ['vegan'], []],
    ['water', 'Still Water (bottle)', 5.0, 'bar', [], 1, ['vegan'], []],
  ]],
  ['Bar', 'drinks', 'bar', 'beer', [
    ['lager', 'House Lager (pint)', 22.0, 'bar', ['gluten'], 2, [], []],
    ['gin_sour', 'Pandan Gin Sour', 36.0, 'bar', ['eggs'], 4, [], []],
    ['martini', 'Lychee Martini', 38.0, 'bar', [], 4, [], []],
    ['white', 'House White (glass)', 32.0, 'bar', ['sulphites'], 1, [], []],
    ['red', 'House Red (glass)', 32.0, 'bar', ['sulphites'], 1, [], []],
  ]],
];
const ITEM = {};
for (const [cat, course, , , rows] of MENU) for (const r of rows) ITEM[r[0]] = { key: r[0], name: r[1], price: r[2], station: r[3], allergens: r[4], prep: r[5], diets: r[6], groups: r[7], cat, course };
const KITCHEN = { percik: 'AYAM PERCIK', lamb_rack: 'LAMB RACK', short_rib: 'BP SHORT RIB', tofu_skewers: 'TOFU SKEWERS', kung_pao: 'KUNG PAO CHKN', rendang: 'BEEF RENDANG', kapitan: 'CURRY KAPITAN', varuval: 'LAMB VARUVAL', dalca: 'VEG DALCA', fish_head: 'FISH HEAD CURRY', nasi_lemak: 'NASI LEMAK', pulut: 'PULUT HITAM', pisang: 'GORENG PISANG', lemongrass: 'LEMONGRASS TEA', seabass: 'IKAN BAKAR', pomelo: 'POMELO SALAD', tofu_bites: 'TOFU BITES', crackers: 'PRAWN CRACKERS', cucumber: 'CUCUMBER', ulam: 'NASI ULAM', squid_sp: 'S&P SQUID', squid_grill: 'CHARRED SQUID', king_prawns: 'KING PRAWNS', nasi_goreng: 'NASI GORENG', durian: 'DURIAN BRULEE', limau: 'LIMAU AIS', satay_chicken: 'SATAY CHICKEN', satay_beef: 'SATAY BEEF', spring_rolls: 'SPRING ROLLS', otak: 'OTAK-OTAK', wings: 'HONEY WINGS', kerabu: 'KERABU MANGO', rojak: 'ROJAK', panna: 'PANNA COTTA', watermelon: 'WATERMELON', calamansi: 'CALAMANSI SODA', coconut: 'COCONUT', water: 'WATER', bandung: 'BANDUNG', lager: 'LAGER PINT', gin_sour: 'GIN SOUR', martini: 'LYCHEE MARTINI', white: 'WHITE WINE', red: 'RED WINE', hokkien: 'HOKKIEN MEE', wat_tan: 'WAT TAN HOR', lo_mein: 'VEG LO MEIN', mee_goreng: 'MEE GORENG', ckt: 'CHAR KWAY TEOW' };
const BAR_ALCOHOL = new Set(['lager', 'gin_sour', 'martini', 'white', 'red']);
const SOFT = ['teh_tarik', 'kopi_o', 'lemongrass', 'limau', 'bandung', 'coconut', 'calamansi', 'watermelon', 'water'];
const MAINS = ['percik', 'lamb_rack', 'seabass', 'short_rib', 'king_prawns', 'squid_grill', 'tofu_skewers', 'ckt', 'mee_goreng', 'nasi_goreng', 'hokkien', 'wat_tan', 'kung_pao', 'lo_mein', 'nasi_lemak', 'rendang', 'kapitan', 'varuval', 'dalca'];
const MAIN_W = { nasi_lemak: 9, ckt: 8, rendang: 7, mee_goreng: 6, nasi_goreng: 6, percik: 5, kapitan: 5, hokkien: 4, short_rib: 4, seabass: 3, kung_pao: 3, wat_tan: 3, varuval: 3, king_prawns: 2, lamb_rack: 2, squid_grill: 2, lo_mein: 2, dalca: 2, tofu_skewers: 1.5 };
const STARTERS = ['satay_chicken', 'satay_beef', 'squid_sp', 'spring_rolls', 'otak', 'wings', 'crackers', 'tofu_bites', 'kerabu', 'pomelo', 'rojak', 'ulam', 'cucumber'];
const START_W = { satay_chicken: 8, satay_beef: 5, wings: 5, squid_sp: 4, spring_rolls: 4, kerabu: 3, otak: 2, crackers: 3, tofu_bites: 2, pomelo: 2, rojak: 2, ulam: 1, cucumber: 2 };
const DESSERTS = ['cendol', 'pulut', 'panna', 'sago', 'pisang', 'durian'];
const DRINK_W = { teh_tarik: 9, limau: 7, lemongrass: 6, kopi_o: 4, bandung: 3, coconut: 3, calamansi: 3, watermelon: 3, water: 3 };
const BAR_W = { lager: 6, gin_sour: 2, martini: 2, white: 2, red: 2 };
const wkey = (w) => wpick(Object.entries(w));

const GROUPS = {
  spice: { name: 'Spice level', kitchen: 'SPICE', min: 1, max: 1, options: [['Mild', 0, 'MILD', true], ['Medium', 0, 'MED'], ['Extra pedas', 0, 'XHOT']] },
  addons: { name: 'Add-ons', kitchen: 'ADD', min: 0, max: 3, options: [['Fried egg', 2.0, '+EGG', false, ['eggs']], ['Extra sambal', 1.5, '+SAMBAL', false, ['fish']], ['Extra chicken', 6.0, '+CHKN'], ['Extra prawns', 8.0, '+PRWN', false, ['crustaceans']]] },
  doneness: { name: 'Doneness', kitchen: 'TEMP', min: 1, max: 1, options: [['Medium rare', 0, 'MR'], ['Medium', 0, 'MED', true], ['Medium well', 0, 'MW'], ['Well done', 0, 'WD']] },
  hot_iced: { name: 'Hot or iced', kitchen: 'TEMP', min: 1, max: 1, options: [['Hot', 0, 'HOT', true], ['Iced', 0.5, 'ICED']] },
  sugar: { name: 'Sweetness', kitchen: 'SWEET', min: 0, max: 1, options: [['Less sweet', 0, 'LESS'], ['No sugar', 0, 'NO SUG']] },
  set_main: { name: 'Set lunch main', kitchen: 'MAIN', min: 1, max: 1, parts: ['nasi_lemak', 'kapitan', 'mee_goreng', 'dalca'] },
  set_drink: { name: 'Set lunch drink', kitchen: 'DRINK', min: 1, max: 1, parts: ['teh_tarik', 'lemongrass', 'limau'] },
  set_dessert: { name: 'Set lunch dessert', kitchen: 'DESSERT', min: 1, max: 1, parts: ['sago', 'cendol'] },
};

// Stock: [key, name, kind, category, unit, cost (MYR), storage, par, reorder, pack, pack qty, allergens]
const STOCK = [
  ['chicken', 'Chicken thigh, boneless', 'ingredient', 'meat', 'kg', 14.5, 'walk-in', 30, 12, 'Box 10 kg', 10, []],
  ['whole_chicken', 'Whole chicken', 'ingredient', 'meat', 'kg', 11.0, 'walk-in', 25, 10, 'Box 12 kg', 12, []],
  ['short_rib', 'Beef short rib', 'ingredient', 'meat', 'kg', 62.0, 'walk-in', 10, 4, 'Pack 5 kg', 5, []],
  ['topside', 'Beef topside', 'ingredient', 'meat', 'kg', 38.0, 'walk-in', 15, 6, 'Pack 5 kg', 5, []],
  ['lamb_rack', 'Lamb rack, frenched', 'ingredient', 'meat', 'kg', 85.0, 'freezer', 8, 3, 'Pack 2 kg', 2, []],
  ['lamb_shoulder', 'Lamb shoulder, diced', 'ingredient', 'meat', 'kg', 48.0, 'freezer', 8, 3, 'Pack 4 kg', 4, []],
  ['prawns', 'Tiger prawns, 16/20', 'ingredient', 'seafood', 'kg', 58.0, 'freezer', 12, 5, 'Box 2 kg', 2, ['crustaceans']],
  ['seabass', 'Sea bass, whole', 'ingredient', 'seafood', 'kg', 42.0, 'walk-in', 10, 4, 'Box 5 kg', 5, ['fish']],
  ['squid', 'Squid, cleaned', 'ingredient', 'seafood', 'kg', 28.0, 'freezer', 10, 4, 'Box 5 kg', 5, ['molluscs']],
  ['fish_head', 'Red snapper head', 'ingredient', 'seafood', 'kg', 26.0, 'walk-in', 8, 3, 'Box 4 kg', 4, ['fish']],
  ['shallots', 'Shallots', 'ingredient', 'produce', 'kg', 9.0, 'dry', 10, 4, 'Sack 5 kg', 5, []],
  ['garlic', 'Garlic, peeled', 'ingredient', 'produce', 'kg', 12.0, 'walk-in', 5, 2, 'Bag 1 kg', 1, []],
  ['lemongrass', 'Lemongrass', 'ingredient', 'produce', 'kg', 8.0, 'walk-in', 4, 1.5, 'Bundle 1 kg', 1, []],
  ['chillies', 'Red chillies', 'ingredient', 'produce', 'kg', 16.0, 'walk-in', 6, 2, 'Bag 1 kg', 1, []],
  ['cucumber', 'Cucumber', 'ingredient', 'produce', 'kg', 5.0, 'walk-in', 8, 3, 'Box 5 kg', 5, []],
  ['mango', 'Green mango', 'ingredient', 'produce', 'kg', 7.0, 'walk-in', 6, 2, 'Box 5 kg', 5, []],
  ['sprouts', 'Bean sprouts', 'ingredient', 'produce', 'kg', 4.0, 'walk-in', 6, 2, 'Bag 2 kg', 2, []],
  ['limes', 'Limes', 'ingredient', 'produce', 'kg', 9.0, 'walk-in', 6, 2, 'Bag 2 kg', 2, []],
  ['eggs', 'Eggs, large', 'ingredient', 'dairy', 'each', 0.45, 'walk-in', 360, 120, 'Tray 30', 30, ['eggs']],
  ['evap_milk', 'Evaporated milk', 'ingredient', 'dairy', 'l', 7.5, 'dry', 12, 4, 'Case 12 x 1 l', 12, ['milk']],
  ['coconut_milk', 'Coconut milk', 'ingredient', 'dairy', 'l', 9.0, 'walk-in', 24, 8, 'Case 12 x 1 l', 12, []],
  ['cream', 'Cooking cream', 'ingredient', 'dairy', 'l', 16.0, 'walk-in', 6, 2, 'Case 6 x 1 l', 6, ['milk']],
  ['rice', 'Jasmine rice', 'ingredient', 'dry goods', 'kg', 4.2, 'dry', 80, 30, 'Bag 10 kg', 10, []],
  ['kway_teow', 'Flat rice noodles', 'ingredient', 'dry goods', 'kg', 6.0, 'walk-in', 15, 5, 'Pack 5 kg', 5, []],
  ['yellow_noodles', 'Yellow noodles', 'ingredient', 'dry goods', 'kg', 5.5, 'walk-in', 15, 5, 'Pack 5 kg', 5, ['gluten', 'eggs']],
  ['peanuts', 'Roasted peanuts', 'ingredient', 'dry goods', 'kg', 16.0, 'dry', 6, 2, 'Pack 1 kg', 1, ['peanuts']],
  ['ikan_bilis', 'Ikan bilis (dried anchovies)', 'ingredient', 'dry goods', 'kg', 36.0, 'dry', 4, 1.5, 'Pack 1 kg', 1, ['fish']],
  ['palm_sugar', 'Gula melaka (palm sugar)', 'ingredient', 'dry goods', 'kg', 14.0, 'dry', 6, 2, 'Pack 1 kg', 1, []],
  ['rendang_paste', 'Rendang spice paste', 'ingredient', 'dry goods', 'kg', 28.0, 'walk-in', 6, 2, 'Tub 2 kg', 2, []],
  ['soy', 'Light soy sauce', 'ingredient', 'dry goods', 'l', 8.0, 'dry', 10, 4, 'Case 6 x 1 l', 6, ['soy', 'gluten']],
  ['oil', 'Cooking oil', 'ingredient', 'dry goods', 'l', 6.5, 'dry', 40, 15, 'Jerry can 17 l', 17, []],
  ['tea_dust', 'Tea dust, BOH grade', 'ingredient', 'dry goods', 'kg', 25.0, 'dry', 4, 1.5, 'Pack 1 kg', 1, []],
  ['lager_keg', 'House lager, keg', 'drink', 'beverages', 'l', 18.0, 'bar', 100, 40, 'Keg 50 l', 50, ['gluten']],
  ['gin', 'Gin', 'drink', 'beverages', 'l', 160.0, 'bar', 4, 1.5, 'Bottle 0.7 l', 0.7, []],
  ['white_wine', 'House white wine', 'drink', 'beverages', 'l', 60.0, 'bar', 12, 4, 'Case 6 x 0.75 l', 4.5, ['sulphites']],
  ['red_wine', 'House red wine', 'drink', 'beverages', 'l', 60.0, 'bar', 12, 4, 'Case 6 x 0.75 l', 4.5, ['sulphites']],
  ['young_coconut', 'Young coconut', 'drink', 'beverages', 'each', 4.5, 'walk-in', 40, 15, 'Sack 20', 20, []],
  ['water', 'Still water 500 ml', 'drink', 'beverages', 'each', 1.2, 'bar', 96, 36, 'Case 24', 24, []],
  ['box', 'Takeaway box, 750 ml', 'packaging', 'packaging', 'each', 0.55, 'dry', 600, 200, 'Carton 300', 300, []],
  ['cup', 'Takeaway cup, 16 oz', 'packaging', 'packaging', 'each', 0.3, 'dry', 500, 150, 'Carton 500', 500, []],
];
const RECIPES = {
  satay_chicken: [['chicken', 0.18, 'kg'], ['peanuts', 0.03, 'kg'], ['cucumber', 0.03, 'kg']],
  nasi_lemak: [['rice', 0.12, 'kg'], ['coconut_milk', 0.05, 'l'], ['chicken', 0.2, 'kg'], ['ikan_bilis', 0.015, 'kg'], ['peanuts', 0.015, 'kg'], ['eggs', 1, 'each']],
  rendang: [['topside', 0.18, 'kg'], ['rendang_paste', 0.05, 'kg'], ['coconut_milk', 0.08, 'l'], ['rice', 0.12, 'kg']],
  ckt: [['kway_teow', 0.2, 'kg'], ['prawns', 0.06, 'kg'], ['eggs', 1, 'each'], ['sprouts', 0.05, 'kg'], ['soy', 0.02, 'l']],
  short_rib: [['short_rib', 0.35, 'kg'], ['soy', 0.02, 'l'], ['garlic', 0.01, 'kg']],
  lamb_rack: [['lamb_rack', 0.32, 'kg'], ['rendang_paste', 0.03, 'kg']],
  seabass: [['seabass', 0.45, 'kg'], ['chillies', 0.03, 'kg'], ['limes', 0.02, 'kg']],
  king_prawns: [['prawns', 0.3, 'kg'], ['garlic', 0.02, 'kg'], ['limes', 0.02, 'kg']],
  mee_goreng: [['yellow_noodles', 0.2, 'kg'], ['eggs', 1, 'each'], ['sprouts', 0.04, 'kg'], ['soy', 0.02, 'l']],
  nasi_goreng: [['rice', 0.15, 'kg'], ['ikan_bilis', 0.02, 'kg'], ['eggs', 1, 'each'], ['chillies', 0.02, 'kg']],
  teh_tarik: [['tea_dust', 0.008, 'kg'], ['evap_milk', 0.06, 'l']],
  cendol: [['coconut_milk', 0.08, 'l'], ['palm_sugar', 0.04, 'kg']],
  kerabu: [['mango', 0.15, 'kg'], ['peanuts', 0.02, 'kg'], ['ikan_bilis', 0.01, 'kg'], ['limes', 0.02, 'kg']],
  lager: [['lager_keg', 0.568, 'l']],
  percik: [['whole_chicken', 0.6, 'kg'], ['coconut_milk', 0.08, 'l'], ['lemongrass', 0.02, 'kg']],
};
const SUPPLIERS_INTL = {
  meat: [['Prime Cut Meats', 'whatsapp'], ['Butchers Guild Supply', 'email']],
  seafood: [['Harbour Fresh Seafood', 'whatsapp'], ['Tidewater Fish Co', 'phone']],
  produce: [['Green Valley Produce', 'whatsapp'], ['Market Garden Wholesale', 'phone']],
  dairy: [['Dairy and Eggs Direct', 'whatsapp'], ['Coconut and Co Supply', 'whatsapp']],
  'dry goods': [['Pantry Wholesale', 'email'], ['Spice Route Trading', 'whatsapp']],
  beverages: [['City Beverage Co', 'email'], ['Cellar Door Wines', 'portal']],
  packaging: [['Pack and Go Supplies', 'email'], ['EcoWare Packaging', 'portal']],
};
const SUPPLIERS = {
  meat: [['Selangor Prime Meats', 'Encik Zulkifli', 'whatsapp', 1, [1, 2, 3, 4, 5, 6], 300], ['Halal Butchery Hub', 'Mr Gopal', 'email', 2, [2, 5], 400]],
  seafood: [['Pelabuhan Klang Seafood', 'Ms Wong', 'whatsapp', 1, [1, 2, 3, 4, 5, 6], 250], ['Tanjung Fresh Catch', 'Encik Halim', 'phone', 1, [2, 4, 6], 200]],
  produce: [['Cameron Valley Greens', 'Mr Lim', 'whatsapp', 1, [1, 2, 3, 4, 5, 6], 120], ['Selayang Wholesale Produce', 'Puan Rosnah', 'phone', 1, [1, 3, 5], 150]],
  dairy: [['Kota Dairy and Eggs', 'Mr Chan', 'whatsapp', 1, [1, 2, 4, 5], 150], ['Lembah Coconut Supply', 'Encik Azman', 'whatsapp', 1, [2, 5], 120]],
  'dry goods': [['Pasar Borong Dry Goods', 'Ms Lee', 'email', 1, [1, 3, 5], 300], ['Rempah Ratus Trading', 'Mr Raju', 'whatsapp', 2, [1, 4], 200]],
  beverages: [['Klang Valley Beverage Co', 'Mr Teo', 'email', 2, [2, 5], 500], ['Tropika Drinks Distribution', 'Ms Farah', 'portal', 2, [1, 4], 300]],
  packaging: [['Pack and Go Supplies', 'Mr Ng', 'email', 3, [2], 200], ['EcoWare Malaysia', 'Ms Tan', 'portal', 4, [4], 250]],
};

// Names: staff of the first outlet (10) and the second (4), the owner, and guest name parts.
const NAMES = {
  sea: {
    owner: 'Aisha Rahman',
    a: [['Farid Hassan', 'manager'], ['Mei Ling Tan', 'manager'], ['Nurul Aina Ismail', 'host'], ['Daniel Lee', 'server'], ['Siti Hajar Othman', 'server'], ['Arjun Pillai', 'server'], ['Kelvin Ong', 'bartender'], ['Hafiz Rahim', 'cashier'], ['Ravi Kumar', 'cook'], ['Lim Ah Seng', 'cook']],
    b: [['Jasmine Koh', 'manager'], ['Marcus Ng', 'server'], ['Priya Menon', 'bartender'], ['Tan Wei Jie', 'cook']],
    first: ['Ahmad', 'Nur', 'Siti', 'Muhammad', 'Aishah', 'Wei Ling', 'Jun Hao', 'Mei Xin', 'Kar Wai', 'Arvind', 'Kavitha', 'Suresh', 'Deepa', 'Hannah', 'Daniel', 'Rachel', 'Jason', 'Michelle', 'Amir', 'Farah', 'Zulaikha', 'Iskandar', 'Chloe', 'Ethan', 'Sarah', 'Ryan', 'Yasmin', 'Haris', 'Joanne', 'Vincent', 'Anita', 'Ganesh', 'Lakshmi', 'Hui Min', 'Boon Keat', 'Shu Fen', 'Irfan', 'Liyana', 'Marcus', 'Natasha'],
    last: ['Abdullah', 'Ismail', 'Ibrahim', 'Tan', 'Lim', 'Wong', 'Lee', 'Chong', 'Ng', 'Teo', 'Raj', 'Nair', 'Pillai', 'Subramaniam', 'Krishnan', 'Yusof', 'Hamzah', 'Rahman', 'Cheah', 'Goh', 'Ong', 'Low', 'Chan', 'Fernandez', 'De Souza', 'Azman', 'Kamal', 'Ho', 'Yap', 'Khoo'],
    phone: (n) => '+601' + (2 + (n % 8)) + String(3000000 + ((n * 7919) % 6999999)).padStart(7, '0'),
    phoneB: (n) => '+65' + (8 + (n % 2)) + String(1000000 + ((n * 4931) % 8999999)).padStart(7, '0'),
    mail: 'example.my',
  },
  en: {
    owner: 'Olivia Bennett',
    a: [['Marcus Reid', 'manager'], ['Hannah Cole', 'manager'], ['Grace Morgan', 'host'], ['Liam Carter', 'server'], ['Sofia Alvarez', 'server'], ['Noah Brooks', 'server'], ['Jade Turner', 'bartender'], ['Ethan Price', 'cashier'], ['Diego Ramos', 'cook'], ['Kenji Ito', 'cook']],
    b: [['Chloe Martin', 'manager'], ['Owen Walsh', 'server'], ['Priya Shah', 'bartender'], ['Sam Taylor', 'cook']],
    first: ['James', 'Emma', 'Oliver', 'Ava', 'Lucas', 'Mia', 'Henry', 'Isla', 'Jack', 'Amelia', 'Leo', 'Grace', 'Ruby', 'Max', 'Zara', 'Aria', 'Theo', 'Nora', 'Ben', 'Chloe', 'Ryan', 'Ella', 'Adam', 'Lily', 'Daniel', 'Hannah', 'Sam', 'Maya', 'Luke', 'Sophie', 'Priya', 'Omar', 'Wei', 'Aiko', 'Carlos', 'Fatima', 'Kofi', 'Ines', 'Raj', 'Lena'],
    last: ['Smith', 'Johnson', 'Brown', 'Taylor', 'Wilson', 'Davies', 'Evans', 'Thomas', 'Roberts', 'Walker', 'Wright', 'Hughes', 'Green', 'Hall', 'Clarke', 'Patel', 'Khan', 'Murphy', "O'Brien", 'Kelly', 'Nguyen', 'Chen', 'Garcia', 'Lopez', 'Martin', 'Young', 'King', 'Scott', 'Baker', 'Adams'],
    phone: (n) => '+1212555' + String(1000 + (n % 8999)).padStart(4, '0'),
    phoneB: (n) => '+1416555' + String(1000 + (n % 8999)).padStart(4, '0'),
    mail: 'example.com',
  },
  de: {
    owner: 'Lena Hoffmann',
    a: [['Jonas Weber', 'manager'], ['Miriam Krause', 'manager'], ['Sophie Wagner', 'host'], ['Felix Becker', 'server'], ['Elif Yilmaz', 'server'], ['Paul Schulz', 'server'], ['Nina Richter', 'bartender'], ['Tim Lange', 'cashier'], ['Mehmet Kaya', 'cook'], ['Anh Nguyen', 'cook']],
    b: [['Charlotte Hughes', 'manager'], ['Tom Fletcher', 'server'], ['Amara Okafor', 'bartender'], ['Joe Pearson', 'cook']],
    first: ['Lukas', 'Anna', 'Leon', 'Marie', 'Finn', 'Emilia', 'Paul', 'Lea', 'Ben', 'Mia', 'Elias', 'Hannah', 'Noah', 'Lina', 'Jonas', 'Clara', 'Emil', 'Ida', 'Max', 'Greta', 'Can', 'Aylin', 'Mateo', 'Sara', 'Luca', 'Nora', 'David', 'Laura', 'Moritz', 'Julia'],
    last: ['Mueller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Hoffmann', 'Koch', 'Richter', 'Klein', 'Wolf', 'Neumann', 'Schwarz', 'Zimmermann', 'Braun', 'Krueger', 'Hartmann', 'Lange', 'Demir', 'Nowak', 'Rossi', 'Kaya', 'Vogel'],
    phone: (n) => '+49151' + String(1000000 + ((n * 7919) % 8999999)).padStart(7, '0').slice(0, 7) + '0',
    phoneB: (n) => '+447700' + String(900000 + (n % 99999)).padStart(6, '0'),
    mail: 'example.de',
  },
  jp: {
    owner: 'Haruka Sato',
    a: [['Takeshi Yamamoto', 'manager'], ['Yui Nakamura', 'manager'], ['Aoi Kobayashi', 'host'], ['Ren Suzuki', 'server'], ['Mio Takahashi', 'server'], ['Sota Watanabe', 'server'], ['Kaito Ito', 'bartender'], ['Hina Kato', 'cashier'], ['Daichi Yoshida', 'cook'], ['Kenta Yamada', 'cook']],
    b: [['Seo-yeon Kim', 'manager'], ['Min-jun Park', 'server'], ['Ji-woo Lee', 'bartender'], ['Do-hyun Choi', 'cook']],
    first: ['Yuto', 'Sakura', 'Haruto', 'Yuna', 'Sota', 'Hina', 'Riku', 'Mei', 'Kaito', 'Aoi', 'Minato', 'Rin', 'Hinata', 'Akari', 'Yuki', 'Saki', 'Kenji', 'Emi', 'Taro', 'Nana'],
    last: ['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Yamamoto', 'Nakamura', 'Kobayashi', 'Kato', 'Yoshida', 'Yamada', 'Sasaki', 'Yamaguchi', 'Matsumoto', 'Inoue', 'Kimura', 'Hayashi', 'Shimizu', 'Mori'],
    phone: (n) => '+8190' + String(10000000 + ((n * 7919) % 89999999)).padStart(8, '0'),
    phoneB: (n) => '+8210' + String(10000000 + ((n * 4931) % 89999999)).padStart(8, '0'),
    mail: 'example.jp',
  },
};

// Outlets per country flag: [first, second].
const OUTLETS = {
  KL: { country: 'MY', region: '14', city: 'Kuala Lumpur', name: 'Bangsar', code: 'BGS', cur: 'MYR', address: '21 Jalan Telawi 3, Bangsar Baru, 59100 Kuala Lumpur', phone: '+60 3 2282 4410', slug: 'selasih-bangsar', tax_id: 'W10-2208-32001234', service: { rate_bp: 1000, applies: 'always', party_min: 6, taxable: false, label: 'Service charge' }, tips: { enabled: true, presets_pct: [5, 10], basis: 'pre_tax' }, tenders: [['card', 40], ['duitnow_qr', 22], ['cash', 18], ['tng', 12], ['grabpay', 8]], tipRate: 0.12 },
  SG: { country: 'SG', city: 'Singapore', name: 'Tanjong Pagar', code: 'TPG', cur: 'SGD', address: '48 Craig Road, Singapore 089688', phone: '+65 6221 3087', slug: 'selasih-tanjong-pagar', tax_id: '201933412K', service: { rate_bp: 1000, applies: 'always', party_min: 6, taxable: true, label: 'Service charge' }, tenders: [['card', 45], ['paynow', 25], ['nets', 18], ['cash', 12]], tipRate: 0 },
  NYC: { country: 'US', region: 'NY', city: 'New York', name: 'Williamsburg', code: 'WBG', cur: 'USD', address: '184 Wythe Avenue, Brooklyn, NY 11249', phone: '+1 718 555 0142', slug: 'selasih-williamsburg', taxes: [{ class: 'food', name: 'Sales tax', label: 'Sales tax 8.875%', rate_bp: 887.5, mode: 'all', stack_order: 1 }, { class: 'drink', name: 'Sales tax', label: 'Sales tax 8.875%', rate_bp: 887.5, mode: 'all', stack_order: 1 }, { class: 'alcohol', name: 'Sales tax', label: 'Sales tax 8.875%', rate_bp: 887.5, mode: 'all', stack_order: 1 }], tenders: [['card', 85], ['cash', 15]], tipRate: 0.85 },
  TOR: { country: 'CA', region: 'ON', city: 'Toronto', name: 'Ossington', code: 'OSS', cur: 'CAD', address: '96 Ossington Avenue, Toronto, ON M6J 2Z4', phone: '+1 416 555 0187', slug: 'selasih-ossington', taxes: [{ class: 'food', name: 'HST', label: 'HST 13%', rate_bp: 1300, mode: 'all', stack_order: 1 }, { class: 'drink', name: 'HST', label: 'HST 13%', rate_bp: 1300, mode: 'all', stack_order: 1 }, { class: 'alcohol', name: 'HST', label: 'HST 13%', rate_bp: 1300, mode: 'all', stack_order: 1 }], tenders: [['card', 55], ['interac', 35], ['cash', 10]], tipRate: 0.8 },
  LON: { country: 'GB', city: 'London', name: 'Shoreditch', code: 'SHD', cur: 'GBP', address: '57 Rivington Street, London EC2A 3QQ', phone: '+44 20 7946 0321', slug: 'selasih-shoreditch', service: { rate_bp: 1250, applies: 'always', party_min: 6, taxable: true, label: 'Discretionary service' }, tenders: [['card', 90], ['cash', 10]], tipRate: 0.1 },
  DUB: { country: 'IE', city: 'Dublin', name: 'Temple Bar', code: 'TMB', cur: 'EUR', address: '14 Crown Alley, Dublin 2, D02 X285', phone: '+353 1 555 0198', slug: 'selasih-temple-bar', taxes: [{ class: 'food', name: 'VAT', label: 'VAT 9%', rate_bp: 900, mode: 'all', stack_order: 1 }, { class: 'drink', name: 'VAT', label: 'VAT 23%', rate_bp: 2300, mode: 'all', stack_order: 1 }, { class: 'alcohol', name: 'VAT', label: 'VAT 23%', rate_bp: 2300, mode: 'all', stack_order: 1 }], tenders: [['card', 88], ['cash', 12]], tipRate: 0.3 },
  SYD: { country: 'AU', region: 'NSW', city: 'Sydney', name: 'Surry Hills', code: 'SRY', cur: 'AUD', address: '312 Crown Street, Surry Hills NSW 2010', phone: '+61 2 5550 1234', slug: 'selasih-surry-hills', tenders: [['eftpos', 45], ['card', 40], ['amex', 5], ['cash', 10]], tipRate: 0.15 },
  AKL: { country: 'NZ', city: 'Auckland', name: 'Ponsonby', code: 'PNS', cur: 'NZD', address: '210 Ponsonby Road, Auckland 1011', phone: '+64 9 555 0167', slug: 'selasih-ponsonby', tenders: [['eftpos', 50], ['card', 40], ['cash', 10]], tipRate: 0.1 },
  BER: { country: 'DE', city: 'Berlin', name: 'Kreuzberg', code: 'KRZ', cur: 'EUR', address: 'Oranienstrasse 188, 10999 Berlin', phone: '+49 30 5557 3321', slug: 'selasih-kreuzberg', tenders: [['girocard', 45], ['card', 30], ['cash', 25]], tipRate: 0.6 },
  LON2: { country: 'GB', city: 'London', name: 'Soho', code: 'SOH', cur: 'GBP', address: '22 Greek Street, London W1D 4DZ', phone: '+44 20 7946 0412', slug: 'selasih-soho', service: { rate_bp: 1250, applies: 'always', party_min: 6, taxable: true, label: 'Discretionary service' }, tenders: [['card', 90], ['cash', 10]], tipRate: 0.1 },
  TYO: { country: 'JP', city: 'Tokyo', name: 'Ebisu', code: 'EBS', cur: 'JPY', address: '1-12-5 Ebisu-Nishi, Shibuya-ku, Tokyo 150-0021', phone: '+81 3 5555 0123', slug: 'selasih-ebisu', tenders: [['card', 45], ['ic', 25], ['paypay', 15], ['cash', 15]], tipRate: 0 },
  SEL: { country: 'KR', city: 'Seoul', name: 'Seongsu', code: 'SSU', cur: 'KRW', address: '17 Yeonmujang-gil, Seongdong-gu, Seoul 04782', phone: '+82 2 555 0145', slug: 'selasih-seongsu', tenders: [['card', 70], ['kakaopay', 15], ['naverpay', 8], ['cash', 7]], tipRate: 0 },
};
const PROFILES = {
  MY: { outlets: ['KL', 'SG'], names: 'sea', email: 'aisha@selasih-kitchen.example' },
  US: { outlets: ['NYC', 'TOR'], names: 'en', email: 'olivia@selasih-kitchen.example' },
  GB: { outlets: ['LON', 'DUB'], names: 'en', email: 'olivia@selasih-kitchen.example' },
  AU: { outlets: ['SYD', 'AKL'], names: 'en', email: 'olivia@selasih-kitchen.example' },
  DE: { outlets: ['BER', 'LON2'], names: 'de', email: 'lena@selasih-kitchen.example' },
  JP: { outlets: ['TYO', 'SEL'], names: 'jp', email: 'haruka@selasih-kitchen.example' },
};
if (!PROFILES[COUNTRY]) {
  console.error('--country takes MY, US, GB, AU, DE or JP');
  process.exit(2);
}
const P = PROFILES[COUNTRY];
const NM = NAMES[P.names];

/* ------------------------------------------------------------ the crew */

// Going hourly rates (local currency, 2026): tipped minimums where tips are part of pay
// (New York servers and bartenders), the country's minimum wage at the bottom, chefs and
// managers well above. Malaysia's are lower, so its labour share is lower too.
const RATES = {
  MYR: { manager: 30, host: 11, server: 10.5, bartender: 13, cashier: 10.5, expo: 12, cook: 13.5, chef: 22 },
  SGD: { manager: 28, host: 13, server: 13, bartender: 14.5, cashier: 12.5, expo: 14, cook: 16, chef: 24 },
  USD: { manager: 38, host: 19, server: 11, bartender: 12, cashier: 19, expo: 20, cook: 23, chef: 32 },
  CAD: { manager: 32, host: 18, server: 17.6, bartender: 17.6, cashier: 18, expo: 19, cook: 21, chef: 29 },
  GBP: { manager: 21, host: 13, server: 12.75, bartender: 13.5, cashier: 12.75, expo: 13.5, cook: 14.5, chef: 19 },
  EUR: { manager: 25, host: 14.5, server: 14.25, bartender: 15, cashier: 14.25, expo: 15, cook: 16.5, chef: 22 },
  AUD: { manager: 42, host: 30, server: 30, bartender: 31, cashier: 29, expo: 31, cook: 32, chef: 40 },
  NZD: { manager: 35, host: 24, server: 24, bartender: 25, cashier: 24, expo: 25, cook: 27, chef: 34 },
  JPY: { manager: 3800, host: 1550, server: 1600, bartender: 1700, cashier: 1500, expo: 1600, cook: 2000, chef: 3000 },
  KRW: { manager: 28000, host: 13000, server: 13000, bartender: 14000, cashier: 12500, expo: 13500, cook: 16000, chef: 24000 },
};
const hmin = (h, m) => h * 60 + (m || 0);
// [role, pay level, isoDows (1 Monday), start, end]: lunch and dinner every day, a split of
// openers and closers, part-timers on the busy days. The first of each role keeps its old pattern.
const CREW = {
  a: [
    ['manager', 'manager', [2, 3, 4, 5, 6], hmin(14), hmin(23, 15)],
    ['manager', 'manager', [7, 1, 2, 3, 4], hmin(9, 30), hmin(18, 30)],
    ['manager', 'manager', [1, 5, 6, 7], hmin(14, 30), hmin(23, 15)],
    ['host', 'host', [3, 4, 5, 6, 7], hmin(17), hmin(23)],
    ['host', 'host', [1, 2, 5, 6, 7], hmin(11), hmin(15, 30)],
    ['server', 'server', [1, 2, 4, 5, 6], hmin(11), hmin(20)],
    ['server', 'server', [1, 3, 4, 6, 7], hmin(10, 30), hmin(16, 30)],
    ['server', 'server', [2, 3, 5, 6, 7], hmin(16), hmin(23)],
    ['server', 'server', [3, 4, 5, 6, 7], hmin(17), hmin(23)],
    ['server', 'server', [1, 2, 3, 6, 7], hmin(17), hmin(23)],
    ['server', 'server', [2, 4, 5, 6, 7], hmin(11), hmin(16)],
    ['server', 'server', [1, 3, 5, 6], hmin(11, 30), hmin(21, 30)],
    ['server', 'server', [4, 5, 6, 7], hmin(17, 30), hmin(23)],
    ['bartender', 'bartender', [2, 3, 4, 5, 6], hmin(16), hmin(23, 30)],
    ['bartender', 'bartender', [1, 6, 7], hmin(11), hmin(19)],
    ['bartender', 'bartender', [7, 1, 3, 4, 5], hmin(15), hmin(23, 30)],
    ['cashier', 'cashier', [1, 2, 3, 4, 5], hmin(10, 30), hmin(19, 30)],
    ['cashier', 'cashier', [5, 6, 7, 1], hmin(13), hmin(22, 30)],
    ['expo', 'expo', [3, 4, 5, 6, 7], hmin(17), hmin(23)],
    ['cook', 'chef', [1, 2, 3, 4, 5, 6], hmin(9, 30), hmin(18, 30)],
    ['cook', 'chef', [3, 4, 5, 6, 7], hmin(14), hmin(23)],
    ['cook', 'cook', [6, 7, 1, 2, 3], hmin(9, 30), hmin(18, 30)],
    ['cook', 'cook', [1, 2, 4, 5, 6], hmin(15), hmin(23)],
    ['cook', 'cook', [2, 3, 5, 6, 7], hmin(10), hmin(19)],
    ['cook', 'cook', [4, 5, 6, 7, 1], hmin(16), hmin(23)],
    ['cook', 'cook', [1, 3, 5, 6, 7], hmin(12), hmin(21, 30)],
  ],
  b: [
    ['manager', 'manager', [2, 3, 4, 5, 6], hmin(10, 30), hmin(19, 30)],
    ['server', 'server', [1, 2, 3, 4, 5], hmin(11), hmin(16)],
    ['bartender', 'bartender', [3, 4, 5, 6, 7], hmin(16), hmin(23)],
    ['cook', 'chef', [2, 3, 4, 5, 6], hmin(10), hmin(19)],
    ['server', 'server', [3, 4, 5, 6, 7], hmin(16), hmin(22, 30)],
    ['server', 'server', [1, 2, 6, 7], hmin(11), hmin(20)],
    ['server', 'server', [5, 6, 7, 1], hmin(17), hmin(22, 30)],
    ['cook', 'cook', [7, 1, 2, 3], hmin(10), hmin(19)],
    ['cook', 'cook', [4, 5, 6, 7], hmin(14), hmin(22, 30)],
    ['cook', 'cook', [1, 2, 5, 6], hmin(16), hmin(22, 30)],
  ],
};

/**
 * The named people of an outlet take the first pattern of their role in CREW order; the
 * other patterns get people named from the country's name parts (never twice).
 * Answers [name, role, level, { isoDow: [start, end] }].
 */
function crewOf(named, plan, used, salt) {
  const left = named.slice();
  let k = salt;
  // Every first and last name pair once, in a scattered order (37 shares no factor with the pair count).
  const F = NM.first.length;
  const all = F * NM.last.length;
  const fresh = () => {
    for (let tries = 0; tries < all; tries++) {
      const idx = (k * 37) % all;
      k++;
      const nm = NM.first[idx % F] + ' ' + NM.last[Math.floor(idx / F)];
      if (!used.has(nm)) {
        used.add(nm);
        return nm;
      }
    }
    throw new Error('not enough names for the crew');
  };
  return plan.map(([role, level, days, start, end]) => {
    const i = left.findIndex((x) => x[1] === role);
    let name;
    if (i >= 0) {
      name = left[i][0];
      left.splice(i, 1);
    } else name = fresh();
    const week = {};
    for (const d of days) week[d] = [start, end];
    return [name, role, level, week];
  });
}
/** A smaller volume (--scale under 1) keeps a smaller crew: the first patterns of each role, at least one. */
function scaled(plan) {
  const keep = Math.max(0.45, Math.min(1, SCALE));
  const n = {};
  for (const c of plan) n[c[0]] = (n[c[0]] || 0) + 1;
  const seen = {};
  return plan.filter((c) => {
    seen[c[0]] = (seen[c[0]] || 0) + 1;
    return seen[c[0]] <= Math.max(1, Math.ceil(n[c[0]] * keep));
  });
}
{
  const used = new Set([NM.owner].concat(NM.a.map((x) => x[0]), NM.b.map((x) => x[0])));
  NM.a = crewOf(NM.a, scaled(CREW.a), used, 1);
  NM.b = crewOf(NM.b, scaled(CREW.b), used, 37);
}
/**
 * The outlet's own labour rules (labour.settings) applied to its crew's weekly patterns, so the
 * roster a person copies week to week breaks none of them: each shift gets the break the rules
 * ask for (and the demo's 30 minutes from seven hours), a day ends where daily overtime or the
 * day's limit would start, and a week drops its quietest days until it is under the weekly
 * overtime threshold and the weekly limit. A pattern day becomes [start, end, break_min].
 */
function fitCrew(crew, rules) {
  const r = rules || {};
  const breakFor = (span) => {
    let need = 0;
    for (const b of r.breaks || []) if (b && b.paid !== true && typeof b.after_min === 'number' && typeof b.break_min === 'number' && span > b.after_min && b.break_min > need) need = b.break_min;
    return Math.max(need, span >= 420 ? 30 : 0);
  };
  const lowest = (when) => (r.ot || []).filter((t) => t && t.when === when && typeof t.threshold_min === 'number').reduce((m, t) => Math.min(m, t.threshold_min), Infinity);
  const dayCap = Math.min(lowest('daily_over'), typeof r.max_day_min === 'number' ? r.max_day_min : Infinity);
  const weekCap = Math.min(lowest('weekly_over'), typeof r.max_week_min === 'number' ? r.max_week_min : Infinity);
  const spanCap = typeof r.max_span_min === 'number' ? r.max_span_min : Infinity;
  // The quietest days go first when a week is too long: Monday, Tuesday, Wednesday, Sunday, Thursday.
  const QUIET = [1, 2, 3, 7, 4, 5, 6];
  let trimmed = 0;
  let dropped = 0;
  for (const c of crew) {
    const week = c[3];
    for (const d of Object.keys(week)) {
      let [s, e] = week[d];
      let b = breakFor(e - s);
      for (let i = 0; i < 3 && (e - s - b > dayCap || e - s > spanCap); i++) {
        e = s + Math.min(dayCap + b, spanCap);
        b = breakFor(e - s);
        trimmed++;
      }
      week[d] = [s, e, b];
    }
    const paid = () => Object.values(week).reduce((a, x) => a + (x[1] - x[0] - x[2]), 0);
    for (const d of QUIET) {
      if (paid() <= weekCap || Object.keys(week).length <= 1) break;
      if (week[d]) {
        delete week[d];
        dropped++;
      }
    }
  }
  return { trimmed, dropped };
}

/** An hourly rate in the outlet currency's minor units. */
function rateMinor(level, cur) {
  const r = (RATES[cur] || RATES.MYR)[level] || 0;
  return CUR[cur] && CUR[cur].step >= 1 ? Math.round(r) : Math.round(r * 100);
}
const BRAND = 'Selasih Kitchen and Bar';
const OWNER = { name: NM.owner, email: P.email, password: 'selasih-demo-1', pin: '246810' };

/* -------------------------------------------------------------- the clock */

function offsetMin(zone, ms) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 60000);
}
/** The instant of a local wall time: day YYYY-MM-DD plus minutes (may pass 1440). */
function atLocal(zone, day, min) {
  const base = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) + Math.round(min * 60000);
  let ms = base - offsetMin(zone, base) * 60000;
  ms = base - offsetMin(zone, ms) * 60000;
  return ms;
}
function localOf(zone, ms) {
  const o = offsetMin(zone, ms);
  const d = new Date(ms + o * 60000);
  return { day: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes(), dow: d.getUTCDay() };
}
function addDays(day, n) {
  const d = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) + n * 86400000);
  return d.toISOString().slice(0, 10);
}
const dowOf = (day) => new Date(day + 'T00:00:00Z').getUTCDay(); // 0 Sunday
const isoDow = (day) => ((dowOf(day) + 6) % 7) + 1; // 1 Monday

/* ------------------------------------------------------------- the runner */

const { client } = await import(pathToFileURL(join(APP, 'tools', 'dev', 'api.mjs')).href);
const http = client({ port: PORT, app: APP, owner: OWNER.email, password: OWNER.password });
const BASE = `http://127.0.0.1:${PORT}`;
let TOKEN = '';
try {
  TOKEN = readFileSync(join(APP, '.agent-token'), 'utf8').trim();
} catch {
  TOKEN = '';
}

let HELPER = false;
try {
  const r = await fetch(BASE + '/api/zzdemo/ping', { headers: { 'X-ZZ-Demo': TOKEN } });
  HELPER = r.status === 200;
} catch {
  HELPER = false;
}

const stats = { calls: 0, failed: 0, byOp: {}, errors: {}, ms: {}, restamp: 0 };
let OWNER_ID = '';

/** The app's minute jobs stay off while the past is made (they would act on it at the real time). */
async function cronSwitch(on) {
  if (!HELPER) return;
  try {
    await fetch(BASE + '/api/zzdemo/cron', { method: 'POST', headers: { 'content-type': 'application/json', 'X-ZZ-Demo': TOKEN }, body: JSON.stringify({ on }) });
  } catch {
    /* a restart of the server starts them again anyway */
  }
}

/** A value at a dotted path ("check.id", "lines.0.id"). */
function atPath(obj, path) {
  let v = obj;
  for (const k of String(path).split('.')) {
    if (v === null || v === undefined) return undefined;
    v = v[k];
  }
  return v;
}
function resolveLocal(v, answers) {
  if (typeof v === 'string' && v.charAt(0) === '@') {
    const m = /^@(\d+)\.([^|]+)(?:\|(ceil|add):(-?\d+))?$/.exec(v);
    if (m === null) return v;
    let x = answers[Number(m[1])] ? atPath(answers[Number(m[1])], m[2]) : undefined;
    if (m[3] === 'ceil' && typeof x === 'number') x = Math.ceil(x / Number(m[4])) * Number(m[4]);
    if (m[3] === 'add' && typeof x === 'number') x += Number(m[4]);
    return x;
  }
  if (Array.isArray(v)) return v.map((x) => resolveLocal(x, answers));
  if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveLocal(x, answers)]));
  return v;
}

/**
 * A batch of calls run in order. add() answers the call's index, so a later
 * call of the same batch can name its answer: ref(i, 'id') -> "@i.id".
 * `save(answer)` runs after the batch with the picked fields (or the answer).
 */
class Batch {
  constructor() {
    this.calls = [];
    this.saves = [];
  }
  add(op, params, as, at, o = {}) {
    const i = this.calls.length;
    this.calls.push({ op, params: params || {}, as: as ?? null, at: typeof at === 'number' ? Math.round(at) : undefined, pick: o.pick, full: o.full === true || (o.pick === undefined && o.save !== undefined), quiet: o.quiet });
    this.saves.push(o.save || null);
    return i;
  }
  get size() {
    return this.calls.length;
  }
}
const ref = (i, path) => '@' + i + '.' + path;

function asFor(as) {
  if (as === 'owner') return HELPER ? { member: OWNER_ID } : 'owner';
  if (as === null || as === 'anon') return HELPER ? null : 'anon';
  return as;
}

function noteResult(call, r) {
  stats.calls++;
  stats.byOp[call.op] = (stats.byOp[call.op] || 0) + 1;
  if (typeof r.t === 'number') stats.ms[call.op] = (stats.ms[call.op] || 0) + r.t;
  if (r.s >= 400 && !(call.quiet && r.b && call.quiet.includes(r.b.code))) {
    stats.failed++;
    const key = call.op + ' ' + r.s + ' ' + ((r.b && r.b.code) || '');
    const e = (stats.errors[key] = stats.errors[key] || { n: 0, sample: '' });
    e.n++;
    if (e.sample === '') {
      e.sample = String((r.b && r.b.message) || JSON.stringify(r.b)).slice(0, 220);
      if (process.env.SEED_DEBUG) console.log('[seed] first refusal: ' + key + ': ' + e.sample + ' params ' + JSON.stringify(call.params).slice(0, 300));
    }
  }
}

async function run(batch) {
  if (batch.size === 0) return [];
  let results;
  if (HELPER) {
    const body = { port: PORT, calls: batch.calls.map((c) => Object.assign({}, c, { as: asFor(c.as) })) };
    let res = null;
    for (let tries = 0; tries < 5; tries++) {
      res = await fetch(BASE + '/api/zzdemo/replay', { method: 'POST', headers: { 'content-type': 'application/json', 'X-ZZ-Demo': TOKEN }, body: JSON.stringify(body) });
      if (res.status !== 429) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const j = await res.json();
    if (!Array.isArray(j.results)) throw new Error('replay failed: ' + JSON.stringify(j).slice(0, 400));
    results = j.results;
    stats.restamp += j.restamp_ms || 0;
  } else {
    results = [];
    const answers = [];
    for (const c of batch.calls) {
      const params = {};
      for (const [k, v] of Object.entries(resolveLocal(c.params, answers))) params[k] = v;
      const as = resolveLocal(asFor(c.as), answers);
      const r = await http.call(c.op, params, { as: as === null ? 'anon' : as });
      answers.push(r.status < 400 ? r.body : null);
      let keep = null;
      if (r.status >= 400 || c.full) keep = r.body;
      else if (Array.isArray(c.pick)) keep = Object.fromEntries(c.pick.map((p) => [p, atPath(r.body, p)]));
      results.push({ s: r.status, b: keep });
    }
  }
  results.forEach((r, i) => {
    noteResult(batch.calls[i], r);
    const save = batch.saves[i];
    if (save && r.s < 400) {
      try {
        save(r.b || {});
      } catch (err) {
        console.error('[seed] save of ' + batch.calls[i].op + ' failed:', err.message);
      }
    }
  });
  return results;
}

/** One call now (or at a time), answering the whole answer. */
async function one(op, params, as, at) {
  const b = new Batch();
  b.add(op, params, as, at, { full: true });
  const [r] = await run(b);
  if (r.s >= 400) {
    const err = new Error(op + ' -> ' + r.s + ' ' + ((r.b && r.b.code) || '') + ': ' + ((r.b && r.b.message) || ''));
    err.body = r.b;
    throw err;
  }
  return r.b;
}
const first = (b, ...paths) => {
  for (const p of paths) {
    const v = b && Object.prototype.hasOwnProperty.call(b, p) ? b[p] : atPath(b, p);
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
};

/* -------------------------------------------------------------- the world */

const W = {
  managers: [],
  outlets: [], // { key, cfg, id, zone, cur, tables, ... }
  items: {}, // key -> id
  options: {}, // group key -> { group id, options: [[name, id, item?]] }
  stock: {}, // key -> id
  suppliers: {}, // category -> [ids]
  staff: {}, // name -> { id, pin, role, outlet }
  presets: {},
  reasons: {},
  guests: [],
  feedbackQueue: [],
  refundQueue: [],
  counters: { checks: 0, guests: 0, bookings: 0, delivery: 0, feedback: 0, reviews: 0 },
};
let NOW = Date.now();
const log = (...a) => console.log('[seed ' + ((Date.now() - T_START) / 1000).toFixed(0).padStart(4) + 's]', ...a);

async function main() {
  const st = await http.call('app.status', {}, { as: 'anon' });
  if (st.status !== 200) throw new Error('the app does not answer on port ' + PORT + ': ' + st.status);
  if (st.body.setup_needed === false) {
    console.error('This database is already set up (' + st.body.business_name + '). The demo seed runs only on an empty database: reset it first (tools/dev/reset.sh).');
    process.exit(3);
  }
  await cronSwitch(false);
  log(HELPER ? 'clock helper found: ' + DAYS + ' days of history through the operations' : 'no clock helper: the business and today only (see reference/notes/demo.md)');
  const cfgA = OUTLETS[P.outlets[0]];
  const cfgB = OUTLETS[P.outlets[1]];
  const ctyA = await http.op('setup.country', { code: cfgA.country }, { as: 'anon' });
  const ctyB = await http.op('setup.country', { code: cfgB.country }, { as: 'anon' });
  const A = { key: 'A', cfg: cfgA, zone: ctyA.default_timezone, cur: cfgA.cur, cty: ctyA };
  const B = { key: 'B', cfg: cfgB, zone: ctyB.default_timezone, cur: cfgB.cur, cty: ctyB };
  W.outlets = [A, B];
  const todayA = localOf(A.zone, NOW).day;
  A.today = todayA;
  B.today = localOf(B.zone, NOW).day;
  const histDays = HELPER ? DAYS : 0;
  A.firstDay = addDays(todayA, -histDays);
  B.firstDay = addDays(B.today, -Math.min(B_DAYS, histDays));
  const setupAt = HELPER ? atLocal(A.zone, addDays(A.firstDay, -2), 10 * 60) : undefined;

  await stageSetup(A, setupAt);
  await fitRoster(A, NM.a, setupAt);
  await stageMenu(A, setupAt ? setupAt + 3600000 : undefined);
  await stageFloor(A, setupAt ? setupAt + 2 * 3600000 : undefined);
  await stageStaff(A, setupAt ? setupAt + 3 * 3600000 : undefined);
  await managerSignIns(A, NM.a, setupAt ? setupAt + 3 * 3600000 + 600000 : undefined);
  await stageStock(A, setupAt ? setupAt + 4 * 3600000 : undefined);
  await stageReach(A, setupAt ? setupAt + 5 * 3600000 : undefined);
  await stageSafety(A, setupAt ? setupAt + 6 * 3600000 : undefined);
  await stageTeam(A, setupAt ? setupAt + 7 * 3600000 : undefined);
  await stageChannels(A, setupAt ? setupAt + 8 * 3600000 : undefined);
  makeGuests();
  const bAt = HELPER ? atLocal(B.zone, addDays(B.firstDay, -1), 10 * 60) : undefined;
  if (!HELPER) await stageOutletB(B, undefined);

  // History, then today until now: one event queue in time order across both outlets.
  // The past first: every day before today, in time order across both outlets.
  const queue = [];
  if (HELPER) queue.push({ t: bAt, kind: 'outletB', run: async () => stageOutletB(B, bAt) });
  let n = 0;
  for (let d = A.firstDay; d < todayA; d = addDays(d, 1), n++) planDay(A, d, queue);
  if (n > 0) log('planned ' + queue.length + ' events for ' + n + ' days at ' + A.cfg.name);
  await drain(queue, B);
  // Then today up to the moment the history is done, so tonight's tables and tickets are fresh.
  NOW = Date.now();
  const q2 = [];
  planDay(A, A.today, q2);
  planDayB(B, B.today, q2);
  log('today: ' + q2.length + ' events up to ' + hm(localOf(A.zone, NOW).min) + ' at ' + A.cfg.name);
  await drain(q2, B);
  await stageToday(A, B);
  await finish(A, B);
}

/* ---------------------------------------------------------------- stages */

/** The crew's patterns fitted to the rules in force at the outlet (its rule pack applied). */
async function fitRoster(O, crew, at) {
  const ls = await one('labour.settings', { outlet: O.id }, 'owner', at);
  const fit = fitCrew(crew, ls && ls.rules);
  log('roster: ' + crew.length + ' patterns fitted to ' + ((ls && ls.pack && ls.pack.name) || 'the outlet rules') + ' (' + fit.trimmed + ' shift' + (fit.trimmed === 1 ? '' : 's') + ' cut back to the day limit, ' + fit.dropped + ' day' + (fit.dropped === 1 ? '' : 's') + ' dropped for the week limit)');
}

/**
 * The managers sign in to the back office too (an invite with the owner's PIN, accepted with
 * their own password), linked to their staff record, so hand-overs to managers reach people.
 */
async function managerSignIns(O, crew, at) {
  const mail = OWNER.email.split('@')[1];
  const b = new Batch();
  const list = crew.filter(([, role]) => role === 'manager');
  for (const [name] of list) {
    const email = name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '') + '@' + mail;
    const m = { name, email, password: 'selasih-manager-1' };
    W.managers.push(m);
    b.add('members.invite', { email, name, role: 'manager', outlets: [O.id], staff: W.staff[name].id, pin: OWNER.pin }, 'owner', at, { pick: ['code', 'invite.code', 'member.invite_code'], save: (r) => (m.code = first(r, 'code', 'invite.code', 'member.invite_code', 'invite_code')) });
  }
  await run(b);
  const b2 = new Batch();
  for (const m of W.managers.filter((x) => x.code && !x.joined)) {
    m.joined = true;
    b2.add('auth.accept-invite', { email: m.email, code: m.code, password: m.password }, 'anon', at ? at + 60000 : undefined);
  }
  await run(b2);
  log('managers: ' + list.length + ' at ' + O.cfg.name + ' sign in to the back office');
}

async function stageSetup(A, at) {
  const cfg = A.cfg;
  const outlet = { name: cfg.name, country: cfg.country, city: cfg.city, address: cfg.address };
  if (cfg.region) outlet.region = cfg.region;
  if (cfg.taxes) outlet.taxes = cfg.taxes;
  const s = await one('setup.complete', { business_name: BRAND, service_style: 'both', outlet, owner: { name: OWNER.name, email: OWNER.email, password: OWNER.password }, pin: OWNER.pin }, 'anon', at);
  OWNER_ID = s.member.id;
  http.setToken(OWNER.email, s.token);
  A.id = s.outlet.id;
  W.staff[OWNER.name] = { id: s.staff.id, pin: s.staff.pin_once, role: 'owner', outlet: 'all' };
  const b = new Batch();
  const upd = { outlet: A.id, code: cfg.code, phone: cfg.phone, public_slug: cfg.slug, address: cfg.address, tax_id: cfg.tax_id || '', hours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dow: d, open: '11:00', close: d === 5 || d === 6 ? '23:30' : '22:30' })), receipt: { header: [BRAND], footer: [{ MY: 'Terima kasih! See you again soon.', DE: 'Vielen Dank und bis bald!', JP: 'Arigato gozaimashita!' }[cfg.country] || 'Thank you! See you again soon.', 'Follow us @selasihkitchen'], legends: [], show_tax_breakdown: true }, kitchen: { amber_min: 12, red_min: 20 } };
  if (cfg.service) upd.service_charge = cfg.service;
  if (cfg.tips) upd.tips = cfg.tips;
  b.add('outlets.update', upd, 'owner', at);
  b.add('settings.update', { public_base_url: '' }, 'owner', at);
  b.add('outlet-packs.preview', { outlet: A.id }, 'owner', at, { save: (r) => (A.pack = r) });
  b.add('approve.reasons', {}, 'owner', at, { save: (r) => (W.reasonsRaw = r) });
  b.add('discounts.list', { outlet: A.id }, 'owner', at, { save: (r) => (W.presetsRaw = r) });
  b.add('allergens.list', { outlet: A.id }, 'owner', at, { save: (r) => (A.allergens = (r.allergens || []).map((x) => x.code)) });
  b.add('tax.classes', {}, 'owner', at, { save: (r) => (W.taxClasses = (Array.isArray(r) ? r : []).map((x) => x.code)) });
  await run(b);
  // The country's rule pack, with the owner's PIN (where a pack exists).
  const pk = await run(addOne('outlet-packs.apply', { outlet: A.id, pin: OWNER.pin }, 'owner', at));
  A.packApplied = pk[0].s < 400;
  await fiscalAlongside(A, at);
  for (const r of Array.isArray(W.reasonsRaw) ? W.reasonsRaw : []) (W.reasons[r.rule] = W.reasons[r.rule] || []).push(r.code);
  const presets = Array.isArray(W.presetsRaw) ? W.presetsRaw : (W.presetsRaw && (W.presetsRaw.presets || W.presetsRaw.discounts)) || [];
  for (const p of presets) W.presets[p.name] = p.id;
  log('setup: ' + BRAND + ', ' + cfg.name + ' (' + cfg.country + ', ' + A.cur + ')' + (A.packApplied ? ', rule pack applied' : ', no rule pack'));
}
/**
 * Where the rule pack requires fiscal signing (Germany's TSE), the demo records
 * with the owner's PIN that a certified till is used alongside, so this app keeps
 * non-fiscal records ("Not a fiscal receipt"); it never fakes a signature.
 */
async function fiscalAlongside(O, at) {
  if (O.cfg.country !== 'DE') return;
  const r = await run(addOne('fiscal.external', { outlet: O.id, on: true, note: 'Certified till with its TSE at the counter', pin: OWNER.pin }, 'owner', at));
  O.fiscalExternal = r[0].s < 400;
  log('fiscal: ' + O.cfg.name + (O.fiscalExternal ? ' records a certified till alongside (non-fiscal receipts here)' : ' could not record the till alongside: ' + JSON.stringify(r[0].b).slice(0, 160)));
}

function addOne(op, params, as, at, o) {
  const b = new Batch();
  b.add(op, params, as, at, o);
  return b;
}

async function stageMenu(A, at) {
  const b = new Batch();
  // Stations: the seeded Kitchen becomes the Grill; Wok, Cold and Expo join it and the Bar.
  b.add('stations.list', { outlet: A.id }, 'owner', at, { save: (r) => (A.stationsRaw = r.stations || r) });
  await run(b);
  const kitchen = A.stationsRaw.find((s) => s.kind === 'prep');
  const bar = A.stationsRaw.find((s) => s.kind === 'bar');
  A.stations = { grill: kitchen.id, bar: bar.id };
  const b2 = new Batch();
  b2.add('stations.update', { station: kitchen.id, name: 'Grill', sort: 10 }, 'owner', at);
  b2.add('stations.add', { outlet: A.id, name: 'Wok', kind: 'prep', sort: 20 }, 'owner', at, { pick: ['id', 'station.id'], save: (r) => (A.stations.wok = first(r, 'id', 'station.id')) });
  b2.add('stations.add', { outlet: A.id, name: 'Cold and Pastry', kind: 'prep', sort: 30 }, 'owner', at, { pick: ['id', 'station.id'], save: (r) => (A.stations.cold = first(r, 'id', 'station.id')) });
  b2.add('stations.update', { station: bar.id, sort: 40 }, 'owner', at);
  b2.add('stations.add', { outlet: A.id, name: 'Pass', kind: 'expo', sort: 50 }, 'owner', at, { pick: ['id', 'station.id'], save: (r) => (A.stations.expo = first(r, 'id', 'station.id')) });
  await run(b2);
  const allergen = (codes) => allergensFor(A, codes);
  // Categories.
  const b3 = new Batch();
  const cats = {};
  for (const [name, course, station, icon] of MENU) b3.add('categories.add', { name, course, station: A.stations[station], icon, outlet: A.id }, 'owner', at, { pick: ['id'], save: (r) => (cats[name] = r.id) });
  await run(b3);
  // Modifier groups that are not set-meal parts.
  const b4 = new Batch();
  for (const [key, g] of Object.entries(GROUPS)) {
    if (g.parts) continue;
    const options = g.options.map(([name, price, label, dflt, al]) => ({ name, price: money(price, A.cur), kitchen_label: label, default: dflt === true, allergens: allergen(al || []) }));
    b4.add('modifiers.add-group', { name: g.name, kitchen_name: g.kitchen, min: g.min, max: g.max, free: 0, options, outlet: A.id }, 'owner', at, { full: true, save: (r) => (W.options[key] = { id: first(r, 'id', 'group.id'), options: (first(r, 'options', 'group.options') || []).map((o) => [o.name, o.id]) }) });
  }
  await run(b4);
  // Items (the set lunch after its parts).
  const taxOf = (k) => (BAR_ALCOHOL.has(k) ? 'alcohol' : ITEM[k].cat === 'Drinks' ? 'drink' : 'food');
  const b5 = new Batch();
  for (const it of Object.values(ITEM)) {
    if (it.key === 'set_lunch') continue;
    b5.add('items.add', { name: it.name, category: cats[it.cat], prices: { default: money(it.price, A.cur) }, tax_class: taxOf(it.key), course: it.course, prep_min: it.prep, kitchen_name: KITCHEN[it.key] || it.name.toUpperCase().slice(0, 18), allergens: allergen(it.allergens), diets: it.diets, modifier_groups: it.groups.map((g) => W.options[g] && W.options[g].id).filter(Boolean), favourite: ['nasi_lemak', 'ckt', 'teh_tarik', 'limau', 'satay_chicken', 'rendang', 'lager'].includes(it.key), status: 'live', outlet: A.id }, 'owner', at, { pick: ['id'], save: (r) => (W.items[it.key] = r.id) });
  }
  await run(b5);
  const b6 = new Batch();
  for (const [key, g] of Object.entries(GROUPS)) {
    if (!g.parts) continue;
    const options = g.parts.map((p, i) => ({ name: ITEM[p].name, price: money(0, A.cur), kitchen_label: (KITCHEN[p] || ITEM[p].name).split(' ')[0], item: W.items[p], default: i === 0 }));
    b6.add('modifiers.add-group', { name: g.name, kitchen_name: g.kitchen, min: g.min, max: g.max, free: 0, options, outlet: A.id }, 'owner', at, { full: true, save: (r) => (W.options[key] = { id: first(r, 'id', 'group.id'), options: (first(r, 'options', 'group.options') || []).map((o) => [o.name, o.id]) }) });
  }
  await run(b6);
  const set = ITEM.set_lunch;
  const b7 = new Batch();
  b7.add('items.add', { name: set.name, category: cats[set.cat], prices: { default: money(set.price, A.cur) }, tax_class: 'food', course: 'mains', prep_min: 8, kitchen_name: 'SET LUNCH', description: 'Monday to Friday, 11:30 to 15:00: a main, a drink and a dessert.', modifier_groups: ['set_main', 'set_drink', 'set_dessert'].map((g) => W.options[g].id), status: 'live', outlet: A.id }, 'owner', at, { pick: ['id'], save: (r) => (W.items.set_lunch = r.id) });
  b7.add('menus.add', { outlet: A.id, name: 'All day', windows: [], categories: [], sort: 10 }, 'owner', at);
  await run(b7);
  A.cats = cats;
  log('menu: ' + Object.keys(W.items).length + ' items in ' + Object.keys(cats).length + ' categories, ' + Object.keys(W.options).length + ' modifier groups');
}

async function stageFloor(A, at) {
  const b = new Batch();
  b.add('areas.list', { outlet: A.id }, 'owner', at, { full: true, save: (r) => (A.area1 = (Array.isArray(r) ? r : r.areas)[0]) });
  await run(b);
  const L = [];
  const add = (o) => L.push(Object.assign({ op: 'add' }, o));
  // Dining room 1600 x 1100 cm: window two-tops, two rows of four-tops, booths on the wall, a round eight and a long six, the bar.
  add({ kind: 'zone', label: 'Window', x: 60, y: 40, w: 760, h: 200 });
  add({ kind: 'wall', x: 0, y: 0, w: 1600, h: 14 });
  add({ kind: 'wall', x: 1586, y: 0, w: 14, h: 1100 });
  add({ kind: 'door', x: 1586, y: 960, w: 90, h: 90, rotation: 90 });
  add({ kind: 'label', label: 'Entrance', x: 1420, y: 1020, w: 160, h: 50 });
  add({ kind: 'label', label: 'Kitchen pass', x: 1300, y: 40, w: 220, h: 50 });
  [120, 300, 480, 660].forEach((x, i) => add({ kind: 'table', label: 'T' + (i + 1), shape: 'round', seats: 2, x, y: 90, w: 90, h: 90, ...(i < 2 ? { availability: 'walk_in' } : {}) }));
  [0, 1].forEach((r) => [130, 380, 630].forEach((x, i) => add({ kind: 'table', label: 'T' + (5 + r * 3 + i), shape: 'square', seats: 4, x, y: 330 + r * 220, w: 110, h: 110 })));
  [130, 310, 490, 670].forEach((y, i) => add({ kind: 'table', label: 'T' + (11 + i), shape: 'booth', seats: 4, x: 900, y, w: 160, h: 140 }));
  add({ kind: 'table', label: 'T15', shape: 'round', seats: 8, x: 140, y: 800, w: 180, h: 180 });
  add({ kind: 'table', label: 'T16', shape: 'rect', seats: 6, x: 430, y: 840, w: 220, h: 110, combinable: true });
  add({ kind: 'wall', x: 1160, y: 760, w: 400, h: 40 });
  add({ kind: 'label', label: 'Bar', x: 1290, y: 820, w: 140, h: 50 });
  [0, 1, 2, 3, 4, 5].forEach((i) => add({ kind: 'bar_seat', label: 'B' + (i + 1), shape: 'round', seats: 1, x: 1170 + i * 64, y: 690, w: 52, h: 52 }));
  const b2 = new Batch();
  b2.add('areas.update', { area: A.area1.id, name: 'Dining room', width: 1600, height: 1100 }, 'owner', at);
  b2.add('floor.save', { area: A.area1.id, expected_version: A.area1.version || 0, edits: L }, 'owner', at);
  b2.add('areas.add', { outlet: A.id, name: 'Terrace', width: 1300, height: 800 }, 'owner', at, { pick: ['id', 'area.id'], save: (r) => (A.area2 = first(r, 'id', 'area.id')) });
  await run(b2);
  const T = [{ op: 'add', kind: 'zone', label: 'Garden terrace', x: 40, y: 40, w: 1220, h: 720 }, { op: 'add', kind: 'label', label: 'Planters', x: 540, y: 380, w: 200, h: 50 }];
  [0, 1, 2, 3].forEach((i) => T.push({ op: 'add', kind: 'table', label: 'T' + (17 + i), shape: 'round', seats: 2, x: 120 + i * 280, y: 130, w: 90, h: 90 }));
  [0, 1, 2, 3].forEach((i) => T.push({ op: 'add', kind: 'table', label: 'T' + (21 + i), shape: 'square', seats: 4, x: 110 + i * 280, y: 520, w: 110, h: 110 }));
  const b3 = new Batch();
  b3.add('floor.save', { area: A.area2, expected_version: 0, edits: T }, 'owner', at);
  b3.add('floor.prefs-save', { outlet: A.id, dirty_after_paid: false }, 'owner', at);
  b3.add('tables.list', { outlet: A.id }, 'owner', at, { full: true, save: (r) => (A.tablesRaw = Array.isArray(r) ? r : r.tables) });
  await run(b3);
  // Each table belongs to one lane, so a table freed in one lane is never reused by the other at the same moment:
  // the booths T13 and T14 and the terrace are the bar register's, the rest the handheld's (and the host stand's bookings).
  const yLane = (label) => /^T(1[34]|1[7-9]|2[0-4])$/.test(label);
  A.tables = A.tablesRaw.map((t) => ({ id: t.id, label: t.label, seats: t.seats, kind: t.kind, busy: [], lane: yLane(t.label) ? 'Y' : 'X' }));
  log('floor: ' + A.tables.filter((t) => t.kind !== 'bar_seat').length + ' tables and ' + A.tables.filter((t) => t.kind === 'bar_seat').length + ' bar seats in 2 areas');
}

async function stageStaff(A, at) {
  const colours = [3, 9, 5, 11, 2, 7, 8, 4, 6, 10, 12, 1];
  const b = new Batch();
  let n = 0;
  const pins = new Set([W.staff[OWNER.name].pin]);
  const pinFor = (i) => {
    let p = String(2000 + ((i * 3571 + 1307) % 7900));
    while (pins.has(p)) p = String(Number(p) + 7);
    pins.add(p);
    return p;
  };
  const shown = new Set();
  for (const [name, role, level] of NM.a) {
    const pin = pinFor(n);
    // The name on tiles and tickets: the first name (Lim Ah Seng and Tan Wei Jie go by the last), the
    // surname's initial added when two share a first name.
    let display = name.split(' ')[0] === 'Lim' || name.split(' ')[0] === 'Tan' ? name.split(' ').slice(-1)[0] : name.split(' ')[0];
    if (shown.has(display)) display = display + ' ' + name.split(' ').slice(-1)[0].charAt(0);
    shown.add(display);
    W.staff[name] = { pin, role, outlet: 'A', display };
    b.add('staff.add', { name, display_name: display, role, outlets: [A.id], pin, colour: colours[n % 12], phone: NM.phone(500 + n), starts: addDays(A.firstDay, -ri(60, 700)), pay: { type: 'hourly', rate_minor: rateMinor(level, A.cur), currency: A.cur } }, 'owner', at, { pick: ['id'], save: (r) => (W.staff[name].id = r.id) });
    n++;
  }
  await run(b);
  // Devices: two registers, a handheld, three kitchen screens, the pass, the host stand, the order board and the time clock.
  const devs = [
    ['R1', 'Front counter', 'register'],
    ['R2', 'Bar register', 'register'],
    ['HH', 'Floor handheld', 'handheld'],
    ['K1', 'Grill screen', 'kitchen', A.stations.grill],
    ['K2', 'Wok screen', 'kitchen', A.stations.wok],
    ['K3', 'Cold and pastry screen', 'kitchen', A.stations.cold],
    ['EX', 'Pass', 'expo'],
    ['HO', 'Host stand', 'host'],
    ['BD', 'Order board', 'board'],
    ['KI', 'Time clock', 'kiosk'],
  ];
  A.dev = {};
  await pairDevices(A, devs, at);
  log('staff: ' + NM.a.length + ' people at ' + A.cfg.name + '; ' + devs.length + ' devices paired');
}

async function pairDevices(O, devs, at) {
  const b = new Batch();
  for (const [key, name, kind, station] of devs) {
    const i = b.add('devices.add', { outlet: O.id, name, kind, station: station || '' }, 'owner', at, { pick: ['device.id', 'code'] });
    b.add('devices.pair', { code: ref(i, 'code') }, 'anon', at, { pick: ['device_token', 'device.id'], save: (r) => (O.dev[key] = { id: r['device.id'], token: r.device_token, kind, session: '', who: '' }) });
  }
  await run(b);
  // Registers, handheld, host stand and time clock stay unlocked through the seed (put back at the end).
  const b2 = new Batch();
  for (const [key, , kind] of devs) if (O.dev[key] && ['register', 'handheld', 'host', 'kiosk'].includes(kind)) b2.add('devices.update', { device: O.dev[key].id, prefs: { auto_lock_min: 0 } }, 'owner', at);
  await run(b2);
}

async function stageStock(A, at) {
  if (A.cfg.country !== 'MY') {
    let k = 0;
    for (const [cat, list] of Object.entries(SUPPLIERS)) list.forEach((row, i) => {
      row[0] = SUPPLIERS_INTL[cat][i][0];
      row[1] = NM.first[(k * 7 + 3) % NM.first.length] + ' ' + NM.last[(k * 5 + 1) % NM.last.length];
      k++;
    });
  }
  const b = new Batch();
  for (const [cat, list] of Object.entries(SUPPLIERS)) {
    W.suppliers[cat] = [];
    list.forEach(([name, contact, channel, lead, days, min], i) => {
      const slug = name.toLowerCase().replace(/[^a-z]+/g, '');
      b.add('suppliers.add', { name, contact, phone: NM.phone(900 + Object.keys(W.suppliers).length * 3 + i), email: 'orders@' + slug.slice(0, 18) + '.example', whatsapp: channel === 'whatsapp' ? NM.phone(950 + i) : '', order_channel: channel, lead_days: lead, order_days: days, min_order: Number(money(min, A.cur)), terms: i === 0 ? 'COD' : '30 days' }, 'owner', at, { pick: ['id', 'supplier.id'], save: (r) => W.suppliers[cat].push(first(r, 'id', 'supplier.id')) });
    });
  }
  await run(b);
  const use = dailyUsage(A);
  A.pars = {};
  const b2 = new Batch();
  for (const [key, name, kind, cat, unit, cost, storage, par0, reorder0, pack, packQty, al] of STOCK) {
    const u = use[key] || 0;
    const nice = (x) => (x >= 20 ? Math.ceil(x / 5) * 5 : x >= 5 ? Math.ceil(x) : Math.ceil(x * 10) / 10);
    const par = u > 0 ? Math.max(nice(u * 4.5), packQty) : par0;
    const reorder = u > 0 ? Math.max(nice(u * 2.2), packQty / 2) : reorder0;
    A.pars[key] = par;
    b2.add('stock-edit.add', { name, kind, category: cat, count_unit: unit, cost: Number(money(cost, A.cur)), storage, par, reorder_at: reorder, outlet: A.id, supplier: W.suppliers[cat][0], pack, pack_qty: packQty, supplier_price: Number(money(cost * packQty, A.cur)), allergens: allergensFor(A, al) }, 'owner', at, { pick: ['id', 'item.id'], save: (r) => (W.stock[key] = first(r, 'id', 'item.id')) });
  }
  await run(b2);
  // The second supplier of each category lists the same goods a little dearer.
  const b3 = new Batch();
  for (const [key, , , cat, unit, cost, , , , pack, packQty] of STOCK) b3.add('suppliers.item-save', { supplier: W.suppliers[cat][1], item: W.stock[key], pack, pack_qty: packQty, price: Number(money(cost * packQty * 1.06, A.cur)), preferred: false }, 'owner', at);
  for (const [dish, lines] of Object.entries(RECIPES)) b3.add('recipes.save', { item: W.items[dish], yield_qty: 1, status: 'live', outlet: A.id, lines: lines.map(([k, qty, unit]) => ({ stock_item: W.stock[k], qty, unit })) }, 'owner', at);
  // Opening count so on hand starts near par.
  const c = b3.add('counts.start', { outlet: A.id, name: 'Opening count' }, 'owner', at, { pick: ['id', 'count.id'] });
  b3.add('counts.enter', { count: ref(c, 'id'), lines: STOCK.map(([key, , , , unit]) => ({ stock_item: W.stock[key], parts: [{ unit, qty: Math.round(A.pars[key] * 0.95 * 100) / 100 }] })) }, 'owner', at + 1800000);
  b3.add('counts.post', { count: ref(c, 'id') }, 'owner', at + 1900000);
  await run(b3);
  A.lastCount = at;
  log('stock: ' + STOCK.length + ' stock items, ' + Object.values(W.suppliers).flat().length + ' suppliers, ' + Object.keys(RECIPES).length + ' recipes, opening count posted');
}

// The outlet's allergen list names some of the EU 14 differently (US wheat, Japan shrimp and squid).
const ALLERGEN_ALT = { gluten: ['wheat'], crustaceans: ['shrimp', 'crab', 'shellfish'], molluscs: ['squid', 'shellfish'], tree_nuts: ['walnut', 'cashew', 'almond'] };
function allergensFor(O, codes) {
  const list = O.allergens || [];
  const out = [];
  for (const c of codes) {
    const hit = [c].concat(ALLERGEN_ALT[c] || []).find((x) => list.includes(x));
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}

/** What a day takes from stock: dishes counted over sample checks, times the recipes, times checks a day. */
function dailyUsage(A) {
  const counts = {};
  const N = 300;
  for (let i = 0; i < N; i++) {
    const r = i / N;
    const mode = r < 0.55 ? 'dine_in' : r < 0.73 ? 'takeaway' : 'delivery';
    const covers = mode === 'dine_in' ? [1, 2, 2, 2, 3, 4, 4, 6][i % 8] : 1 + (i % 2);
    for (const l of linesFor(A, mode, covers, i % 2 ? 750 : 1170, '2026-11-18')) {
      const k = keyOf(l.item);
      counts[k] = (counts[k] || 0) + l.qty;
      for (const m of l.mods || []) for (const g of ['set_main', 'set_drink', 'set_dessert']) {
        const grp = W.options[g];
        const o = grp && grp.options.find((x) => x[1] === m.option);
        if (o) {
          const part = GROUPS[g].parts.find((p) => ITEM[p].name === o[0]);
          if (part) counts[part] = (counts[part] || 0) + l.qty;
        }
      }
    }
  }
  const perDay = 310 * SCALE;
  const use = {};
  for (const [dish, lines] of Object.entries(RECIPES)) for (const [k, qty] of lines) use[k] = (use[k] || 0) + (qty * (counts[dish] || 0) * perDay) / N;
  return use;
}

async function stageReach(A, at) {
  const b = new Batch();
  const rv = W.items.cendol;
  b.add('loyalty.program-save', { name: 'Selasih Rewards', active: true, earn: 'spend', earn_rate: CUR[A.cur].step >= 1 ? 0.01 : 1, tiers: [{ name: 'Member', min_points: 0 }, { name: 'Silver', min_points: 300 }, { name: 'Gold', min_points: 900 }], rewards: [{ name: money(10, A.cur) + ' off', points: 150, kind: 'amount', value_minor: Math.round(Number(money(10, A.cur)) * (CUR[A.cur].step >= 1 ? 1 : 100)) }, { name: 'Free cendol', points: 100, kind: 'item', item: rv }], birthday_reward: { name: 'Birthday dessert', kind: 'item', item: W.items.durian } }, 'owner', at);
  b.add('reviews.source-save', { outlet: A.id, platform: 'google', name: 'Google', public_url: 'https://g.page/r/selasih-' + A.cfg.code.toLowerCase() + '/review', listing_url: 'https://maps.google.com/?cid=' + (4800000000 + SEED) }, 'owner', at, { pick: ['id', 'source.id'], save: (r) => (A.srcGoogle = first(r, 'id', 'source.id')) });
  b.add('reviews.source-save', { outlet: A.id, platform: 'tripadvisor', name: 'Tripadvisor', public_url: 'https://www.tripadvisor.com/UserReviewEdit-selasih-' + A.cfg.code.toLowerCase(), listing_url: 'https://www.tripadvisor.com/Restaurant_Review-selasih-' + A.cfg.code.toLowerCase() }, 'owner', at, { pick: ['id', 'source.id'], save: (r) => (A.srcTrip = first(r, 'id', 'source.id')) });
  b.add('booking-shifts.defaults', { outlet: A.id }, 'owner', at);
  b.add('booking-settings.save', { outlet: A.id, public: { on: true, lead_min: 60, days_ahead: 60, note: 'Tables are held for 15 minutes. For groups over 8, call us.', waitlist: true } }, 'owner', at);
  b.add('booking-shifts.list', { outlet: A.id }, 'owner', at, { full: true, save: (r) => (A.bookingShifts = Array.isArray(r) ? r : r.shifts) });
  await run(b);
  log('reach: loyalty program, Google and Tripadvisor, booking shifts ' + (A.bookingShifts || []).map((s) => s.name + ' ' + s.from + '-' + s.to).join(', '));
}

async function stageSafety(A, at) {
  const b = new Batch();
  const pts = [['Walk-in chiller', 'fridge', 0, 5], ['Freezer', 'freezer', -22, -15], ['Bar fridge', 'fridge', 1, 5], ['Hot holding (bain-marie)', 'hot_hold', 63, null]];
  A.temps = [];
  for (const [name, kind, min, max] of pts) b.add('temps.point-save', Object.assign({ outlet: A.id, name, kind, unit: 'c', every_min: 240 }, min !== null ? { min } : {}, max !== null ? { max } : {}), 'owner', at, { pick: ['id', 'point.id'], save: (r) => A.temps.push({ id: first(r, 'id', 'point.id'), name, kind, min, max }) });
  b.add('checklists.starters', { outlet: A.id }, 'owner', at, { full: true, save: (r) => (A.starters = r) });
  await run(b);
  const b2 = new Batch();
  A.checklists = {};
  const open = [{ text: 'Walk-in chiller at 0 to 5 C', kind: 'check' }, { text: 'Hand wash stations stocked with soap and towels', kind: 'check' }, { text: 'Sanitiser made up at the right strength', kind: 'check' }, { text: 'Prep fridges labelled and in date', kind: 'check' }, { text: 'Pest check: no signs in kitchen and store', kind: 'check' }];
  const close = [{ text: 'Food covered, labelled and stored', kind: 'check' }, { text: 'Hot food cooled within 2 hours', kind: 'check' }, { text: 'Surfaces cleaned and sanitised', kind: 'check' }, { text: 'Floors swept and mopped', kind: 'check' }, { text: 'Bins emptied and lids closed', kind: 'check' }];
  b2.add('checklists.save', { outlet: A.id, name: 'Opening checks', kind: 'opening', due: '11:00', items: open, status: 'active' }, 'owner', at, { full: true, save: (r) => (A.checklists.open = r) });
  b2.add('checklists.save', { outlet: A.id, name: 'Closing checks', kind: 'closing', due: '23:30', items: close, status: 'active' }, 'owner', at, { full: true, save: (r) => (A.checklists.close = r) });
  // Food handler certificates: one runs out in 12 days.
  const people = NM.a.filter(([, role]) => ['cook', 'manager', 'bartender'].includes(role));
  people.forEach(([name], i) => {
    const issued = addDays(A.today, -ri(200, 680));
    const expires = i === 2 ? addDays(A.today, 12) : addDays(issued, 1095);
    b2.add('certificates.save', { outlet: A.id, staff: W.staff[name].id, kind: 'food_handler', number: 'FH-' + (40210 + i * 17), issuer: A.cfg.country === 'MY' ? 'Ministry of Health Malaysia (Food Handler Training)' : 'Food safety training provider', issued, expires }, 'owner', at);
  });
  b2.add('labels.shelf-life-save', { stock_item: W.stock.coconut_milk, hours: 48, basis: 'hours', storage: 'Walk-in chiller', note: 'Opened coconut milk' }, 'owner', at, { pick: ['id', 'shelf_life.id'], save: (r) => (A.shelfCoco = first(r, 'id', 'shelf_life.id')) });
  b2.add('labels.shelf-life-save', { stock_item: W.stock.rendang_paste, days: 5, basis: 'days', storage: 'Walk-in chiller', note: 'Rendang paste, once opened' }, 'owner', at, { pick: ['id', 'shelf_life.id'], save: (r) => (A.shelfRendang = first(r, 'id', 'shelf_life.id')) });
  await run(b2);
  const itemsOf = (c) => (c && (c.items || (c.checklist && c.checklist.items))) || [];
  A.checklists.openId = first(A.checklists.open, 'id', 'checklist.id');
  A.checklists.closeId = first(A.checklists.close, 'id', 'checklist.id');
  A.checklists.openItems = itemsOf(A.checklists.open).map((x) => x.id);
  A.checklists.closeItems = itemsOf(A.checklists.close).map((x) => x.id);
  log('safety: ' + A.temps.length + ' temperature points, opening and closing checklists, ' + people.length + ' certificates');
}

async function stageTeam(A, at) {
  const b = new Batch();
  // The labour target: Malaysia's wages are lower, so is its share of sales.
  b.add('labour.save', { outlet: A.id, targets: { kind: 'pct', value: A.cur === 'MYR' ? 1500 : 2500, band: 300 } }, 'owner', at);
  b.add('tips.pool-save', { outlet: A.id, name: 'Front of house', method: 'hours', roles: [{ role: 'server' }, { role: 'bartender' }, { role: 'host' }, { role: 'cashier' }], sources: { card_tips: true, cash_tips: true, declared_cash: true, service_bp: 0 }, active: true }, 'owner', at, { pick: ['id', 'pool.id'], save: (r) => (A.pool = first(r, 'id', 'pool.id')) });
  await run(b);
}

async function stageChannels(A, at) {
  const b = new Batch();
  // MakanGo pays its orders itself: the channel closes them with its own "Paid by MakanGo" tender.
  b.add('channels.connect', { outlet: A.id, provider: 'webhook', kind: 'delivery', name: 'MakanGo', prep_min: 15, auto_accept: false, auto_fire: true, price_level: 'default', commission_bp: 2500 }, 'owner', at, { full: true, save: (r) => (A.chan = first(r, 'id', 'channel.id')) });
  b.add('channels.connect', { outlet: A.id, provider: 'own', kind: 'qr', name: 'QR at the table', auto_accept: true, auto_fire: false }, 'owner', at, { full: true, save: (r) => (A.qrChan = first(r, 'id', 'channel.id')) });
  b.add('qr.make', { outlet: A.id }, 'owner', at);
  await run(b);
  log('channels: MakanGo delivery (generic webhook) and QR at the table');
}

/* ------------------------------------------------------------- the guests */

function makeGuests() {
  const used = new Set();
  for (let i = 0; i < 300; i++) {
    let name;
    do name = pick(NM.first) + ' ' + pick(NM.last);
    while (used.has(name));
    used.add(name);
    // A short history (--quick) keeps fewer regulars, so some reach the regulars segment (4 visits).
    const tier = i < (DAYS < 30 ? 8 : 40) ? 'regular' : i < 150 ? 'occasional' : 'rare';
    const g = { n: i, name, phone: NM.phone(i + 11), email: chance(0.6) ? name.toLowerCase().replace(/[^a-z]+/g, '.') + '@' + NM.mail : '', tier, id: null, created: false, visits: 0, allergy: i % 23 === 5 ? pick(['peanuts', 'crustaceans', 'milk', 'gluten']) : null, birthday: chance(0.4) ? pad(ri(1, 12)) + '-' + pad(ri(1, 28)) : '' };
    W.guests.push(g);
  }
}
function guestFor() {
  const r = rnd();
  // A quarter of the guests at the door are new to the book, until all 300 have come once.
  if (r < 0.25) {
    const next = W.guests.find((g) => !g.planned);
    if (next) {
      next.planned = true;
      return next;
    }
  }
  const tier = r < 0.45 ? 'regular' : r < 0.85 ? 'occasional' : 'rare';
  const g = pick(W.guests.filter((x) => x.tier === tier));
  g.planned = true;
  return g;
}

/** Make the guest on their first visit (upsert, consent, details); answers the guest id or a ref. */
function ensureGuest(b, g, A, at, as) {
  if (g.id) return g.id;
  if (g._ref && g._batch === b) return g._ref;
  const i = b.add('guests.upsert', { name: g.name, phone: g.phone, email: g.email, outlet: A.id, source: 'walk_in' }, as, at, { pick: ['guest.id', 'id'], save: (r) => (g.id = first(r, 'guest.id', 'id')) });
  g._ref = ref(i, 'guest.id');
  g._batch = b;
  const words = { feedback: 'May we send you one short question after your visit?', marketing: 'May we send you our offers and new dishes? Reply STOP any time.' };
  b.add('consent.grant', { guest: g._ref, channel: 'sms', purpose: 'feedback', source: 'At the register', wording: words.feedback, proof: 'Asked at the register', outlet: A.id }, as, at + 1000);
  if (g.tier !== 'rare' || chance(0.3)) b.add('consent.grant', { guest: g._ref, channel: chance(0.5) ? 'whatsapp' : 'sms', purpose: 'marketing', source: 'At the register', wording: words.marketing, proof: 'Asked at the register', outlet: A.id }, as, at + 2000);
  if (g.email && chance(0.5)) b.add('consent.grant', { guest: g._ref, channel: 'email', purpose: 'marketing', source: 'At the register', wording: words.marketing, proof: 'Asked at the register', outlet: A.id }, as, at + 3000);
  const upd = {};
  if (g.birthday) upd.birthday = g.birthday;
  if (g.allergy && allergensFor(A, [g.allergy]).length > 0) upd.allergies = { codes: allergensFor(A, [g.allergy]), note: g.allergy === 'peanuts' ? 'Severe, carries an EpiPen' : '' };
  if (Object.keys(upd).length > 0) b.add('guests.update', Object.assign({ guest: g._ref }, upd), 'owner', at + 4000);
  W.counters.guests++;
  return g._ref;
}

/* ------------------------------------------------------------- planning */

// Arrivals per half hour from 11:00 (index 0) to 22:00 (index 22).
const CURVE_WEEKDAY = [2, 5, 11, 13, 10, 6, 3, 2, 1.5, 1.5, 1.5, 2, 3, 5, 8, 11, 12.5, 12, 9.5, 7, 4.5, 2.5, 1.2];
const CURVE_WEEKEND = [4, 7, 10, 12, 11, 8, 5, 4, 3, 3, 3, 3.5, 4, 6, 9, 11.5, 13, 13, 11, 8.5, 6, 3.5, 2];
// Walk-in, takeaway, delivery and QR checks a day before bookings (Sunday first): a 90-seat casual
// restaurant at about 150 checks a day with its bookings (about 50 at the second outlet).
const BASE_DAY = [152, 106, 109, 113, 119, 146, 168];

function rainOf(day) {
  // Late afternoon storms on about one day in three (deterministic per day).
  let h = 0;
  for (const c of day + SEED) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 100 < 32;
}

function lanePerson(A, lane, min, day) {
  // Who is switched in on a lane at a minute of a day (the roster pattern).
  const prefs = {
    R1: ['cashier', 'server', 'manager'],
    R2: ['bartender', 'server', 'manager'],
    HH: ['server', 'host', 'manager'],
  }[lane];
  return onShift(NM.a, prefs, day, min) || OWNER.name;
}

/** A person's shift on a weekday (isoDow 1 Monday): [start, end] in minutes, from CREW, or null. */
function rosterOf(name, dow) {
  const c = NM.a.find((x) => x[0] === name) || NM.b.find((x) => x[0] === name);
  return (c && c[3][dow]) || null;
}

/** Who of a crew is on shift at a minute (from 20 minutes before the start), by role preference. */
function onShift(crew, roles, day, min) {
  const dow = isoDow(day);
  for (const role of roles) {
    const cands = crew.filter(([n, r]) => r === role).filter(([n]) => {
      const sh = rosterOf(n, dow);
      return sh && min >= sh[0] - 20 && min <= sh[1] + 30;
    });
    if (cands.length > 0) return cands[Math.floor(min / 120) % cands.length][0];
  }
  return null;
}

/** Everyone of a crew punches in and out of their shift on the time clock (a few minutes either side, now and then late). */
function crewPunches(O, crew, day, Q, nowMin, lane) {
  const T = (min) => atLocal(O.zone, day, min);
  for (const [name, role] of crew) {
    const sh = rosterOf(name, isoDow(day));
    if (!sh) continue;
    const inAt = sh[0] - ri(2, 9) + (chance(0.08) ? ri(10, 22) : 0);
    const outAt = sh[1] + ri(0, 18);
    const tips = (role === 'server' || role === 'bartender') && chance(0.4) ? ri(10, 60) : 0;
    const at = (min, kind, extra) => {
      if (min < nowMin) Q.push(Object.assign({ t: T(min), run: (b) => punch(b, O, name, kind, T(min), extra) }, lane ? { lane } : {}));
    };
    at(inAt, 'in');
    // The rostered break (the outlet's rule, or 30 minutes from seven hours) in a quiet hour:
    // after lunch for the day crew, before the dinner rush for the evening crew.
    const brk = sh[2] !== undefined ? sh[2] : sh[1] - sh[0] >= 420 ? 30 : 0;
    if (brk > 0) {
      let bs = sh[0] < 14 * 60 ? 15 * 60 - ri(0, 30) : sh[0] + 60 + ri(0, 20);
      if (!(bs > inAt + 60 && bs + brk + 10 < outAt)) bs = Math.round((inAt + outAt - brk) / 2);
      at(bs, 'break_start');
      at(bs + brk + ri(0, 4), 'break_end');
    }
    at(outAt, 'out', tips);
  }
}

/** Minutes from the epoch to the start of a day: table holds are kept on one time line across days. */
const dayBase = (day) => Math.round(Date.parse(day + 'T00:00:00Z') / 60000);

function freeTable(A, party, t0, t1, pref) {
  const fits = A.tables.filter((t) => t.kind !== 'bar_seat' && t.seats >= party && t.seats <= party + 3 && (!pref || pref(t)));
  fits.sort((a, b) => a.seats - b.seats || rnd() - 0.5);
  for (const t of fits) if (t.busy.every(([a, b]) => t1 <= a || t0 >= b)) return t;
  if (party <= 2) {
    const bars = A.tables.filter((t) => t.kind === 'bar_seat' && (!pref || pref(t)));
    for (const t of bars) if (t.busy.every(([a, b]) => t1 <= a || t0 >= b)) return t;
  }
  return null;
}

function linesFor(A, mode, covers, min, day) {
  const lines = [];
  const lunch = min < 15 * 60;
  const weekday = isoDow(day) <= 5;
  const add = (key, seat, course) => {
    const it = ITEM[key];
    const ln = { item: W.items[key], qty: 1 };
    if (seat) ln.seat = seat;
    if (course) ln.course = course;
    const mods = [];
    for (const g of it.groups) {
      const grp = W.options[g];
      if (!grp || grp.options.length === 0) continue;
      const def = GROUPS[g];
      if (def.min >= 1) mods.push({ group: grp.id, option: (g === 'spice' ? wpick([[grp.options[0], 5], [grp.options[1], 3], [grp.options[2], 2]]) : g === 'hot_iced' ? (lunch ? pick(grp.options) : grp.options[1]) : pick(grp.options))[1] });
      else if (chance(g === 'addons' ? 0.18 : 0.2)) mods.push({ group: grp.id, option: pick(grp.options)[1] });
    }
    if (mods.length > 0) ln.mods = mods;
    const same = lines.find((x) => x.item === ln.item && !x.mods && !ln.mods && x.seat === ln.seat);
    if (same) same.qty++;
    else lines.push(ln);
  };
  const eatIn = mode === 'dine_in' || mode === 'qr';
  for (let c = 1; c <= covers; c++) {
    const seat = eatIn ? c : 0;
    if (lunch && weekday && eatIn && chance(0.22)) {
      lines.push({ item: W.items.set_lunch, qty: 1, seat, mods: ['set_main', 'set_drink', 'set_dessert'].map((g) => ({ group: W.options[g].id, option: pick(W.options[g].options)[1] })) });
      continue;
    }
    if (chance(0.93)) add(wkey(MAIN_W), seat);
    if (chance(eatIn ? 0.88 : 0.55)) add(!lunch && chance(0.32) ? wkey(BAR_W) : wkey(DRINK_W), seat);
    if (eatIn && chance(0.28)) add(DESSERTS[Math.floor(rnd() * DESSERTS.length)], seat);
  }
  const shares = eatIn ? Math.max(0, Math.round(covers / 2 + (rnd() - 0.6))) : chance(0.3) ? 1 : 0;
  for (let s = 0; s < shares; s++) add(wkey(START_W), 0);
  if (lines.length === 0) add(wkey(MAIN_W), 0);
  return lines;
}

/**
 * Plan one trading day of the first outlet into events. Each event is
 * { t, run(batch) } and adds its calls; the drain sorts and runs them.
 */
function planDay(A, day, Q) {
  const isToday = day === A.today;
  const dow = dowOf(day);
  const weekend = dow === 0 || dow === 6 || dow === 5;
  const rain = rainOf(day);
  const daysIn = Math.round((Date.parse(day) - Date.parse(A.firstDay)) / 86400000);
  const growth = 1 + 0.06 * (daysIn / Math.max(1, DAYS));
  let total = Math.round(BASE_DAY[dow] * growth * (0.95 + rnd() * 0.1) * SCALE);
  if (rain) total = Math.round(total * 0.94);
  const curve = weekend ? CURVE_WEEKEND : CURVE_WEEKDAY;
  const csum = curve.reduce((s, x) => s + x, 0);
  const T = (min) => atLocal(A.zone, day, min);
  const nowMin = isToday ? localOf(A.zone, NOW).min : 1e9;
  const D = { A, day, rain, total, checks: [] };
  A.days = A.days || {};
  A.days[day] = D;
  const dev = A.dev;

  // Morning: punches (the whole crew), opening checks, temperatures, drawers.
  crewPunches(A, NM.a, day, Q, nowMin);
  if (chance(0.92) && 615 < nowMin) Q.push({ t: T(615), run: (b) => safetyRun(b, A, 'open', T(615)) });
  if (!isToday && chance(0.88)) Q.push({ t: T(1395), run: (b) => safetyRun(b, A, 'close', T(1395)) });
  for (const tm of [600, 960]) if (tm < nowMin) Q.push({ t: T(tm) + 60000, run: (b) => tempRound(b, A, T(tm) + 60000) });
  if (630 < nowMin) {
    Q.push({ t: T(630), run: (b) => openDrawer(b, A, 'R1', T(630), day) });
    Q.push({ t: T(630), lane: 'Y', run: (b) => openDrawer(b, A, 'R2', T(630), day) });
  }
  if (chance(0.5) && 900 < nowMin) Q.push({ t: T(ri(860, 960)), run: (b) => labelPrint(b, A, T(900)) });
  if (chance(0.55) && 1300 < nowMin) Q.push({ t: T(ri(1280, 1340)), run: (b) => wasteLog(b, A, T(1300)) });

  // Service: arrivals over the curve.
  for (let k = 0; k < total; k++) {
    let x = rnd() * csum;
    let slot = 0;
    while (slot < curve.length - 1 && x > curve[slot]) x -= curve[slot++];
    let min = 660 + slot * 30 + Math.floor(rnd() * 30);
    if (rain && min >= 960 && min <= 1200 && chance(0.12)) continue;
    const r = rnd();
    let mode = r < 0.47 ? 'dine_in' : r < 0.65 ? 'takeaway' : r < 0.92 ? 'delivery' : 'qr';
    if (rain && mode === 'dine_in' && chance(0.12)) mode = 'delivery';
    if (min >= nowMin + 1) continue;
    D.checks.push({ min, mode });
  }
  D.checks.sort((a, b) => a.min - b.min);

  // Bookings for this day: made 0 to 10 days ahead, seated at their time, a few no-shows.
  const nBook = Math.round((weekend ? 24 : 12) * SCALE * (rain ? 0.9 : 1));
  for (let k = 0; k < nBook; k++) {
    const dinner = chance(0.72);
    const min = dinner ? 18 * 60 + 15 * ri(0, 13) : 11 * 60 + 30 + 15 * ri(0, 9);
    const party = wpick([[2, 40], [3, 12], [4, 26], [5, 6], [6, 9], [8, 4]]);
    const ahead = wpick([[0, 15], [1, 25], [2, 20], [3, 15], [5, 12], [8, 8], [12, 5]]);
    const madeMin = ri(9 * 60, 21 * 60);
    let madeAt = atLocal(A.zone, addDays(day, -ahead), madeMin);
    const at = T(min);
    if (madeAt >= at - 3600000) madeAt = at - ri(2, 6) * 3600000;
    if (madeAt > NOW) continue;
    if (Date.parse(day) - ahead * 86400000 < Date.parse(A.firstDay) && !isToday) madeAt = Math.max(madeAt, T(0) - 86400000 * 0.5);
    D.checks.push({ min, mode: 'booking', party, madeAt, noShow: chance(0.05), cancel: chance(0.04) });
  }
  D.checks.sort((a, b) => a.min - b.min);

  // Bookings hold their tables first (they were made days ahead), then the walk-ins.
  for (const c of D.checks) if (c.mode === 'booking') planCheck(A, D, c, Q, nowMin);
  for (const c of D.checks) if (c.mode !== 'booking') planCheck(A, D, c, Q, nowMin);

  // Evening: drawers counted and closed, the day closed once both lanes are done.
  if (!isToday) {
    Q.push({ t: T(1410), run: (b) => closeDrawer(b, A, 'R1', T(1410)) });
    Q.push({ t: T(1410), lane: 'Y', run: (b) => closeDrawer(b, A, 'R2', T(1410)) });
    Q.push({ t: T(1430), solo: true, run: (b) => b.add('days.close', { outlet: A.id, day }, 'owner', T(1430)) });
  }
  // Weekly: roster for the coming week (Sunday), counts and timesheets (Monday), tips (Monday).
  if (dow === 0) Q.push({ t: T(600), run: (b) => weekRoster(b, A, NM.a, addDays(day, 1), T(600)) });
  if (day === A.firstDay) Q.push({ t: T(540), run: (b) => weekRoster(b, A, NM.a, mondayOf(day), T(540)) });
  if (dow === 1 && !isToday && daysIn >= 7) {
    Q.push({ t: T(570), run: (b) => b.add('timesheets.approve', { outlet: A.id, from: addDays(day, -7), to: addDays(day, -1), all: true }, 'owner', T(570)) });
    Q.push({ t: T(575), run: (b) => tipsRun(b, A, addDays(day, -7), addDays(day, -1), T(575)) });
  }
  if (dow === 0 && !isToday) Q.push({ t: T(1415), run: null, async: async () => weeklyCount(A, T(1415)) });
  // Purchasing: fresh goods most days, dry goods twice a week.
  for (const [cat, list] of Object.entries(SUPPLIERS)) {
    const days = list[0][4];
    if (!days.includes(isoDow(day)) || isToday) continue;
    if (cat === 'packaging' && chance(0.5)) continue;
    Q.push({ t: T(ri(600, 660)), run: null, async: async () => purchase(A, cat, T(630), day) });
  }
  // Reviews: imported by your AI agent on Mondays and Thursdays.
  if ((dow === 1 || dow === 4) && daysIn >= 3) Q.push({ t: T(560), run: (b) => importReviews(b, A, day, T(560), isToday) });
  // Refunds asked the day after.
  Q.push({ t: T(700), run: (b) => refunds(b, A, T(700)) });
}

function planCheck(A, D, c, Q, nowMin) {
  const T = (min) => atLocal(A.zone, D.day, min);
  const ck = { mode: c.mode, min: c.min, lines: null, id: null, ref: null };
  W.counters.checks++;
  if (c.mode === 'booking') return planBooking(A, D, c, ck, Q, nowMin);
  if (c.mode === 'delivery') {
    const t0 = T(c.min);
    ck.lines = linesFor(A, 'delivery', wpick([[1, 55], [2, 35], [3, 10]]), c.min, D.day);
    const name = pick(NM.first) + ' ' + pick(NM.last).charAt(0) + '.';
    const nth = W.counters.delivery++;
    const disp = 'MG-' + String(1000 + ((nth * 37) % 9000));
    const ext = 'mg-' + D.day.replace(/-/g, '') + '-' + nth + '-' + ri(100, 999);
    Q.push({ t: t0, run: (b) => {
      const i = b.add('channel-orders.add', { channel: A.chan, lines: ck.lines, external_id: ext, display_id: disp, mode: 'delivery', name, phone: NM.phone(ri(2000, 9000)), paid: true }, laneAs(A, 'R1', c.min, D.day, b, t0), t0, { pick: ['id', 'order.id', 'check', 'order.check', 'check.id'], save: (r) => { ck.order = first(r, 'id', 'order.id'); ck.id = first(r, 'check.id', 'order.check', 'check'); } });
      ck.orderRef = ref(i, 'id');
      ck.ref = ref(i, 'check.id');
      ck.batch = b;
    } });
    const ready = c.min + 1 + ri(10, 20);
    if (ready < nowMin) Q.push({ t: T(ready), run: (b) => { const id = idOf(ck, b, 'check'); if (id) b.add('kitchen.ready', { check: id }, devAs(A, 'EX'), T(ready)); } });
    const done = ready + ri(4, 14);
    if (done < nowMin) Q.push({ t: T(done), run: (b) => { const o = idOf(ck, b, 'order'); if (o) b.add('channel-orders.done', { order: o, status: 'delivered' }, laneAs(A, 'R1', done, D.day, b, T(done)), T(done)); } });
    return;
  }
  if (c.mode === 'takeaway') {
    const t0 = T(c.min);
    const covers = wpick([[1, 60], [2, 30], [3, 10]]);
    ck.lines = linesFor(A, 'takeaway', covers, c.min, D.day);
    const guest = chance(0.08) ? guestFor() : null;
    const tender = wpick(A.cfg.tenders);
    Q.push({ t: t0, run: (b) => {
      const as = laneAs(A, 'R1', c.min, D.day, b, t0);
      const params = { outlet: A.id, mode: 'takeaway', name: guest ? guest.name.split(' ')[0] : pick(NM.first), lines: ck.lines };
      if (guest) params.guest = ensureGuest(b, guest, A, t0 - 30000, as);
      openCheck(b, ck, params, as, t0);
      pay(b, A, ck, as, t0 + ri(40, 120) * 1000, tender, 0, D);
    } });
    const ready = c.min + 2 + ri(6, 14);
    if (ready < nowMin) Q.push({ t: T(ready), run: (b) => { const id = idOf(ck, b); if (id) b.add('kitchen.ready', { check: id }, devAs(A, 'EX'), T(ready)); } });
    return;
  }
  // Dine in or QR at a table.
  const party = wpick([[1, 9], [2, 44], [3, 15], [4, 20], [5, 5], [6, 5], [7, 1], [8, 1]]);
  const lunch = c.min < 15 * 60;
  const dur = lunch ? (party <= 2 ? ri(35, 55) : party <= 4 ? ri(45, 70) : ri(60, 95)) : party <= 2 ? ri(50, 80) : party <= 4 ? ri(65, 100) : ri(85, 130);
  let table = null;
  const DB = dayBase(D.day);
  for (const wait of [0, 10, 20, 30]) {
    table = freeTable(A, party, DB + c.min + wait - 5, DB + c.min + wait + dur + 8);
    if (table) {
      c.min += wait;
      ck.min = c.min;
      break;
    }
  }
  if (!table || (D.day === A.today && c.min >= localOf(A.zone, NOW).min)) {
    W.counters.checks--;
    return;
  }
  table.busy.push([DB + c.min - 5, DB + c.min + dur + 8]);
  ck.lines = linesFor(A, c.mode, party, c.min, D.day);
  const lane = table.lane === 'Y' ? 'R2' : 'HH';
  const guest = chance(0.14) ? guestFor() : null;
  const t0 = T(c.min);
  dineIn(A, D, ck, Q, nowMin, { table, party, dur, lane, guest, mode: c.mode, t0 });
}

function dineIn(A, D, ck, Q, nowMin, o) {
  const T = (min) => atLocal(A.zone, D.day, min);
  const { table, party, dur, lane, guest } = o;
  const LN = lane === 'R2' ? 'Y' : 'X';
  const fireMin = ck.min + ri(3, 9);
  const prep = Math.max(...ck.lines.map((l) => ITEM[keyOf(l.item)] ? ITEM[keyOf(l.item)].prep : 8));
  const busy = ck.min >= 12 * 60 && ck.min <= 13 * 60 + 30 || ck.min >= 19 * 60 && ck.min <= 20 * 60 + 30;
  const readyMin = fireMin + Math.max(6, Math.round(prep * (busy ? 1.35 : 1.05) + ri(-2, 6)));
  const payMin = D.day === A.today ? ck.min + dur : Math.min(ck.min + dur, 1395 - ri(0, 10));
  if (!o.seatedByBooking) {
    Q.push({ t: o.t0, lane: LN, run: (b) => {
      const as = laneAs(A, lane, ck.min, D.day, b, o.t0);
      const params = { outlet: A.id, mode: o.mode === 'qr' ? 'qr' : 'dine_in', table: table.id, covers: party, lines: ck.lines };
      if (o.mode === 'qr') params.source = 'qr';
      if (guest) params.guest = ensureGuest(b, guest, A, o.t0 - 30000, as);
      openCheck(b, ck, params, as, o.t0);
    } });
  }
  if (fireMin < nowMin) Q.push({ t: T(fireMin), lane: LN, run: (b) => { const id = idOf(ck, b); if (id) b.add('checks.fire', { check: id }, laneAs(A, lane, fireMin, D.day, b, T(fireMin)), T(fireMin)); } });
  if (readyMin < nowMin) Q.push({ t: T(readyMin), lane: LN, run: (b) => { const id = idOf(ck, b); if (id) b.add('kitchen.ready', { check: id }, devAs(A, 'EX'), T(readyMin)); } });
  // Exceptions: a sent line voided, a comp, a discount.
  const ex = rnd();
  const exMin = readyMin + ri(3, 15);
  if (exMin < payMin && exMin < nowMin && ck.lines.length >= 2) {
    if (ex < 0.012) Q.push({ t: T(exMin), lane: LN, run: (b) => exception(b, A, ck, 'void', laneAs(A, lane, exMin, D.day, b, T(exMin)), T(exMin), D.day, exMin) });
    else if (ex < 0.026) Q.push({ t: T(exMin), lane: LN, run: (b) => exception(b, A, ck, 'comp', laneAs(A, lane, exMin, D.day, b, T(exMin)), T(exMin), D.day, exMin) });
    else if (ex < 0.05) Q.push({ t: T(exMin), lane: LN, run: (b) => exception(b, A, ck, 'discount', laneAs(A, lane, exMin, D.day, b, T(exMin)), T(exMin), D.day, exMin) });
  }
  if (payMin < nowMin) {
    const tender = wpick(A.cfg.tenders);
    const payLane = tender === 'cash' ? (lane === 'HH' ? 'R1' : lane) : lane;
    const tip = A.cfg.tipRate && tender !== 'cash' && chance(A.cfg.tipRate) ? tipOf(A, party) : 0;
    Q.push({ t: T(payMin), lane: LN, run: (b) => pay(b, A, ck, laneAs(A, payLane, payMin, D.day, b, T(payMin)), T(payMin), tender, tip, D, guest) });
  } else {
    ck.open = true;
    A.openNow = A.openNow || [];
    A.openNow.push(ck);
  }
}

function tipOf(A, party) {
  const base = party * ITEM.rendang.price;
  const pct = A.cfg.tips && A.cfg.tips.presets_pct ? pick(A.cfg.tips.presets_pct) : pick([15, 18, 20]);
  const minor = Math.round(Number(money((base * pct) / 100, A.cur)) * (CUR[A.cur].step >= 1 ? 1 : 100));
  return Math.max(0, minor);
}

function planBooking(A, D, c, ck, Q, nowMin) {
  const T = (min) => atLocal(A.zone, D.day, min);
  const party = c.party;
  const dur = c.min < 15 * 60 ? (party <= 2 ? ri(45, 65) : party <= 4 ? ri(55, 80) : ri(70, 100)) : party <= 2 ? ri(60, 85) : party <= 4 ? ri(75, 105) : ri(95, 135);
  const hold = Math.max(dur, party <= 2 ? 75 : party <= 4 ? 90 : party <= 6 ? 120 : 150) + 20;
  const DB = dayBase(D.day);
  const table = freeTable(A, party, DB + c.min - 15, DB + c.min + hold, (t) => t.kind !== 'bar_seat' && t.lane === 'X');
  if (!table) {
    W.counters.checks--;
    return;
  }
  const g = chance(0.5) ? guestFor() : null;
  const name = g ? g.name : pick(NM.first) + ' ' + pick(NM.last);
  const occasion = chance(0.12) ? pick(['birthday', 'anniversary', 'date', 'business', 'celebration']) : '';
  ck.lines = linesFor(A, 'dine_in', party, c.min, D.day);
  ck.booking = null;
  W.counters.bookings++;
  const bk = {};
  Q.push({ t: c.madeAt, run: (b) => {
    const params = { outlet: A.id, day: D.day, time: hm(c.min), party, name, phone: g ? g.phone : NM.phone(ri(3000, 9999)), tables: [table.id], source: chance(0.6) ? 'phone' : 'other', force: true };
    if (g && g.email) params.email = g.email;
    if (g && g.id) params.guest = g.id;
    if (occasion) params.occasion = occasion;
    if (g && g.allergy && allergensFor(A, [g.allergy]).length > 0) {
      params.allergies = { codes: allergensFor(A, [g.allergy]), note: '' };
      params.keep_allergies = true;
    }
    const i = b.add('bookings.create', params, laneAs(A, 'HO', localOf(A.zone, c.madeAt).min, localOf(A.zone, c.madeAt).day, b, c.madeAt), c.madeAt, { pick: ['id', 'booking.id', 'guest', 'booking.guest'], save: (r) => { bk.id = first(r, 'id', 'booking.id'); if (g && !g.id) { const gid = first(r, 'booking.guest', 'guest'); if (typeof gid === 'string' && gid) g.id = gid; } } });
    bk.ref = ref(i, 'id');
    bk.batch = b;
  } });
  if (c.cancel) {
    table.busy.push([DB + c.min - 15, DB + c.min + hold]);
    const cancelAt = Math.min(T(c.min) - 3 * 3600000, c.madeAt + 3600000 * ri(5, 30));
    if (cancelAt < NOW && cancelAt > c.madeAt) Q.push({ t: cancelAt, run: (b) => { const id = bk.id || (bk.batch === b ? bk.ref : null); if (id) b.add('bookings.cancel', { booking: id, reason: 'Guest called to cancel', notify: false }, laneAs(A, 'HO', localOf(A.zone, cancelAt).min, localOf(A.zone, cancelAt).day, b, cancelAt), cancelAt); } });
    W.counters.checks--;
    return;
  }
  if (c.noShow) {
    table.busy.push([DB + c.min - 15, DB + c.min + 30]);
    if (c.min + 30 < nowMin) Q.push({ t: T(c.min + 30), run: (b) => { const id = bk.id || (bk.batch === b ? bk.ref : null); if (id) b.add('bookings.no-show', { booking: id }, laneAs(A, 'HO', c.min + 30, D.day, b, T(c.min + 30)), T(c.min + 30)); } });
    W.counters.checks--;
    return;
  }
  table.busy.push([DB + c.min - 15, DB + c.min + hold]);
  const arrive = c.min + ri(-8, 12);
  if (arrive >= nowMin) return; // upcoming tonight: stays booked
  const t0 = T(arrive);
  ck.min = arrive;
  Q.push({ t: t0, run: (b) => {
    const id = bk.id || (bk.batch === b ? bk.ref : null);
    if (!id) return;
    const s = b.add('bookings.seat', { booking: id, table: table.id }, laneAs(A, 'HO', arrive, D.day, b, t0), t0, { pick: ['check.id', 'check', 'id'], save: (r) => (ck.id = first(r, 'check.id', 'check')) });
    ck.ref = ref(s, 'check.id');
    ck.batch = b;
    b.add('checks.add-lines', { check: ck.ref, lines: ck.lines }, laneAs(A, 'HH', arrive, D.day, b, t0), t0 + 240000, { pick: ['id'] });
  } });
  dineIn(A, D, ck, Q, nowMin, { table, party, dur, lane: 'HH', guest: null, mode: 'dine_in', t0, seatedByBooking: true });
}

const ITEM_BY_ID = {};
function keyOf(id) {
  if (Object.keys(ITEM_BY_ID).length === 0) for (const [k, v] of Object.entries(W.items)) ITEM_BY_ID[v] = k;
  return ITEM_BY_ID[id];
}

/** The id of a check (or its channel order), or a ref when it was opened in this batch. */
function idOf(ck, b, what = 'check') {
  if (what === 'order') return ck.order || (ck.batch === b ? ck.orderRef : null);
  if (ck.id) return ck.id;
  if (ck.batch === b && ck.ref) return ck.ref;
  return null;
}

function openCheck(b, ck, params, as, at) {
  const i = b.add('checks.open', params, as, at, { pick: ['id', 'lines.0.id', 'lines.1.id', 'balance_minor'], save: (r) => { ck.id = r.id; ck.line0 = r['lines.0.id']; ck.line1 = r['lines.1.id']; } });
  ck.ref = ref(i, 'id');
  ck.l0 = ref(i, 'lines.0.id');
  ck.l1 = ref(i, 'lines.1.id');
  ck.batch = b;
}

function pay(b, A, ck, as, at, tender, tip, D, guest) {
  const id = idOf(ck, b);
  if (!id) return;
  const p = { tender };
  if (tip > 0) p.tip_minor = tip;
  if (tender === 'card' || tender === 'amex') p.ref = 'AUTH ' + ri(100000, 999999);
  const i = b.add('checks.pay', { check: id, payments: [p], key: 'demo-' + (ck.id || W.counters.checks) + '-' + ri(1000, 9999) }, as, at, { pick: ['sale.id', 'sale.token'], save: (r) => {
    ck.sale = r['sale.id'];
    ck.token = r['sale.token'];
    if (ck.sale && chance(0.004)) W.refundQueue.push({ sale: ck.sale, A, after: at + 86400000 * 0.6 });
    if (ck.token && chance(guest ? 0.09 : 0.025)) W.feedbackQueue.push({ token: ck.token, at: at + ri(20, 300) * 60000, guest: !!guest });
  } });
  return i;
}

function exception(b, A, ck, kind, as, at, day, min) {
  const id = idOf(ck, b);
  if (!id) return;
  const mgr = managerOn(A, day, min);
  const appr = { approver: W.staff[mgr].id, approver_pin: W.staff[mgr].pin };
  const line = ck.line1 || (ck.batch === b ? ck.l1 : null);
  if (!line) return;
  if (kind === 'void') b.add('checks.void-line', Object.assign({ check: id, line, void_reason: pickReason('void_fired', 'wrong_item'), reason: pickReason('void_fired', 'wrong_item') }, appr), as, at);
  else if (kind === 'comp') b.add('checks.comp', Object.assign({ check: id, line, comp_reason: pickReason('comp_over', 'long_wait'), reason: pickReason('comp_over', 'long_wait') }, appr), as, at);
  else {
    const preset = chance(0.5) ? W.presets['10% off'] : null;
    if (preset) b.add('checks.discount', Object.assign({ check: id, preset, reason: pickReason('discount_over', 'regular') }, appr), as, at);
    else b.add('checks.discount', Object.assign({ check: id, kind: 'pct', value: 15, name: 'Regular guest 15%', reason: pickReason('discount_over', 'regular') }, appr), as, at);
  }
}
function pickReason(rule, dflt) {
  const list = W.reasons[rule] || [];
  if (list.includes(dflt)) return dflt;
  return list.length > 0 ? pick(list.filter((x) => x !== 'other').concat(list).slice(0, 4)) : dflt;
}
function managerOn(A, day, min) {
  const dow = isoDow(day);
  const mgrs = NM.a.filter(([, r]) => r === 'manager').map(([n]) => n);
  for (const m of mgrs) {
    const sh = rosterOf(m, dow);
    if (sh && min >= sh[0] && min <= sh[1]) return m;
  }
  return mgrs[0];
}

/* --------------------------------------------------- devices and people */

function devAs(O, key) {
  const d = O.dev[key];
  return { device: d.token, session: d.session || undefined };
}

/** The lane's device with the right person switched in (an unlock when the person changes). */
function laneAs(A, lane, min, day, b, at) {
  const d = A.dev[lane === 'HO' ? 'HO' : lane];
  let who;
  if (lane === 'HO') who = onShift(NM.a, ['host'], day, min) || managerOn(A, day, min);
  else who = lanePerson(A, lane, min, day);
  if (d.who !== who || !d.session) {
    const s = W.staff[who];
    const i = b.add('devices.unlock', { staff: s.id, pin: s.pin }, { device: d.token }, at - 5000, { pick: ['session_token'], save: (r) => (d.session = r.session_token) });
    d.session = ref(i, 'session_token');
    d.sessionBatch = b;
    d.who = who;
  } else if (typeof d.session === 'string' && d.session.charAt(0) === '@' && d.sessionBatch !== b) {
    // A ref from an earlier batch that did not resolve: unlock again.
    const s = W.staff[who];
    const i = b.add('devices.unlock', { staff: s.id, pin: s.pin }, { device: d.token }, at - 5000, { pick: ['session_token'], save: (r) => (d.session = r.session_token) });
    d.session = ref(i, 'session_token');
    d.sessionBatch = b;
  }
  return { device: d.token, session: d.session };
}

function punch(b, O, name, kind, at, tips) {
  const d = O.dev.KI;
  if (!d) return;
  const s = W.staff[name];
  const i = b.add('devices.unlock', { staff: s.id, pin: s.pin }, { device: d.token }, at - 3000, { pick: ['session_token'] });
  const p = { outlet: O.id, kind };
  if (tips) p.tips = money(tips, O.cur);
  b.add('clock.punch', p, { device: d.token, session: ref(i, 'session_token') }, at);
  b.add('devices.lock', {}, { device: d.token, session: ref(i, 'session_token') }, at + 2000);
}

function safetyRun(b, A, which, at) {
  const id = which === 'open' ? A.checklists.openId : A.checklists.closeId;
  const items = which === 'open' ? A.checklists.openItems : A.checklists.closeItems;
  if (!id) return;
  const i = b.add('runs.start', { checklist: id }, 'owner', at, { pick: ['id', 'run.id'] });
  items.forEach((it, k) => {
    const no = chance(0.03);
    b.add('runs.answer', Object.assign({ run: ref(i, 'id'), item: it, value: no ? 'no' : 'yes' }, no ? { action: pick(['Restocked and rechecked', 'Fixed on the spot and told the team', 'Done again and checked by the manager']) } : {}), 'owner', at + (k + 1) * 45000);
  });
  b.add('runs.sign', { run: ref(i, 'id') }, 'owner', at + (items.length + 1) * 45000);
}

function tempRound(b, A, at) {
  A.temps.forEach((p, k) => {
    let v;
    if (p.kind === 'freezer') v = -18 - Math.round(rnd() * 30) / 10;
    else if (p.kind === 'hot_hold') v = 66 + Math.round(rnd() * 60) / 10;
    else v = 2 + Math.round(rnd() * 25) / 10;
    const out = chance(0.025);
    if (out && p.kind === 'fridge') v = 7.4;
    const params = { point: p.id, value: v };
    if (out && p.kind === 'fridge') params.action = 'Door left open during delivery; closed, rechecked at 4.1 C after 30 minutes';
    b.add('temps.log', params, 'owner', at + k * 30000);
  });
}

function labelPrint(b, A, at) {
  if (A.shelfCoco) b.add('labels.print', { outlet: A.id, stock_item: W.stock.coconut_milk, shelf_life: A.shelfCoco, qty: '2 l', copies: 2 }, 'owner', at);
  if (A.shelfRendang && chance(0.5)) b.add('labels.print', { outlet: A.id, stock_item: W.stock.rendang_paste, shelf_life: A.shelfRendang, qty: '1.5 kg', copies: 1 }, 'owner', at + 60000);
}

function wasteLog(b, A, at) {
  const w = pick([['chicken', 0.6, 'kg', 'overcooked'], ['sprouts', 0.8, 'kg', 'spoiled'], ['prawns', 0.3, 'kg', 'dropped'], ['coconut_milk', 1, 'l', 'expired'], ['seabass', 0.45, 'kg', 'returned'], ['mango', 0.5, 'kg', 'spoiled']]);
  b.add('waste.log', { item: W.stock[w[0]], qty: w[1], unit: w[2], reason: w[3], outlet: A.id, note: w[3] === 'returned' ? 'Guest found it overcooked' : '' }, 'owner', at);
}

const FLOAT = { MYR: { 5000: 2, 1000: 6, 500: 8, 100: 20, 50: 10 }, SGD: { 5000: 2, 1000: 6, 500: 6, 200: 10, 100: 10 } };
function openDrawer(b, A, lane, at, day) {
  {
    const as = laneAs(A, lane, localOf(A.zone, at).min + 30, day, b, at);
    const fl = FLOAT[A.cur];
    b.add('shifts.open', fl ? { outlet: A.id, float: fl } : { outlet: A.id, float_minor: Math.round(Number(money(300, A.cur)) * (CUR[A.cur].step >= 1 ? 1 : 100)) }, as, at + 1000, { pick: ['id', 'shift.id'], save: (r) => (A.dev[lane].shift = first(r, 'id', 'shift.id')) });
  }
}

function closeDrawer(b, A, lane, at) {
  {
    const d = A.dev[lane];
    if (!d.shift) return;
    const as = { device: d.token, session: d.session };
    const x = b.add('shifts.x', { shift: d.shift }, 'owner', at, { pick: ['report.expected_minor'] });
    const diff = chance(0.62) ? 0 : pick([-50, -20, -10, 10, 20, 30, -100, 50]);
    b.add('shifts.close', { shift: d.shift, counted_minor: '@' + x + '.report.expected_minor|add:' + diff, note: diff === 0 ? '' : diff < 0 ? 'Short, recounted twice' : 'Over, a guest left change' }, as, at + 60000);
    d.shift = null;
  }
}

/** The week's roster from the crew's patterns (the first week), then copied week to week; published each time. */
function weekRoster(b, O, crew, monday, at) {
  // The first week, and the week after a first week that began mid-week, come from the patterns.
  if (!O.rosterDone || O.rosterPartial) {
    O.rosterPartial = false;
    for (const [name] of crew) for (let d = 1; d <= 7; d++) {
      const sh = rosterOf(name, d);
      // Nothing before the history starts: no shift without its punches (no no-shows before day one).
      if (sh && addDays(monday, d - 1) < O.firstDay) O.rosterPartial = true;
      else if (sh) b.add('roster.add', { outlet: O.id, staff: W.staff[name].id, day: addDays(monday, d - 1), start: hm(sh[0]), end: hm(sh[1] % 1440), break_min: sh[2] !== undefined ? sh[2] : sh[1] - sh[0] >= 420 ? 30 : 0 }, 'owner', at);
    }
    O.rosterDone = monday;
  } else b.add('schedule.copy', { outlet: O.id, week: monday, from: addDays(monday, -7) }, 'owner', at);
  b.add('schedule.publish', { outlet: O.id, week: monday }, 'owner', at + 60000);
}

/** The Monday of a day's week. */
function mondayOf(day) {
  return addDays(day, 1 - isoDow(day));
}

function tipsRun(b, A, from, to, at) {
  if (!A.pool) return;
  const i = b.add('tips.run', { pool: A.pool, from, to }, 'owner', at, { pick: ['id', 'run.id'] });
  b.add('tips.approve', { run: ref(i, 'id') }, 'owner', at + 60000);
}

async function weeklyCount(A, at) {
  const b = new Batch();
  const c = b.add('counts.start', { outlet: A.id, name: 'Weekly count' }, 'owner', at, { pick: ['id', 'count.id'] });
  b.add('counts.get', { count: ref(c, 'id') }, 'owner', at + 1000, { full: true, save: (r) => (A.countSheet = r) });
  await run(b);
  const sheet = A.countSheet || {};
  const id = first(sheet, 'id', 'count.id');
  const lines = sheet.lines || (sheet.count && sheet.count.lines) || [];
  if (!id || lines.length === 0) return;
  const out = [];
  for (const l of lines) {
    const exp = Number(first(l, 'expected', 'expected_qty', 'on_hand', 'book_qty') || 0);
    const unit = first(l, 'count_unit', 'unit') || 'kg';
    const factor = 1 - (rnd() * 0.05 - 0.01);
    const qty = Math.max(0, Math.round(exp * factor * 100) / 100);
    out.push({ stock_item: first(l, 'stock_item', 'item'), parts: [{ unit, qty }] });
  }
  const b2 = new Batch();
  b2.add('counts.enter', { count: id, lines: out }, 'owner', at + 1800000);
  b2.add('counts.post', { count: id }, 'owner', at + 1900000);
  await run(b2);
}

async function purchase(A, cat, at, day) {
  const sup = W.suppliers[cat][0];
  const b = new Batch();
  A.po = null;
  b.add('orders.draft', { supplier: sup, outlet: A.id, expected: addDays(day, 1), note: '' }, 'owner', at, { full: true, quiet: ['nothing_to_order'], save: (r) => (A.po = r) });
  const res = await run(b);
  if (res[0].s >= 400 || !A.po) return;
  const po = A.po;
  const id = first(po, 'id', 'order.id');
  if (!id) return;
  const b2 = new Batch();
  b2.add('orders.approve', { order: id }, 'owner', at + 60000);
  b2.add('orders.mark-sent', { order: id, via: SUPPLIERS[cat][0][2] === 'portal' ? 'portal' : SUPPLIERS[cat][0][2], note: 'Please deliver before 10 am.' }, 'owner', at + 120000);
  b2.add('orders.get', { order: id }, 'owner', at + 130000, { full: true, save: (r) => (A.poFull = r) });
  A.poFull = null;
  await run(b2);
  const full = A.poFull || {};
  const lines = [full.lines, full.order && full.order.lines].find(Array.isArray) || [];
  if (lines.length === 0) return;
  const recvAt = at + 86400000 * (cat === 'produce' || cat === 'seafood' || cat === 'meat' ? 0.95 : 1.9);
  W.receiving = W.receiving || [];
  W.receiving.push({ t: recvAt, id, lines, A, cat });
}

function importReviews(b, A, day, at, isToday) {
  const pool = REVIEWS;
  const n = ri(2, 4);
  const items = [];
  for (let k = 0; k < n; k++) {
    const r = pool[(W.counters.reviews++ * 7 + SEED) % pool.length];
    items.push({ ext_id: 'g-' + day.replace(/-/g, '') + '-' + k, author: pick(NM.first) + ' ' + pick(NM.last).charAt(0) + '.', rating: r[0], text: r[1].replace('{server}', NM.a.find((x) => x[1] === 'server')[0].split(' ')[0]), posted_at: addDays(day, -ri(0, 2)), language: 'en' });
  }
  const i = b.add('reviews.import', { source: chance(0.75) ? A.srcGoogle : A.srcTrip, items }, 'agent', at, { full: true, save: (r) => (A.lastImport = r) });
  // Your AI agent drafts a reply to each; the owner approves the older ones.
  A.reviewDrafts = A.reviewDrafts || [];
  A.reviewDrafts.push({ at, items, isToday });
  return i;
}

const REVIEWS = [
  [5, 'The beef rendang is the best I have had outside my grandmother\'s kitchen. Friendly staff and quick service even on a Friday night.'],
  [4, 'Great char kway teow with proper wok hei. Terrace is lovely in the evening. A bit loud when it is full.'],
  [5, 'Came for a birthday dinner and the team surprised us with a durian creme brulee. Lovely touch.'],
  [3, 'Food was good but we waited almost 35 minutes for our mains on Saturday. The satay made up for it.'],
  [5, 'Set lunch is excellent value. Nasi lemak sambal has real heat. Will be back with the office.'],
  [2, 'Our table was not ready when we arrived even though we booked. Waited 20 minutes at the bar.'],
  [4, 'Pandan gin sour is a must. Short rib was tender, slightly too salty for me.'],
  [5, 'Lovely staff, {server} took great care of us. The ikan bakar was perfectly cooked.'],
  [4, 'Good portions, reasonable prices for the area. Teh tarik is spot on.'],
  [3, 'Delivery took longer than quoted and the noodles were a little soggy. Flavour was good though.'],
  [5, 'Hidden gem. The cendol and pulut hitam are proper. Good vegan options too.'],
  [4, 'Nice vibe, good cocktails, fast service at lunch.'],
  [1, 'Found the prawns undercooked and nobody checked back on us. Disappointing.'],
  [5, 'Fish head curry to share was huge and full of flavour. Perfect for a family dinner.'],
];

function refunds(b, A, at) {
  const due = W.refundQueue.filter((r) => r.A === A && r.after <= at);
  W.refundQueue = W.refundQueue.filter((r) => !due.includes(r));
  for (const r of due.slice(0, 1)) {
    const day = localOf(A.zone, at).day;
    const mgr = managerOn(A, day, localOf(A.zone, at).min);
    const as = laneAs(A, 'R1', localOf(A.zone, at).min, day, b, at);
    b.add('sales.refund', { sale: r.sale, full: true, refund_reason: pickReason('refund', 'quality'), approver: W.staff[mgr].id, approver_pin: W.staff[mgr].pin, reason: pickReason('refund', 'quality') }, as, at);
  }
}

/* ------------------------------------------------------------- the drain */

async function drain(Q, B) {
  Q.sort((a, b) => a.t - b.t);
  let i = 0;
  let lastLog = Date.now();
  let lastDay = '';
  const A = W.outlets[0];
  while (i < Q.length) {
    const ev = Q[i];
    if (ev.kind === 'outletB') {
      await ev.run();
      // The second outlet's days join the queue now that its ids exist.
      const more = [];
      for (let d = B.firstDay; d < B.today; d = addDays(d, 1)) planDayB(B, d, more);
      Q.splice(0, i + 1);
      for (const m of more) if (m.t >= ev.t) Q.push(m);
      Q.sort((a, b2) => a.t - b2.t);
      i = 0;
      continue;
    }
    if (ev.async) {
      await ev.async();
      i++;
      continue;
    }
    if (ev.solo) {
      const b = new Batch();
      ev.run(b);
      await run(b);
      i++;
      continue;
    }
    // A window of 45 minutes: the front lane (counter, delivery, host stand, the time clock,
    // the second outlet) and the floor lane (handheld and bar register) run side by side.
    const t = ev.t;
    const end = t + 45 * 60000;
    const bx = new Batch();
    const by = new Batch();
    while (i < Q.length && Q[i].t < end && !Q[i].async && !Q[i].solo && !Q[i].kind && bx.size + by.size < 420) {
      const e2 = Q[i];
      e2.run(e2.lane === 'Y' ? by : bx);
      i++;
    }
    dueExtras(bx, end);
    await Promise.all([run(bx), run(by)]);
    const d = localOf(A.zone, t).day;
    if (d !== lastDay || Date.now() - lastLog > 60000) {
      if (d !== lastDay) log('day ' + d + (A.days && A.days[d] ? ' (' + A.days[d].total + ' arrivals planned' + (A.days[d].rain ? ', rain' : '') + ')' : '') + ': ' + stats.calls + ' calls so far, ' + stats.failed + ' refused');
      lastDay = d;
      lastLog = Date.now();
    }
  }
  const b = new Batch();
  dueExtras(b, NOW);
  await run(b);
}

function dueExtras(b, until) {
  const A = W.outlets[0];
  if (W.receiving) {
    const due = W.receiving.filter((r) => r.t <= until && r.t <= NOW);
    W.receiving = W.receiving.filter((r) => !due.includes(r));
    for (const r of due) {
      const lines = r.lines.map((l) => {
        const key = first(l, 'key', 'id');
        const packs = Number(first(l, 'qty_packs', 'packs', 'qty') || 1);
        const short = chance(0.06) ? Math.max(0, packs - 1) : packs;
        const x = { key, received: short, damaged: 0 };
        const pm = Number(l.price_minor || 0);
        if (pm > 0 && chance(0.05)) x.price = (CUR[r.A.cur].step >= 1 ? Math.round(pm * 1.08) : ((pm * 1.08) / 100).toFixed(2)) + '';
        return x;
      });
      b.add('receiving.receive', { order: r.id, lines, close: true, note: '' }, 'owner', r.t);
    }
  }
  const fb = W.feedbackQueue.filter((f) => f.at <= until && f.at <= NOW);
  W.feedbackQueue = W.feedbackQueue.filter((f) => !fb.includes(f));
  for (const f of fb) {
    const i = b.add('reach.receipt', { token: f.token }, 'anon', f.at, { pick: ['feedback'] });
    const s = wpick([[5, 46], [4, 30], [3, 12], [2, 7], [1, 5]]);
    const comment = s >= 4 ? pick(['', '', 'Lovely as always', 'Rendang was perfect', 'Great service from the team', 'Quick lunch, thank you', 'Teh tarik is the best']) : pick(['Waited a long time for mains', 'Too salty this time', 'Table was not ready when we arrived', 'Noodles were cold', 'Music too loud', '']);
    b.add('feedback.answer', { token: ref(i, 'feedback'), score: s, comment }, 'anon', f.at + 60000);
    W.counters.feedback++;
  }
  if (A.reviewDrafts) {
    const due = A.reviewDrafts.filter((r) => r.at + 3600000 <= until);
    A.reviewDrafts = A.reviewDrafts.filter((r) => !due.includes(r));
    for (const r of due) A.reviewQueue = (A.reviewQueue || []).concat([r]);
  }
}

/* ---------------------------------------------------- the second outlet */

async function stageOutletB(B, at) {
  const cfg = B.cfg;
  const add = { name: cfg.name, code: cfg.code, country: cfg.country, city: cfg.city, address: cfg.address, phone: cfg.phone, public_slug: cfg.slug, tax_id: cfg.tax_id || '', hours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dow: d, open: '11:30', close: '22:00' })) };
  if (cfg.region) add.region = cfg.region;
  if (cfg.taxes) add.taxes = cfg.taxes;
  if (cfg.service) add.service_charge = cfg.service;
  if (cfg.tips) add.tips = cfg.tips;
  const o = await one('outlets.add', add, 'owner', at);
  B.id = first(o, 'id', 'outlet.id');
  await fiscalAlongside(B, at);
  const b = new Batch();
  b.add('outlet-packs.apply', { outlet: B.id, pin: OWNER.pin }, 'owner', at, { quiet: ['no_pack'], save: () => (B.packApplied = true) });
  b.add('allergens.list', { outlet: B.id }, 'owner', at, { save: (r) => (B.allergens = (r.allergens || []).map((x) => x.code)) });
  // Its own prices in its currency for every item, on its own menu.
  for (const it of Object.values(ITEM)) b.add('items.update', { item: W.items[it.key], outlet_prices: { [B.id]: { default: money(it.price, B.cur) } } }, 'owner', at);
  b.add('areas.list', { outlet: B.id }, 'owner', at, { full: true, save: (r) => (B.area1 = (Array.isArray(r) ? r : r.areas)[0]) });
  b.add('booking-shifts.defaults', { outlet: B.id }, 'owner', at);
  await run(b);
  const L = [{ op: 'add', kind: 'wall', x: 0, y: 0, w: 1200, h: 14 }, { op: 'add', kind: 'label', label: 'Counter', x: 900, y: 60, w: 200, h: 50 }, { op: 'add', kind: 'door', x: 1110, y: 700, w: 90, h: 90 }];
  [0, 1, 2, 3].forEach((i) => L.push({ op: 'add', kind: 'table', label: 'S' + (i + 1), shape: 'round', seats: 2, x: 100 + i * 190, y: 100, w: 90, h: 90 }));
  [0, 1, 2, 3].forEach((i) => L.push({ op: 'add', kind: 'table', label: 'S' + (5 + i), shape: 'square', seats: 4, x: 100 + i * 190, y: 360, w: 110, h: 110 }));
  L.push({ op: 'add', kind: 'table', label: 'S9', shape: 'booth', seats: 6, x: 140, y: 600, w: 220, h: 140 });
  L.push({ op: 'add', kind: 'table', label: 'S10', shape: 'booth', seats: 6, x: 460, y: 600, w: 220, h: 140 });
  const b2 = new Batch();
  b2.add('areas.update', { area: B.area1.id, name: 'Shophouse', width: 1200, height: 800 }, 'owner', at);
  b2.add('floor.save', { area: B.area1.id, expected_version: B.area1.version || 0, edits: L }, 'owner', at);
  b2.add('tables.list', { outlet: B.id }, 'owner', at, { full: true, save: (r) => (B.tables = (Array.isArray(r) ? r : r.tables).map((t) => ({ id: t.id, label: t.label, seats: t.seats, kind: t.kind, busy: [] }))) });
  await run(b2);
  const b3 = new Batch();
  const pins = new Set(Object.values(W.staff).map((s) => s.pin));
  let n = 30;
  const shownB = new Set();
  for (const [name, role, level] of NM.b) {
    let pin = String(5000 + ((n * 3571) % 4900));
    while (pins.has(pin)) pin = String(Number(pin) + 11);
    pins.add(pin);
    n++;
    let display = name.split(' ')[0];
    if (shownB.has(display)) display = display + ' ' + name.split(' ').slice(-1)[0].charAt(0);
    shownB.add(display);
    W.staff[name] = { pin, role, outlet: 'B', display };
    b3.add('staff.add', { name, display_name: display, role, outlets: [B.id], pin, colour: (n % 12) + 1, phone: NM.phoneB(n), starts: addDays(B.firstDay, -ri(5, 20)), pay: { type: 'hourly', rate_minor: rateMinor(level, B.cur), currency: B.cur } }, 'owner', at, { pick: ['id'], save: (r) => (W.staff[name].id = r.id) });
  }
  await run(b3);
  await fitRoster(B, NM.b, at);
  await managerSignIns(B, NM.b, at);
  B.dev = {};
  await pairDevices(B, [['R1', 'Counter register', 'register'], ['K1', 'Kitchen screen', 'kitchen'], ['KI', 'Time clock', 'kiosk']], at);
  B.ready = true;
  log('second outlet: ' + cfg.name + ' (' + cfg.country + ', ' + B.cur + ')' + (B.packApplied ? ', rule pack applied' : ', no rule pack for ' + cfg.country) + ', 10 tables, ' + NM.b.length + ' staff');
}

function planDayB(B, day, Q) {
  const isToday = day === B.today;
  const dow = dowOf(day);
  const T = (min) => atLocal(B.zone, day, min);
  const nowMin = isToday ? localOf(B.zone, NOW).min : 1e9;
  const total = Math.round([62, 43, 45, 46, 49, 59, 70][dow] * SCALE * (0.93 + rnd() * 0.14));
  const curve = CURVE_WEEKDAY;
  const csum = curve.reduce((s, x) => s + x, 0);
  // The counter register: whoever of the floor crew is on (a server, the bartender, else the manager).
  const lanePersonB = (min) => onShift(NM.b, ['server', 'bartender', 'manager'], day, min) || NM.b[0][0];
  const laneB = (b, min, at) => {
    const d = B.dev.R1;
    const who = lanePersonB(min);
    if (d.who !== who || !d.session) {
      const s = W.staff[who];
      const i = b.add('devices.unlock', { staff: s.id, pin: s.pin }, { device: d.token }, at - 5000, { pick: ['session_token'], save: (r) => (d.session = r.session_token) });
      d.session = ref(i, 'session_token');
      d.who = who;
    }
    return { device: d.token, session: d.session };
  };
  crewPunches(B, NM.b, day, Q, nowMin, 'Y');
  // Its roster: from the crew's patterns the first week, then week to week; timesheets approved on Mondays.
  if (day === B.firstDay) Q.push({ lane: 'Y', t: T(560), run: (b) => weekRoster(b, B, NM.b, mondayOf(day), T(560)) });
  if (dow === 0) Q.push({ lane: 'Y', t: T(610), run: (b) => weekRoster(b, B, NM.b, addDays(day, 1), T(610)) });
  if (dow === 1 && !isToday && Date.parse(day) - Date.parse(B.firstDay) >= 7 * 86400000) Q.push({ lane: 'Y', t: T(575), run: (b) => b.add('timesheets.approve', { outlet: B.id, from: addDays(day, -7), to: addDays(day, -1), all: true }, 'owner', T(575)) });
  if (660 < nowMin) Q.push({ lane: 'Y', t: T(660), run: (b) => {
    const as = laneB(b, 690, T(660));
    b.add('shifts.open', { outlet: B.id, float: FLOAT[B.cur] || undefined, float_minor: FLOAT[B.cur] ? undefined : Math.round(Number(money(300, B.cur)) * (CUR[B.cur].step >= 1 ? 1 : 100)) }, as, T(660), { pick: ['id', 'shift.id'], save: (r) => (B.dev.R1.shift = first(r, 'id', 'shift.id')) });
  } });
  const checks = [];
  for (let k = 0; k < total; k++) {
    let x = rnd() * csum;
    let slot = 0;
    while (slot < curve.length - 1 && x > curve[slot]) x -= curve[slot++];
    const min = 690 + slot * 28 + Math.floor(rnd() * 28);
    if (min >= nowMin + 1) continue;
    checks.push({ min, mode: chance(0.7) ? 'dine_in' : 'takeaway' });
  }
  checks.sort((a, b) => a.min - b.min);
  for (const c of checks) {
    const ck = { mode: c.mode, min: c.min };
    W.counters.checks++;
    const t0 = T(c.min);
    const tender = wpick(B.cfg.tenders);
    if (c.mode === 'takeaway') {
      ck.lines = linesFor(B, 'takeaway', wpick([[1, 70], [2, 30]]), c.min, day);
      Q.push({ lane: 'Y', t: t0, run: (b) => { const as = laneB(b, c.min, t0); openCheck(b, ck, { outlet: B.id, mode: 'takeaway', name: pick(NM.first), lines: ck.lines }, as, t0); pay(b, B, ck, as, t0 + 60000, tender, 0, null); } });
      const rm = c.min + ri(8, 15);
      if (rm < nowMin) Q.push({ lane: 'Y', t: T(rm), run: (b) => { const id = idOf(ck, b); if (id) b.add('kitchen.ready', { check: id, outlet: B.id }, 'owner', T(rm)); } });
      continue;
    }
    const party = wpick([[1, 10], [2, 45], [3, 15], [4, 22], [6, 8]]);
    const dur = party <= 2 ? ri(40, 70) : ri(55, 100);
    const DB = dayBase(day);
    const table = freeTable(B, party, DB + c.min - 5, DB + c.min + dur + 8);
    if (!table) {
      W.counters.checks--;
      continue;
    }
    table.busy.push([DB + c.min - 5, DB + c.min + dur + 8]);
    ck.lines = linesFor(B, 'dine_in', party, c.min, day);
    Q.push({ lane: 'Y', t: t0, run: (b) => openCheck(b, ck, { outlet: B.id, mode: 'dine_in', table: table.id, covers: party, lines: ck.lines }, laneB(b, c.min, t0), t0) });
    const fm = c.min + ri(3, 8);
    if (fm < nowMin) Q.push({ lane: 'Y', t: T(fm), run: (b) => { const id = idOf(ck, b); if (id) b.add('checks.fire', { check: id }, laneB(b, fm, T(fm)), T(fm)); } });
    const rm = fm + ri(8, 20);
    if (rm < nowMin) Q.push({ lane: 'Y', t: T(rm), run: (b) => { const id = idOf(ck, b); if (id) b.add('kitchen.ready', { check: id, outlet: B.id }, 'owner', T(rm)); } });
    const pm = isToday ? c.min + dur : Math.min(c.min + dur, 1360 - ri(0, 10));
    if (pm < nowMin) Q.push({ lane: 'Y', t: T(pm), run: (b) => pay(b, B, ck, laneB(b, pm, T(pm)), T(pm), tender, 0, null) });
    else {
      B.openNow = B.openNow || [];
      B.openNow.push(ck);
    }
  }
  if (!isToday) {
    Q.push({ lane: 'Y', t: T(1370), run: (b) => {
      const d = B.dev.R1;
      if (!d.shift) return;
      const as = { device: d.token, session: d.session };
      const x = b.add('shifts.x', { shift: d.shift }, 'owner', T(1370), { pick: ['report.expected_minor'] });
      b.add('shifts.close', { shift: d.shift, counted_minor: '@' + x + '.report.expected_minor|add:' + (chance(0.7) ? 0 : pick([-10, 10, -20])) }, as, T(1371));
      d.shift = null;
    } });
    Q.push({ lane: 'Y', t: T(1380), solo: true, run: (b) => b.add('days.close', { outlet: B.id, day }, 'owner', T(1380)) });
  }
}

/* ------------------------------------------------------------ today */

/**
 * Yesterday's briefing as your AI agent writes it: three to five plain sentences from the
 * day's own figures (days.get, reports.day, the same weekday a week before), the exceptions
 * as they are (with or without an approver and a reason), the weekday rather than a date,
 * and one thing to do.
 */
function briefingText(A, yday, fmt) {
  const yd = A.ydayReport || {};
  const lw = A.lastWeekReport || {};
  const dv = A.yday || {};
  const loc = (A.cty && A.cty.default_locale) || 'en';
  const weekday = new Intl.DateTimeFormat(loc.indexOf('en') === 0 ? loc : 'en', { weekday: 'long', timeZone: 'UTC' }).format(new Date(yday + 'T12:00:00Z'));
  const net = yd.net_minor || 0;
  const words = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n] || String(n);
  const s = [];
  let first = weekday + ' at ' + A.cfg.name + ' took ' + fmt(net) + ' net over ' + (yd.checks || 0) + ' checks and ' + (yd.covers || 0) + ' covers';
  if (lw.net_minor > 0) {
    const pct = Math.round(((net - lw.net_minor) / lw.net_minor) * 1000) / 10;
    first += pct === 0 ? ', level with last ' + weekday : ', ' + Math.abs(pct).toFixed(1) + '% ' + (pct > 0 ? 'up on' : 'down on') + ' last ' + weekday + ' (' + fmt(lw.net_minor) + ')';
  }
  s.push(first + '.');
  const del = (yd.by_channel || []).find((c) => c.mode === 'delivery');
  const top = (yd.top_items || []).slice(0, 2);
  const parts = [];
  if (del && del.net_minor > 0) parts.push('delivery brought ' + fmt(del.net_minor) + ' from ' + del.checks + ' orders');
  if (top.length === 2) parts.push(top[0].name + ' (' + top[0].qty + ' sold) and ' + top[1].name + ' (' + top[1].qty + ' sold) sold best');
  if (parts.length > 0) s.push(parts.join(', and ').replace(/^./, (c) => c.toUpperCase()) + '.');
  const ex = (dv.exceptions || []).filter((x) => ['void', 'comp', 'discount', 'refund'].includes(x.kind));
  const loose = ex.filter((x) => x.approver === '' || x.reason === '');
  const cash = (dv.summary && dv.summary.cash_diff_minor) || 0;
  const drawers = cash === 0 ? 'the drawers counted exactly' : 'the drawers were ' + fmt(Math.abs(cash)) + (cash > 0 ? ' over' : ' short');
  if (ex.length === 0) s.push('No voids, comps, discounts or refunds, and ' + drawers + '.');
  else {
    const by = {};
    for (const x of ex) {
      const k = x.kind === 'comp' ? 'comp' : x.kind;
      by[k] = by[k] || { n: 0, amt: 0 };
      by[k].n++;
      by[k].amt += x.amount_minor || 0;
    }
    const list = Object.entries(by).map(([k, v]) => words(v.n) + ' ' + k + (v.n === 1 ? '' : 's') + ' (' + fmt(v.amt) + ')');
    const said = list.length === 1 ? list[0] : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
    s.push(said.replace(/^./, (c) => c.toUpperCase()) + (loose.length === 0 ? ', each with a manager\'s approval and a reason; ' : '; ') + drawers + '.');
  }
  if (yd.labour_minor > 0 && net > 0) s.push('Labour came to ' + ((yd.labour_minor * 100) / net).toFixed(1) + '% of net sales.');
  // One thing to do: an exception without its approval or reason first, else the price proposal.
  if (loose.length > 0) {
    const x = loose[0];
    const missing = x.approver === '' && x.reason === '' ? 'approver or reason' : x.approver === '' ? 'approver' : 'reason';
    const label = String(x.label || '');
    const cut = label.indexOf(': ');
    const what = cut > 0 ? label.slice(0, cut) + ' ' + x.kind + ' on ' + label.slice(cut + 2) : x.kind + (label !== '' ? ' on ' + label : '');
    s.push('The ' + what + ' by ' + (x.staff_name || 'the server') + ' has no ' + missing + ' recorded: ask the manager on duty to note it.');
  } else s.push('Beef topside is up this month, so the price proposal in the Inbox moves the rendang 5% to hold its margin.');
  return s.join(' ');
}

async function stageToday(A, B) {
  const now = NOW;
  const loc = localOf(A.zone, now);
  const b = new Batch();
  // A waitlist at the door, an 86, the agent's proposal and yesterday's briefing.
  if (loc.min >= 17 * 60 && loc.min <= 22 * 60) {
    for (const [name, party, quote] of [[pick(NM.first) + ' ' + pick(NM.last), 4, 25], [pick(NM.first) + ' ' + pick(NM.last), 2, 15], [pick(NM.first) + ' ' + pick(NM.last), 6, 35]]) b.add('waitlist.add', { outlet: A.id, name, party, phone: NM.phone(ri(4000, 9000)), quote_min: quote, note: party === 6 ? 'Happy to sit on the terrace' : '' }, laneAs(A, 'HO', loc.min, A.today, b, now - 600000), now - ri(3, 14) * 60000);
  }
  b.add('eighty-six.set', { item: W.items.seabass, back: 'end_of_day', reason: 'Sold out: last sea bass gone at 7 pm', outlet: A.id }, devAs(A, 'K1'), Math.min(now - 60000, atLocal(A.zone, A.today, 19 * 60)));
  const yday = addDays(A.today, -1);
  const g = b.add('days.get', { outlet: A.id, day: yday }, 'owner', now - 7200000, { full: true, save: (r) => (A.yday = r) });
  const rep = b.add('reports.day', { outlet: A.id, day: yday }, 'owner', now - 7200000, { full: true, save: (r) => (A.ydayReport = r) });
  b.add('reports.day', { outlet: A.id, day: addDays(yday, -7) }, 'owner', now - 7200000, { full: true, save: (r) => (A.lastWeekReport = r) });
  await run(b);
  // Your AI agent writes yesterday's briefing from the day's figures.
  const yd = A.ydayReport || {};
  const dayId = first(A.yday, 'id', 'day.id');
  if (dayId) {
    const cur = A.cur;
    const fmt = (minor) => new Intl.NumberFormat(A.cty.default_locale || 'en', { style: 'currency', currency: cur }).format(CUR[cur].step >= 1 ? minor : minor / 100);
    const text = briefingText(A, yday, fmt);
    const b2 = new Batch();
    b2.add('days.briefing-save', { day: dayId, text }, 'agent', now - 5400000);
    // The agent proposes a price rise on the rendang (beef topside up this month).
    b2.add('items.change', { item: W.items.rendang, prices: { default: money(ITEM.rendang.price * 1.05, A.cur) }, why: 'Beef topside cost is up 9% over the last four weeks; at the current price the rendang margin fell from 71% to 66%. A 5% rise keeps it in line with the menu.' }, 'agent', now - 3600000);
    // Reviews waiting with your AI agent's drafted replies (the older ones approved by the owner).
    for (const r of A.reviewQueue || []) {
      for (const it of r.items) {
        const reply = it.rating >= 4 ? 'Thank you so much for the kind words! We are glad you enjoyed it and hope to welcome you back soon.' : 'Thank you for telling us, and we are sorry we fell short. We have shared this with the team and would love the chance to make it right on your next visit.';
        r.reply = reply;
      }
    }
    await run(b2);
    await replyReviews(A, now);
  }
  // From now on tables go dirty when paid; two were just paid and wait for a wipe.
  const b4 = new Batch();
  b4.add('floor.prefs-save', { outlet: A.id, dirty_after_paid: true }, 'owner', now - 30000);
  const nowMin = loc.min;
  const nowAbs = dayBase(A.today) + nowMin;
  const free = A.tables.filter((t) => t.kind !== 'bar_seat' && !t.busy.some(([a, z]) => nowAbs >= a - 5 && nowAbs <= z + 5));
  for (const t of free.slice(0, 2)) b4.add('tables.status', { table: t.id, status: 'dirty' }, laneAs(A, 'HO', nowMin, A.today, b4, now - 20000), now - 20000);
  await run(b4);
  // Tonight's bookings still to come are already in the queue (planned with the day).
  // Delivery: one new order waiting to be accepted.
  if (loc.min >= 11 * 60 && loc.min <= 22 * 60) {
    const b3 = new Batch();
    b3.add('channel-orders.add', { channel: A.chan, lines: linesFor(A, 'delivery', 2, loc.min, A.today), external_id: 'mg-live-' + ri(10000, 99999), display_id: 'MG-' + ri(5000, 5999), mode: 'delivery', name: pick(NM.first) + ' ' + pick(NM.last).charAt(0) + '.', phone: NM.phone(ri(2000, 9000)), paid: true }, laneAs(A, 'R1', loc.min, A.today, b3, now - 60000), now - 60000);
    await run(b3);
  }
}

async function replyReviews(A, now) {
  const b = new Batch();
  b.add('reviews.list', { status: 'all' }, 'owner', now - 3000000, { full: true, save: (r) => (A.reviews = r.reviews || r.rows || r) });
  await run(b);
  const list = Array.isArray(A.reviews) ? A.reviews : [];
  const b2 = new Batch();
  list.forEach((rv, k) => {
    const good = rv.rating >= 4;
    const first2 = String(rv.author || '').split(' ')[0];
    const text = good ? 'Thank you ' + first2 + '! We are so glad you enjoyed your visit, and we will pass your words on to the team. See you again soon.' : 'Thank you for telling us, ' + first2 + ', and we are sorry we fell short. We have shared this with the kitchen and floor team, and we would love to welcome you back to make it right.';
    const posted = Date.parse(rv.posted_at || '') || now;
    b2.add('reviews.reply-draft', { review: rv.id, text }, 'agent', Math.min(now - 2000000, posted + 86400000 * 0.5));
    if (k >= 4 && now - posted > 3 * 86400000) {
      b2.add('reviews.approve-reply', { review: rv.id }, 'owner', Math.min(now - 1900000, posted + 86400000));
      b2.add('reviews.reply-posted', { review: rv.id }, 'agent', Math.min(now - 1800000, posted + 86400000 + 3600000));
    }
  });
  await run(b2);
}

/* ------------------------------------------------------------ the end */

/** Tasks of asks the demo already closed: claimed and completed as already done (the job's first op says so). */
async function endDoneTasks() {
  const token = readFileSync(join(APP, '.agent-token'), 'utf8').trim();
  const req = async (method, path, body) => {
    const r = await fetch(BASE + '/api/_a2app/tasks' + path, { method, headers: Object.assign({ 'X-A2App-Token': token, accept: 'application/json' }, body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    return r.status === 200 ? r.json() : null;
  };
  const list = await req('GET', '?status=submitted');
  const trig = await http.call('agent.triggers', {}, { as: 'owner' });
  const jobs = {};
  for (const j of (trig.body && trig.body.jobs) || []) jobs[j.job] = j;
  let ended = 0;
  for (const t of (list && list.tasks) || []) {
    const pay = (t.request && t.request.payload) || {};
    const j = jobs[t.request && t.request.capability];
    if (!j || !j.first || !pay[j.param] || !pay.request) continue;
    const r = await http.call(j.first.op, { [j.first.param]: pay[j.param] }, { as: 'agent' });
    const done = r.status === 200 && r.body && Array.isArray(r.body.already_done) ? r.body.already_done.find((x) => x.request === pay.request) : null;
    if (!done) continue;
    if ((await req('POST', '/' + t.id + '/claim', {})) === null) continue;
    if ((await req('POST', '/' + t.id + '/complete', { status: 'completed', result: { summary: 'Already done: ' + (done.result || done.outcome) } })) !== null) ended++;
  }
  log('tasks: ' + ended + ' of the demo\'s own asks were already done and are closed in the queue');
}

async function finish(A, B) {
  await endDoneTasks();
  // Devices go back to locking after five idle minutes.
  const b = new Batch();
  for (const O of [A, B]) for (const d of Object.values(O.dev || {})) if (['register', 'handheld', 'host', 'kiosk'].includes(d.kind)) b.add('devices.update', { device: d.id, prefs: { auto_lock_min: 5 } }, 'owner', NOW - 1000);
  await run(b);
  const secs = Math.round((Date.now() - T_START) / 1000);
  console.log('');
  console.log('Demo seeded: ' + BRAND + ' (' + COUNTRY + ') in ' + Math.floor(secs / 60) + ' min ' + (secs % 60) + ' s');
  console.log('  outlets: ' + A.cfg.name + ' (' + A.cfg.country + ', ' + A.cur + ') and ' + B.cfg.name + ' (' + B.cfg.country + ', ' + B.cur + ')');
  console.log('  history: ' + (HELPER ? DAYS + ' days at ' + A.cfg.name + ', ' + Math.min(B_DAYS, DAYS) + ' at ' + B.cfg.name : 'none (no clock helper)') + '; checks planned ' + W.counters.checks + ', bookings ' + W.counters.bookings + ', guests made ' + W.counters.guests + ', feedback ' + W.counters.feedback);
  for (const O of [A, B]) if (O.fiscalExternal) console.log('  fiscal: ' + O.cfg.name + ' uses a certified till alongside (fiscal.external); receipts here say "Not a fiscal receipt"');
  console.log('  operations: ' + stats.calls + ' calls, ' + stats.failed + ' refused');
  const errs = Object.entries(stats.errors).sort((a, b) => b[1].n - a[1].n);
  for (const [k, e] of errs.slice(0, 25)) console.log('    ' + k + ' x' + e.n + ': ' + e.sample);
  console.log('');
  if (STATE) {
    const dev = (O) => Object.fromEntries(Object.entries(O.dev || {}).map(([k, d]) => [k, { id: d.id, token: d.token, kind: d.kind }]));
    writeFileSync(STATE, JSON.stringify({ base: BASE, owner: OWNER, managers: W.managers.map((m) => ({ name: m.name, email: m.email, password: m.password })), brand: BRAND, country: COUNTRY, outlets: [A, B].map((O) => ({ id: O.id, name: O.cfg.name, country: O.cfg.country, currency: O.cur, zone: O.zone, devices: dev(O) })), staff: W.staff }, null, 1));
    console.log('State written to ' + STATE);
  }
  console.log('Sign in: ' + OWNER.email + ' / ' + OWNER.password + ' (approval PIN ' + OWNER.pin + ')');
  console.log('Staff PINs (switch in on a paired device):');
  for (const [name, s] of Object.entries(W.staff)) console.log('  ' + (s.pin || '----') + '  ' + name.padEnd(22) + ' ' + s.role.padEnd(10) + ' ' + (s.outlet === 'B' ? B.cfg.name : s.outlet === 'all' ? 'all outlets' : A.cfg.name));
}

await main().catch((err) => {
  console.error('[seed] failed:', err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
await cronSwitch(true);
if (process.env.SEED_DEBUG) {
  for (const [op, ms] of Object.entries(stats.ms).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log('[seed] time ' + op.padEnd(26) + String(Math.round(ms / 1000)).padStart(5) + ' s ' + String(stats.byOp[op]).padStart(7) + ' calls ' + (ms / stats.byOp[op]).toFixed(0).padStart(5) + ' ms each');
  console.log('[seed] restamp ' + Math.round(stats.restamp / 1000) + ' s');
}
