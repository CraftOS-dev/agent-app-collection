/**
 * Mexico: tips are voluntary (no automatic tip), and the working week steps
 * down from 48 hours (2026) to 40 (2030). IVA was not verified, so this pack
 * carries no rate.
 */
module.exports = {
  code: 'mx',
  name: 'Mexico',
  country: 'MX',
  region: '',
  level: 'country',
  parent: '',
  version: '2026.1',
  status: 'active',
  effective_from: '2026-03-03',
  effective_to: '',
  domains: ['fees', 'labour'],
  sources: [
    { title: 'El Imparcial (26 December 2025): PROFECO recalls that tips in restaurants, bars and cafes are voluntary', url: 'https://www.elimparcial.com/mexico/2025/12/26/profeco-recuerda-que-la-propina-en-restaurantes-bares-y-cafes-es-voluntaria-y-no-puede-cobrarse-sin-consentimiento-del-cliente-advierte-sobre-practicas-abusivas-y-como-denunciar/', retrieved: '2026-11-17' },
    { title: 'El Cronista: restaurants may not charge the tip this way, fines of up to 3 million pesos', url: 'https://www.cronista.com/mexico/actualidad-mx/ni-obligatoria-ni-automatica-los-restaurantes-no-podran-cobrar-la-propina-de-esta-manera-y-se-multara-con-hasta-3-millones-de-pesos-a-estos-comercios/', retrieved: '2026-11-17' },
    { title: 'Vega Guerrero: reduction of working hours in Mexico, the reform that activates the transition to a 40 hour week', url: 'https://vegaguerrero.com/labor-law/reduction-of-working-hours-in-mexico-reform-that-activates-the-transition-to-a-40-hour-workweek-published/?lang=en', retrieved: '2026-11-17' },
  ],
  data: {
    fees: {
      forbidden: [{ option: 'auto_tip', reason: 'Mexico: tips are voluntary; a restaurant may not add a tip or service charge automatically or set a fixed percentage without the guest\'s consent (PROFECO, fines up to MXN 3 million).', src: [0, 1] }],
    },
    labour: {
      jurisdiction: '',
      src: 2,
      info: [{ text: 'The working week falls without a pay cut: 48 hours in 2026, 46 in 2027, 44 in 2028, 42 in 2029 and 40 in 2030 (Art. 123 reform, 3 March 2026).', src: 2 }],
    },
  },
  unknowns: [],
  gaps: ['IVA and IEPS rates were not verified: enter your rates.', 'CFDI e-invoicing through a PAC was not researched.'],
  notes: 'A suggested tip on the payment screen is fine; adding it to the bill is not.',
  vectors: [
    { name: 'An automatic tip is refused', kind: 'forbidden', day: '2026-11-19', reference: 'PROFECO', input: { option: 'auto_tip' }, expect: { forbidden: true, code: 'mx' } },
    { name: 'A 48 hour week in 2026', kind: 'labour', day: '2026-11-19', reference: 'Art. 123 reform: 48 hours in 2026', input: {}, expect: { rules: { max_week_min: 2880 } } },
    { name: 'A 46 hour week from 2027', kind: 'labour', day: '2027-01-01', reference: 'Art. 123 reform: 46 hours in 2027', input: {}, expect: { rules: { max_week_min: 2760 } } },
    {
      name: 'Six 8 hour shifts pass the 2027 cap',
      kind: 'labour',
      day: '2027-01-04',
      reference: 'Art. 123 reform: 46 hours in 2027',
      input: {
        schedule: {
          week: '2027-01-04',
          today: '2026-12-20',
          published: false,
          shifts: [
            { id: 'd1', staff: 'a', day: '2027-01-04', start: '09:00', end: '17:00', break_min: 0, status: 'draft' },
            { id: 'd2', staff: 'a', day: '2027-01-05', start: '09:00', end: '17:00', break_min: 0, status: 'draft' },
            { id: 'd3', staff: 'a', day: '2027-01-06', start: '09:00', end: '17:00', break_min: 0, status: 'draft' },
            { id: 'd4', staff: 'a', day: '2027-01-07', start: '09:00', end: '17:00', break_min: 0, status: 'draft' },
            { id: 'd5', staff: 'a', day: '2027-01-08', start: '09:00', end: '17:00', break_min: 0, status: 'draft' },
            { id: 'd6', staff: 'a', day: '2027-01-09', start: '09:00', end: '17:00', break_min: 0, status: 'draft' },
          ],
        },
      },
      expect: { shifts: { d1: [], d5: [], d6: ['max_week', 'overtime'] } },
    },
  ],
};
