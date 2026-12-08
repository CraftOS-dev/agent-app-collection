// Messaging rules by country (guests-reach builder), read by lib_messaging.js.
// Plain data, keyed by the outlet's country code. Every value either comes from
// the research notes (verified: true, with a source) or is marked verified: false.
//
//   dial            the country calling code (E.164 without the plus)
//   trunk           the national trunk prefix dropped before the calling code ('' when none)
//   national_len    digits of a national number after the trunk prefix (for a light check)
//   window          { from, to, channels, purposes }: the legal send window in the guest's
//                   local time (the outlet's), or null when the law sets none
//   sms             { prefix, prefix_purposes, no_urls, no_phone_numbers }: what a commercial
//                   SMS must start with and may not contain (lists of purposes)
//   opt_out         { words, hint }: replies that revoke consent when the whole reply is one of
//                   them, and the line every marketing SMS or WhatsApp message ends with
//   consent         'opt_in': marketing needs a recorded yes per channel (Restaurant OS asks for
//                   it everywhere); `basis` says what the local law adds
//   honour_days     revocations must be honoured within this many days (Restaurant OS honours
//                   them at once; shown for reference)
//   costs           estimated cost per message in minor units of `currency` (null = not known;
//                   the owner sets prices in Messaging)
//
// A country missing here uses DEFAULT.

const SRC_TCPA = { title: 'Carlton Fields: mastering the new TCPA opt-out rules', url: 'https://www.carltonfields.com/insights/publications/2025/mastering-the-new-tcpa-opt-out-regulations', retrieved: '2026-11-17' };
const SRC_MY_SMS = { title: 'Twilio: Malaysia SMS guidelines', url: 'https://www.twilio.com/en-us/guidelines/my/sms', retrieved: '2026-11-17' };
const SRC_MY_SMS2 = { title: 'Sent.dm: Malaysia SMS guidance', url: 'https://www.sent.dm/resources/my-sms-guidance', retrieved: '2026-11-17' };
const SRC_MY_WA = { title: 'respond.io: WhatsApp API pricing in Malaysia', url: 'https://respond.io/blog/whatsapp-api-pricing-malaysia', retrieved: '2026-11-17' };
const SRC_PECR = { title: 'ICO: electronic mail marketing (PECR)', url: 'https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guide-to-pecr/electronic-and-telephone-marketing/electronic-mail-marketing/', retrieved: '2026-11-17' };
const SRC_LAW25 = { title: 'CMA: navigating Quebec Law 25', url: 'https://www.thecma.ca/topic/articles/2024/07/30/navigating-quebec-law-25--a-guide-for-marketers', retrieved: '2026-11-17' };

const STOP = ['STOP', 'UNSUBSCRIBE'];
const HINT = 'Reply STOP to opt out';

function rule(dial, trunk, len, extra) {
  return Object.assign(
    {
      dial: dial,
      trunk: trunk,
      national_len: len,
      window: null,
      sms: { prefix: '', prefix_purposes: [], no_urls: [], no_phone_numbers: [] },
      opt_out: { words: STOP, hint: HINT },
      consent: 'opt_in',
      basis: '',
      honour_days: null,
      costs: { currency: '', sms: null, whatsapp_marketing: null, whatsapp_utility: null, email: 0 },
      verified: false,
      sources: [],
      notes: [],
    },
    extra || {},
  );
}

const DEFAULT = rule('', '0', null, { notes: ['No country rules: marketing needs a recorded yes per channel and ends with an opt-out line.'] });

module.exports = {
  DEFAULT: DEFAULT,
  rules: {
    AE: rule('971', '0', 9),
    AU: rule('61', '0', 9, { basis: 'Spam Act: consent, sender identification and a working unsubscribe.', notes: ['The Spam Act was not researched in the notes; the basis is general knowledge.'] }),
    BR: rule('55', '0', 11, { opt_out: { words: ['SAIR', 'PARAR', 'STOP'], hint: 'Responda SAIR para sair' } }),
    CA: rule('1', '1', 10, {
      basis: 'CASL consent and an unsubscribe in every message; Quebec Law 25 expects express consent.',
      honour_days: 10,
      sources: [SRC_LAW25],
      notes: ['CASL unsubscribe timing (10 business days) is general knowledge, not from the notes.'],
    }),
    CN: rule('86', '0', 11),
    DE: rule('49', '0', null, { opt_out: { words: ['STOP', 'ABMELDEN'], hint: 'Antworte STOP zum Abmelden' }, basis: 'GDPR and ePrivacy opt-in.' }),
    ES: rule('34', '', 9, { opt_out: { words: ['BAJA', 'STOP'], hint: 'Responde BAJA para darte de baja' }, basis: 'GDPR and ePrivacy opt-in.' }),
    FR: rule('33', '0', 9, { opt_out: { words: ['STOP'], hint: 'STOP au numero indique' }, basis: 'GDPR and ePrivacy opt-in.' }),
    GB: rule('44', '0', 10, { basis: 'PECR: opt-in, or the soft opt-in for your own customers only; a simple way to opt out in every message.', verified: true, sources: [SRC_PECR] }),
    HK: rule('852', '', 8),
    ID: rule('62', '0', null, { opt_out: { words: ['STOP', 'BERHENTI'], hint: 'Balas STOP untuk berhenti' } }),
    IE: rule('353', '0', 9, { basis: 'GDPR and ePrivacy opt-in.' }),
    IN: rule('91', '0', 10, { basis: 'DPDP: consent notice; core duties from May 2027.' }),
    IT: rule('39', '', null, { basis: 'GDPR and ePrivacy opt-in.' }),
    JP: rule('81', '0', 10),
    KE: rule('254', '0', 9),
    KR: rule('82', '0', null),
    MX: rule('52', '', 10, { opt_out: { words: ['BAJA', 'ALTO', 'STOP'], hint: 'Responde BAJA para no recibir mensajes' } }),
    MY: rule('60', '0', null, {
      window: { from: '08:00', to: '20:00', channels: ['sms'], purposes: ['marketing', 'feedback'] },
      sms: { prefix: 'RM0.00', prefix_purposes: ['marketing'], no_urls: ['marketing'], no_phone_numbers: ['marketing'] },
      opt_out: { words: ['STOP', 'BERHENTI', 'UNSUBSCRIBE'], hint: HINT },
      basis: 'Explicit opt-in for marketing; promotional SMS start with RM0.00, carry no links or phone numbers, and go out between 8:00 and 20:00.',
      costs: { currency: 'MYR', sms: null, whatsapp_marketing: 35, whatsapp_utility: 6, email: 0 },
      verified: true,
      sources: [SRC_MY_SMS, SRC_MY_SMS2, SRC_MY_WA],
      notes: ['WhatsApp from 1 Oct 2026: marketing RM0.3467, utility RM0.0564 per delivered message (rounded up to whole sen).', 'BERHENTI is the Malay word for stop; not from the notes.'],
    }),
    NG: rule('234', '0', 10),
    NL: rule('31', '0', 9, { basis: 'GDPR and ePrivacy opt-in.' }),
    NZ: rule('64', '0', null),
    PH: rule('63', '0', 10),
    SA: rule('966', '0', 9),
    SG: rule('65', '', 8),
    TH: rule('66', '0', 9),
    TW: rule('886', '0', 9),
    US: rule('1', '1', 10, {
      window: { from: '08:00', to: '21:00', channels: ['sms', 'whatsapp'], purposes: ['marketing'] },
      opt_out: { words: ['STOP', 'QUIT', 'END', 'REVOKE', 'OPT OUT', 'CANCEL', 'UNSUBSCRIBE'], hint: HINT },
      basis: 'TCPA: prior express written consent for marketing texts; a revocation by any reasonable means is honoured within 10 days.',
      honour_days: 10,
      verified: false,
      sources: [SRC_TCPA],
      notes: ['The opt-out words and the 10-day rule are cited; the 8:00 to 21:00 quiet hours are the federal TCPA rule, not from the notes (some states are stricter).'],
    }),
    VN: rule('84', '0', 9),
    ZA: rule('27', '0', 9),
  },
};
