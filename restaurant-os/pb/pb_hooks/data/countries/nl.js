// Netherlands country data for HR OS (packs-west).

module.exports = {
  code: 'NL',
  name: 'Netherlands',
  currency: 'EUR',
  timezone: 'Europe/Amsterdam',
  date_format: 'DD-MM-YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [{ code: 'bsn', label: 'Burgerservicenummer (BSN)', mask: 'last3', pattern: '^\\d{9}$' }],
  packs: ['generic'],
  bank_formats: ['sepa_pain001'],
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). Loonheffingen are not built in.',
  restaurant: {
    "verified": false,
    "sources": [
      {
        "title": "iDEAL: iDEAL moves to Wero step by step from 2026",
        "url": "https://ideal.nl/en/ideal-vanaf-2026-stapsgewijs-over-naar-wero",
        "retrieved": "2026-11-17"
      },
      {
        "title": "Cash rounding (5 cents in the Netherlands)",
        "url": "https://en.wikipedia.org/wiki/Cash_rounding",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "Btw",
        "label": "Btw 9%",
        "rate_bp": 900,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "drink",
        "name": "Btw",
        "label": "Btw 9%",
        "rate_bp": 900,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "Btw",
        "label": "Btw 21%",
        "rate_bp": 2100,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      }
    ],
    "rounding": {
      "cash_step_minor": 5,
      "mode": "nearest"
    },
    "service_charge": {
      "common": false,
      "rate_bp": null,
      "label": "Service charge",
      "taxable": null,
      "note_code": ""
    },
    "tips": {
      "common": false,
      "presets_pct": [],
      "basis": "pre_tax"
    },
    "tenders": [
      {
        "code": "cash",
        "name": "Cash",
        "kind": "cash"
      },
      {
        "code": "pin",
        "name": "Pin (debit card)",
        "kind": "card"
      },
      {
        "code": "card",
        "name": "Card",
        "kind": "card"
      },
      {
        "code": "ideal_wero",
        "name": "iDEAL | Wero",
        "kind": "qr"
      }
    ],
    "allergen_list": "eu14",
    "receipt": {
      "legends": [],
      "tax_id_label": "Btw-nummer"
    },
    "fiscal": {
      "required": false,
      "kind": "none",
      "note_code": ""
    },
    "channels": [
      {
        "code": "thuisbezorgd",
        "name": "Thuisbezorgd",
        "kind": "delivery"
      },
      {
        "code": "ubereats",
        "name": "Uber Eats",
        "kind": "delivery"
      },
      {
        "code": "thefork",
        "name": "TheFork",
        "kind": "reservations"
      },
      {
        "code": "google",
        "name": "Google",
        "kind": "reviews"
      },
      {
        "code": "tripadvisor",
        "name": "Tripadvisor",
        "kind": "reviews"
      }
    ],
    "languages": [
      "nl"
    ],
    "rtl": false,
    "notes": [
      "iDEAL moves to Wero during 2027 and 2028.",
      "The 9% and 21% rates are the standard rates for food and alcohol; the research notes did not cite them, so check them with your accountant."
    ]
  },
};
