/**
 * Massachusetts: credit card surcharges are banned (ch. 140D section 28A); cash discounts are
 * allowed. Sales tax is per place, so this pack carries no rate.
 */
module.exports = {
  code: 'us-ma',
  name: 'Massachusetts',
  country: 'US',
  region: 'MA',
  level: 'state',
  parent: 'us',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-01-01',
  effective_to: '',
  domains: ['fees'],
  sources: [{ title: 'Verifee: credit card surcharge laws by state, the 2026 compliance guide (vendor)', url: 'https://verifee.com/resources/credit-card-surcharge-laws-by-state-the-2026-compliance-guide/', retrieved: '2026-11-17' }],
  data: {
    fees: {
      forbidden: [{ option: 'card_surcharge', reason: 'Massachusetts: card surcharges are banned (ch. 140D section 28A); a cash discount is allowed.', src: 0 }],
      info: [{ text: 'A discount for paying cash is allowed.', src: 0 }],
    },
  },
  unknowns: [],
  gaps: ['Sales tax rates are per place: enter your combined rate.'],
  notes: 'Fees only.',
  vectors: [
    { name: 'No surcharge on a credit card', kind: 'forbidden', day: '2026-11-19', reference: 'Verifee 2026 guide', input: { option: 'card_surcharge', scope: 'credit' }, expect: { forbidden: true, code: 'us-ma' } },
    { name: 'No surcharge on any card', kind: 'forbidden', day: '2026-11-19', reference: 'Verifee 2026 guide', input: { option: 'card_surcharge' }, expect: { forbidden: true } },
  ],
};
