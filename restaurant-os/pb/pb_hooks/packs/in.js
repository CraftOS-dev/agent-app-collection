/**
 * India: GST 5% without input tax credit for a restaurant outside specified
 * premises (CGST and SGST halves within the state). A restaurant in a hotel
 * with any room above 7,500 rupees a night charges 18%: not this pack.
 */
module.exports = {
  code: 'in',
  name: 'India',
  country: 'IN',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'active',
  effective_from: '2025-09-22',
  effective_to: '',
  domains: ['tax', 'consent'],
  sources: [
    { title: 'TaxGuru: GST implications for the hotel industry under GST 2.0', url: 'https://taxguru.in/goods-and-service-tax/gst-implication-hotel-industry-due-rate-rationalization-gst-2-0-regime.html', retrieved: '2026-11-17' },
    { title: 'ClearTax: impact of GST on the hospitality industry', url: 'https://cleartax.in/s/impact-of-gst-hospitality-industry', retrieved: '2026-11-17' },
    { title: 'Djubo: GST reforms 2025 for hotels and restaurants', url: 'https://www.djubo.com/blog/gst-reforms-2025-hotels-restaurants', retrieved: '2026-11-17' },
    { title: 'BDO India: Digital Personal Data Protection Rules 2025', url: 'https://www.bdo.in/en-gb/news/2025/digital-personal-data-protection-rules-2025-%E2%80%94-check-provisions,-implementation-plan,-penalties', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [
        { key: 'cgst', class: 'food', name: 'CGST', label: 'CGST 2.5%', rate_bp: 250, mode: 'all', stack_order: 1, src: [0, 1] },
        { key: 'sgst', class: 'food', name: 'SGST', label: 'SGST 2.5%', rate_bp: 250, mode: 'all', stack_order: 2, src: [0, 1] },
        { key: 'cgst', class: 'drink', name: 'CGST', label: 'CGST 2.5%', rate_bp: 250, mode: 'all', stack_order: 1, src: [0, 1] },
        { key: 'sgst', class: 'drink', name: 'SGST', label: 'SGST 2.5%', rate_bp: 250, mode: 'all', stack_order: 2, src: [0, 1] },
      ],
      info: [
        { text: 'GST 2.0 (from 22 September 2025): restaurants outside specified premises charge 5% without input tax credit.', src: [0, 1] },
        { text: 'A restaurant in a hotel with any room above 7,500 rupees a night (specified premises) charges 18% with input tax credit: this pack does not fit it.', src: [1, 2] },
      ],
    },
    consent: {
      info: [{ text: 'DPDP Rules 2025: the core duties (notice, security, breach notice) apply from about 13 May 2027.', src: 3 }],
    },
  },
  unknowns: [],
  gaps: ['Alcohol is outside GST and taxed by the state: enter your state rate.', 'Restaurants in specified premises (18%) are not covered.'],
  notes: 'GST is added to the price.',
  vectors: [
    { name: 'A 1,000 rupee meal: CGST 25 and SGST 25', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'GST 5% split in halves', input: { tax_mode: 'exclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 100000 }] }, expect: { tax_minor: 5000, total_minor: 105000, taxes: [{ label: 'CGST 2.5%', tax_minor: 2500 }, { label: 'SGST 2.5%', tax_minor: 2500 }] } },
    { name: 'Food and a soft drink', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'GST 5%', input: { tax_mode: 'exclusive', mode: 'takeaway', lines: [{ class: 'food', unit_minor: 45000 }, { class: 'drink', unit_minor: 12000 }] }, expect: { tax_minor: 2850, total_minor: 59850 } },
  ],
};
