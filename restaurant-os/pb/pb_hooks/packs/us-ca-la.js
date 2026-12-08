/**
 * City of Los Angeles: the combined sales tax (no city district tax of its
 * own, so the County of Los Angeles rate), with Measure ER's 0.5% from
 * 1 October 2026, and the Fair Workweek notice window.
 */
module.exports = {
  code: 'us-ca-la',
  name: 'Los Angeles (city)',
  country: 'US',
  region: 'CA',
  level: 'city',
  parent: 'us-ca',
  version: '2026.2',
  status: 'active',
  effective_from: '2026-08-01',
  effective_to: '',
  domains: ['tax', 'labour'],
  sources: [
    { title: 'CDTFA Special Notice L-1037 (August 2026): County of Los Angeles 9.750% to 10.250% from 1 October 2026', url: 'https://cdtfa.ca.gov/formspubs/L1037.pdf', retrieved: '2026-11-19' },
    { title: 'CDTFA: California city and county sales and use tax rates, Los Angeles (city) 10.250% effective 1 October 2026', url: 'https://www.cdtfa.ca.gov/taxes-and-fees/rates.aspx', retrieved: '2026-11-19' },
    { title: 'Homebase: predictive scheduling laws, 2026 guide (vendor)', url: 'https://www.joinhomebase.com/blog/predictive-scheduling-laws', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [
        { key: 'sales_tax', class: 'food', name: 'Sales tax', label: 'Sales tax 9.75%', rate_bp: 975, mode: 'all', stack_order: 0, effective_to: '2026-09-30', src: 0 },
        { key: 'sales_tax', class: 'drink', name: 'Sales tax', label: 'Sales tax 9.75%', rate_bp: 975, mode: 'all', stack_order: 0, effective_to: '2026-09-30', src: 0 },
        { key: 'sales_tax', class: 'alcohol', name: 'Sales tax', label: 'Sales tax 9.75%', rate_bp: 975, mode: 'all', stack_order: 0, effective_to: '2026-09-30', src: 0 },
        { key: 'sales_tax', class: 'food', name: 'Sales tax', label: 'Sales tax 10.25%', rate_bp: 1025, mode: 'all', stack_order: 0, effective_from: '2026-10-01', src: [0, 1] },
        { key: 'sales_tax', class: 'drink', name: 'Sales tax', label: 'Sales tax 10.25%', rate_bp: 1025, mode: 'all', stack_order: 0, effective_from: '2026-10-01', src: [0, 1] },
        { key: 'sales_tax', class: 'alcohol', name: 'Sales tax', label: 'Sales tax 10.25%', rate_bp: 1025, mode: 'all', stack_order: 0, effective_from: '2026-10-01', src: [0, 1] },
      ],
      info: [{ text: 'Measure ER (approved June 2026) adds 0.5% countywide from 1 October 2026 for five years.', src: 0 }],
    },
    labour: {
      jurisdiction: 'US-LA',
      rules: { notice_days: 14, notice_pay: true },
      src: 2,
      info: [{ text: 'Fair Workweek: schedules 14 days ahead; a change inside the window owes predictability pay. California meal breaks apply too.', src: 2 }],
    },
  },
  unknowns: [],
  gaps: ['Other cities of Los Angeles County add their own district taxes (11% and more in some): this pack is for the City of Los Angeles only.'],
  notes: 'A dated change: 9.75% to 30 September 2026, then 10.25%.',
  vectors: [
    { name: 'The last day at 9.75%', kind: 'tax', day: '2026-09-30', source: 'official', reference: 'CDTFA L-1037: current rate 9.750%', input: { tax_mode: 'exclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 10000 }] }, expect: { tax_minor: 975, total_minor: 10975, taxes: [{ label: 'Sales tax 9.75%', tax_minor: 975 }] } },
    { name: 'The first day at 10.25%', kind: 'tax', day: '2026-10-01', source: 'official', reference: 'CDTFA L-1037: new rate 10.250%', input: { tax_mode: 'exclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 10000 }] }, expect: { tax_minor: 1025, total_minor: 11025, taxes: [{ label: 'Sales tax 10.25%', tax_minor: 1025 }] } },
    { name: 'Food and a drink in November', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'CDTFA rates: Los Angeles 10.250%', input: { tax_mode: 'exclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 2350 }, { class: 'drink', unit_minor: 450 }] }, expect: { tax_minor: 287, total_minor: 3087 } },
    { name: 'The state rule on fees reaches the city', kind: 'forbidden', day: '2026-11-19', reference: 'SB 478, SB 1524', input: { option: 'undisclosed_fee' }, expect: { forbidden: true, code: 'us-ca' } },
    {
      name: 'Notice window and meal break together',
      kind: 'labour',
      day: '2026-11-20',
      reference: 'Fair Workweek and California meal periods',
      input: {
        schedule: {
          week: '2026-11-22',
          today: '2026-11-20',
          published: true,
          shifts: [{ id: 'late_change', staff: 'a', day: '2026-11-23', start: '10:00', end: '16:30', break_min: 0, status: 'published', changed_after_publish: true }],
        },
      },
      expect: { rules: { notice_days: 14 }, shifts: { late_change: ['break', 'notice'] } },
    },
  ],
};
