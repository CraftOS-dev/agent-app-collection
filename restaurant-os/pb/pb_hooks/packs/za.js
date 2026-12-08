/**
 * South Africa: VAT 15% on restaurant food and drink; tips are outside VAT.
 */
module.exports = {
  code: 'za',
  name: 'South Africa',
  country: 'ZA',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-01-01',
  effective_to: '',
  domains: ['tax'],
  sources: [
    { title: 'Eat Out: the effect of the VAT rate on the food industry (most restaurant food and drink at 15%; tips not subject to VAT)', url: 'https://www.eatout.co.za/article/effect-vat-increase-food-industry/', retrieved: '2026-11-17' },
    { title: 'SARS: value-added tax', url: 'https://www.sars.gov.za/tax-types/value-added-tax/', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [
        { key: 'vat', class: 'food', name: 'VAT', label: 'VAT 15%', rate_bp: 1500, mode: 'all', stack_order: 0, src: [0, 1] },
        { key: 'vat', class: 'drink', name: 'VAT', label: 'VAT 15%', rate_bp: 1500, mode: 'all', stack_order: 0, src: [0, 1] },
        { key: 'vat', class: 'alcohol', name: 'VAT', label: 'VAT 15%', rate_bp: 1500, mode: 'all', stack_order: 0, src: [0, 1] },
      ],
      info: [{ text: 'Tips and gratuities are not subject to VAT.', src: 0 }],
    },
  },
  unknowns: [],
  gaps: ['Whether prices must include VAT was not cited: your outlet setting decides.', 'The 2025 debate on a higher rate was not re-checked; the rate stays 15% in the sources read.'],
  notes: 'One rate for food and drink.',
  vectors: [
    { name: 'A 115.00 meal holds 15.00 VAT', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'VAT 15%', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 11500 }] }, expect: { tax_minor: 1500, total_minor: 11500, taxes: [{ label: 'VAT 15%', tax_minor: 1500 }] } },
    { name: 'Food and wine share one rate', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'VAT 15%', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 4990 }, { class: 'alcohol', unit_minor: 2500 }] }, expect: { tax_minor: 977, total_minor: 7490 } },
  ],
};
