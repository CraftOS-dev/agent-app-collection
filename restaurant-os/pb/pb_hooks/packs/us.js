/**
 * United States, federal level. Sales tax is per address, so this pack
 * carries no rate: the state and city packs (or the owner) give it.
 */
module.exports = {
  code: 'us',
  name: 'United States',
  country: 'US',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-01-01',
  effective_to: '',
  domains: ['fees', 'consent', 'food', 'payments', 'documents'],
  sources: [
    { title: 'Verifee: credit card surcharge laws by state, the 2026 compliance guide (vendor)', url: 'https://verifee.com/resources/credit-card-surcharge-laws-by-state-the-2026-compliance-guide/', retrieved: '2026-11-17' },
    { title: 'FDA: FASTER Act, sesame is the ninth major food allergen', url: 'https://www.fda.gov/food/food-allergies/faster-act-sesame-ninth-major-food-allergen', retrieved: '2026-11-17' },
    { title: 'FDA: guidance on menu labelling requirements', url: 'https://www.fda.gov/food/constituent-updates/fda-finalizes-guidance-help-food-establishments-meet-menu-labeling-requirements', retrieved: '2026-11-17' },
    { title: 'IRS: One Big Beautiful Bill provisions (no tax on tips)', url: 'https://www.irs.gov/node/154881', retrieved: '2026-11-17' },
    { title: 'Patriot Software: no tax on tips, W-2 reporting', url: 'https://www.patriotsoftware.com/blog/payroll/no-tax-on-tips', retrieved: '2026-11-17' },
    { title: 'Carlton Fields: mastering the new TCPA opt-out regulations', url: 'https://www.carltonfields.com/insights/publications/2025/mastering-the-new-tcpa-opt-out-regulations', retrieved: '2026-11-17' },
    { title: 'RetailWire: state lawmakers draft rounding rules as the U.S. Mint stops penny production', url: 'https://retailwire.com/state-lawmakers-draft-rounding-rules-as-u-s-mint-stops-penny-production/', retrieved: '2026-11-17' },
  ],
  data: {
    fees: {
      forbidden: [{ option: 'card_surcharge', scope: ['debit', 'prepaid'], reason: 'United States: debit and prepaid cards may never carry a surcharge.', src: 0 }],
      info: [{ text: 'Card networks cap a credit card surcharge at 3%; some states ban or cap surcharges (see your state pack).', src: 0 }],
    },
    consent: {
      revocation_days: 10,
      opt_out_words: ['STOP', 'QUIT', 'END', 'REVOKE', 'OPT OUT', 'CANCEL', 'UNSUBSCRIBE'],
      src: 5,
      info: [{ text: 'TCPA: a guest may revoke consent by any reasonable means; honour it within 10 days.', src: 5 }],
    },
    food: {
      allergen_list: 'us9',
      src: 1,
      info: [{ text: 'Chains with 20 or more locations show calories on menus and menu boards.', src: 2 }],
    },
    payments: {
      info: [{ text: 'No federal rule rounds cash since the last penny was struck on 12 November 2025; follow your state when it sets one.', src: 6 }],
    },
    documents: {
      info: [{ text: 'From tax year 2026, employers report cash tips separately on Form W-2 (Box 12 code TP) with the Treasury Tipped Occupation Code (Box 14b).', src: [3, 4] }],
    },
  },
  unknowns: [],
  gaps: [
    'Sales tax is per address (state, county, city and district): choose your state and city pack, or enter your combined rate.',
    'Tip credit and minimum cash wage by state were not researched.',
    'The federal FLSA overtime and minor rules come from the team module, not from this pack.',
  ],
  notes: 'Federal rules only. Card surcharges on credit cards depend on the state.',
  vectors: [
    { name: 'No surcharge on a debit card', kind: 'forbidden', day: '2026-11-19', reference: 'Verifee 2026 guide', input: { option: 'card_surcharge', scope: 'debit' }, expect: { forbidden: true } },
    { name: 'A credit card surcharge is a state matter', kind: 'forbidden', day: '2026-11-19', reference: 'Verifee 2026 guide', input: { option: 'card_surcharge', scope: 'credit' }, expect: { forbidden: false } },
    { name: 'Without a card kind the ban is partial', kind: 'forbidden', day: '2026-11-19', reference: 'Verifee 2026 guide', input: { option: 'card_surcharge' }, expect: { forbidden: false, partial: true } },
    { name: 'TCPA opt-out words match the messaging rules', kind: 'data', reference: 'Carlton Fields', input: { path: 'consent.opt_out_words', data: 'messaging', data_path: 'rules.US.opt_out.words' }, expect: { equal: true } },
    { name: 'The 10 day revocation matches the messaging rules', kind: 'data', reference: 'Carlton Fields', input: { path: 'consent.revocation_days', data: 'messaging', data_path: 'rules.US.honour_days' }, expect: { equal: true } },
  ],
};
