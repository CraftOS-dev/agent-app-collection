/**
 * New York State. Publication 718 lists one combined rate per county and
 * city: the state's 4% never applies alone, so this pack adds no rate (a
 * city pack or the owner gives the combined rate).
 */
module.exports = {
  code: 'us-ny',
  name: 'New York',
  country: 'US',
  region: 'NY',
  level: 'state',
  parent: 'us',
  version: '2026.1',
  status: 'active',
  effective_from: '2025-03-01',
  effective_to: '',
  domains: ['tax'],
  sources: [{ title: 'New York State Department of Taxation and Finance: Publication 718, sales and use tax rates by jurisdiction (2/25, effective 1 March 2025)', url: 'https://www.tax.ny.gov/pdf/publications/sales/pub718.pdf', retrieved: '2026-11-19' }],
  data: {
    tax: {
      rows: [],
      info: [
        { text: 'The combined rate depends on the county or city (Publication 718): New York City 8.875%, most other counties 8% to 8.75%.', src: 0 },
        { text: 'In the Metropolitan Commuter Transportation District the rate includes 0.375% for the district.', src: 0 },
      ],
    },
  },
  unknowns: [],
  gaps: ['County rates outside New York City are not packed: enter your combined rate from Publication 718, or choose the New York City pack.'],
  notes: 'A state pack without a rate of its own, so it never undercharges a county.',
  vectors: [{ name: 'The state pack adds no rate of its own', kind: 'tax', day: '2026-11-19', reference: 'Publication 718: rates are combined per jurisdiction', input: { tax_mode: 'exclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 10000 }] }, expect: { tax_minor: 0, total_minor: 10000, taxes: [] } }],
};
