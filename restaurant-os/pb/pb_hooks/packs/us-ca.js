/**
 * California: mandatory fees only when shown on the menu, meal break
 * premiums. Sales tax is per city and county (district taxes on top of the
 * statewide 7.25%), so the rate comes from a city pack or the owner.
 */
module.exports = {
  code: 'us-ca',
  name: 'California',
  country: 'US',
  region: 'CA',
  level: 'state',
  parent: 'us',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-01-01',
  effective_to: '',
  domains: ['tax', 'fees', 'labour'],
  sources: [
    { title: 'CDTFA: sales and use tax rates (the statewide rate is 7.25%)', url: 'https://www.cdtfa.ca.gov/taxes-and-fees/sales-use-tax-rates.htm', retrieved: '2026-11-19' },
    { title: 'Greenberg Traurig: California bans hidden fees from 1 July 2024 (SB 478)', url: 'https://www.gtlaw.com/en/insights/2023/10/california-bans-hidden-fees-effective-july-1-2024', retrieved: '2026-11-17' },
    { title: 'Restaurant Dive: California passes junk fee rule exception for restaurant service charges (SB 1524)', url: 'https://www.restaurantdive.com/news/california-passes-junk-fee-rule-exception-for-restaurant-service-charges/720144/', retrieved: '2026-11-17' },
    { title: 'California Employment Law Report (Seyfarth): meal and rest breaks', url: 'https://www.californiaemploymentlawreport.com/2025/09/five-compliance-reminders-on-meal-and-rest-breaks-to-protect-against-costly-claims/', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [],
      info: [{ text: 'The statewide rate is 7.25%; most cities and counties add district taxes, so the rate comes from your city pack or the CDTFA lookup by address.', src: 0 }],
    },
    fees: {
      forbidden: [{ option: 'undisclosed_fee', from: '2024-07-01', allow_if: 'fee_disclosed', reason: 'California: a mandatory service charge or fee is allowed only when the menu shows it clearly before ordering (SB 478, SB 1524).', src: [1, 2] }],
    },
    labour: {
      jurisdiction: 'US-CA',
      rules: {
        breaks: [
          { after_min: 300, break_min: 30, paid: false, premium_hours: 1 },
          { after_min: 600, break_min: 60, paid: false, premium_hours: 1 },
        ],
      },
      src: 3,
      info: [{ text: 'A 30 minute meal period starts before the end of the 5th hour, a second before the end of the 10th; each missed one costs an hour of premium pay.', src: 3 }],
    },
  },
  unknowns: [],
  gaps: ['Cold food to go may be exempt from sales tax (the 80/80 rule): not modelled; give such items their own class.', 'Daily overtime over 8 and 12 hours comes from the team module (not cited by this pack).'],
  notes: 'Turn a mandatory service charge on only after confirming the menu shows it.',
  vectors: [
    { name: 'The state pack adds no rate of its own', kind: 'tax', day: '2026-11-19', reference: 'CDTFA: district taxes vary by place', input: { tax_mode: 'exclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 10000 }] }, expect: { tax_minor: 0, total_minor: 10000, taxes: [] } },
    { name: 'An undisclosed service charge is refused', kind: 'forbidden', day: '2026-11-19', reference: 'SB 478, SB 1524', input: { option: 'undisclosed_fee' }, expect: { forbidden: true } },
    { name: 'A service charge shown on the menu is allowed', kind: 'forbidden', day: '2026-11-19', reference: 'SB 1524', input: { option: 'undisclosed_fee', confirmations: { fee_disclosed: true } }, expect: { forbidden: false, allowed_by: 'fee_disclosed' } },
    { name: 'Before 1 July 2024 the rule did not apply', kind: 'forbidden', day: '2024-06-30', reference: 'SB 478 in force 1 July 2024', input: { option: 'undisclosed_fee' }, expect: { forbidden: false } },
    {
      name: 'A 6 hour shift without a meal break',
      kind: 'labour',
      day: '2026-11-20',
      reference: 'California meal periods',
      input: {
        schedule: {
          week: '2026-11-22',
          today: '2026-11-20',
          published: false,
          shifts: [
            { id: 'no_break', staff: 'a', day: '2026-11-23', start: '09:00', end: '15:00', break_min: 0, status: 'draft' },
            { id: 'with_break', staff: 'b', day: '2026-11-23', start: '09:00', end: '15:00', break_min: 30, status: 'draft' },
          ],
        },
      },
      expect: { shifts: { no_break: ['break'], with_break: [] } },
    },
  ],
};
