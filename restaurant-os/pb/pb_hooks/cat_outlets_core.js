/**
 * Catalog: outlets and their tax rates.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});

const OUTLET_FIELDS = {
  name: S('Outlet name, e.g. Bangsar'),
  code: S('Short code, e.g. KL1'),
  region: S('Region code (state, province), e.g. 14 or ON'),
  city: S('City'),
  address: S('Address as printed on receipts'),
  phone: S('Phone'),
  email: S('Email'),
  currency: S('Currency code (default: the country one)'),
  timezone: S('IANA time zone (default: the country one)'),
  locale: S('Language tag for numbers and dates, e.g. en-MY'),
  language: S('The language guests read (public pages, texts, receipts) and staff screens start in: en, ar or ms (default the country one)'),
  tax_mode: S('inclusive (menu prices include tax) or exclusive (tax added)', { enum: ['inclusive', 'exclusive'] }),
  tax_id_label: S('Tax id label on receipts, e.g. SST No.'),
  tax_id: S('Tax registration number'),
  service_charge: S('JSON {rate_bp, applies: never|always|party, party_min, taxable, label}, e.g. {"rate_bp":1000,"applies":"always","party_min":6,"taxable":false,"label":"Service charge"}'),
  rounding: S('JSON {cash_step_minor, mode: nearest|down|up} (cash only), e.g. {"cash_step_minor":5,"mode":"nearest"}'),
  tenders: S('JSON list [{code, name, kind: cash|card|wallet|qr|voucher|account|other|platform, active}]; platform: a delivery channel\'s own Paid by <channel> tender, made by the channel, e.g. [{"code":"cash","name":"Cash","kind":"cash","active":true},{"code":"duitnow_qr","name":"DuitNow QR","kind":"qr","active":true}]'),
  tips: S('JSON {enabled, presets_pct: [percent], basis: pre_tax|post_tax}, e.g. {"enabled":true,"presets_pct":[5,10],"basis":"pre_tax"}'),
  receipt: S('JSON {header: [lines], footer: [lines], legends: [lines], show_tax_breakdown}, e.g. {"header":["Selasih Kitchen"],"footer":["Thank you"],"show_tax_breakdown":true}'),
  kitchen: S('JSON {amber_min, red_min}: ticket age colours, e.g. {"amber_min":8,"red_min":15}'),
  trading_cutoff: S('HH:MM when the trading day turns over (default 04:00)'),
  hours: S('JSON list [{dow: 0 Sunday to 6, open: "HH:MM", close: "HH:MM"}], e.g. [{"dow":1,"open":"11:00","close":"22:00"}]'),
  public_slug: S('Short address for public pages, e.g. bangsar'),
  allergen_list: S('Allergen list: eu14, us9, ca, au, jp, kr, cn or none', { enum: ['eu14', 'us9', 'ca', 'au', 'jp', 'kr', 'cn', 'none'] }),
};

module.exports = [
  { name: 'outlets.list', method: 'GET', fn: 'lib_outlets.list', perm: 'signed', device: true, effect: 'read', desc: 'The outlets the caller works: name, code, country, city, currency, locale, time zone, tax mode.' },
  { name: 'outlets.get', method: 'GET', fn: 'lib_outlets.get', perm: 'signed', device: true, effect: 'read', desc: 'One outlet in full: address, currency, time zone, tax mode and the tax rates in force today, tenders, rounding, tips, service charge, receipt, kitchen thresholds, trading cutoff, hours, fiscal regime.', params: { outlet: S('Outlet id, name or code (default the current one)') } },
  { name: 'outlets.add', method: 'POST', fn: 'lib_outlets.add', perm: 'admin:full', agent: 'deny', effect: 'write', desc: "Add an outlet: everything starts from the country data and stays editable. Tax rows whose rate the country data leaves empty must be given in taxes.", params: Object.assign({}, OUTLET_FIELDS, { name: S('Outlet name', { required: true }), country: S('Country code, e.g. MY', { required: true }), taxes: S('JSON list of tax rows [{class, name, label, rate_bp, mode, stack_order}] (default: the country rows), e.g. [{"class":"food","name":"SST","label":"SST 6%","rate_bp":600,"mode":"all","stack_order":1}]') }) },
  { name: 'outlets.update', method: 'POST', fn: 'lib_outlets.update', perm: 'admin:full', agent: 'deny', effect: 'write', desc: 'Change an outlet (its currency is fixed once it has sales; taxes change with tax.save).', params: Object.assign({ outlet: S('Outlet id, name or code', { required: true }), active: { type: 'boolean', desc: 'Open (false closes the outlet; one stays open)' } }, OUTLET_FIELDS) },
  { name: 'tax.classes', method: 'GET', fn: 'lib_tax.classesOp', perm: 'signed', device: true, effect: 'read', desc: 'Tax classes menu items carry: food, drink, alcohol, service, exempt and the ones country data adds (e.g. food_cold, milk_drink).' },
  { name: 'tax.list', method: 'GET', fn: 'lib_tax.listOp', perm: 'signed', effect: 'read', desc: "An outlet's tax rates in force on a day (default the trading day) and the upcoming ones, each with class, rate_bp, consumption mode, stack order, compound and dates.", params: { outlet: S('Outlet id, name or code (default the current one)'), day: S('Day, YYYY-MM-DD') } },
  { name: 'tax.save', method: 'POST', fn: 'lib_tax.saveOp', perm: 'admin:full', agent: 'deny', effect: 'write', desc: "Save an outlet's tax rates from a day on, as the full list: a changed rate that was already in force ends the day before and a new row starts, so history stays.", params: { outlet: S('Outlet id, name or code', { required: true }), rates: S('JSON list [{id?, class, name, label, rate_bp, mode, stack_order, compound, inclusive, effective_from, effective_to}], e.g. [{"class":"food","name":"SST","label":"SST 6%","rate_bp":600,"mode":"all","stack_order":1,"effective_from":"2026-01-01"}]', { required: true }), from: S('From day, YYYY-MM-DD (default today)') } },
];
