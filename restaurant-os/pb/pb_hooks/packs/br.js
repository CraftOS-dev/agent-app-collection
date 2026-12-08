/**
 * Brazil: shipped as a DRAFT. The tax on a restaurant sale depends on the
 * tax regime (Simples Nacional or not), the state and the city, and the IBS
 * and CBS reform phases in from 2026: no single rate can be shipped. A
 * person fills the rates their accountant gives, with one check figure per
 * rate, and activates it with the PIN. Pix, the NFC-e duty and the service
 * charge rules are cited.
 */
module.exports = {
  code: 'br',
  name: 'Brazil',
  country: 'BR',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'draft',
  effective_from: '2026-01-01',
  effective_to: '',
  domains: ['tax', 'fees', 'payments', 'fiscal'],
  sources: [
    { title: 'Econet: specific regime for bars and restaurants in the tax reform (40% cut, not for alcohol)', url: 'https://blog.econeteditora.com.br/regime-especifico-bares-restaurantes-reforma-tributaria/', retrieved: '2026-11-17' },
    { title: 'LC 214/2025 (text, SEF-MG), arts. 273 to 276', url: 'https://www.fazenda.mg.gov.br/empresas/legislacao_tributaria/leis/2025/lc214_2025.pdf', retrieved: '2026-11-17' },
    { title: 'Jornal Contabil: what changes with the new tips law (Lei 13.419/2017)', url: 'https://jornalcontabil.com.br/noticia/saiba-o-que-muda-com-nova-lei-das-gorjetas/', retrieved: '2026-11-17' },
    { title: 'CNN Brasil: service charge in restaurants, up to 15% is allowed', url: 'https://www.cnnbrasil.com.br/viagemegastronomia/viagem/taxa-de-servico-nos-restaurantes-cobranca-de-ate-15-e-permitida/', retrieved: '2026-11-17' },
    { title: 'NewKerala: Pix gains ground in Brazil bars and restaurants (20.5% of payments)', url: 'https://www.newkerala.com/news/a/pix-gains-ground-brazils-bars-restaurants-accounts-205-331.htm', retrieved: '2026-11-17' },
    { title: 'fiscal-requirements: Brazil NFC-e (SINIEF Ajuste 19/2016)', url: 'https://www.fiscal-requirements.com/news/4761', retrieved: '2026-11-17' },
  ],
  data: {
    tax: {
      rows: [
        { key: 'tributos', class: 'food', name: 'Tributos', label: 'Tributos', rate_bp: null, mode: 'all', stack_order: 0, src: 0 },
        { key: 'tributos', class: 'drink', name: 'Tributos', label: 'Tributos', rate_bp: null, mode: 'all', stack_order: 0, src: 0 },
        { key: 'tributos', class: 'alcohol', name: 'Tributos', label: 'Tributos', rate_bp: null, mode: 'all', stack_order: 0, src: 0 },
      ],
      info: [{ text: 'IBS and CBS phase in from 2026 with a 40% cut for food and soft drinks prepared on site; alcohol gets no cut, and the buyer takes no credit.', src: [0, 1] }],
    },
    fees: {
      info: [
        { text: 'The 10% service charge is optional for the guest and belongs to the staff (Lei 13.419/2017); some venues charge 12% to 15%.', src: [2, 3] },
        { text: 'For payroll charges the employer may keep up to 20% of tips under Simples Nacional, or 33% under Lucro Presumido or Real.', src: 2 },
      ],
    },
    payments: {
      tenders: [{ code: 'pix', name: 'Pix', kind: 'qr', src: 4 }],
    },
    fiscal: {
      required: true,
      kind: 'nfce',
      src: 5,
      info: [{ text: 'Consumer sales need an NFC-e (electronic consumer invoice).', src: 5 }],
    },
  },
  unknowns: [
    { key: 'food_rate', kind: 'value', type: 'rate_bp', path: 'tax.rows.0.rate_bp', label: 'Tax rate on food for your regime, state and city', why: 'It depends on the tax regime, the state and the city.' },
    { key: 'drink_rate', kind: 'value', type: 'rate_bp', path: 'tax.rows.1.rate_bp', label: 'Tax rate on soft drinks', why: 'It depends on the tax regime, the state and the city.' },
    { key: 'alcohol_rate', kind: 'value', type: 'rate_bp', path: 'tax.rows.2.rate_bp', label: 'Tax rate on alcohol', why: 'Alcohol gets no reform cut; its rate depends on the regime and the state.' },
    { key: 'food_check', kind: 'figure', type: 'minor', vector: 'Tax inside a 100.00 food check', field: 'tax_included_minor', label: 'Tax inside a 100.00 food check, as your accountant works it out', why: 'A check figure from your own source proves the rate is applied the way it should be.' },
    { key: 'drink_check', kind: 'figure', type: 'minor', vector: 'Tax inside a 100.00 drink check', field: 'tax_included_minor', label: 'Tax inside a 100.00 soft drink check', why: 'A check figure from your own source.' },
    { key: 'alcohol_check', kind: 'figure', type: 'minor', vector: 'Tax inside a 100.00 alcohol check', field: 'tax_included_minor', label: 'Tax inside a 100.00 alcohol check', why: 'A check figure from your own source.' },
  ],
  gaps: ['Tax rates per regime, state and city are left to the owner (the unknowns above).', 'SAT-CF-e in Sao Paulo was not checked.'],
  notes: 'Draft: fill the rates and their check figures, then activate with your PIN.',
  vectors: [
    { name: 'Tax inside a 100.00 food check', kind: 'tax', day: '2026-11-19', source: 'person', reference: 'Your accountant', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'food', unit_minor: 10000 }] }, expect: { total_minor: 10000, tax_included_minor: null } },
    { name: 'Tax inside a 100.00 drink check', kind: 'tax', day: '2026-11-19', source: 'person', reference: 'Your accountant', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'drink', unit_minor: 10000 }] }, expect: { total_minor: 10000, tax_included_minor: null } },
    { name: 'Tax inside a 100.00 alcohol check', kind: 'tax', day: '2026-11-19', source: 'person', reference: 'Your accountant', input: { tax_mode: 'inclusive', mode: 'dine_in', lines: [{ class: 'alcohol', unit_minor: 10000 }] }, expect: { total_minor: 10000, tax_included_minor: null } },
  ],
};
