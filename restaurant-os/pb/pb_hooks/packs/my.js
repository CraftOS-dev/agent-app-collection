/**
 * Malaysia: F&B service tax 6% (once taxable turnover passes RM1.5 million
 * in 12 months), a service charge outside the service tax, charges shown
 * before ordering, DuitNow QR, MyInvois, the Employment Act hours and
 * overtime, and the promotional SMS rules.
 */
module.exports = {
  code: 'my',
  name: 'Malaysia',
  country: 'MY',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-09-01',
  effective_to: '',
  domains: ['tax', 'fees', 'labour', 'consent', 'payments', 'documents', 'fiscal'],
  sources: [
    { title: 'Royal Malaysian Customs Department: Guide on Food & Beverage V5 (as at 26 June 2023), para 12 to 14, Example 5, FAQ 8 and 9', url: 'https://ccs-co.com/wp-content/uploads/232.1-Guide-on-Food-Beverages.pdf', retrieved: '2026-11-19', note: 'Copy of the Customs guide hosted by CCS & Co.' },
    { title: 'iCHEF: SST in Malaysia for F&B (F&B stays at 6% after the 8% general rate)', url: 'https://ichefpos.com/en-sg/blog/sst-malaysia-fb', retrieved: '2026-11-17' },
    { title: 'CCS & Co: updated food and beverage guidelines (16 April 2024), threshold RM1.5 million in 12 months', url: 'https://ccs-co.com/post/updated-food-and-beverage-guidelines-16-april-2024/', retrieved: '2026-11-17' },
    { title: 'The Star (16 August 2026): stay alert to hidden charges, consumers warned', url: 'https://www.thestar.com.my/news/nation/2026/08/16/stay-alert-to-hidden-charges-consumers-warned', retrieved: '2026-11-17' },
    { title: 'The Star (16 August 2026): missing receipts and complaints key to QR charge probes', url: 'https://www.thestar.com.my/news/nation/2026/08/16/ministry-missing-receipts-complaints-key-to-qr-charge-probes', retrieved: '2026-11-17' },
    { title: 'The Star (30 August 2026): over 1.1 million businesses to benefit from higher e-invoicing threshold', url: 'https://thestar.com.my/news/nation/2026/08/30/over-11-million-businesses-to-benefit-from-higher-e-invoicing-threshold-says-lhdn', retrieved: '2026-11-17' },
    { title: 'Grant Thornton Malaysia: updated e-invoice specific guideline and general FAQs (5 January 2026)', url: 'https://www.grantthornton.com.my/globalassets/1.-member-firms/malaysia/publications/tax-2026/tax-alert---updated-e-invoice-specific-guideline-and-general-faqs---5-january-2026.pdf', retrieved: '2026-11-17' },
    { title: 'RinggitPlus: your pay, leave and overtime rights in 2026', url: 'https://ringgitplus.com/en/blog/the-experts-corner/your-pay-leave-and-overtime-rights-in-2026.html', retrieved: '2026-11-17' },
    { title: 'Twilio: Malaysia SMS guidelines', url: 'https://www.twilio.com/en-us/guidelines/my/sms', retrieved: '2026-11-17' },
    { title: 'Eats365: top restaurant POS in Malaysia, DuitNow QR (vendor)', url: 'https://www.eats365pos.com/my/blog/post/top-restaurat-pos-in-malaysia', retrieved: '2026-11-17' },
    { title: 'Malay Mail (9 October 2026): Budget 2027, minimum wage raised to RM2,000 from June 2027', url: 'https://www.malaymail.com/news/malaysia/2026/10/09/budget-2027-minimum-wage-raised-to-rm2000-effective-june-2027/238424', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      service_taxable: { value: false, src: 0 },
      rows: [
        { key: 'sst', class: 'food', name: 'Service tax', label: 'SST 6%', rate_bp: 600, mode: 'all', stack_order: 0, src: [0, 1] },
        { key: 'sst', class: 'drink', name: 'Service tax', label: 'SST 6%', rate_bp: 600, mode: 'all', stack_order: 0, src: [0, 1] },
        { key: 'sst', class: 'alcohol', name: 'Service tax', label: 'SST 6%', rate_bp: 600, mode: 'all', stack_order: 0, src: 0 },
      ],
      info: [
        { text: 'Service tax applies once taxable turnover passes RM1.5 million in 12 months; an outlet that is not registered takes the rows off.', src: [0, 2] },
        { text: 'The service charge is not subject to service tax, and neither are tips given freely.', src: 0 },
      ],
    },
    fees: {
      info: [
        { text: 'The 10% service charge is the business\'s choice; show it and every other charge before the guest orders, and list subtotal, service charge, service tax and any surcharge apart on the receipt.', src: [3, 4] },
        { text: 'A surcharge for paying by QR has drawn compounds.', src: 4 },
      ],
    },
    labour: {
      jurisdiction: '',
      rules: {
        normal_day_min: 480,
        max_span_min: 720,
        max_week_min: 2700,
        ot: [
          { when: 'daily_over', threshold_min: 480, multiplier: 1.5 },
          { when: 'weekly_over', threshold_min: 2700, multiplier: 1.5 },
        ],
        holiday: { multiplier: 2, ot_multiplier: 3 },
      },
      src: 7,
      min_wage: { amount_minor: 170000, per: 'month', currency: 'MYR', from: '2025-08-01', label: 'Minimum wage (RM8.72 an hour)', src: 7 },
      info: [{ text: 'Budget 2027 proposes RM2,000 a month from June 2027, with businesses under RM50 million revenue exempt; it is not law yet.', src: 10 }],
    },
    consent: {
      sms_prefix: 'RM0.00',
      src: 8,
      info: [{ text: 'Promotional SMS start with RM0.00 and carry no links or phone numbers.', src: 8 }],
    },
    payments: {
      tenders: [{ code: 'duitnow_qr', name: 'DuitNow QR', kind: 'qr', src: 9 }],
    },
    documents: {
      info: [
        { text: 'MyInvois e-invoicing is required above RM3 million annual turnover from 1 September 2026; below it is voluntary.', src: 5 },
        { text: 'Any single sale above RM10,000 needs its own e-invoice (from 1 January 2026).', src: 6 },
      ],
    },
    fiscal: {
      required: false,
      kind: 'myinvois',
      src: 5,
    },
  },
  unknowns: [],
  gaps: ['Cash rounding to 5 sen is set by the outlet (not cited here).', 'Rest-day pay and the 30 minute break are not in this pack.'],
  notes: 'Prices exclude service tax; the service charge is outside it.',
  vectors: [
    { name: 'Customs Example 5: spaghetti, orange juice, service charge', kind: 'tax', day: '2026-11-19', source: 'official', reference: 'Guide on Food & Beverage V5, Example 5: service tax RM1.30, total RM25.05 (the guide rounds to 5 sen)', input: { tax_mode: 'exclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 1560 }, { class: 'drink', unit_minor: 600 }], service: { rate_bp: 1000 }, cash_step: 5 }, expect: { tax_minor: 130, service_minor: 216, service_tax_minor: 0, total_minor: 2506, cash_due: 2505 } },
    { name: '6% SST plus a 10% service charge', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'Customs: service tax on the price, not on the service charge', input: { tax_mode: 'exclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 10000 }], service: { rate_bp: 1000 } }, expect: { tax_minor: 600, service_minor: 1000, total_minor: 11600, taxes: [{ label: 'SST 6%', tax_minor: 600 }] } },
    { name: 'Takeaway without a service charge', kind: 'tax', day: '2026-11-19', reference: 'Customs: 6%', input: { tax_mode: 'exclusive', mode: 'takeaway', lines: [{ class: 'food', unit_minor: 2000 }] }, expect: { tax_minor: 120, total_minor: 2120 } },
    { name: 'Nine hours a day for five days', kind: 'labour', day: '2026-11-23', reference: 'Employment Act: 8 hours a day, 1.5 times overtime', input: { overtime: { days: [{ day: '2026-11-23', paid_min: 540 }, { day: '2026-11-24', paid_min: 540 }, { day: '2026-11-25', paid_min: 540 }, { day: '2026-11-26', paid_min: 540 }, { day: '2026-11-27', paid_min: 540 }], opts: { week_start: 1 } } }, expect: { totals: { regular: 2400, ot: { 1.5: 300 } } } },
    { name: 'Ten hours on a public holiday', kind: 'labour', day: '2026-12-25', reference: 'Employment Act: holiday 2 times, overtime 3 times', input: { overtime: { days: [{ day: '2026-12-25', paid_min: 600 }], opts: { week_start: 1, holidays: { '2026-12-25': true } } } }, expect: { totals: { holiday: 480, holiday_ot: 120 } } },
    { name: 'The 45 hour week and the 12 hour spread', kind: 'labour', day: '2026-11-23', reference: 'Employment Act', input: {}, expect: { rules: { max_week_min: 2700, max_span_min: 720, normal_day_min: 480 } } },
    { name: 'The SMS prefix matches the messaging rules', kind: 'data', reference: 'Twilio Malaysia SMS guidelines', input: { path: 'consent.sms_prefix', data: 'messaging', data_path: 'rules.MY.sms.prefix' }, expect: { equal: true } },
  ],
};
