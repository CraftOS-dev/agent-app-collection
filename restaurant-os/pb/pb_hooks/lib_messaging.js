/// <reference path="../pb_data/types.d.ts" />
/**
 * Messaging (BUILD_SPEC 3.5, phase2-contract 1): every SMS, WhatsApp
 * message and email to a guest goes through send(), which writes the
 * `messages` row first and then:
 *
 *   - checks consent: purpose 'marketing' needs granted marketing consent on
 *     that channel, 'feedback' needs feedback consent, 'transactional'
 *     (booking confirmations, reminders, table ready, receipts) needs none;
 *     a guest who said no is never messaged (status blocked, no_consent);
 *   - applies the outlet country's rules (data/messaging_rules.js): the
 *     legal send window, the required SMS prefix (Malaysia: RM0.00), no
 *     links or phone numbers where promotional SMS may not carry them, the
 *     sender's name and the opt-out line on marketing, the unsubscribe link
 *     on marketing email;
 *   - outside the send window it queues the message for the window's start;
 *   - with no provider for the channel it blocks honestly (no_provider);
 *   - otherwise it delivers through lib_messaging_providers.js (now, or in
 *     the minute job for queued and campaign messages).
 *
 * Provider keys are sealed with lib_seal, entered by a person, never
 * returned by any operation and never readable by your AI agent.
 *
 * Contract (phase2-contract 1):
 *   send(app, { outlet, guest?, channel, to?, purpose, template, vars, ref_collection?, ref_id?, campaign?, journey? }) -> message
 *   costPreview(app, { outlet, channel, count, purpose? }) -> { cost_minor, currency, per_message_minor }
 *
 * Templates for other modules (vars in braces; unknown vars print nothing):
 *   booking_confirmed, booking_reminder, booking_cancelled, table_ready,
 *   waitlist_joined, test; or pass `text` (and `subject` for email) yourself.
 * Their words are in the outlet's language: data/i18n/<lang>.js, keys
 * msg.<template>.subject, .text (and .bare), through lib_i18n.
 */

const CHANNELS = ['sms', 'whatsapp', 'email'];
const PURPOSES = ['transactional', 'feedback', 'marketing'];
const DEFAULT_WINDOW = { from: '09:00', to: '20:00' };

// The templates; `bare` (waitlist_joined) is the words when the wait has no quote yet.
const TEMPLATES = { booking_confirmed: {}, booking_reminder: {}, booking_cancelled: {}, table_ready: {}, waitlist_joined: { bare: true }, test: {} };

/** A template's words in the outlet's language: { subject, text, bare }. */
function templateWords(outlet, key) {
  const i = L('lib_i18n');
  const lang = i.outletLanguage(outlet);
  return { subject: i.t(lang, 'msg.' + key + '.subject'), text: i.t(lang, 'msg.' + key + '.text'), bare: TEMPLATES[key].bare ? i.t(lang, 'msg.' + key + '.bare') : '' };
}

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function P() {
  return L('lib_messaging_providers');
}

/* ------------------------------------------------------------ settings */

function row(app) {
  return app.findRecordsByFilter('messaging_settings', '1=1', 'created', 1, 0)[0];
}

function providersOf(s) {
  const p = u().jsonOf(s, 'providers', {}) || {};
  const wa = p.whatsapp || {};
  return {
    email: Object.assign({ on: false, from_name: '', from_address: '' }, p.email || {}),
    sms: Object.assign({ provider: 'none', account: '', from: '' }, p.sms || {}),
    whatsapp: Object.assign({ provider: 'none', phone_number_id: '', business_id: '' }, wa, { templates: Object.assign({ marketing: { name: '', language: 'en' }, utility: { name: '', language: 'en' } }, wa.templates || {}) }),
  };
}

function optionsOf(s) {
  const o = u().jsonOf(s, 'options', {}) || {};
  return { low_at: typeof o.low_at === 'number' ? o.low_at : 3, gap_days: typeof o.gap_days === 'number' ? o.gap_days : 2, inbound_at: o.inbound_at || '' };
}

/** Is a channel ready to send (a provider and its key)? */
function ready(app, channel, s) {
  const st = s || row(app);
  const pr = providersOf(st);
  const sec = u().jsonOf(st, 'secrets', {}) || {};
  if (channel === 'email') return pr.email.on === true && P().smtpOn(app);
  if (channel === 'sms') return pr.sms.provider === 'twilio' && pr.sms.account !== '' && pr.sms.from !== '' && !!sec.sms_token;
  return pr.whatsapp.provider === 'meta' && pr.whatsapp.phone_number_id !== '' && !!sec.whatsapp_token;
}

function keyOf(app, s, name) {
  const sec = u().jsonOf(s, 'secrets', {}) || {};
  return sec[name] ? L('lib_seal').unseal(app, sec[name]) : '';
}

/* --------------------------------------------------------------- rules */

function outletRec(app, id) {
  const util = u();
  const o = id ? util.byId(app, 'outlets', id) : null;
  if (o !== null) return o;
  const list = util.findMany(app, 'outlets', 'active = true', 'sort,created', 1);
  return list.length > 0 ? list[0] : null;
}

function ruleFor(outlet) {
  return L('lib_guests').ruleOf(outlet ? outlet.getString('country') : '');
}

/** The send window of an outlet for a channel and purpose: the owner's window inside the legal one ({ from, to } or null = any time). */
function windowFor(app, outlet, channel, purpose, s) {
  if (purpose === 'transactional' || outlet === null) return null;
  const st = s || row(app);
  const all = u().jsonOf(st, 'windows', {}) || {};
  const own = all[outlet.id] || DEFAULT_WINDOW;
  let from = own.from || DEFAULT_WINDOW.from;
  let to = own.to || DEFAULT_WINDOW.to;
  const legal = ruleFor(outlet).window;
  if (legal && (legal.channels || []).indexOf(channel) >= 0 && (legal.purposes || []).indexOf(purpose) >= 0) {
    if (legal.from > from) from = legal.from;
    if (legal.to < to) to = legal.to;
  }
  return { from: from, to: to };
}

/** The first moment (ms) at or after `ms` inside the window, in the outlet's time zone. */
function nextOpen(app, outlet, win, ms) {
  if (win === null) return ms;
  const util = u();
  const zone = util.isZone(outlet.getString('timezone')) ? outlet.getString('timezone') : util.zoneOf(app, outlet.id);
  const at = util.localAt(zone, ms);
  if (at.time >= win.from && at.time < win.to) return ms;
  const day = at.time < win.from ? at.day : util.dayAdd(at.day, 1);
  return util.utcOf(zone, day, win.from);
}

/** GSM-7 or Unicode, and how many SMS parts a text takes. */
function segmentsOf(text) {
  const GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà^{}\\[~]|€';
  let gsm = true;
  let len = 0;
  for (const ch of String(text)) {
    const i = GSM.indexOf(ch);
    if (i < 0) {
      gsm = false;
      break;
    }
    len += '^{}\\[~]|€'.indexOf(ch) >= 0 ? 2 : 1;
  }
  const n = gsm ? len : Array.from(String(text)).length;
  const one = gsm ? 160 : 70;
  const many = gsm ? 153 : 67;
  return { encoding: gsm ? 'gsm' : 'unicode', length: n, segments: n === 0 ? 0 : n <= one ? 1 : Math.ceil(n / many) };
}

/** Does a text hold a link (http, www. or a bare domain with a path)? */
function hasLink(text) {
  const t = String(text).toLowerCase();
  if (t.indexOf('http://') >= 0 || t.indexOf('https://') >= 0 || t.indexOf('www.') >= 0) return true;
  return /\b[a-z0-9-]+\.(com|net|org|my|io|co|app|link|ly|me|biz|info|asia|sg|uk)\b/.test(t);
}

/** Does a text hold a phone number (seven digits or more in a row, spaces and dashes allowed)? */
function hasPhone(text) {
  let run = 0;
  for (const ch of String(text)) {
    if (ch >= '0' && ch <= '9') {
      run++;
      if (run >= 7) return true;
    } else if (ch !== ' ' && ch !== '-' && ch !== '+') run = 0;
  }
  return false;
}

function fill(text, vars) {
  return String(text || '').replace(/\{([a-z_]+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''));
}

function baseUrl(app) {
  return L('lib_settings').row(app).getString('public_base_url').replace(/\/+$/, '');
}

/** A guest-facing link of the app ('' without a public base url). */
function link(app, hash) {
  const b = baseUrl(app);
  return b === '' ? '' : b + '/#' + hash;
}

/*
 * Days and times in messages, in the outlet's locale (the JS engine has no
 * Intl): 'Fri 21 Nov' and '7:30 pm' in English ('Fri, Nov 21' in en-US), the
 * local form for the languages below, English names for the rest. Booking
 * days and times are already the outlet's wall time, in its time zone.
 */
const NAMES = {
  en: { wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], mo: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], day: 'W D M' },
  ms: { wd: ['Ahd', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'], mo: ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'], day: 'W D M' },
  id: { wd: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'], mo: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'], day: 'W D M' },
  de: { wd: ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'], mo: ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'], day: 'W, D. M' },
  fr: { wd: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'], mo: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], day: 'W D M' },
  es: { wd: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], mo: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'], day: 'W D M' },
  it: { wd: ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'], mo: ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'], day: 'W D M' },
  nl: { wd: ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'], mo: ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'], day: 'W D M' },
  pt: { wd: ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'], mo: ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'], day: 'W, D de M' },
  ja: { wd: ['日', '月', '火', '水', '木', '金', '土'], day: 'N月D日(W)' },
  zh: { wd: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'], day: 'N月D日 W' },
  ko: { wd: ['일', '월', '화', '수', '목', '금', '토'], day: 'N월 D일 (W)' },
  vi: { wd: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'], day: 'W, D/N' },
  ar: { wd: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'], mo: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'], day: 'W، D M' },
};
// Arabic in the Levant and Iraq names the months the Syriac way (as Intl does for ar-JO, ar-LB, ar-SY, ar-IQ, ar-PS).
const AR_LEVANT = ['jo', 'lb', 'sy', 'iq', 'ps'];
const AR_LEVANT_MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
// English outside these reads the clock in 12 hours, as does Korean.
const TWENTY_FOUR_EN = ['en-gb', 'en-ie', 'en-za'];

/**
 * The locale guests read the outlet in, lower case: its own locale (else the
 * business default, else English) while its guest language is English, else
 * that language in the outlet's region ('ms-my', 'ar-sa'; lib_i18n.guestLocale).
 */
function localeOf(app, outlet) {
  return L('lib_i18n').guestLocale(app, outlet);
}

/** A day 'YYYY-MM-DD' as guests read it in the locale: 'Fri 21 Nov'. */
function dayWords(d, locale) {
  const loc = String(locale || 'en').toLowerCase();
  const n = NAMES[loc.split('-')[0]] || NAMES.en;
  const wd = n.wd[u().weekday(d)];
  const day = String(Number(d.slice(8, 10)));
  const mon = Number(d.slice(5, 7));
  if (loc === 'en-us') return wd + ', ' + NAMES.en.mo[mon - 1] + ' ' + day;
  const months = loc.split('-')[0] === 'ar' && AR_LEVANT.indexOf(loc.split('-').pop()) >= 0 ? AR_LEVANT_MONTHS : n.mo;
  return L('lib_i18n').digits(
    n.day
      .replace('W', wd)
      .replace('D', day)
      .replace('N', String(mon))
      .replace('M', months ? months[mon - 1] : String(mon)),
    loc,
  );
}

/** A time 'HH:MM' as guests read it in the locale: '7:30 pm', or '19:30' where clocks read 24 hours. */
function timeWords(t, locale) {
  const loc = String(locale || 'en').toLowerCase();
  const lang = loc.split('-')[0];
  const h = Number(t.slice(0, 2));
  const m = t.slice(3, 5);
  const h12 = ((h + 11) % 12) + 1;
  if (lang === 'ko') return (h < 12 ? '오전 ' : '오후 ') + h12 + ':' + m;
  if (lang === 'ar') return L('lib_i18n').digits(h12 + ':' + m, loc) + (h < 12 ? ' ص' : ' م');
  if (lang !== 'en' || TWENTY_FOUR_EN.indexOf(loc) >= 0) return t.slice(0, 5);
  return h12 + ':' + m + (h < 12 ? ' am' : ' pm');
}

/*
 * Money as guests read it in the outlet's locale (the JS engine has no Intl):
 * the locale's decimal and grouping marks, and the currency's own sign where
 * it is known ('RM 12.50', '12,50 €', '¥1,490'), else its code ('CHF 12.50').
 */
const SIGNS = { MYR: 'RM', EUR: '€', GBP: '£', USD: '$', AUD: '$', NZD: '$', CAD: '$', SGD: '$', HKD: 'HK$', TWD: 'NT$', JPY: '¥', CNY: '¥', KRW: '₩', INR: '₹', IDR: 'Rp', THB: '฿', PHP: '₱', VND: '₫', BRL: 'R$', MXN: '$', ZAR: 'R', NGN: '₦', KES: 'KSh', TRY: '₺', PLN: 'zł' };
// Language: [decimal mark, grouping mark, sign after the number].
const MONEY_MARKS = { de: [',', '.', true], fr: [',', '\u202f', true], es: [',', '.', true], it: [',', '.', true], nl: [',', '.', false], pt: [',', '.', false], id: [',', '.', false], vi: [',', '.', true], tr: [',', '.', false], pl: [',', '\u00a0', true], ar: ['.', ',', true] };
// Arabic writes Gulf and Arab currencies with their Arabic signs, after the number.
const SIGNS_AR = { SAR: 'ر.س.', AED: 'د.إ.', QAR: 'ر.ق.', KWD: 'د.ك.', BHD: 'د.ب.', OMR: 'ر.ع.', EGP: 'ج.م.', JOD: 'د.أ.', IQD: 'د.ع.', LBP: 'ل.ل.', MAD: 'د.م.', TND: 'د.ت.', DZD: 'د.ج.', LYD: 'د.ل.' };

function moneyWords(minor, currency, locale) {
  const m = L('lib_money');
  const cur = String(currency || '').toUpperCase();
  const loc = String(locale || 'en').toLowerCase();
  const lang = loc.split('-')[0];
  let marks = MONEY_MARKS[lang] || ['.', ',', false];
  if (L('lib_i18n').eastern(loc)) marks = ['٫', '٬', true];
  if (loc === 'pt-pt') marks = [',', '\u00a0', true];
  if (loc === 'de-ch') marks = ['.', '\u2019', false];
  const text = m.fromMinor(Math.round(Number(minor) || 0), cur);
  const neg = text.charAt(0) === '-';
  const parts = (neg ? text.slice(1) : text).split('.');
  const frac = m.shown(cur) === 0 ? '' : parts[1] || '';
  const whole = m.group(parts[0]).split(',').join(marks[1]);
  const num = L('lib_i18n').digits(whole + (frac !== '' ? marks[0] + frac : ''), loc);
  const sign = (lang === 'ar' && SIGNS_AR[cur]) || SIGNS[cur] || cur;
  const wordy = /^[A-Za-z]/.test(sign) && !/[$]$/.test(sign);
  const body = marks[2] ? num + ' ' + sign : sign + (wordy ? ' ' : '') + num;
  return (neg ? '-' : '') + body;
}

function esc(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * The words a guest gets, after the country's rules. o: { outlet (record),
 * channel, purpose, text, subject, guest (record or null), vars }.
 * Answers { text, subject, html, segments, problems: [{ code, message }] }.
 */
function render(app, o) {
  const util = u();
  const outlet = o.outlet;
  const business = L('lib_settings').row(app).getString('business_name') || (outlet ? outlet.getString('name') : '');
  const rule = ruleFor(outlet);
  const g = o.guest || null;
  const marketing = o.purpose === 'marketing';
  const vars = Object.assign(
    {
      business: business,
      outlet: outlet ? outlet.getString('name') : business,
      first_name: g ? L('lib_guests').firstName(g.getString('name')) : '',
      name: g ? g.getString('name') : '',
    },
    o.vars || {},
  );
  const loc = localeOf(app, outlet);
  if (typeof vars.day === 'string' && util.isDay(vars.day)) vars.day = dayWords(vars.day, loc);
  if (typeof vars.time === 'string' && util.isTime(vars.time.slice(0, 5))) vars.time = timeWords(vars.time, loc);
  // Counts (a party of 4, 25 minutes) in the locale's digits, as the day and time are.
  for (const k of Object.keys(vars)) if (typeof vars[k] === 'number') vars[k] = L('lib_i18n').digits(String(vars[k]), loc);
  const unsub = g !== null ? link(app, '/p/unsubscribe/' + g.getString('unsub_token')) : '';
  if (vars.unsubscribe_link === undefined) vars.unsubscribe_link = unsub;
  let text = fill(o.text, vars)
    .split('\n')
    .map((l) => util.squash(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const subject = util.clip(util.squash(fill(o.subject || '', vars)) || business, 200);
  const problems = [];
  if (text === '') problems.push({ code: 'empty', message: 'The message is empty.' });
  if (text !== '' && (o.channel === 'sms' || o.channel === 'whatsapp')) {
    if (marketing && text.toLowerCase().indexOf(business.toLowerCase()) < 0 && business !== '') text = business + ': ' + text;
    if (o.channel === 'sms' && rule.sms.prefix !== '' && (rule.sms.prefix_purposes || []).indexOf(o.purpose) >= 0 && text.indexOf(rule.sms.prefix) !== 0) text = rule.sms.prefix + ' ' + text;
    if (marketing && rule.opt_out.hint !== '' && text.indexOf(rule.opt_out.hint) < 0) text = text + (/[.!?]$/.test(text) ? ' ' : '. ') + rule.opt_out.hint + '.';
    if (o.channel === 'sms' && (rule.sms.no_urls || []).indexOf(o.purpose) >= 0 && hasLink(text)) problems.push({ code: 'sms_no_links', message: 'Promotional SMS in this country may not carry links. Take the link out or send by WhatsApp or email.' });
    if (o.channel === 'sms' && (rule.sms.no_phone_numbers || []).indexOf(o.purpose) >= 0 && hasPhone(text)) problems.push({ code: 'sms_no_phone_numbers', message: 'Promotional SMS in this country may not carry phone numbers.' });
  }
  let html = '';
  if (o.channel === 'email') {
    const foot = [];
    if (marketing) {
      if (unsub === '') problems.push({ code: 'public_url_needed', message: 'Marketing email needs an unsubscribe link: set the public address in Settings, Business.' });
      const addr = outlet ? [outlet.getString('name'), outlet.getString('address'), outlet.getString('city')].filter((x) => x !== '').join(', ') : business;
      foot.push(esc(business) + (addr !== '' ? ', ' + esc(addr) : ''));
      if (unsub !== '') foot.push('<a href="' + esc(unsub) + '">' + esc(L('lib_i18n').t(L('lib_i18n').outletLanguage(outlet), 'msg.unsubscribe')) + '</a>');
    }
    html =
      '<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;max-width:520px">' +
      text
        .split('\n')
        .map((l) => '<p style="margin:0 0 10px">' + esc(l) + '</p>')
        .join('') +
      (foot.length > 0 ? '<p style="margin-top:24px;font-size:12px;color:#666">' + foot.join(' &middot; ') + '</p>' : '') +
      '</div>';
    if (marketing && unsub !== '') text = text + '\n\n' + L('lib_i18n').t(L('lib_i18n').outletLanguage(outlet), 'msg.unsubscribe_line', { link: unsub });
  }
  const seg = o.channel === 'sms' ? segmentsOf(text) : { encoding: '', length: text.length, segments: 1 };
  return { text: text, subject: subject, html: html, segments: seg.segments, encoding: seg.encoding, length: seg.length, problems: problems };
}

/* --------------------------------------------------------------- costs */

/** The cost of one message ({ per_message_minor: null } when nobody set a price), in the outlet's currency. */
function costOf(app, outlet, channel, purpose, segments, s) {
  const cur = outlet ? outlet.getString('currency') : '';
  if (channel === 'email') return { per_message_minor: 0, currency: cur };
  const st = s || row(app);
  const own = ((u().jsonOf(st, 'costs', {}) || {})[outlet ? outlet.id : ''] || {});
  const rule = ruleFor(outlet).costs || {};
  const pick = (k) => (typeof own[k] === 'number' ? own[k] : rule.currency === cur && typeof rule[k] === 'number' ? rule[k] : null);
  if (channel === 'sms') {
    const per = pick('sms');
    return { per_message_minor: per === null ? null : per * Math.max(1, segments || 1), currency: cur };
  }
  return { per_message_minor: pick(purpose === 'marketing' ? 'whatsapp_marketing' : 'whatsapp_utility'), currency: cur };
}

/** Contract: the cost of `count` messages (cost_minor null when a price is not set). */
function costPreview(app, o) {
  const outlet = outletRec(app, o.outlet);
  const c = costOf(app, outlet, o.channel, o.purpose || 'marketing', o.segments || 1);
  return { cost_minor: c.per_message_minor === null ? null : c.per_message_minor * (o.count || 0), currency: c.currency, per_message_minor: c.per_message_minor };
}

/** The first day (UTC instant) of this month in the business's first outlet zone. */
function monthStartIso(app) {
  const util = u();
  const zone = util.zoneOf(app, '');
  const first = util.today(app).slice(0, 8) + '01';
  return new Date(util.utcOf(zone, first, '00:00')).toISOString().replace('T', ' ');
}

/** Marketing spend this month in a currency (sent and waiting to send). */
function monthSpend(app, currency) {
  return u().one(app, "SELECT CAST(COALESCE(SUM(cost_minor), 0) AS INTEGER) AS n FROM messages WHERE purpose = 'marketing' AND status IN ('sent', 'queued') AND currency = {:c} AND created >= {:m}", { n: 0 }, { c: currency, m: monthStartIso(app) }).n;
}

/** The monthly cap (settings guards), what is spent and what is left, in the business currency. */
function budget(app) {
  const g = L('lib_settings').guards(app);
  const cur = L('lib_settings').row(app).getString('reporting_currency');
  const spent = monthSpend(app, cur);
  const cap = g.campaign_budget_minor_month;
  return { cap_minor: cap, spent_minor: spent, left_minor: cap === null ? null : Math.max(0, cap - spent), currency: cur };
}

/* ---------------------------------------------------------------- send */

function view(r) {
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    guest: r.getString('guest'),
    channel: r.getString('channel'),
    to: r.getString('to'),
    purpose: r.getString('purpose'),
    template: r.getString('template'),
    subject: r.getString('subject'),
    body: r.getString('body'),
    status: r.getString('status'),
    error: r.getString('error'),
    provider: r.getString('provider'),
    provider_ref: r.getString('provider_ref'),
    cost_minor: r.getInt('cost_minor'),
    currency: r.getString('currency'),
    segments: r.getInt('segments'),
    campaign: r.getString('campaign'),
    journey: r.getString('journey'),
    ref_collection: r.getString('ref_collection'),
    ref_id: r.getString('ref_id'),
    scheduled_for: r.getString('scheduled_for'),
    sent_at: r.getString('sent_at'),
    attempts: r.getInt('attempts'),
    created: r.getString('created'),
  };
}

function addressOf(g, channel) {
  if (g === null) return '';
  return channel === 'email' ? g.getString('email') : g.getString('phone');
}

/** Is a guest's consent granted for a channel and purpose (transactional needs none)? */
function consented(g, channel, purpose) {
  if (purpose === 'transactional') return true;
  if (g === null) return false;
  const c = u().jsonOf(g, 'consent', {}) || {};
  return c[channel + ':' + purpose] === 'granted';
}

function block(app, rec, code, message) {
  rec.set('status', 'blocked');
  rec.set('error', u().clip(code + (message ? ': ' + message : ''), 300));
  rec.set('cost_minor', 0);
  app.save(rec);
  return rec;
}

/**
 * Contract: send a message to a guest or an address. Answers the message
 * (status sent, queued, failed or blocked; `error` names why). opts.queue:
 * only queue it (the minute job delivers it).
 */
function send(app, o, opts) {
  const util = u();
  const op = opts || {};
  const channel = o.channel;
  const purpose = o.purpose || 'transactional';
  if (CHANNELS.indexOf(channel) < 0) throw util.fail(400, 'channel is sms, whatsapp or email.', 'invalid_param', { param: 'channel' });
  if (PURPOSES.indexOf(purpose) < 0) throw util.fail(400, 'purpose is transactional, feedback or marketing.', 'invalid_param', { param: 'purpose' });
  const outlet = outletRec(app, o.outlet || '');
  let g = null;
  if (o.guest) {
    g = typeof o.guest === 'string' ? util.byId(app, 'guests', o.guest) : o.guest;
    if (g !== null && g.getString('merged_into') !== '') g = util.byId(app, 'guests', g.getString('merged_into'));
  }
  const tpl = o.template && TEMPLATES[o.template] ? templateWords(outlet, o.template) : null;
  const tplText = tpl === null ? '' : tpl.bare && !(Number((o.vars || {}).quote) > 0) ? tpl.bare : tpl.text;
  const text = o.text !== undefined && o.text !== null && o.text !== '' ? o.text : tplText;
  const s = row(app);
  const rec = util.newRecord(app, 'messages');
  rec.set('outlet', outlet ? outlet.id : '');
  if (g !== null) rec.set('guest', g.id);
  rec.set('channel', channel);
  rec.set('purpose', purpose);
  rec.set('template', util.clip(o.template || '', 80));
  rec.set('status', 'queued');
  rec.set('currency', outlet ? outlet.getString('currency') : '');
  if (o.campaign) rec.set('campaign', o.campaign);
  rec.set('journey', util.clip(o.journey || '', 30));
  rec.set('ref_collection', util.clip(o.ref_collection || '', 40));
  rec.set('ref_id', util.clip(o.ref_id || '', 80));
  rec.set('by_name', util.clip(o.by_name || '', 120));
  rec.set('attempts', 0);
  let to = String(o.to || '').trim();
  if (to === '') to = addressOf(g, channel);
  else if (channel === 'email') to = L('lib_guests').normEmail(to);
  else to = L('lib_guests').normPhone(to, outlet ? outlet.getString('country') : '');
  rec.set('to', to);
  const words = render(app, { outlet: outlet, channel: channel, purpose: purpose, text: text, subject: o.subject || (tpl ? tpl.subject : ''), guest: g, vars: o.vars || {} });
  rec.set('body', util.clip(words.text, 4000));
  rec.set('subject', words.subject);
  rec.set('segments', words.segments);
  const cost = costOf(app, outlet, channel, purpose, words.segments, s);
  rec.set('cost_minor', cost.per_message_minor || 0);
  rec.set('provider', channel === 'email' ? 'smtp' : channel === 'sms' ? providersOf(s).sms.provider : providersOf(s).whatsapp.provider);
  app.save(rec);
  if (text === '') return view(block(app, rec, 'no_template', 'Unknown template ' + (o.template || '') + ' and no text'));
  if (g !== null && g.getBool('deleted')) return view(block(app, rec, 'guest_deleted'));
  if (!consented(g, channel, purpose)) return view(block(app, rec, 'no_consent', 'No ' + purpose + ' consent for ' + channel));
  if (to === '') return view(block(app, rec, 'no_address', 'No ' + (channel === 'email' ? 'email address' : 'phone number')));
  if (words.problems.length > 0) return view(block(app, rec, words.problems[0].code, words.problems[0].message));
  if (!ready(app, channel, s)) return view(block(app, rec, 'no_provider', 'No ' + channel + ' provider is set up'));
  const due = nextOpen(app, outlet, windowFor(app, outlet, channel, purpose, s), Date.now());
  rec.set('scheduled_for', new Date(due).toISOString().replace('T', ' '));
  app.save(rec);
  if (due > Date.now() + 1000 || op.queue === true) return view(rec);
  return view(deliver(app, rec, s, words.html));
}

/** Hand a queued message to its provider. */
function deliver(app, rec, settingsRec, html) {
  const util = u();
  const s = settingsRec || row(app);
  const pr = providersOf(s);
  const channel = rec.getString('channel');
  rec.set('attempts', rec.getInt('attempts') + 1);
  let res;
  if (channel === 'sms') res = P().twilioSend(pr.sms, keyOf(app, s, 'sms_token'), rec.getString('to'), rec.getString('body'));
  else if (channel === 'whatsapp') {
    const t = rec.getString('purpose') === 'marketing' ? pr.whatsapp.templates.marketing : pr.whatsapp.templates.utility;
    if (!t || !t.name) res = { ok: false, error: 'No WhatsApp template is set for ' + (rec.getString('purpose') === 'marketing' ? 'marketing' : 'service') + ' messages' };
    else res = P().metaSend(pr.whatsapp, keyOf(app, s, 'whatsapp_token'), rec.getString('to').replace('+', ''), t.name, t.language || 'en', rec.getString('body').split('\n').join(' '));
  } else {
    const body = html || '<div style="font-family:system-ui,sans-serif">' + rec.getString('body').split('\n').map((l) => '<p>' + esc(l) + '</p>').join('') + '</div>';
    res = P().emailSend(app, { name: pr.email.from_name || L('lib_settings').row(app).getString('business_name'), address: pr.email.from_address }, rec.getString('to'), rec.getString('subject'), body, rec.getString('body'));
  }
  if (res.ok) {
    rec.set('status', 'sent');
    rec.set('provider_ref', util.clip(res.ref || '', 120));
    rec.set('sent_at', util.nowIso());
    rec.set('error', '');
    if (channel === 'sms' && res.segments > 0 && res.segments !== rec.getInt('segments')) {
      const per = rec.getInt('segments') > 0 ? Math.round(rec.getInt('cost_minor') / rec.getInt('segments')) : 0;
      rec.set('segments', res.segments);
      rec.set('cost_minor', per * res.segments);
    }
  } else {
    rec.set('status', 'failed');
    rec.set('cost_minor', 0);
    rec.set('error', util.clip(res.error || 'failed', 300));
  }
  app.save(rec);
  return rec;
}

/**
 * The minute job: queued messages that are due go out (oldest first, up to
 * 120 a minute). Consent and the window are checked again now: a guest who
 * said no since is not messaged.
 */
function deliverDue(app) {
  const util = u();
  const s = row(app);
  const now = new Date().toISOString().replace('T', ' ');
  const ids = util.rows(app, "SELECT id FROM messages WHERE status = 'queued' AND scheduled_for != '' AND scheduled_for <= {:n} ORDER BY scheduled_for LIMIT 120", { id: '' }, { n: now });
  let sent = 0;
  for (const r of ids) {
    const rec = util.byId(app, 'messages', r.id);
    if (rec === null || rec.getString('status') !== 'queued') continue;
    const purpose = rec.getString('purpose');
    const channel = rec.getString('channel');
    const g = rec.getString('guest') !== '' ? util.byId(app, 'guests', rec.getString('guest')) : null;
    if (g !== null && g.getBool('deleted')) {
      block(app, rec, 'guest_deleted');
      continue;
    }
    if (!consented(g, channel, purpose)) {
      block(app, rec, 'no_consent', 'Consent was withdrawn before sending');
      continue;
    }
    if (!ready(app, channel, s)) {
      block(app, rec, 'no_provider', 'No ' + channel + ' provider is set up');
      continue;
    }
    const outlet = outletRec(app, rec.getString('outlet'));
    const due = nextOpen(app, outlet, windowFor(app, outlet, channel, purpose, s), Date.now());
    if (due > Date.now() + 1000) {
      rec.set('scheduled_for', new Date(due).toISOString().replace('T', ' '));
      app.save(rec);
      continue;
    }
    let html = '';
    if (channel === 'email') html = render(app, { outlet: outlet, channel: channel, purpose: purpose, text: rec.getString('body').split('\n\nUnsubscribe: ')[0], subject: rec.getString('subject'), guest: g, vars: {} }).html;
    deliver(app, rec, s, html);
    sent++;
  }
  return sent;
}

/* ------------------------------------------------------ replies (SMS) */

/** Every 5 minutes: replies to our Twilio number; an opt-out word revokes SMS consent at once. */
function syncInbound(app) {
  const util = u();
  const s = row(app);
  if (!ready(app, 'sms', s)) return 0;
  const pr = providersOf(s);
  const opt = optionsOf(s);
  const since = opt.inbound_at !== '' ? opt.inbound_at.slice(0, 10) : util.dayAdd(util.today(app), -1);
  const r = P().twilioInbound(pr.sms, keyOf(app, s, 'sms_token'), since);
  if (!r.ok) return 0;
  let last = opt.inbound_at;
  let n = 0;
  for (const m of r.replies) {
    const at = m.at !== '' && !Number.isNaN(Date.parse(m.at)) ? new Date(Date.parse(m.at)).toISOString() : '';
    if (at !== '' && opt.inbound_at !== '' && at <= opt.inbound_at) continue;
    const phone = L('lib_guests').normPhone(m.from, '');
    if (phone !== '') n += L('lib_guests_consent').replyFrom(app, phone, 'sms', m.body, 'SMS reply').revoked;
    if (at > last) last = at;
  }
  const o = util.jsonOf(s, 'options', {}) || {};
  o.inbound_at = last;
  s.set('options', o);
  app.save(s);
  return n;
}

/* ----------------------------------------------------------------- ops */

/** messaging.get: providers (never their keys), windows, prices, the budget and each outlet country's rules. */
function getOp(ctx) {
  const util = u();
  const app = ctx.app;
  const s = row(app);
  const pr = providersOf(s);
  const sec = util.jsonOf(s, 'secrets', {}) || {};
  let smtp = { on: false, host: '', port: 587, username: '', tls: false, sender_name: '', sender_address: '' };
  try {
    const st = app.settings();
    const on = st.smtp.enabled === true && String(st.smtp.host || '') !== '';
    smtp = { on: on, host: on ? String(st.smtp.host || '') : '', port: Number(st.smtp.port || 587), username: String(st.smtp.username || ''), tls: st.smtp.tls === true, sender_name: String(st.meta.senderName || ''), sender_address: String(st.meta.senderAddress || '') };
  } catch {
    /* mail settings unreadable: shown as off */
  }
  const windows = util.jsonOf(s, 'windows', {}) || {};
  const costs = util.jsonOf(s, 'costs', {}) || {};
  const list = util.findMany(app, 'outlets', 'active = true', 'sort,created', 0).filter((o) => L('lib_auth').inScope(ctx, o.id));
  return {
    providers: {
      email: { on: pr.email.on === true, from_name: pr.email.from_name, from_address: pr.email.from_address, smtp: smtp, ready: ready(app, 'email', s) },
      sms: { provider: pr.sms.provider, account: pr.sms.account, from: pr.sms.from, key_set: !!sec.sms_token, ready: ready(app, 'sms', s) },
      whatsapp: { provider: pr.whatsapp.provider, phone_number_id: pr.whatsapp.phone_number_id, business_id: pr.whatsapp.business_id, templates: pr.whatsapp.templates, key_set: !!sec.whatsapp_token, ready: ready(app, 'whatsapp', s) },
    },
    outlets: list.map((o) => {
      const rule = ruleFor(o);
      const own = windows[o.id] || DEFAULT_WINDOW;
      const c = costs[o.id] || {};
      const rc = rule.costs || {};
      const same = rc.currency === o.getString('currency');
      return {
        id: o.id,
        name: o.getString('name'),
        country: o.getString('country'),
        currency: o.getString('currency'),
        window: { from: own.from || DEFAULT_WINDOW.from, to: own.to || DEFAULT_WINDOW.to },
        legal_window: rule.window,
        costs: { sms: typeof c.sms === 'number' ? c.sms : null, whatsapp_marketing: typeof c.whatsapp_marketing === 'number' ? c.whatsapp_marketing : null, whatsapp_utility: typeof c.whatsapp_utility === 'number' ? c.whatsapp_utility : null },
        default_costs: { sms: same ? rc.sms : null, whatsapp_marketing: same ? rc.whatsapp_marketing : null, whatsapp_utility: same ? rc.whatsapp_utility : null },
        rules: { sms_prefix: rule.sms.prefix, no_links: rule.sms.no_urls, opt_out_words: rule.opt_out.words, opt_out_hint: rule.opt_out.hint, basis: rule.basis, honour_days: rule.honour_days, verified: rule.verified, sources: rule.sources, notes: rule.notes },
      };
    }),
    options: (() => {
      const op = optionsOf(s);
      return { low_at: op.low_at, gap_days: op.gap_days };
    })(),
    budget: budget(app),
    public_base_url: baseUrl(app),
  };
}

function hhmm(v, name) {
  const util = u();
  if (!util.isTime(String(v || ''))) throw util.fail(400, name + ' is a time HH:MM, e.g. 09:00.', 'invalid_param', { param: 'windows' });
  return String(v);
}

/** messaging.save: providers (no keys), send windows and prices per outlet, the low score mark and the gap between marketing messages. */
function saveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = row(app);
  const pr = providersOf(s);
  const changed = [];
  if (util.has(p, 'email')) {
    const e = util.obj(p, 'email');
    util.keysOnly(e, ['on', 'from_name', 'from_address', 'smtp'], 'email');
    if (e.on !== undefined) pr.email.on = e.on === true;
    if (e.from_name !== undefined) pr.email.from_name = util.clip(util.squash(e.from_name), 120);
    if (e.from_address !== undefined) {
      const a = L('lib_guests').normEmail(e.from_address);
      if (String(e.from_address || '') !== '' && a === '') throw util.fail(400, 'The sender address is not an email address.', 'invalid_param', { param: 'email' });
      pr.email.from_address = a;
    }
    if (e.smtp !== undefined) {
      const m = e.smtp || {};
      util.keysOnly(m, ['host', 'port', 'username', 'password', 'tls'], 'email.smtp');
      const st = app.settings();
      st.smtp.enabled = String(m.host || '') !== '';
      st.smtp.host = util.clip(String(m.host || ''), 200);
      st.smtp.port = Number(m.port || 587);
      st.smtp.username = util.clip(String(m.username || ''), 200);
      if (m.password !== undefined && String(m.password) !== '') st.smtp.password = String(m.password);
      st.smtp.tls = m.tls === true;
      if (pr.email.from_address !== '') st.meta.senderAddress = pr.email.from_address;
      if (pr.email.from_name !== '') st.meta.senderName = pr.email.from_name;
      app.save(st);
    }
    changed.push('email');
  }
  if (util.has(p, 'sms')) {
    const m = util.obj(p, 'sms');
    util.keysOnly(m, ['provider', 'account', 'from'], 'sms');
    if (m.provider !== undefined) {
      if (['none', 'twilio'].indexOf(m.provider) < 0) throw util.fail(400, 'sms.provider is twilio or none.', 'invalid_param', { param: 'sms' });
      pr.sms.provider = m.provider;
    }
    if (m.account !== undefined) pr.sms.account = util.clip(String(m.account || '').trim(), 64);
    if (m.from !== undefined) {
      const f = String(m.from || '').trim();
      pr.sms.from = f.indexOf('MG') === 0 ? util.clip(f, 64) : f === '' ? '' : L('lib_guests').normPhone(f, '') || util.clip(f, 11);
    }
    changed.push('sms');
  }
  if (util.has(p, 'whatsapp')) {
    const w = util.obj(p, 'whatsapp');
    util.keysOnly(w, ['provider', 'phone_number_id', 'business_id', 'templates'], 'whatsapp');
    if (w.provider !== undefined) {
      if (['none', 'meta'].indexOf(w.provider) < 0) throw util.fail(400, 'whatsapp.provider is meta or none.', 'invalid_param', { param: 'whatsapp' });
      pr.whatsapp.provider = w.provider;
    }
    if (w.phone_number_id !== undefined) pr.whatsapp.phone_number_id = util.clip(String(w.phone_number_id || '').trim(), 40);
    if (w.business_id !== undefined) pr.whatsapp.business_id = util.clip(String(w.business_id || '').trim(), 40);
    if (w.templates !== undefined) {
      const t = w.templates || {};
      for (const k of ['marketing', 'utility']) {
        if (t[k] === undefined) continue;
        pr.whatsapp.templates[k] = { name: util.clip(String(t[k].name || '').trim(), 120), language: util.clip(String(t[k].language || 'en').trim(), 12) };
      }
    }
    changed.push('whatsapp');
  }
  s.set('providers', pr);
  if (util.has(p, 'windows')) {
    const all = util.jsonOf(s, 'windows', {}) || {};
    const raw = util.obj(p, 'windows');
    for (const k of Object.keys(raw)) {
      const o = L('lib_outlets').ref(app, k);
      L('lib_outlets').mustSee(ctx, o.id);
      const from = hhmm(raw[k].from, 'from');
      const to = hhmm(raw[k].to, 'to');
      if (to <= from) throw util.fail(400, 'A send window ends after it starts.', 'invalid_param', { param: 'windows' });
      all[o.id] = { from: from, to: to };
    }
    s.set('windows', all);
    changed.push('windows');
  }
  if (util.has(p, 'costs')) {
    const all = util.jsonOf(s, 'costs', {}) || {};
    const raw = util.obj(p, 'costs');
    for (const k of Object.keys(raw)) {
      const o = L('lib_outlets').ref(app, k);
      const c = raw[k] || {};
      const out = {};
      for (const f of ['sms', 'whatsapp_marketing', 'whatsapp_utility']) {
        if (c[f] === null || c[f] === undefined || c[f] === '') continue;
        const n = Number(c[f]);
        if (!Number.isInteger(n) || n < 0) throw util.fail(400, 'Prices are whole minor units (cents, sen), e.g. 8.', 'invalid_param', { param: 'costs' });
        out[f] = n;
      }
      all[o.id] = out;
    }
    s.set('costs', all);
    changed.push('prices');
  }
  if (util.has(p, 'options')) {
    const o = util.jsonOf(s, 'options', {}) || {};
    const raw = util.obj(p, 'options');
    util.keysOnly(raw, ['low_at', 'gap_days'], 'options');
    if (raw.low_at !== undefined) {
      const n = Number(raw.low_at);
      if (!Number.isInteger(n) || n < 1 || n > 4) throw util.fail(400, 'low_at is a score from 1 to 4.', 'invalid_param', { param: 'options' });
      o.low_at = n;
    }
    if (raw.gap_days !== undefined) {
      const n = Number(raw.gap_days);
      if (!Number.isInteger(n) || n < 0 || n > 60) throw util.fail(400, 'gap_days is 0 to 60 days.', 'invalid_param', { param: 'options' });
      o.gap_days = n;
    }
    s.set('options', o);
    changed.push('options');
  }
  app.save(s);
  L('lib_audit').note(ctx, { collection: 'messaging_settings', record: s.id, summary: 'Messaging settings saved (' + changed.join(', ') + ')' });
  return getOp(ctx);
}

/** messaging.set-key: a provider's secret key (Twilio auth token, Meta access token), sealed; empty removes it. Never shown again. */
function setKeyOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const which = util.oneOf(p, 'channel', ['sms', 'whatsapp'], '');
  if (which === '') throw util.fail(400, 'channel is sms or whatsapp.', 'missing_param', { param: 'channel' });
  const key = util.str(p, 'key', '');
  if (key.length > 1000) throw util.fail(400, 'That key is too long.', 'invalid_param', { param: 'key' });
  const s = row(app);
  const sec = util.jsonOf(s, 'secrets', {}) || {};
  const name = which === 'sms' ? 'sms_token' : 'whatsapp_token';
  if (key === '') delete sec[name];
  else sec[name] = L('lib_seal').seal(app, key);
  s.set('secrets', sec);
  app.save(s);
  L('lib_audit').note(ctx, { collection: 'messaging_settings', record: s.id, summary: (key === '' ? 'Removed the ' : 'Saved the ') + (which === 'sms' ? 'SMS' : 'WhatsApp') + ' key' });
  return { channel: which, key_set: key !== '', ready: ready(app, which, s) };
}

/** messaging.test: one test message to an address now; answers what happened. */
function testOp(ctx, p) {
  const util = u();
  const channel = util.oneOf(p, 'channel', CHANNELS, '');
  if (channel === '') throw util.fail(400, 'channel is sms, whatsapp or email.', 'missing_param', { param: 'channel' });
  const to = util.req(p, 'to');
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const m = send(ctx.app, { outlet: outlet.id, channel: channel, to: to, purpose: 'transactional', template: 'test', by_name: ctx.name || '' });
  L('lib_audit').note(ctx, { collection: 'messages', record: m.id, summary: 'Test ' + channel + ' to ' + m.to + ': ' + m.status });
  return { message: m };
}

/** messaging.preview: the words a guest would get (prefix, sender, opt-out line), the SMS parts and the price, with any rule it breaks. */
function previewOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const channel = util.oneOf(p, 'channel', CHANNELS, 'sms');
  const purpose = util.oneOf(p, 'purpose', PURPOSES, 'marketing');
  const g = util.str(p, 'guest', '') !== '' ? L('lib_guests').ref(app, util.str(p, 'guest', '')) : null;
  const r = render(app, { outlet: outlet, channel: channel, purpose: purpose, text: util.text(p, 'text', 1600, ''), subject: util.text(p, 'subject', 200, ''), guest: g, vars: g === null ? { first_name: 'Sam', name: 'Sam' } : {} });
  const c = costOf(app, outlet, channel, purpose, r.segments);
  const isReady = ready(app, channel);
  const out = { text: r.text, subject: r.subject, segments: r.segments, encoding: r.encoding, length: r.length, problems: r.problems, per_message_minor: c.per_message_minor, currency: c.currency, window: windowFor(app, outlet, channel, purpose), ready: isReady };
  // Your AI agent reads why it is not ready, why there is no price, and which words fill in only on a send.
  if (ctx.isAgent) {
    const name = channel === 'email' ? 'Email' : channel === 'sms' ? 'SMS' : 'WhatsApp';
    if (!isReady) util.note(ctx, name + ' is not set up in Messaging (an owner does it in Settings): nothing goes out until it is.');
    if (c.per_message_minor === null && channel !== 'email') util.note(ctx, 'No price per ' + name + ' message is set, so a campaign cost shows as unknown.');
    if (util.text(p, 'text', 1600, '').indexOf('{day}') >= 0) util.note(ctx, '{day} fills in from a campaign (campaigns.save); a preview without one leaves it empty.');
  }
  return out;
}

/** messages.list: sent, queued, failed and blocked messages, newest first (filters: guest, campaign, status, channel). */
function listOp(ctx, p) {
  const util = u();
  const where = [];
  const bind = {};
  const add = (f, k) => {
    const v = util.str(p, k, '');
    if (v !== '') {
      where.push(f + ' = {:' + k + '}');
      bind[k] = v;
    }
  };
  add('guest', 'guest');
  add('campaign', 'campaign');
  add('status', 'status');
  add('channel', 'channel');
  add('purpose', 'purpose');
  const sc = L('lib_auth').scope(ctx);
  if (sc.length > 0) where.push('(' + sc.map((x, i) => ((bind['s' + i] = x), 'outlet = {:s' + i + '}')).join(' || ') + ')');
  const pg = util.page(p, 50, 500);
  const w = where.length > 0 ? where.join(' && ') : '1=1';
  const rows = util.findMany(ctx.app, 'messages', w, '-created', pg.limit + pg.offset, bind).slice(pg.offset);
  return { messages: rows.map(view) };
}

/** messages.retry: send a failed or blocked message again (the rules and consent are checked again). */
function retryOp(ctx, p) {
  const util = u();
  const rec = util.byId(ctx.app, 'messages', util.req(p, 'message'));
  if (rec === null) throw util.fail(404, 'No such message.', 'not_found');
  if (['failed', 'blocked'].indexOf(rec.getString('status')) < 0) throw util.fail(409, 'Only a failed or blocked message is sent again.', 'conflict');
  const m = send(ctx.app, { outlet: rec.getString('outlet'), guest: rec.getString('guest') || null, channel: rec.getString('channel'), to: rec.getString('guest') === '' ? rec.getString('to') : '', purpose: rec.getString('purpose'), text: rec.getString('body').split('\n\nUnsubscribe: ')[0], subject: rec.getString('subject'), campaign: rec.getString('campaign'), journey: rec.getString('journey'), ref_collection: rec.getString('ref_collection'), ref_id: rec.getString('ref_id'), template: rec.getString('template'), by_name: ctx.name || '' });
  L('lib_audit').note(ctx, { collection: 'messages', record: m.id, summary: 'Sent a message again: ' + m.status });
  return { message: m };
}

module.exports = {
  CHANNELS: CHANNELS,
  PURPOSES: PURPOSES,
  TEMPLATES: TEMPLATES,
  row: row,
  providersOf: providersOf,
  optionsOf: optionsOf,
  ready: ready,
  ruleFor: ruleFor,
  outletRec: outletRec,
  windowFor: windowFor,
  nextOpen: nextOpen,
  segmentsOf: segmentsOf,
  hasLink: hasLink,
  hasPhone: hasPhone,
  link: link,
  baseUrl: baseUrl,
  render: render,
  dayWords: dayWords,
  timeWords: timeWords,
  moneyWords: moneyWords,
  localeOf: localeOf,
  costOf: costOf,
  costPreview: costPreview,
  monthSpend: monthSpend,
  budget: budget,
  consented: consented,
  view: view,
  send: send,
  deliver: deliver,
  deliverDue: deliverDue,
  syncInbound: syncInbound,
  getOp: getOp,
  saveOp: saveOp,
  setKeyOp: setKeyOp,
  testOp: testOp,
  previewOp: previewOp,
  listOp: listOp,
  retryOp: retryOp,
};
