/**
 * United Arab Emirates: VAT 5% in tax-inclusive prices, a service charge
 * that follows the VAT of the meal, no service charge at fast-food chains,
 * and the e-invoicing dates. Dubai's municipality fee is the ae-du pack.
 */
module.exports = {
  code: 'ae',
  name: 'United Arab Emirates',
  country: 'AE',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-01-01',
  effective_to: '',
  domains: ['tax', 'fees', 'fiscal'],
  sources: [
    { title: 'Gulf News: Dubai food delivery fees and extra charges explained (10% service, 7% municipality fee, 5% VAT)', url: 'https://gulfnews.com/living-in-uae/dubai-food-delivery-fees-extra-charges-explained-1.500724502', retrieved: '2026-11-17' },
    { title: 'Gulf News: businesses must display prices inclusive of VAT', url: 'https://gulfnews.com/amp/story/your-money%2Ftaxation%2Fbusinesses-must-display-prices-inclusive-of-vat-1.2187508', retrieved: '2026-11-17' },
    { title: 'Khaleej Times: fast food chains come under service charge ban', url: 'https://www.khaleejtimes.com/article/fast-food-chains-come-under-service-charge-ban-2', retrieved: '2026-11-17' },
    { title: 'Ripple: restaurant service charges and tips, UAE VAT (the FTA treats a service charge as further consideration for the meal)', url: 'https://ripplellc.ae/restaurant-service-charges-tips-uae-vat-accounting/', retrieved: '2026-11-19', note: 'Secondary source citing the Federal Tax Authority.' },
    { title: 'EY: UAE Ministry of Finance publishes ministerial decisions on e-invoicing', url: 'https://taxnews.ey.com/news/2025-1964-uae-ministry-of-finance-publishes-ministerial-decisions-on-e-invoicing', retrieved: '2026-11-17' },
    { title: 'Gulf News: 10% service fee in some Dubai restaurants legal', url: 'https://gulfnews.com/uae/government/10-service-fee-in-some-dubai-restaurants-legal-1.1704402', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      mode: { value: 'inclusive', src: 1 },
      service_taxable: { value: true, src: 3 },
      rows: [
        { key: 'vat', class: 'food', name: 'VAT', label: 'VAT 5%', rate_bp: 500, mode: 'all', stack_order: 0, src: 0 },
        { key: 'vat', class: 'drink', name: 'VAT', label: 'VAT 5%', rate_bp: 500, mode: 'all', stack_order: 0, src: 0 },
        { key: 'vat', class: 'alcohol', name: 'VAT', label: 'VAT 5%', rate_bp: 500, mode: 'all', stack_order: 0, src: 0 },
        { key: 'vat', class: 'service', name: 'VAT', label: 'VAT 5%', rate_bp: 500, mode: 'all', stack_order: 0, src: [0, 3] },
      ],
      info: [{ text: 'Prices shown to guests include VAT (fine of Dh15,000 for not doing so).', src: 1 }],
    },
    fees: {
      forbidden: [{ option: 'service_charge', scope: ['fast_food'], reason: 'UAE: fast-food chains may not add a service charge.', src: 2 }],
      info: [{ text: 'A 10% service charge is legal in sit-down restaurants.', src: 5 }],
    },
    fiscal: {
      required: false,
      kind: 'einvoice_b2b',
      src: 4,
      info: [{ text: 'E-invoicing: businesses with revenue of AED 50m or more from 1 January 2027, the rest from 1 July 2027; receipts to guests (B2C) are left out of the first phase.', src: 4 }],
    },
  },
  unknowns: [],
  gaps: ['Emirate fees other than Dubai\'s were not researched.'],
  notes: 'Prices include VAT; a service charge is taxed like the meal.',
  vectors: [
    { name: 'A meal of 105.00 holds 5.00 VAT', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'VAT 5% inclusive', input: { mode: 'dine_in', lines: [{ class: 'food', unit_minor: 10500 }] }, expect: { tax_minor: 500, total_minor: 10500 } },
    { name: 'A 10% service charge carries VAT', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'FTA: a service charge follows the meal', input: { mode: 'dine_in', lines: [{ class: 'food', unit_minor: 10000 }], service: { rate_bp: 1000 } }, expect: { service_minor: 1000, tax_minor: 524, total_minor: 11000, taxes: [{ label: 'VAT 5%', tax_minor: 524 }] } },
    { name: 'No service charge at a fast-food chain', kind: 'forbidden', day: '2026-11-19', reference: 'Khaleej Times', input: { option: 'service_charge', scope: 'fast_food' }, expect: { forbidden: true } },
    { name: 'A sit-down restaurant may charge service', kind: 'forbidden', day: '2026-11-19', reference: 'Gulf News', input: { option: 'service_charge' }, expect: { forbidden: false, partial: true } },
  ],
};
