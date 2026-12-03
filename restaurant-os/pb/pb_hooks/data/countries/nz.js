// New Zealand country data for HR OS (packs-west).

module.exports = {
  code: 'NZ',
  name: 'New Zealand',
  currency: 'NZD',
  timezone: 'Pacific/Auckland',
  timezones: ['Pacific/Auckland', 'Pacific/Chatham'],
  date_format: 'DD/MM/YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [{ code: 'ird', label: 'IRD number', mask: 'last3', pattern: '^\\d{8,9}$' }],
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). PAYE, ACC earners levy, KiwiSaver and payday filing are not built in.',
  restaurant: {
    "verified": false,
    "sources": [
      {
        "title": "RNZ: surcharges on in-store payments to be banned",
        "url": "https://www.rnz.co.nz/news/business/568232/surcharges-on-in-store-payments-including-paywave-to-be-banned",
        "retrieved": "2026-11-17"
      },
      {
        "title": "Cash rounding (10 cents in New Zealand)",
        "url": "https://en.wikipedia.org/wiki/Cash_rounding",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "GST",
        "label": "GST 15%",
        "rate_bp": 1500,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "drink",
        "name": "GST",
        "label": "GST 15%",
        "rate_bp": 1500,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "GST",
        "label": "GST 15%",
        "rate_bp": 1500,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "service",
        "name": "GST",
        "label": "GST 15%",
        "rate_bp": 1500,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      }
    ],
    "rounding": {
      "cash_step_minor": 10,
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
        "code": "eftpos",
        "name": "EFTPOS",
        "kind": "card"
      },
      {
        "code": "card",
        "name": "Card",
        "kind": "card"
      }
    ],
    "allergen_list": "au",
    "receipt": {
      "legends": [],
      "tax_id_label": "GST No."
    },
    "fiscal": {
      "required": false,
      "kind": "none",
      "note_code": ""
    },
    "channels": [
      {
        "code": "ubereats",
        "name": "Uber Eats",
        "kind": "delivery"
      },
      {
        "code": "doordash",
        "name": "DoorDash",
        "kind": "delivery"
      },
      {
        "code": "google",
        "name": "Google",
        "kind": "reviews"
      }
    ],
    "languages": [
      "en",
      "mi"
    ],
    "rtl": false,
    "notes": [
      "A ban on in-store card surcharges is planned.",
      "GST 15% is the standard rate; the research notes listed it without a cited source, so check it with your accountant."
    ]
  },
};
