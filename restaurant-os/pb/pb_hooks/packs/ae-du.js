/**
 * Dubai: the 7% municipality fee on restaurant bills, stacked after the
 * service charge and before VAT. Shipped as a DRAFT: the fee's rate is
 * cited, but no source read here says that VAT is charged on the fee, or
 * that the fee applies to the service charge. A person confirms both with a
 * source (packs.complete) before it can be activated.
 */
module.exports = {
  code: 'ae-du',
  name: 'Dubai',
  country: 'AE',
  region: '',
  level: 'city',
  parent: 'ae',
  version: '2026.1',
  status: 'draft',
  effective_from: '2026-01-01',
  effective_to: '',
  domains: ['tax'],
  sources: [
    { title: 'Gulf News: Dubai food delivery fees and extra charges explained (10% service, 7% municipality fee, 5% VAT)', url: 'https://gulfnews.com/living-in-uae/dubai-food-delivery-fees-extra-charges-explained-1.500724502', retrieved: '2026-11-17' },
    { title: 'Gulf Business: Dubai cuts municipality fees for hotels and restaurants from 10% to 7%', url: 'https://gulfbusiness.com/en/2018/hospitality/dubai-cut-municipality-fees-hotels-restaurants', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [
        { key: 'municipality_fee', class: 'food', name: 'Municipality fee', label: 'Municipality fee 7%', rate_bp: 700, mode: 'all', stack_order: 1, src: [0, 1] },
        { key: 'municipality_fee', class: 'drink', name: 'Municipality fee', label: 'Municipality fee 7%', rate_bp: 700, mode: 'all', stack_order: 1, src: [0, 1] },
        { key: 'municipality_fee', class: 'alcohol', name: 'Municipality fee', label: 'Municipality fee 7%', rate_bp: 700, mode: 'all', stack_order: 1, src: [0, 1] },
        { key: 'municipality_fee', class: 'service', name: 'Municipality fee', label: 'Municipality fee 7%', rate_bp: 700, mode: 'all', stack_order: 1, src: 0 },
        { key: 'vat', class: 'food', name: 'VAT', label: 'VAT 5%', rate_bp: 500, mode: 'all', stack_order: 2, compound: true, src: 0 },
        { key: 'vat', class: 'drink', name: 'VAT', label: 'VAT 5%', rate_bp: 500, mode: 'all', stack_order: 2, compound: true, src: 0 },
        { key: 'vat', class: 'alcohol', name: 'VAT', label: 'VAT 5%', rate_bp: 500, mode: 'all', stack_order: 2, compound: true, src: 0 },
        { key: 'vat', class: 'service', name: 'VAT', label: 'VAT 5%', rate_bp: 500, mode: 'all', stack_order: 2, compound: true, src: 0 },
      ],
      info: [{ text: 'A Dubai bill stacks the service charge, then the municipality fee, then VAT; other emirates differ.', src: [0, 1] }],
    },
  },
  unknowns: [
    { key: 'vat_on_fee', kind: 'confirm', type: 'bool', path: 'tax.rows.4.compound', label: 'VAT is charged on the municipality fee', why: 'The notes give the order (service charge, fee, then VAT) but no source read says VAT is levied on the fee itself.' },
    { key: 'fee_on_service', kind: 'confirm', type: 'int', path: 'tax.rows.3.rate_bp', label: 'The 7% municipality fee applies to the service charge too', why: 'No source read says whether the fee is charged on the service charge.' },
  ],
  gaps: ['Hotel outlets may carry other fees (Tourism Dirham): not covered.'],
  notes: 'Draft until a person confirms how the fee and VAT stack.',
  vectors: [
    { name: 'A 100.00 base: fee 7.00 and VAT 5.35 inside 112.35', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'Fee 7% then VAT 5% on the base and fee', input: { mode: 'dine_in', lines: [{ class: 'food', unit_minor: 11235 }] }, expect: { tax_included_minor: 1235, total_minor: 11235, taxes: [{ label: 'Municipality fee 7%', tax_minor: 700 }, { label: 'VAT 5%', tax_minor: 535 }] } },
    { name: 'Service, municipality fee and VAT, all inclusive', kind: 'tax', day: '2026-11-19', source: 'derived', reference: 'Service 10%, fee 7%, VAT 5% stacked', input: { mode: 'dine_in', lines: [{ class: 'food', unit_minor: 10000 }], service: { rate_bp: 1000 } }, expect: { service_minor: 1000, tax_included_minor: 1209, total_minor: 11000, taxes: [{ label: 'Municipality fee 7%', tax_minor: 685 }, { label: 'VAT 5%', tax_minor: 524 }] } },
  ],
};
