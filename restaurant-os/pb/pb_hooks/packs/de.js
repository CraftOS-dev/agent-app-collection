/**
 * Germany: restaurant food at 7% permanently from 1 January 2026, drinks at
 * 19% (milk drinks of 75% milk or more at 7%), the TSE duty and the
 * consumer card surcharge ban.
 */
module.exports = {
  code: 'de',
  name: 'Germany',
  country: 'DE',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-01-01',
  effective_to: '',
  domains: ['tax', 'fees', 'fiscal'],
  sources: [
    { title: 'Forvis Mazars DE: VAT rate reduction for the gastronomy industry', url: 'https://www.forvismazars.com/de/en/services/tax/global-indirect-tax-value-added-tax-and-customs/latest-vat-news/vat-rate-reduction-for-the-gastronomy-industry', retrieved: '2026-11-17' },
    { title: 'Grant Thornton DE: catering from 2026, 7% on food, 19% on beverages', url: 'https://www.grantthornton.de/en/insights/2025/catering-from-2026-7-on-food-19-on-beverages/', retrieved: '2026-11-17' },
    { title: 'IHK Bonn: notification duty for electronic cash systems and certified TSE from July 2025', url: 'https://ihk-bonn.de/recht-und-steuern/steuern/informationen-zur-praxis/meldepflicht-fuer-elektronische-kassensysteme-und-zertifizierte-technische-sicherheitseinrichtungen-tse-ab-juli-2025', retrieved: '2026-11-17' },
    { title: 'fiskaly: fiscalisation (SIGN DE cloud TSE)', url: 'https://www.fiskaly.com/fiscalisation', retrieved: '2026-11-17' },
    { title: 'RNZ: surcharges on in-store payments to be banned, in line with the UK and EU where they are already banned', url: 'https://www.rnz.co.nz/news/business/568232/surcharges-on-in-store-payments-including-paywave-to-be-banned', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [
        { key: 'mwst', class: 'food', name: 'MwSt', label: 'MwSt 7%', rate_bp: 700, mode: 'all', stack_order: 0, effective_from: '2026-01-01', src: [0, 1] },
        { key: 'mwst', class: 'milk_drink', class_name: 'Milk drinks (75% milk or more)', name: 'MwSt', label: 'MwSt 7%', rate_bp: 700, mode: 'all', stack_order: 0, effective_from: '2026-01-01', src: 1 },
        { key: 'mwst', class: 'drink', name: 'MwSt', label: 'MwSt 19%', rate_bp: 1900, mode: 'all', stack_order: 0, src: 1 },
        { key: 'mwst', class: 'alcohol', name: 'MwSt', label: 'MwSt 19%', rate_bp: 1900, mode: 'all', stack_order: 0, src: [0, 1] },
      ],
      info: [{ text: 'A set menu with food and drinks splits its price between 7% and 19%.', src: 1 }],
    },
    fees: {
      forbidden: [{ option: 'card_surcharge', reason: 'Germany (EU): surcharges on consumer card payments are banned.', src: 4 }],
    },
    fiscal: {
      required: true,
      kind: 'tse',
      src: [2, 3],
      info: [{ text: 'A certified technical security device (cloud TSE allowed) signs every sale; the system is notified to the tax office through ELSTER within a month of purchase.', src: [2, 3] }],
    },
  },
  unknowns: [],
  gaps: ['Rates before 2026 are not in this version.'],
  notes: 'Prices include VAT. Food 7% (eat in and takeaway), drinks 19%.',
  vectors: [
    { name: 'Schnitzel at 7% and a cola at 19% on one bill', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'Grant Thornton DE: 7% food, 19% beverages', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 1490 }, { class: 'drink', unit_minor: 450 }] }, expect: { tax_minor: 169, total_minor: 1940, taxes: [{ label: 'MwSt 7%', tax_minor: 97 }, { label: 'MwSt 19%', tax_minor: 72 }] } },
    { name: 'A latte of 75% milk at 7%', kind: 'tax', day: '2026-11-19', reference: 'Grant Thornton DE: milk drinks at 7%', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'milk_drink', unit_minor: 390 }] }, expect: { tax_minor: 26, total_minor: 390 } },
    { name: 'Takeaway food at 7%', kind: 'tax', day: '2026-11-19', reference: 'Forvis Mazars DE', input: { tax_mode: 'inclusive', mode: 'takeaway', lines: [{ class: 'food', unit_minor: 1000 }] }, expect: { tax_minor: 65, total_minor: 1000 } },
    { name: 'No surcharge on a consumer card', kind: 'forbidden', day: '2026-11-19', reference: 'EU consumer surcharge ban', input: { option: 'card_surcharge', scope: 'mastercard' }, expect: { forbidden: true } },
  ],
};
