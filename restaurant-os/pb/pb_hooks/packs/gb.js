/**
 * United Kingdom: VAT on catering (Notice 709/1), the consumer card
 * surcharge ban, the tipping law and the allergen list.
 */
module.exports = {
  code: 'gb',
  name: 'United Kingdom',
  country: 'GB',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-04-01',
  effective_to: '',
  domains: ['tax', 'fees', 'labour', 'consent', 'food', 'documents'],
  sources: [
    { title: 'GOV.UK: Catering, takeaway food and VAT (VAT Notice 709/1)', url: 'https://www.gov.uk/guidance/catering-takeaway-food-and-vat-notice-7091', retrieved: '2026-11-17' },
    { title: 'RNZ: surcharges on in-store payments to be banned, in line with the UK and EU where they are already banned', url: 'https://www.rnz.co.nz/news/business/568232/surcharges-on-in-store-payments-including-paywave-to-be-banned', retrieved: '2026-11-17' },
    { title: 'GOV.UK: Code of practice on fair and transparent distribution of tips', url: 'https://gov.uk/government/publications/distributing-tips-fairly-statutory-code-of-practice/code-of-practice-on-fair-and-transparent-distribution-of-tips-html-version', retrieved: '2026-11-17' },
    { title: 'Bird & Bird: the new statutory code on tipping', url: 'https://www.twobirds.com/en/insights/2024/uk/the-new-statutory-code-on-tipping-where-are-we-now', retrieved: '2026-11-17' },
    { title: 'GOV.UK: National Living Wage increases to 12.71 pounds per hour', url: 'https://www.gov.uk/government/news/national-living-wage-increases-to-1271-per-hour', retrieved: '2026-11-17' },
    { title: 'ICO: electronic mail marketing (PECR)', url: 'https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guide-to-pecr/electronic-and-telephone-marketing/electronic-mail-marketing/', retrieved: '2026-11-17' },
    { title: 'FSA: updated industry guidance for food allergen information in the out of home sector', url: 'https://www.food.gov.uk/news-alerts/news/updated-industry-guidance-issued-for-food-allergen-information-in-the-out-of-home-sector', retrieved: '2026-11-17' },
    { title: 'GOV.UK: calorie labelling in the out of home sector, implementation guidance', url: 'https://www.gov.uk/government/publications/calorie-labelling-in-the-out-of-home-sector/calorie-labelling-in-the-out-of-home-sector-implementation-guidance', retrieved: '2026-11-17' },
    { title: 'GOV.UK: Food Hygiene Rating Scheme guidance for businesses', url: 'https://www.gov.uk/government/publications/food-hygiene-rating-scheme-fhrs-guidance-for-businesses/food-hygiene-rating-scheme-fhrs-guidance-for-businesses', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [
        { key: 'vat', class: 'food', name: 'VAT', label: 'VAT 20%', rate_bp: 2000, mode: 'all', stack_order: 0, src: 0 },
        { key: 'vat', class: 'food_cold', class_name: 'Cold takeaway food', name: 'VAT', label: 'VAT 20%', rate_bp: 2000, mode: 'dine_in', stack_order: 0, src: 0 },
        { key: 'vat', class: 'food_cold', class_name: 'Cold takeaway food', name: 'VAT', label: 'Zero rated', rate_bp: 0, mode: 'takeaway', stack_order: 0, src: 0 },
        { key: 'vat', class: 'drink', name: 'VAT', label: 'VAT 20%', rate_bp: 2000, mode: 'all', stack_order: 0, src: 0 },
        { key: 'vat', class: 'alcohol', name: 'VAT', label: 'VAT 20%', rate_bp: 2000, mode: 'all', stack_order: 0, src: 0 },
      ],
      info: [
        { text: 'Eat-in food and hot takeaway are standard rated; cold takeaway food is zero rated unless eaten on the premises. Confectionery, crisps and sweetened baked goods stay standard rated: give the Cold takeaway food class only to items that qualify.', src: 0 },
      ],
    },
    fees: {
      forbidden: [{ option: 'card_surcharge', reason: 'United Kingdom: surcharges on consumer card payments are banned.', src: 1 }],
    },
    labour: {
      min_wage: { amount_minor: 1271, per: 'hour', currency: 'GBP', from: '2026-04-01', label: 'National Living Wage (21 and over)', src: 4 },
    },
    consent: {
      info: [{ text: 'PECR: marketing needs an opt-in, or the soft opt-in for contact details you collected from your own customers.', src: 5 }],
    },
    food: {
      allergen_list: 'eu14',
      src: 6,
      info: [
        { text: 'Keep written allergen information for the 14 allergens, backed by a conversation (FSA best practice, March 2025).', src: 6 },
        { text: 'Businesses with more than 250 employees show calories on menus in England.', src: 7 },
        { text: 'Hygiene ratings must be displayed in Wales and Northern Ireland.', src: 8 },
      ],
    },
    documents: {
      info: [{ text: 'Employers pass on all tips and keep a written tipping policy every worker can read (Employment (Allocation of Tips) Act 2023, from 1 October 2024).', src: [2, 3] }],
    },
  },
  unknowns: [],
  gaps: ['Whether a mandatory service charge is standard rated was not cited: the service class is left to you.', 'The Employment Rights Act 2025 shift notice rules start in 2027 and are not in this pack yet.'],
  notes: 'Prices include VAT.',
  vectors: [
    { name: 'A cold sandwich eaten in', kind: 'tax', day: '2026-11-19', reference: 'Notice 709/1: eat-in food is standard rated', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'food_cold', unit_minor: 450 }] }, expect: { tax_minor: 75, total_minor: 450, taxes: [{ label: 'VAT 20%', tax_minor: 75 }] } },
    { name: 'The same sandwich taken away', kind: 'tax', day: '2026-11-19', reference: 'Notice 709/1: cold takeaway food is zero rated', input: { tax_mode: 'inclusive', mode: 'takeaway', lines: [{ class: 'food_cold', unit_minor: 450 }] }, expect: { tax_minor: 0, total_minor: 450, taxes: [] } },
    { name: 'Hot takeaway is standard rated', kind: 'tax', day: '2026-11-19', reference: 'Notice 709/1: hot takeaway food is standard rated', input: { tax_mode: 'inclusive', mode: 'takeaway', lines: [{ class: 'food', unit_minor: 800 }] }, expect: { tax_minor: 133, total_minor: 800 } },
    { name: 'A takeaway bag with hot and cold food', kind: 'tax', day: '2026-11-19', reference: 'Notice 709/1', input: { tax_mode: 'inclusive', mode: 'takeaway', lines: [{ class: 'food', unit_minor: 800 }, { class: 'food_cold', unit_minor: 450 }] }, expect: { tax_minor: 133, total_minor: 1250, taxes: [{ label: 'VAT 20%', tax_minor: 133 }] } },
    { name: 'A drink eaten in', kind: 'tax', day: '2026-11-19', reference: 'Notice 709/1', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'drink', unit_minor: 300 }] }, expect: { tax_minor: 50, total_minor: 300 } },
    { name: 'No surcharge on a consumer card', kind: 'forbidden', day: '2026-11-19', reference: 'Consumer surcharge ban', input: { option: 'card_surcharge', scope: 'visa' }, expect: { forbidden: true } },
  ],
};
