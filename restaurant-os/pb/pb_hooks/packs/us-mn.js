/**
 * Minnesota: the junk-fee law (in force 1 January 2025) bans mandatory fees
 * added at the end of a sale; a mandatory gratuity stays allowed when shown
 * clearly. Sales tax is per place, so this pack carries no rate.
 */
module.exports = {
  code: 'us-mn',
  name: 'Minnesota',
  country: 'US',
  region: 'MN',
  level: 'state',
  parent: 'us',
  version: '2026.1',
  status: 'active',
  effective_from: '2025-01-01',
  effective_to: '',
  domains: ['fees'],
  sources: [
    { title: 'CLA: new junk fees law taking effect in Minnesota on 1 January 2025', url: 'https://claconnect.com/en/resources/blogs/new-junk-fees-law-taking-effect-in-mn-effective-january-1-2025', retrieved: '2026-11-17' },
    { title: 'MPR News: Hospitality Minnesota will ask lawmakers for a restaurant exemption to the junk fee law', url: 'https://www.mprnews.org/episode/2025/01/08/hospitality-minnesota-will-ask-lawmakers-for-restaurant-exemption-to-new-junk-fee-law', retrieved: '2026-11-17' },
  ],
  data: {
    fees: {
      forbidden: [{ option: 'undisclosed_fee', from: '2025-01-01', allow_if: 'fee_disclosed', reason: 'Minnesota: service and other mandatory fees added at the end are banned; a mandatory gratuity is allowed only when shown clearly before ordering.', src: [0, 1] }],
      info: [{ text: 'There is no restaurant exemption: name a mandatory charge as a gratuity and show it clearly.', src: [0, 1] }],
    },
  },
  unknowns: [],
  gaps: ['Sales tax rates (including Minneapolis meals tax) are per place: enter your combined rate.'],
  notes: 'Fees only.',
  vectors: [
    { name: 'An undisclosed charge is refused', kind: 'forbidden', day: '2025-01-01', reference: 'Minnesota junk fee law', input: { option: 'undisclosed_fee' }, expect: { forbidden: true } },
    { name: 'A clearly shown gratuity is allowed', kind: 'forbidden', day: '2026-11-19', reference: 'Minnesota junk fee law', input: { option: 'undisclosed_fee', confirmations: { fee_disclosed: true } }, expect: { forbidden: false, allowed_by: 'fee_disclosed' } },
    { name: 'Before 2025 the law did not apply', kind: 'forbidden', day: '2024-12-31', reference: 'In force 1 January 2025', input: { option: 'undisclosed_fee' }, expect: { forbidden: false } },
  ],
};
