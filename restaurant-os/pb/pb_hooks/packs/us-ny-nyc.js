/**
 * New York City (the five boroughs): the combined sales tax of Publication
 * 718 and the Fair Workweek notice window.
 */
module.exports = {
  code: 'us-ny-nyc',
  name: 'New York City',
  country: 'US',
  region: 'NY',
  level: 'city',
  parent: 'us-ny',
  version: '2026.1',
  status: 'active',
  effective_from: '2025-03-01',
  effective_to: '',
  domains: ['tax', 'labour'],
  sources: [
    { title: 'New York State Department of Taxation and Finance: Publication 718 (2/25, effective 1 March 2025), New York City 8 7/8%', url: 'https://www.tax.ny.gov/pdf/publications/sales/pub718.pdf', retrieved: '2026-11-19' },
    { title: 'Homebase: predictive scheduling laws, 2026 guide (vendor)', url: 'https://www.joinhomebase.com/blog/predictive-scheduling-laws', retrieved: '2026-11-17' },
    { title: 'Rippling: predictive scheduling laws', url: 'https://www.rippling.com/blog/predictive-scheduling-laws', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [
        { key: 'sales_tax', class: 'food', name: 'Sales tax', label: 'Sales tax 8.875%', rate_bp: 887.5, mode: 'all', stack_order: 0, src: 0 },
        { key: 'sales_tax', class: 'drink', name: 'Sales tax', label: 'Sales tax 8.875%', rate_bp: 887.5, mode: 'all', stack_order: 0, src: 0 },
        { key: 'sales_tax', class: 'alcohol', name: 'Sales tax', label: 'Sales tax 8.875%', rate_bp: 887.5, mode: 'all', stack_order: 0, src: 0 },
      ],
      info: [{ text: 'The combined 8.875% is the state 4%, the city 4.5% and 0.375% for the Metropolitan Commuter Transportation District, charged as one rate.', src: 0 }],
    },
    labour: {
      jurisdiction: 'US-NYC',
      rules: { notice_days: 14, notice_pay: true },
      src: [1, 2],
      info: [{ text: 'Fair Workweek: schedules 14 days ahead; a change inside the window owes predictability pay.', src: [1, 2] }],
    },
  },
  unknowns: [],
  gaps: ['Whether a mandatory service charge is taxed in New York was not researched: the service class is left to you.'],
  notes: 'One combined rate on every food and drink line, added on top of the price.',
  vectors: [
    { name: 'A 100.00 dinner in Manhattan', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'Publication 718: New York City 8 7/8%', input: { tax_mode: 'exclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 10000 }] }, expect: { tax_minor: 888, total_minor: 10888, taxes: [{ label: 'Sales tax 8.875%', tax_minor: 888 }] } },
    { name: 'Food and a soft drink share one rate', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'Publication 718', input: { tax_mode: 'exclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 1299 }, { class: 'drink', unit_minor: 350 }] }, expect: { tax_minor: 146, total_minor: 1795, taxes: [{ label: 'Sales tax 8.875%', tax_minor: 146 }] } },
    { name: 'Takeaway pays the same rate', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'Publication 718', input: { tax_mode: 'exclusive', mode: 'takeaway', lines: [{ class: 'food', unit_minor: 2000 }] }, expect: { tax_minor: 178, total_minor: 2178 } },
    {
      name: 'A published shift changed 4 days ahead owes predictability pay',
      kind: 'labour',
      day: '2026-11-20',
      reference: 'Fair Workweek 14 day notice',
      input: {
        schedule: {
          week: '2026-11-22',
          today: '2026-11-20',
          published: true,
          shifts: [
            { id: 'changed', staff: 'a', day: '2026-11-24', start: '09:00', end: '17:00', break_min: 30, status: 'published', changed_after_publish: true },
            { id: 'kept', staff: 'b', day: '2026-11-25', start: '09:00', end: '17:00', break_min: 30, status: 'published', changed_after_publish: false },
          ],
        },
      },
      expect: { rules: { notice_days: 14, notice_pay: true }, shifts: { changed: ['notice'], kept: [] } },
    },
  ],
};
