/**
 * Australia: GST 10% inside prices, cash rounded to 5 cents, no surcharge
 * on eftpos, Visa or Mastercard from 1 October 2026, the minimum wage from
 * 1 July 2026 and the allergen labelling rule.
 */
module.exports = {
  code: 'au',
  name: 'Australia',
  country: 'AU',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.2',
  status: 'active',
  effective_from: '2026-07-01',
  effective_to: '',
  domains: ['tax', 'fees', 'labour', 'food', 'payments'],
  sources: [
    { title: 'ATO: overview of GST (a broad-based tax of 10% on most goods and services)', url: 'https://www.ato.gov.au/about-ato/research-and-statistics/in-detail/tax-gap/a-h-tax-gaps/goods-and-services-tax-gap/overview', retrieved: '2026-11-19' },
    { title: 'ATO: goods and services tax (registered businesses include GST in their prices)', url: 'https://www.ato.gov.au/businesses-and-organisations/preparing-lodging-and-paying/business-activity-statements-bas/goods-and-services-tax-gst', retrieved: '2026-11-19' },
    { title: 'Reserve Bank of Australia media release (31 March 2026): removing surcharging on eftpos, Mastercard and Visa from 1 October 2026', url: 'https://www.rba.gov.au/media-releases/2026/mr-26-10.html', retrieved: '2026-11-19' },
    { title: 'Wikipedia: cash rounding (Australia rounds cash to 5 cents)', url: 'https://en.wikipedia.org/wiki/Cash_rounding', retrieved: '2026-11-17' },
    { title: 'Fair Work Commission: Annual Wage Review 2026 decision [2026] FWCFB 3500', url: 'https://www.fwc.gov.au/documents/decisionssigned/pdf/2026fwcfb3500.pdf', retrieved: '2026-11-17' },
    { title: 'FSANZ: Plain English Allergen Labelling', url: 'https://www.foodstandards.gov.au/peal', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      mode: { value: 'inclusive', src: 1 },
      rows: [
        { key: 'gst', class: 'food', name: 'GST', label: 'GST 10%', rate_bp: 1000, mode: 'all', stack_order: 0, src: 0 },
        { key: 'gst', class: 'drink', name: 'GST', label: 'GST 10%', rate_bp: 1000, mode: 'all', stack_order: 0, src: 0 },
        { key: 'gst', class: 'alcohol', name: 'GST', label: 'GST 10%', rate_bp: 1000, mode: 'all', stack_order: 0, src: 0 },
        { key: 'gst', class: 'service', name: 'GST', label: 'GST 10%', rate_bp: 1000, mode: 'all', stack_order: 0, src: 0 },
      ],
    },
    fees: {
      forbidden: [
        {
          option: 'card_surcharge',
          from: '2026-10-01',
          scope: ['eftpos', 'visa', 'mastercard'],
          reason: 'Australia: no surcharge on eftpos, Visa or Mastercard cards (debit, credit and prepaid) from 1 October 2026; American Express, Diners, PayPal and buy now pay later are outside the ban.',
          src: 2,
        },
      ],
    },
    labour: {
      min_wage: { amount_minor: 2644, per: 'hour', currency: 'AUD', from: '2026-07-01', label: 'National Minimum Wage (A$1,004.90 a week)', src: 4 },
      info: [{ text: 'Award minimums rose 4.75% from the first full pay period on or after 1 July 2026; penalty and overtime rates can no longer be cut.', src: 4 }],
    },
    food: {
      allergen_list: 'au',
      src: 5,
      info: [{ text: 'Plain English Allergen Labelling covers packaged food labels, not menus.', src: 5 }],
    },
    payments: {
      rounding: { cash_step_minor: 5, mode: 'nearest', src: 3 },
    },
  },
  unknowns: [],
  gaps: ['Hospitality Award penalty rates (weekends, public holidays, late nights) were not pulled: the team module does not cost them yet.', 'Sunday and public holiday surcharges were not researched.'],
  notes: 'Prices include GST; cash is rounded to 5 cents, cards never.',
  vectors: [
    { name: 'GST inside a 29.97 bill, cash rounded down to 29.95', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'GST 10% inclusive; 5 cent rounding', input: { mode: 'dine_in', lines: [{ class: 'food', unit_minor: 2347 }, { class: 'drink', unit_minor: 650 }], cash_step: 'pack' }, expect: { tax_minor: 272, total_minor: 2997, cash_due: 2995, taxes: [{ label: 'GST 10%', tax_minor: 272 }] } },
    { name: 'A 29.98 bill rounds up to 30.00 in cash', kind: 'tax', day: '2026-11-19', source: 'derived', reference: '5 cent rounding', input: { mode: 'dine_in', lines: [{ class: 'food', unit_minor: 2998 }], cash_step: 'pack' }, expect: { tax_minor: 273, total_minor: 2998, cash_due: 3000 } },
    { name: 'A Visa surcharge on 30 September 2026', kind: 'forbidden', day: '2026-09-30', reference: 'RBA: from 1 October 2026', input: { option: 'card_surcharge', scope: 'visa' }, expect: { forbidden: false } },
    { name: 'No Visa surcharge from 1 October 2026', kind: 'forbidden', day: '2026-10-01', reference: 'RBA media release 31 March 2026', input: { option: 'card_surcharge', scope: 'visa' }, expect: { forbidden: true } },
    { name: 'An eftpos surcharge is refused', kind: 'forbidden', day: '2026-11-19', reference: 'RBA media release 31 March 2026', input: { option: 'card_surcharge', scope: 'eftpos' }, expect: { forbidden: true } },
    { name: 'American Express is outside the ban', kind: 'forbidden', day: '2026-11-19', reference: 'RBA: Amex, Diners, PayPal and BNPL outside', input: { option: 'card_surcharge', scope: 'amex' }, expect: { forbidden: false } },
  ],
};
