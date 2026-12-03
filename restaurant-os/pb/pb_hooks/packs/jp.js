/**
 * Japan: consumption tax 10% for dining in, the reduced 8% for food and
 * soft drinks taken away or delivered, alcohol always 10%; the reduced-rate
 * mark on receipts; the allergen list. The planned 1% food rate from April
 * 2027 is not law yet: a note, never a dated row.
 */
module.exports = {
  code: 'jp',
  name: 'Japan',
  country: 'JP',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-01-01',
  effective_to: '',
  domains: ['tax', 'food', 'documents'],
  sources: [
    { title: 'Nation Thailand (Jiji): Japan consumption tax, eat-in 10% and takeaway 8%', url: 'https://www.nationthailand.com/news/40069490', retrieved: '2026-11-17' },
    { title: 'MFAT NZ market report: Japan proposed consumption tax changes (August 2026)', url: 'https://www.mfat.govt.nz/es/trade/mfat-market-reports/japan-proposed-consumption-tax-changes', retrieved: '2026-11-17' },
    { title: 'National Tax Agency: consumption tax final return guide (food and drink other than alcohol and dining out are at the reduced 8%, the standard rate is 10%)', url: 'https://www.nta.go.jp/english/taxes/consumption_tax/pdf/2023/general_00.pdf', retrieved: '2026-11-19' },
    { title: 'Adnkronos (Jiji): Japan government approves consumption tax cut plan (5 August 2026)', url: 'https://english.adnkronos.com/2026/08/05/japan-govt-oks-consumption-tax-cut-plan-2/', retrieved: '2026-11-17' },
    { title: 'National Tax Agency: simplified qualified invoice', url: 'https://www.nta.go.jp/english/taxes/consumption_tax/pdf/2023/simplified_03.pdf', retrieved: '2026-11-17' },
    { title: 'USDA FAS: Japan mandates allergy labelling for cashew nuts', url: 'https://www.fas.usda.gov/data/japan-japan-mandate-allergy-labeling-cashew-nuts-and-recommend-allergy-labeling-pistachios', retrieved: '2026-11-17' },
    { title: 'Regask: Japan walnut allergen labelling', url: 'https://regask.com/japan-walnut-allergen-labeling/', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [
        { key: 'ct', class: 'food', name: 'Consumption tax', label: '10%', rate_bp: 1000, mode: 'dine_in', stack_order: 0, src: [0, 2] },
        { key: 'ct', class: 'food', name: 'Consumption tax', label: '8%※', rate_bp: 800, mode: 'takeaway', stack_order: 0, src: [0, 2] },
        { key: 'ct', class: 'food', name: 'Consumption tax', label: '8%※', rate_bp: 800, mode: 'delivery', stack_order: 0, src: 2 },
        { key: 'ct', class: 'drink', name: 'Consumption tax', label: '10%', rate_bp: 1000, mode: 'dine_in', stack_order: 0, src: 2 },
        { key: 'ct', class: 'drink', name: 'Consumption tax', label: '8%※', rate_bp: 800, mode: 'takeaway', stack_order: 0, src: 2 },
        { key: 'ct', class: 'drink', name: 'Consumption tax', label: '8%※', rate_bp: 800, mode: 'delivery', stack_order: 0, src: 2 },
        { key: 'ct', class: 'alcohol', name: 'Consumption tax', label: '10%', rate_bp: 1000, mode: 'all', stack_order: 0, src: 2 },
        { key: 'ct', class: 'service', name: 'Consumption tax', label: '10%', rate_bp: 1000, mode: 'all', stack_order: 0, src: 2 },
      ],
      info: [
        { text: 'The cabinet plans a 1% food rate for two years from April 2027 while dining in stays at 10%; it is not law yet, so no dated row is shipped.', src: [1, 3] },
      ],
    },
    food: {
      allergen_list: 'jp',
      src: [5, 6],
      info: [{ text: 'Walnut became mandatory in 2025 and cashew in 2026; pistachio is recommended.', src: [5, 6] }],
    },
    documents: {
      legends: [{ text: '※は軽減税率対象商品', src: 4 }],
      info: [{ text: 'Receipts are simplified qualified invoices: they mark the reduced-rate items and show the registration number.', src: 4 }],
    },
  },
  unknowns: [],
  gaps: ['Whether prices must include tax (total price display) was not cited: your outlet setting decides.'],
  notes: 'Ask where the meal is eaten: eat in 10%, takeaway 8%.',
  vectors: [
    { name: 'Ramen eaten in at 10%', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'NTA: dining out is standard rated', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 1100 }] }, expect: { tax_minor: 100, total_minor: 1100, taxes: [{ label: '10%', tax_minor: 100 }] } },
    { name: 'The same bowl taken away at 8%', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'NTA: food taken away is reduced rated', input: { tax_mode: 'inclusive', mode: 'takeaway', lines: [{ class: 'food', unit_minor: 1080 }] }, expect: { tax_minor: 80, total_minor: 1080, taxes: [{ label: '8%※', tax_minor: 80 }] } },
    { name: 'Takeaway food at 8% with a beer at 10%', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'NTA: alcohol is never reduced rated', input: { tax_mode: 'inclusive', mode: 'takeaway', lines: [{ class: 'food', unit_minor: 1080 }, { class: 'alcohol', unit_minor: 550 }] }, expect: { tax_minor: 130, total_minor: 1630, taxes: [{ label: '8%※', tax_minor: 80 }, { label: '10%', tax_minor: 50 }] } },
    { name: 'Delivered food at 8%', kind: 'tax', day: '2026-11-19', reference: 'NTA: reduced rate', input: { tax_mode: 'inclusive', mode: 'delivery', lines: [{ class: 'food', unit_minor: 1080 }] }, expect: { tax_minor: 80, total_minor: 1080 } },
    { name: 'A soft drink eaten in at 10%', kind: 'tax', day: '2026-11-19', reference: 'NTA: dining out is standard rated', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'drink', unit_minor: 330 }] }, expect: { tax_minor: 30, total_minor: 330 } },
  ],
};
