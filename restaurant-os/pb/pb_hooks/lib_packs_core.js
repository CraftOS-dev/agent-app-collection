/**
 * Rule packs, the pure part (no PocketBase globals: tools/packs/test.mjs
 * loads it in Node, lib_packs.js in the app). A pack is plain data:
 *
 *   { code, name, country, region, level: 'country'|'state'|'city', parent, version,
 *     status: 'active'|'draft', effective_from, effective_to, domains: [..],
 *     data: { tax, fees, labour, consent, food, payments, documents, fiscal },
 *     sources: [{ title, url, retrieved, note }], unknowns: [..], gaps: [text], notes,
 *     vectors: [{ name, kind: 'tax'|'labour'|'forbidden'|'data', day, reference, input, expect }] }
 *
 * Every statement in `data` carries `src` (an index, or a list of indexes,
 * into `sources`). A value nobody verified is null and listed in `unknowns`
 * ({ key, label, kind: 'value', type, path }); a value whose reading is not
 * confirmed by a source is listed as { kind: 'confirm', path }; a check
 * figure a person must give from their own source is { kind: 'figure',
 * vector, field } (the vector's expect field is null until then). A pack is
 * active only when it validates, nothing is unknown and every vector runs and
 * passes ("never ship a guessed number as active").
 *
 * Stacks: an outlet's packs in order country, state, city (lib_packs.stack).
 * Tax rows merge by (key, class, mode): the deepest level that defines a group
 * supplies all its rows (a city's combined rate replaces the state's). Fees'
 * forbidden options add up across levels. Labour takes the deepest
 * jurisdiction and merges rule values. Payments, food and fiscal take the
 * deepest value; tenders and legends add up.
 *
 * Vectors run the real engines: tax through lib_calc.compute (the register's
 * engine), labour through lib_team_rules (the team's rule checker), forbidden
 * options through forbiddenIn below, data vectors against the modules' data
 * files (messaging rules, allergen lists).
 */

const DOMAINS = ['tax', 'fees', 'labour', 'consent', 'food', 'payments', 'documents', 'fiscal'];
const LEVELS = ['country', 'state', 'city'];
const MODES = ['all', 'dine_in', 'takeaway', 'delivery'];
const OPTIONS = ['card_surcharge', 'auto_tip', 'undisclosed_fee', 'service_charge', 'service_charge_on_takeaway'];
const CONFIRMATIONS = ['fee_disclosed'];
const UNKNOWN_KINDS = ['value', 'confirm', 'figure'];
const UNKNOWN_TYPES = ['rate_bp', 'minor', 'bool', 'day', 'text', 'int'];
const VECTOR_KINDS = ['tax', 'labour', 'forbidden', 'data'];
const TAX_FIELDS = ['total_minor', 'tax_minor', 'tax_included_minor', 'tax_added_minor', 'service_minor', 'service_tax_minor', 'net_minor', 'items_minor', 'cash_due'];
const TENDER_KINDS = ['cash', 'card', 'wallet', 'qr', 'voucher', 'account', 'other'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function isDay(v) {
  return typeof v === 'string' && DAY_RE.test(v);
}

function inForce(item, day) {
  const from = item.effective_from || item.from || '';
  const to = item.effective_to || item.to || '';
  return (from === '' || from <= day) && (to === '' || to >= day);
}

function srcList(src) {
  if (src === undefined || src === null) return [];
  return Array.isArray(src) ? src : [src];
}

/** The value at a dotted path ('tax.rows.0.rate_bp') of an object, or undefined. */
function getPath(obj, path) {
  let cur = obj;
  for (const k of String(path).split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[/^\d+$/.test(k) && Array.isArray(cur) ? Number(k) : k];
  }
  return cur;
}

function setPath(obj, path, value) {
  const keys = String(path).split('.');
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = /^\d+$/.test(keys[i]) && Array.isArray(cur) ? Number(keys[i]) : keys[i];
    if (cur[k] === null || cur[k] === undefined || typeof cur[k] !== 'object') return false;
    cur = cur[k];
  }
  const last = keys[keys.length - 1];
  cur[/^\d+$/.test(last) && Array.isArray(cur) ? Number(last) : last] = value;
  return true;
}

/* ------------------------------------------------------------- validate */

/**
 * Problems of one pack: [{ level: 'error'|'warning', path, message }].
 * Errors keep a pack from being active (and fail the vector runner).
 */
function validate(p) {
  const out = [];
  const err = (path, message) => out.push({ level: 'error', path: path, message: message });
  const warn = (path, message) => out.push({ level: 'warning', path: path, message: message });
  if (!p || typeof p !== 'object') return [{ level: 'error', path: '', message: 'a pack is an object' }];
  if (typeof p.code !== 'string' || !/^[a-z]{2}(-[a-z0-9]{2,8}){0,2}$/.test(p.code)) err('code', 'code is the country code, then the state and city parts (us-ny-nyc)');
  if (typeof p.version !== 'string' || p.version === '' || p.version.length > 40) err('version', 'version is required (2026.1)');
  if (typeof p.name !== 'string' || p.name.trim() === '') err('name', 'name is required');
  if (LEVELS.indexOf(p.level) < 0) err('level', 'level is country, state or city');
  if (typeof p.country !== 'string' || !/^[A-Z]{2}$/.test(p.country)) err('country', 'country is the two-letter code in capitals');
  else if (typeof p.code === 'string' && p.code.slice(0, 2) !== p.country.toLowerCase()) err('code', 'code starts with the country code');
  if (p.level === 'country' && (p.parent || '') !== '') err('parent', 'a country pack has no parent');
  if (p.level !== 'country' && (typeof p.parent !== 'string' || p.parent === '')) err('parent', 'a state or city pack names its parent pack');
  if (p.level === 'state' && (typeof p.region !== 'string' || p.region === '')) err('region', 'a state pack names its region code (the outlet region, as NY)');
  if (['active', 'draft'].indexOf(p.status) < 0) err('status', 'status is active or draft');
  for (const f of ['effective_from', 'effective_to']) if ((p[f] || '') !== '' && !isDay(p[f])) err(f, f + ' is YYYY-MM-DD or empty');
  if (isDay(p.effective_from) && isDay(p.effective_to) && p.effective_to < p.effective_from) err('effective_to', 'ends before it starts');
  const domains = Array.isArray(p.domains) ? p.domains : [];
  if (!Array.isArray(p.domains) || domains.length === 0) err('domains', 'domains lists what the pack covers');
  for (const d of domains) if (DOMAINS.indexOf(d) < 0) err('domains', 'unknown domain ' + d);
  const data = p.data && typeof p.data === 'object' ? p.data : {};
  for (const k of Object.keys(data)) if (domains.indexOf(k) < 0) err('data.' + k, k + ' has data but is not in domains');
  for (const d of domains) if (data[d] === undefined) err('data.' + d, d + ' is in domains but has no data');

  // Sources.
  const sources = Array.isArray(p.sources) ? p.sources : [];
  if (!Array.isArray(p.sources)) err('sources', 'sources is a list');
  sources.forEach((s, i) => {
    if (!s || typeof s.title !== 'string' || s.title.trim() === '') err('sources.' + i, 'a source has a title');
    if (!s || typeof s.retrieved !== 'string' || !/^\d{4}-\d{2}(-\d{2})?$/.test(s.retrieved)) err('sources.' + i, 'a source has its retrieval date (YYYY-MM-DD)');
    if (s && s.url !== undefined && s.url !== '' && !/^https:\/\//.test(String(s.url))) err('sources.' + i, 'a source url starts with https://');
  });
  const needSrc = (obj, path) => {
    const list = srcList(obj && obj.src);
    if (list.length === 0) err(path, 'no source');
    for (const i of list) if (!Number.isInteger(i) || i < 0 || i >= sources.length) err(path, 'src ' + i + ' is not a source of this pack');
  };
  const infoOf = (block, path) => (Array.isArray(block.info) ? block.info : []).forEach((x, i) => needSrc(x, path + '.info.' + i));

  // Unknowns: where they point.
  const unknowns = Array.isArray(p.unknowns) ? p.unknowns : [];
  const unknownPaths = {};
  const keys = {};
  unknowns.forEach((u, i) => {
    const at = 'unknowns.' + i;
    if (!u || typeof u.key !== 'string' || !/^[a-z][a-z0-9_]{0,39}$/.test(u.key)) err(at, 'an unknown has a key (lower case, digits, _)');
    else if (keys[u.key]) err(at, 'two unknowns share the key ' + u.key);
    else keys[u.key] = true;
    if (!u || typeof u.label !== 'string' || u.label.trim() === '') err(at, 'an unknown has a label');
    if (!u || UNKNOWN_KINDS.indexOf(u.kind) < 0) err(at, 'kind is value, confirm or figure');
    if (!u || UNKNOWN_TYPES.indexOf(u.type) < 0) err(at, 'type is one of ' + UNKNOWN_TYPES.join(', '));
    if (u && (u.kind === 'value' || u.kind === 'confirm')) {
      const v = getPath(data, u.path);
      if (u.kind === 'value' && v !== null) err(at, 'a value unknown points at a null value (' + u.path + ')');
      if (u.kind === 'confirm' && (v === null || v === undefined)) err(at, 'a confirm unknown points at a value (' + u.path + ')');
      unknownPaths[u.path] = true;
    }
    if (u && u.kind === 'figure') {
      const vec = (p.vectors || []).filter((v) => v && v.name === u.vector)[0];
      if (vec === undefined) err(at, 'a figure names one of the vectors');
      else if (!vec.expect || vec.expect[u.field] !== null) err(at, 'a figure points at a null expected field (' + u.vector + ' ' + u.field + ')');
    }
  });

  // Tax.
  const tax = data.tax;
  if (tax !== undefined) {
    if (tax.mode !== undefined) {
      if (['inclusive', 'exclusive'].indexOf(tax.mode && tax.mode.value) < 0) err('data.tax.mode', 'mode.value is inclusive or exclusive');
      needSrc(tax.mode, 'data.tax.mode');
    }
    if (tax.service_taxable !== undefined) {
      if (typeof (tax.service_taxable && tax.service_taxable.value) !== 'boolean') err('data.tax.service_taxable', 'service_taxable.value is true or false');
      needSrc(tax.service_taxable, 'data.tax.service_taxable');
    }
    const rows = Array.isArray(tax.rows) ? tax.rows : [];
    if (!Array.isArray(tax.rows)) err('data.tax.rows', 'rows is a list');
    rows.forEach((r, i) => {
      const at = 'data.tax.rows.' + i;
      if (!r || typeof r.key !== 'string' || !/^[a-z][a-z0-9_]{0,39}$/.test(r.key)) err(at, 'a row has a key (sales_tax, vat): rows of a deeper level replace the rows with the same key, class and mode');
      if (!r || typeof r.class !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(r.class)) err(at, 'class is a tax class code');
      if (!r || typeof r.name !== 'string' || r.name.trim() === '' || r.name.length > 80) err(at, 'name is the tax name');
      if (r && typeof r.label === 'string' && r.label.length > 40) err(at, 'label is at most 40 characters');
      if (r && r.rate_bp === null) {
        if (!unknownPaths['tax.rows.' + i + '.rate_bp']) err(at, 'a null rate is listed in unknowns');
      } else if (!r || typeof r.rate_bp !== 'number' || r.rate_bp < 0 || r.rate_bp > 100000 || Math.round(r.rate_bp * 100) !== r.rate_bp * 100) err(at, 'rate_bp is basis points with at most two decimals');
      if (r && MODES.indexOf(r.mode || 'all') < 0) err(at, 'mode is all, dine_in, takeaway or delivery');
      if (r && r.stack_order !== undefined && (!Number.isInteger(r.stack_order) || r.stack_order < 0 || r.stack_order > 99)) err(at, 'stack_order is 0 to 99');
      if (r && (r.effective_from || '') !== '' && !isDay(r.effective_from)) err(at, 'effective_from is YYYY-MM-DD');
      if (r && (r.effective_to || '') !== '' && !isDay(r.effective_to)) err(at, 'effective_to is YYYY-MM-DD');
      if (r && r.inclusive !== undefined && r.inclusive !== null && typeof r.inclusive !== 'boolean') err(at, 'inclusive is true, false or null');
      needSrc(r, at);
    });
    // Rows of one group must not overlap in time.
    const groups = {};
    rows.forEach((r, i) => {
      if (!r) return;
      const k = r.key + '|' + r.class + '|' + (r.mode || 'all') + '|' + (r.stack_order || 0);
      (groups[k] = groups[k] || []).push({ r: r, i: i });
    });
    for (const k of Object.keys(groups)) {
      const g = groups[k];
      for (let a = 0; a < g.length; a++)
        for (let b = a + 1; b < g.length; b++) {
          const x = g[a].r;
          const y = g[b].r;
          const xf = x.effective_from || '0000-00-00';
          const xt = x.effective_to || '9999-12-31';
          const yf = y.effective_from || '0000-00-00';
          const yt = y.effective_to || '9999-12-31';
          if (xf <= yt && yf <= xt) err('data.tax.rows.' + g[b].i, 'overlaps row ' + g[a].i + ' of the same key, class and mode');
        }
    }
    infoOf(tax, 'data.tax');
  }

  // Fees.
  const fees = data.fees;
  if (fees !== undefined) {
    (Array.isArray(fees.forbidden) ? fees.forbidden : []).forEach((f, i) => {
      const at = 'data.fees.forbidden.' + i;
      if (!f || OPTIONS.indexOf(f.option) < 0) err(at, 'option is one of ' + OPTIONS.join(', '));
      if (f && (f.from || '') !== '' && !isDay(f.from)) err(at, 'from is YYYY-MM-DD');
      if (f && (f.to || '') !== '' && !isDay(f.to)) err(at, 'to is YYYY-MM-DD');
      if (f && f.scope !== undefined && f.scope !== null && (!Array.isArray(f.scope) || f.scope.length === 0)) err(at, 'scope is a list (card networks or kinds) or null for all');
      if (f && f.allow_if !== undefined && CONFIRMATIONS.indexOf(f.allow_if) < 0) err(at, 'allow_if is one of ' + CONFIRMATIONS.join(', '));
      if (!f || typeof f.reason !== 'string' || f.reason.trim() === '') err(at, 'a forbidden option says why');
      needSrc(f, at);
    });
    infoOf(fees, 'data.fees');
  }

  // Labour.
  const lab = data.labour;
  if (lab !== undefined) {
    if (lab.jurisdiction !== undefined || lab.rules !== undefined) needSrc(lab, 'data.labour');
    if (lab.min_wage !== undefined) needSrc(lab.min_wage, 'data.labour.min_wage');
    infoOf(lab, 'data.labour');
  }
  // Consent, food, fiscal: one source for the block's values.
  for (const d of ['consent', 'food', 'fiscal']) {
    const b = data[d];
    if (b === undefined) continue;
    const own = Object.keys(b).filter((k) => k !== 'info' && k !== 'src');
    if (own.length > 0) needSrc(b, 'data.' + d);
    infoOf(b, 'data.' + d);
  }
  // Payments.
  const pay = data.payments;
  if (pay !== undefined) {
    if (pay.rounding !== undefined) {
      const r = pay.rounding;
      if (!r || !Number.isInteger(r.cash_step_minor) || r.cash_step_minor < 0) err('data.payments.rounding', 'cash_step_minor is the smallest coin in minor units (0 for none)');
      if (r && ['nearest', 'down', 'up'].indexOf(r.mode || 'nearest') < 0) err('data.payments.rounding', 'mode is nearest, down or up');
      needSrc(r, 'data.payments.rounding');
    }
    (Array.isArray(pay.tenders) ? pay.tenders : []).forEach((t, i) => {
      const at = 'data.payments.tenders.' + i;
      if (!t || !/^[a-z0-9_]{1,30}$/.test(String(t.code || ''))) err(at, 'code is lower case letters, digits and _');
      if (!t || typeof t.name !== 'string' || t.name.trim() === '') err(at, 'a tender has a name');
      if (!t || TENDER_KINDS.indexOf(t.kind) < 0) err(at, 'kind is one of ' + TENDER_KINDS.join(', '));
      needSrc(t, at);
    });
    infoOf(pay, 'data.payments');
  }
  // Documents.
  const doc = data.documents;
  if (doc !== undefined) {
    (Array.isArray(doc.legends) ? doc.legends : []).forEach((l, i) => {
      if (!l || typeof l.text !== 'string' || l.text.trim() === '' || l.text.length > 120) err('data.documents.legends.' + i, 'a legend is a line of up to 120 characters');
      needSrc(l, 'data.documents.legends.' + i);
    });
    infoOf(doc, 'data.documents');
  }

  // Vectors.
  const vectors = Array.isArray(p.vectors) ? p.vectors : [];
  if (!Array.isArray(p.vectors)) err('vectors', 'vectors is a list');
  const names = {};
  vectors.forEach((v, i) => {
    const at = 'vectors.' + i;
    if (!v || typeof v.name !== 'string' || v.name.trim() === '') err(at, 'a vector has a name');
    else if (names[v.name]) err(at, 'two vectors are named ' + v.name);
    else names[v.name] = true;
    if (!v || VECTOR_KINDS.indexOf(v.kind) < 0) err(at, 'kind is tax, labour, forbidden or data');
    if (v && v.kind !== 'data' && !isDay(v.day)) err(at, 'day is the YYYY-MM-DD the vector is about');
    if (!v || !v.input || typeof v.input !== 'object') err(at, 'input is an object');
    if (!v || !v.expect || typeof v.expect !== 'object') err(at, 'expect is an object');
  });
  if (p.status === 'active' && vectors.length === 0) err('vectors', 'an active pack has vectors');
  if (p.status === 'active' && unknowns.length > 0) err('unknowns', 'an active pack has nothing unknown');
  for (const g of Array.isArray(p.gaps) ? p.gaps : []) if (typeof g !== 'string') warn('gaps', 'a gap is a sentence');
  return out;
}

/* ---------------------------------------------------------------- stack */

/**
 * The chain of a pack: its ancestors then itself, choosing for each ancestor
 * code the version `pick(code)` gives (lib_packs: the active version in force).
 */
function chainOf(pack, pick) {
  const out = [pack];
  let cur = pack;
  for (let i = 0; i < 4 && cur && cur.parent; i++) {
    const parent = pick(cur.parent);
    if (!parent) break;
    out.unshift(parent);
    cur = parent;
  }
  return out;
}

/** Merged tax rows of a stack (any dates): [{ ...row, level, code }]. */
function taxRows(stack) {
  const byGroup = {};
  const order = [];
  stack.forEach((p, depth) => {
    const rows = p && p.data && p.data.tax && Array.isArray(p.data.tax.rows) ? p.data.tax.rows : [];
    const mine = {};
    for (const r of rows) {
      const g = r.key + '|' + r.class + '|' + (r.mode || 'all');
      if (mine[g] === undefined) {
        mine[g] = [];
        if (byGroup[g] === undefined) order.push(g);
      }
      mine[g].push(Object.assign(clone(r), { mode: r.mode || 'all', stack_order: r.stack_order || 0, compound: r.compound === true, effective_from: r.effective_from || '', effective_to: r.effective_to || '', level: p.level, code: p.code, depth: depth }));
    }
    for (const g of Object.keys(mine)) byGroup[g] = mine[g];
  });
  const out = [];
  for (const g of order) for (const r of byGroup[g]) out.push(r);
  return out;
}

/** The tax rows of a stack in force on a day. */
function taxRowsOn(stack, day) {
  return taxRows(stack).filter((r) => inForce(r, day));
}

/** As lib_tax.ratesFor: per class, rows for the mode win over 'all'; delivery falls back to takeaway. */
function ratesFor(rows, mode) {
  const m = MODES.indexOf(mode) >= 0 && mode !== 'all' ? mode : 'dine_in';
  const byClass = {};
  for (const r of rows) (byClass[r.class] = byClass[r.class] || []).push(r);
  const out = [];
  for (const k of Object.keys(byClass)) {
    const list = byClass[k];
    let pick = list.filter((r) => r.mode === m);
    if (pick.length === 0 && m === 'delivery') pick = list.filter((r) => r.mode === 'takeaway');
    if (pick.length === 0) pick = list.filter((r) => r.mode === 'all');
    for (const r of pick) out.push(r);
  }
  out.sort((a, b) => a.stack_order - b.stack_order || (a.class < b.class ? -1 : a.class > b.class ? 1 : 0));
  return out;
}

/** The deepest value of a sourced field across a stack ({ value, code, level, src }) or null. */
function deepest(stack, get) {
  let out = null;
  for (const p of stack) {
    const v = get(p);
    if (v !== undefined && v !== null) out = { value: v, code: p.code, level: p.level };
  }
  return out;
}

/** The labour block of a stack: { country, jurisdiction, rules (merged), min_wage, from } . */
function labourOf(stack) {
  let country = '';
  let jurisdiction = '';
  let from = '';
  const rules = {};
  const origin = {};
  let minWage = null;
  for (const p of stack) {
    const l = p && p.data ? p.data.labour : undefined;
    if (!country && p) country = p.country || '';
    if (!l) continue;
    if (typeof l.jurisdiction === 'string') {
      jurisdiction = l.jurisdiction;
      from = p.code;
    }
    for (const k of Object.keys(l.rules || {})) {
      rules[k] = clone(l.rules[k]);
      origin[k] = p.code;
    }
    if (l.min_wage) minWage = Object.assign(clone(l.min_wage), { code: p.code });
  }
  return { country: country, jurisdiction: jurisdiction, jurisdiction_from: from, rules: rules, origin: origin, min_wage: minWage };
}

/**
 * Forbidden options of a stack on a day.
 *   opts: { scope (a card network or kind, as 'visa' or 'debit'), confirmations: { fee_disclosed: {...} } }
 * Answers { forbidden, option, reason, code, level, from, to, scope, src, allowed_by, partial, rules, pending }:
 * forbidden when a rule in force covers the option (all of it, or the scope asked); `partial` when a
 * rule covers only some scopes and none was asked; `allowed_by` when a confirmation lifts it;
 * `pending` lists rules that start later.
 */
function forbiddenIn(stack, option, day, opts) {
  const o = opts || {};
  const conf = o.confirmations || {};
  const res = { forbidden: false, option: option, reason: '', code: '', level: '', from: '', to: '', scope: null, src: null, allowed_by: '', partial: false, rules: [], pending: [] };
  for (let d = stack.length - 1; d >= 0; d--) {
    const p = stack[d];
    const list = p && p.data && p.data.fees && Array.isArray(p.data.fees.forbidden) ? p.data.fees.forbidden : [];
    for (const f of list) {
      if (f.option !== option) continue;
      const rule = { option: f.option, reason: f.reason, code: p.code, level: p.level, from: f.from || '', to: f.to || '', scope: f.scope || null, allow_if: f.allow_if || '', src: srcList(f.src).map((i) => (p.sources || [])[i]).filter((x) => x) };
      if ((f.from || '') !== '' && f.from > day) {
        res.pending.push(rule);
        continue;
      }
      if ((f.to || '') !== '' && f.to < day) continue;
      res.rules.push(rule);
      if (f.allow_if && conf[f.allow_if]) {
        if (!res.forbidden) res.allowed_by = f.allow_if;
        continue;
      }
      if (Array.isArray(f.scope) && f.scope.length > 0) {
        if (o.scope && f.scope.indexOf(o.scope) >= 0) {
          if (!res.forbidden) Object.assign(res, { forbidden: true, reason: f.reason, code: p.code, level: p.level, from: rule.from, to: rule.to, scope: f.scope, src: rule.src[0] || null });
        } else if (!o.scope) res.partial = true;
        continue;
      }
      if (!res.forbidden) Object.assign(res, { forbidden: true, reason: f.reason, code: p.code, level: p.level, from: rule.from, to: rule.to, scope: null, src: rule.src[0] || null });
    }
  }
  if (res.forbidden) res.allowed_by = '';
  return res;
}

/** Every forbidden rule of a stack (in force on the day, and those to come), for screens. */
function forbiddenList(stack, day, confirmations) {
  const out = [];
  for (const opt of OPTIONS) {
    const r = forbiddenIn(stack, opt, day, { confirmations: confirmations });
    for (const x of r.rules) out.push(Object.assign({ state: x.allow_if && (confirmations || {})[x.allow_if] ? 'allowed' : x.scope ? 'partial' : 'forbidden' }, x));
    for (const x of r.pending) out.push(Object.assign({ state: 'pending' }, x));
  }
  return out;
}

/**
 * One domain of a stack resolved on a day: { values, from: { key: code } }.
 * tax: rows in force and upcoming, mode, service_taxable; fees: forbidden rules;
 * labour: labourOf; payments: rounding and tenders; documents: legends and info;
 * consent, food, fiscal: merged values. Every value says the pack it came from.
 */
function resolve(stack, domain, day, confirmations) {
  const from = {};
  let values = {};
  const info = [];
  for (const p of stack) {
    const b = p && p.data ? p.data[domain] : undefined;
    for (const x of b && Array.isArray(b.info) ? b.info : []) info.push({ text: x.text, code: p.code, level: p.level, src: srcList(x.src).map((i) => (p.sources || [])[i]).filter((s) => s) });
  }
  if (domain === 'tax') {
    const all = taxRows(stack);
    const mode = deepest(stack, (p) => p.data && p.data.tax && p.data.tax.mode ? p.data.tax.mode.value : undefined);
    const svc = deepest(stack, (p) => p.data && p.data.tax && p.data.tax.service_taxable ? p.data.tax.service_taxable.value : undefined);
    values = { rows: all.filter((r) => inForce(r, day)), upcoming: all.filter((r) => (r.effective_from || '') > day), mode: mode ? mode.value : null, service_taxable: svc ? svc.value : null };
    if (mode) from.mode = mode.code;
    if (svc) from.service_taxable = svc.code;
  } else if (domain === 'fees') values = { forbidden: forbiddenList(stack, day, confirmations) };
  else if (domain === 'labour') values = labourOf(stack);
  else if (domain === 'payments') {
    const r = deepest(stack, (p) => (p.data && p.data.payments ? p.data.payments.rounding : undefined));
    const tenders = [];
    const seen = {};
    for (const p of stack)
      for (const t of p.data && p.data.payments && Array.isArray(p.data.payments.tenders) ? p.data.payments.tenders : [])
        if (!seen[t.code]) {
          seen[t.code] = true;
          tenders.push({ code: t.code, name: t.name, kind: t.kind, from: p.code });
        }
    values = { rounding: r ? { cash_step_minor: r.value.cash_step_minor, mode: r.value.mode || 'nearest' } : null, tenders: tenders };
    if (r) from.rounding = r.code;
  } else if (domain === 'documents') {
    const legends = [];
    for (const p of stack) for (const l of p.data && p.data.documents && Array.isArray(p.data.documents.legends) ? p.data.documents.legends : []) if (legends.indexOf(l.text) < 0) legends.push(l.text);
    values = { legends: legends };
  } else {
    for (const p of stack) {
      const b = p && p.data ? p.data[domain] : undefined;
      if (!b) continue;
      for (const k of Object.keys(b)) {
        if (k === 'info' || k === 'src') continue;
        values[k] = clone(b[k]);
        from[k] = p.code;
      }
    }
  }
  values.info = info;
  return { domain: domain, day: day, values: values, from: from };
}

/* -------------------------------------------------------------- vectors */

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Lines of a tax vector for lib_calc.compute (tax_class is the class code). */
function calcInput(stack, v, calc) {
  const inp = v.input || {};
  const used = (inp.lines || []).map((l) => l.class).concat(inp.service ? ['service'] : []);
  const all = ratesFor(taxRowsOn(stack, v.day), calc.taxMode(inp.mode || 'dine_in'));
  // A rate nobody filled yet keeps the vectors of its class waiting; other classes run.
  const missing = all.filter((r) => (r.rate_bp === null || r.rate_bp === undefined) && used.indexOf(r.class) >= 0);
  const rows = all.filter((r) => r.rate_bp !== null && r.rate_bp !== undefined);
  const modeD = deepest(stack, (p) => (p.data && p.data.tax && p.data.tax.mode ? p.data.tax.mode.value : undefined));
  const svcD = deepest(stack, (p) => (p.data && p.data.tax && p.data.tax.service_taxable ? p.data.tax.service_taxable.value : undefined));
  const taxMode = inp.tax_mode || (modeD ? modeD.value : '');
  const service = inp.service ? { rate_bp: inp.service.rate_bp, taxable: inp.service.taxable !== undefined ? inp.service.taxable === true : svcD ? svcD.value === true : false, tax_class: 'service', label: inp.service.label || 'Service charge' } : null;
  return {
    missing: missing,
    taxMode: taxMode,
    input: {
      tax_mode: taxMode,
      rates: rows.map((r) => ({ id: r.code + ':' + r.key + ':' + r.class + ':' + r.mode, class: r.class, name: r.name, label: r.label || r.name, rate_bp: r.rate_bp, stack_order: r.stack_order, compound: r.compound === true, inclusive: r.inclusive === undefined ? null : r.inclusive })),
      lines: (inp.lines || []).map((l, i) => ({ key: l.key || 'l' + i, qty: l.qty === undefined ? 1 : l.qty, unit_minor: l.unit_minor, tax_class: l.class, discount: l.discount || null, comp: l.comp === true })),
      discounts: inp.discounts || [],
      service: service,
    },
  };
}

function runTax(stack, v, deps) {
  const calc = deps.calc;
  const ci = calcInput(stack, v, calc);
  if (ci.missing.length > 0) return { status: 'waiting', problems: [{ what: 'unknown', message: 'rates not filled: ' + ci.missing.map((r) => r.name + ' (' + r.class + ')').join(', ') }] };
  if (ci.taxMode !== 'inclusive' && ci.taxMode !== 'exclusive') return { status: 'fail', problems: [{ what: 'input', message: 'tax_mode is not given by the vector or the pack' }] };
  const out = calc.compute(ci.input);
  const got = { total_minor: out.total_minor, tax_minor: out.tax_minor, tax_included_minor: out.tax_included_minor, tax_added_minor: out.tax_added_minor, service_minor: out.service_minor, service_tax_minor: out.service_tax_minor, net_minor: out.net_minor, items_minor: out.items_minor, taxes: out.taxes.map((t) => ({ label: t.label, rate_bp: t.rate_bp, tax_minor: t.tax_minor })) };
  if (v.input.cash_step === 'pack') {
    // The pack's own rounding (payments.rounding of the deepest level that sets it).
    const r = deepest(stack, (p) => (p.data && p.data.payments ? p.data.payments.rounding : undefined));
    if (r === null) return { status: 'fail', problems: [{ what: 'input', message: 'cash_step pack: no pack in the stack sets rounding' }] };
    got.cash_due = calc.cashDue(out.total_minor, r.value.cash_step_minor, r.value.mode || 'nearest').rounded;
  } else if (v.input.cash_step) got.cash_due = calc.cashDue(out.total_minor, v.input.cash_step, v.input.cash_mode || 'nearest').rounded;
  const problems = [];
  let waiting = false;
  for (const k of Object.keys(v.expect)) {
    const want = v.expect[k];
    if (want === null) {
      waiting = true;
      continue;
    }
    if (k === 'taxes') {
      const list = Array.isArray(want) ? want : [];
      for (const w of list) {
        const g = got.taxes.filter((t) => t.label === w.label)[0];
        if (g === undefined) problems.push({ what: 'tax', field: w.label, expected: w.tax_minor, actual: 'none' });
        else if (g.tax_minor !== w.tax_minor) problems.push({ what: 'tax', field: w.label, expected: w.tax_minor, actual: g.tax_minor });
      }
      if (list.length !== got.taxes.length) problems.push({ what: 'taxes', field: 'count', expected: list.length, actual: got.taxes.length });
      continue;
    }
    if (TAX_FIELDS.indexOf(k) < 0) {
      problems.push({ what: 'expect', field: k, message: 'not a tax figure' });
      continue;
    }
    if (got[k] !== want) problems.push({ what: 'figure', field: k, expected: want, actual: got[k] });
  }
  if (problems.length > 0) return { status: 'fail', problems: problems, got: got };
  return { status: waiting ? 'waiting' : 'pass', problems: waiting ? [{ what: 'unknown', message: 'check figures not given yet' }] : [], got: got };
}

function runLabour(stack, v, deps) {
  const R = deps.rules;
  const lab = labourOf(stack);
  const inp = v.input || {};
  const res = R.resolve(deps.labour, lab.country, lab.jurisdiction, lab.rules, v.day);
  const problems = [];
  const got = {};
  const exp = v.expect || {};
  if (exp.rules) {
    got.rules = {};
    for (const k of Object.keys(exp.rules)) {
      got.rules[k] = res.rules[k] === undefined ? null : res.rules[k];
      if (!same(got.rules[k], exp.rules[k])) problems.push({ what: 'rule', field: k, expected: JSON.stringify(exp.rules[k]), actual: JSON.stringify(got.rules[k]) });
    }
  }
  if (inp.schedule) {
    const out = R.schedule(res.rules, Object.assign({ shifts: [], people: {}, blocking: [] }, inp.schedule));
    got.shifts = {};
    for (const id of Object.keys(out.shifts)) got.shifts[id] = out.shifts[id].map((w) => w.code).sort();
    for (const id of Object.keys(exp.shifts || {})) {
      const want = exp.shifts[id].slice().sort();
      const have = got.shifts[id] || [];
      const uniq = have.filter((c, i) => have.indexOf(c) === i);
      if (!same(want, uniq)) problems.push({ what: 'shift', field: id, expected: want.join(',') || 'no warning', actual: uniq.join(',') || 'no warning' });
    }
  }
  if (inp.overtime) {
    const out = R.overtime(res.rules, inp.overtime.days || [], inp.overtime.opts || {});
    got.totals = out.totals;
    for (const k of Object.keys(exp.totals || {})) if (!same(out.totals[k], exp.totals[k])) problems.push({ what: 'overtime', field: k, expected: JSON.stringify(exp.totals[k]), actual: JSON.stringify(out.totals[k]) });
  }
  return { status: problems.length > 0 ? 'fail' : 'pass', problems: problems, got: got };
}

function runForbidden(stack, v) {
  const inp = v.input || {};
  const r = forbiddenIn(stack, inp.option, v.day, { scope: inp.scope, confirmations: inp.confirmations || {} });
  const problems = [];
  for (const k of Object.keys(v.expect || {})) if (!same(r[k], v.expect[k])) problems.push({ what: 'forbidden', field: k, expected: JSON.stringify(v.expect[k]), actual: JSON.stringify(r[k]) });
  return { status: problems.length > 0 ? 'fail' : 'pass', problems: problems, got: { forbidden: r.forbidden, partial: r.partial, code: r.code, allowed_by: r.allowed_by } };
}

/** A pack value against a module's data file: { path, data: 'messaging'|'allergens'|'labour', data_path } expect { equal: true }. */
function runData(stack, v, deps) {
  const inp = v.input || {};
  const pack = stack[stack.length - 1];
  const mine = getPath(pack.data, inp.path);
  const src = deps.data ? deps.data[inp.data] : undefined;
  if (src === undefined) return { status: 'fail', problems: [{ what: 'input', message: 'no module data called ' + inp.data }] };
  const theirs = getPath(src, inp.data_path);
  const eq = same(mine, theirs);
  const want = v.expect && v.expect.equal !== undefined ? v.expect.equal : true;
  if (eq !== want) return { status: 'fail', problems: [{ what: 'data', field: inp.path, expected: JSON.stringify(theirs), actual: JSON.stringify(mine) }], got: { pack: mine, module: theirs } };
  return { status: 'pass', problems: [], got: { pack: mine, module: theirs } };
}

/**
 * Run a pack's vectors. pick(code) gives the ancestor versions (chainOf).
 * deps: { calc (lib_calc), rules (lib_team_rules), labour (data/labour_rules.js), data: { messaging, allergens } }.
 * Answers { passed, failed, waiting, total, ok, results: [{ name, kind, status, problems, got }] }.
 */
function runVectors(pack, pick, deps) {
  const stack = chainOf(pack, pick);
  const results = [];
  for (const v of Array.isArray(pack.vectors) ? pack.vectors : []) {
    let r;
    try {
      if (v.kind === 'tax') r = runTax(stack, v, deps);
      else if (v.kind === 'labour') r = runLabour(stack, v, deps);
      else if (v.kind === 'forbidden') r = runForbidden(stack, v);
      else if (v.kind === 'data') r = runData(stack, v, deps);
      else r = { status: 'fail', problems: [{ what: 'kind', message: 'unknown vector kind ' + v.kind }] };
    } catch (e) {
      r = { status: 'fail', problems: [{ what: 'error', message: String((e && e.message) || e) }] };
    }
    results.push(Object.assign({ name: v.name, kind: v.kind, day: v.day || '', reference: v.reference || '' }, r));
  }
  const passed = results.filter((r) => r.status === 'pass').length;
  const failed = results.filter((r) => r.status === 'fail').length;
  const waiting = results.filter((r) => r.status === 'waiting').length;
  return { passed: passed, failed: failed, waiting: waiting, total: results.length, ok: results.length > 0 && failed === 0 && waiting === 0, results: results };
}

/** May this pack be active? { ok, reasons: [text] } from its problems, unknowns and vector results. */
function readiness(pack, problems, vec) {
  const reasons = [];
  const errors = (problems || []).filter((x) => x.level === 'error');
  if (errors.length > 0) reasons.push(errors.length + (errors.length === 1 ? ' problem' : ' problems') + ' in the pack');
  const unknowns = Array.isArray(pack.unknowns) ? pack.unknowns : [];
  if (unknowns.length > 0) reasons.push(unknowns.length + (unknowns.length === 1 ? ' value is unknown' : ' values are unknown'));
  if (!vec || vec.total === 0) reasons.push('no vectors');
  else {
    if (vec.failed > 0) reasons.push(vec.failed + ' of ' + vec.total + ' vectors fail');
    if (vec.waiting > 0) reasons.push(vec.waiting + ' of ' + vec.total + ' vectors wait for values');
  }
  return { ok: reasons.length === 0, reasons: reasons };
}

/**
 * Fill a draft's unknowns: values { key: value } (value unknowns get the value,
 * figure unknowns the expected figure, confirm unknowns are confirmed), each
 * sourced by `source` ({ title, url, retrieved }). Answers { pack, filled, left }.
 * Throws a plain Error naming the problem.
 */
function fill(pack, values, source) {
  const p = clone(pack);
  const list = Array.isArray(p.unknowns) ? p.unknowns : [];
  const filled = [];
  const keep = [];
  p.sources = Array.isArray(p.sources) ? p.sources : [];
  let srcIndex = -1;
  const srcOf = () => {
    if (srcIndex < 0) {
      p.sources.push({ title: String(source.title), url: String(source.url || ''), retrieved: String(source.retrieved), note: String(source.note || '') });
      srcIndex = p.sources.length - 1;
    }
    return srcIndex;
  };
  for (const u of list) {
    if (!Object.prototype.hasOwnProperty.call(values, u.key)) {
      keep.push(u);
      continue;
    }
    const raw = values[u.key];
    let v = raw;
    if (u.type === 'rate_bp') {
      v = Number(raw);
      if (!Number.isFinite(v) || v < 0 || v > 100000 || Math.round(v * 100) !== v * 100) throw new Error(u.label + ': a rate in basis points with at most two decimals (600 = 6%)');
    } else if (u.type === 'minor' || u.type === 'int') {
      v = Number(raw);
      if (!Number.isInteger(v)) throw new Error(u.label + ': a whole number' + (u.type === 'minor' ? ' of minor units' : ''));
    } else if (u.type === 'bool') {
      if (typeof raw !== 'boolean') throw new Error(u.label + ': true or false');
    } else if (u.type === 'day') {
      if (!isDay(raw)) throw new Error(u.label + ': YYYY-MM-DD');
    } else v = String(raw === undefined || raw === null ? '' : raw).slice(0, 400);
    if (u.kind === 'value') {
      if (!setPath(p.data, u.path, v)) throw new Error(u.label + ': its place in the pack is gone');
      const parentPath = String(u.path).split('.').slice(0, -1).join('.');
      const holder = parentPath === '' ? p.data : getPath(p.data, parentPath);
      if (holder && typeof holder === 'object') holder.src = srcList(holder.src).concat([srcOf()]);
    } else if (u.kind === 'confirm') {
      const cur = getPath(p.data, u.path);
      if (!same(cur, v)) throw new Error(u.label + ': the pack says ' + JSON.stringify(cur) + '; to change it, draft a new version');
      const parentPath = String(u.path).split('.').slice(0, -1).join('.');
      const holder = parentPath === '' ? p.data : getPath(p.data, parentPath);
      if (holder && typeof holder === 'object') holder.src = srcList(holder.src).concat([srcOf()]);
    } else if (u.kind === 'figure') {
      const vec = (p.vectors || []).filter((x) => x.name === u.vector)[0];
      if (!vec) throw new Error(u.label + ': its vector is gone');
      vec.expect[u.field] = v;
      vec.source = 'person';
    }
    filled.push(u.key);
  }
  for (const k of Object.keys(values)) if (list.filter((u) => u.key === k).length === 0) throw new Error(k + ' is not an unknown of this pack');
  p.unknowns = keep;
  return { pack: p, filled: filled, left: keep.length };
}

/** A flat diff of two pack bodies (data, vectors, sources): [{ path, before, after }], at most `max`. */
function diff(a, b, max) {
  const out = [];
  const lim = max || 80;
  const walk = (x, y, path) => {
    if (out.length >= lim) return;
    if (same(x, y)) return;
    const xo = x !== null && typeof x === 'object';
    const yo = y !== null && typeof y === 'object';
    if (xo && yo && Array.isArray(x) === Array.isArray(y)) {
      const keys = Array.isArray(x) ? Array.from({ length: Math.max(x.length, y.length) }, (_, i) => String(i)) : Object.keys(Object.assign({}, x, y));
      for (const k of keys) walk(x[k], y[k], path === '' ? k : path + '.' + k);
      return;
    }
    out.push({ path: path, before: x === undefined ? null : x, after: y === undefined ? null : y });
  };
  for (const k of ['effective_from', 'effective_to', 'domains', 'data', 'unknowns', 'vectors', 'sources']) walk(a ? a[k] : undefined, b ? b[k] : undefined, k);
  return out;
}

module.exports = {
  DOMAINS: DOMAINS,
  LEVELS: LEVELS,
  MODES: MODES,
  OPTIONS: OPTIONS,
  CONFIRMATIONS: CONFIRMATIONS,
  isDay: isDay,
  inForce: inForce,
  getPath: getPath,
  setPath: setPath,
  srcList: srcList,
  validate: validate,
  chainOf: chainOf,
  taxRows: taxRows,
  taxRowsOn: taxRowsOn,
  ratesFor: ratesFor,
  labourOf: labourOf,
  forbiddenIn: forbiddenIn,
  forbiddenList: forbiddenList,
  resolve: resolve,
  runVectors: runVectors,
  readiness: readiness,
  fill: fill,
  diff: diff,
};
