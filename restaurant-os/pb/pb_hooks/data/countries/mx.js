// Mexico country data for HR OS (packs-west).

module.exports = {
  code: 'MX',
  name: 'Mexico',
  currency: 'MXN',
  timezone: 'America/Mexico_City',
  timezones: [
    'America/Mexico_City',
    'America/Cancun',
    'America/Monterrey',
    'America/Chihuahua',
    'America/Hermosillo',
    'America/Tijuana'
  ],
  date_format: 'DD/MM/YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [
    { code: 'curp', label: 'CURP', mask: 'last3', pattern: '^[A-Z0-9]{18}$' },
    { code: 'rfc', label: 'RFC', mask: 'last3', pattern: '^[A-Z&]{3,4}\\d{6}[A-Z0-9]{3}$' },
    { code: 'nss', label: 'Numero de Seguridad Social (IMSS)', mask: 'last3', pattern: '^\\d{11}$' }
  ],
  packs: ['generic'],
  bank_formats: ['generic_csv'],
  schedule: { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', break_min: 60 },
  holidays: [],
  sources: [
    {
      title: 'ISO 4217 currency and IANA time zone database identifiers; national identifier formats',
      url: 'https://www.iso.org/iso-4217-currency-codes.html',
      retrieved: '2026-11-04',
      note: 'Metadata only; no statutory rates, leave minimums or holidays were researched.'
    }
  ],
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). ISR, IMSS, INFONAVIT and CFDI nomina are not built in.',
  restaurant: {
    "verified": false,
    "sources": [
      {
        "title": "El Imparcial: PROFECO, tips are voluntary",
        "url": "https://www.elimparcial.com/mexico/2025/12/26/profeco-recuerda-que-la-propina-en-restaurantes-bares-y-cafes-es-voluntaria-y-no-puede-cobrarse-sin-consentimiento-del-cliente-advierte-sobre-practicas-abusivas-y-como-denunciar/",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "IVA",
        "label": "IVA 16%",
        "rate_bp": 1600,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "drink",
        "name": "IVA",
        "label": "IVA 16%",
        "rate_bp": 1600,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "IVA",
        "label": "IVA 16%",
        "rate_bp": 1600,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      }
    ],
    "rounding": {
      "cash_step_minor": 0,
      "mode": "nearest"
    },
    "service_charge": {
      "common": false,
      "rate_bp": null,
      "label": "Propina",
      "taxable": null,
      "note_code": "mx_no_automatic_tip"
    },
    "tips": {
      "common": true,
      "presets_pct": [
        10,
        15
      ],
      "basis": "pre_tax"
    },
    "tenders": [
      {
        "code": "cash",
        "name": "Cash",
        "kind": "cash"
      },
      {
        "code": "card",
        "name": "Card",
        "kind": "card"
      }
    ],
    "allergen_list": "eu14",
    "receipt": {
      "legends": [],
      "tax_id_label": "RFC"
    },
    "fiscal": {
      "required": true,
      "kind": "cfdi",
      "note_code": "mx_cfdi"
    },
    "channels": [
      {
        "code": "rappi",
        "name": "Rappi",
        "kind": "delivery"
      },
      {
        "code": "ubereats",
        "name": "Uber Eats",
        "kind": "delivery"
      },
      {
        "code": "didi_food",
        "name": "DiDi Food",
        "kind": "delivery"
      },
      {
        "code": "opentable",
        "name": "OpenTable",
        "kind": "reservations"
      },
      {
        "code": "google",
        "name": "Google",
        "kind": "reviews"
      }
    ],
    "languages": [
      "es"
    ],
    "rtl": false,
    "notes": [
      "Tips are voluntary: a restaurant may not add one automatically or set it without the guest agreeing.",
      "IVA 16% is the standard rate (8% in the northern and southern border region); the research notes did not cite it, so check it with your accountant."
    ]
  },
};
