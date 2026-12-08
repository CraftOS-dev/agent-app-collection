/**
 * Ireland: food and catering VAT cut from 13.5% to 9% on 1 July 2026 (a
 * dated change), and cash rounded to 5 cents.
 */
module.exports = {
  code: 'ie',
  name: 'Ireland',
  country: 'IE',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-01-01',
  effective_to: '',
  domains: ['tax', 'payments'],
  sources: [
    { title: 'RTE: Budget 2026, VAT on food and catering cut from 13.5% to 9% from 1 July 2026', url: 'https://www.rte.ie/news/budget-2026/2025/1007/1537276-budget-hospitality', retrieved: '2026-11-17' },
    { title: 'Ibec (July 2026): VAT rates in Ireland 2026, what changed from 1 July', url: 'https://www.ibec.ie/sfa/news-insights-and-events/insights/2026/07/14/vat-rates-in-ireland-2026---what-changed-from-1-july', retrieved: '2026-11-17' },
    { title: 'Sage Ireland: VAT rates in Ireland', url: 'https://www.sage.com/en-ie/blog/vat-rates-in-ireland/', retrieved: '2026-11-17' },
    { title: 'Central Bank of Ireland: rounding, retailer guidebook', url: 'https://centralbank.ie/docs/default-source/consumer-hub-library/rounding/gns-7-4---rounding---retailer-guidebook.pdf?sfvrsn=4', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [
        { key: 'vat', class: 'food', name: 'VAT', label: 'VAT 13.5%', rate_bp: 1350, mode: 'all', stack_order: 0, effective_to: '2026-06-30', src: 0 },
        { key: 'vat', class: 'food', name: 'VAT', label: 'VAT 9%', rate_bp: 900, mode: 'all', stack_order: 0, effective_from: '2026-07-01', src: [0, 1, 2] },
      ],
      info: [{ text: 'The 9% rate covers food sold as part of a restaurant, catering or hot takeaway service; it is permanent.', src: [1, 2] }],
    },
    payments: {
      rounding: { cash_step_minor: 5, mode: 'nearest', src: 3 },
    },
  },
  unknowns: [],
  gaps: ['Drinks and alcohol (believed to stay at 23%) were not confirmed: enter their rates yourself.', 'Cold takeaway food was not researched: give it its own class and rate.'],
  notes: 'A dated change on 1 July 2026.',
  vectors: [
    { name: 'Food on 30 June 2026 at 13.5%', kind: 'tax', day: '2026-06-30', source: 'derived', reference: 'RTE: 13.5% until the cut', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 2000 }] }, expect: { tax_minor: 238, total_minor: 2000, taxes: [{ label: 'VAT 13.5%', tax_minor: 238 }] } },
    { name: 'Food on 1 July 2026 at 9%', kind: 'tax', day: '2026-07-01', source: 'derived', reference: 'RTE: 9% from 1 July 2026', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 2000 }] }, expect: { tax_minor: 165, total_minor: 2000, taxes: [{ label: 'VAT 9%', tax_minor: 165 }] } },
    { name: 'A 19.98 bill rounds to 20.00 in cash', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'Central Bank of Ireland rounding', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 1998 }], cash_step: 'pack' }, expect: { tax_minor: 165, total_minor: 1998, cash_due: 2000 } },
  ],
};
