/**
 * Catalog: the app itself (guide, status, the shell, setup, countries, search).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});

module.exports = [
  { name: 'app.guide', method: 'GET', fn: 'lib_guide.guide', perm: 'signed', effect: 'read', desc: 'Read this first: how to call ops, the rules, the conventions, the areas and the work you are asked for. --topic takes an area (menu), an op (items.add: its params and JSON shapes), map, people_only, a job (recipe_draft) or a recipe (phone_order).', params: { topic: S('An area (e.g. menu), an op name (e.g. checks.open), map (every op group), people_only, a job (e.g. order_draft) or a recipe (phone_booking, phone_order)') } },
  { name: 'app.status', method: 'GET', fn: 'lib_shell.status', perm: 'public', effect: 'read', desc: 'Whether the app still needs its first-run setup, its version and the business name.' },
  { name: 'app.shell', method: 'GET', fn: 'lib_shell.shell', perm: 'signed', device: true, effect: 'read', desc: 'One read for every screen: who is calling, the business and its setup checklist, the outlets and the current one, the modules that are on, Inbox counts, your AI agent state, the trading day and now.', params: { outlet: S('Outlet id, name or code (default: the last one used, else the first)') } },
  { name: 'setup.status', method: 'GET', fn: 'lib_settings.setupStatus', perm: 'public', agent: 'deny', effect: 'read', desc: 'Whether the first-run setup is still needed (nobody has an account yet).' },
  { name: 'setup.countries', method: 'GET', fn: 'lib_countries.listOp', perm: 'public', agent: 'deny', effect: 'read', desc: 'The countries the app knows, by name, with currency and whether their restaurant data is verified.' },
  { name: 'setup.country', method: 'GET', fn: 'lib_countries.defaultsOp', perm: 'public', agent: 'deny', effect: 'read', desc: 'The defaults a new outlet in a country starts from: currency, time zones, locales and the restaurant block (tax, rounding, tenders, service charge, tips, allergens, receipt, fiscal).', params: { code: S('Country code, e.g. MY', { required: true }) } },
  {
    name: 'setup.complete',
    method: 'POST',
    fn: 'lib_settings.setupComplete',
    perm: 'public',
    agent: 'deny',
    effect: 'write',
    desc: 'First run: the business, its first outlet (from the country data, every value editable), the owner with password and six-digit approval PIN, and the owner staff record. Answers the session, the recovery code and the device PIN, each shown once.',
    params: {
      business_name: S('Business name', { required: true }),
      service_style: S('counter, tables or both (the first screen the owner sees)', { enum: ['counter', 'tables', 'both'] }),
      outlet: S('JSON {name, country, region, city, address, currency, timezone, locale, tax_mode, taxes, tenders, service_charge, tips, rounding} (only name and country needed; the rest comes from the country), e.g. {"name":"Bangsar","country":"MY","region":"14","city":"Kuala Lumpur"}', { required: true }),
      owner: S('JSON {name, email, password}, e.g. {"name":"Aisha Rahman","email":"aisha@example.com","password":"a long passphrase"}', { required: true, secret: true }),
      pin: S('Six-digit approval PIN', { required: true, secret: true }),
    },
  },
  { name: 'countries.list', method: 'GET', fn: 'lib_countries.listOp', perm: 'signed', effect: 'read', desc: 'Countries the app knows: code, name, currency and whether their restaurant data is verified.' },
  { name: 'countries.get', method: 'GET', fn: 'lib_countries.getOp', perm: 'signed', effect: 'read', desc: 'One country in full: currency, time zones, locales, regions, holiday years and the restaurant block (tax mode and rates, rounding, service charge, tips, tenders, allergen list, receipt, fiscal regime, channels, sources).', params: { code: S('Country code, e.g. JP', { required: true }) } },
  { name: 'search.query', method: 'GET', fn: 'lib_search.query', perm: 'signed', device: true, effect: 'read', desc: 'Search what the caller may see (staff, outlets, members, devices and what modules add): [{kind, id, label, sub, to}].', params: { q: S('At least two characters', { required: true }), limit: N('Results per kind (default 6)') } },
  { name: 'allergens.list', method: 'GET', fn: 'lib_countries.allergensOp', perm: 'signed', device: true, effect: 'read', desc: "The allergen codes menu items and tickets use: the outlet's list (EU 14, US 9, Canada, Australia and New Zealand, Japan, Korea, China), or a list by id.", params: { outlet: S('Outlet id, name or code (default the current one)'), list: S('eu14, us9, ca, au, jp, kr, cn or none') } },
  { name: 'holidays.list', method: 'GET', fn: 'lib_calendar.listOp', perm: 'signed', effect: 'read', desc: "Public holidays of an outlet's country and region between two days (default the next 90 days).", params: { outlet: S('Outlet id, name or code (default the current one)'), from: S('From day, YYYY-MM-DD'), to: S('To day, YYYY-MM-DD') } },
];
