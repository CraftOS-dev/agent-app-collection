// South Africa country data for HR OS (packs-west).

module.exports = {
  code: 'ZA',
  name: 'South Africa',
  currency: 'ZAR',
  timezone: 'Africa/Johannesburg',
  date_format: 'YYYY/MM/DD',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [
    { code: 'sa_id', label: 'South African ID number', mask: 'last3', pattern: '^\\d{13}$' },
    { code: 'tax_ref', label: 'SARS income tax reference', mask: 'last3', pattern: '^\\d{10}$' }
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). PAYE, UIF and SDL are not built in.',
  restaurant: {
    "verified": true,
    "sources": [
      {
        "title": "SARS: value-added tax",
        "url": "https://www.sars.gov.za/tax-types/value-added-tax/",
        "retrieved": "2026-11-17"
      },
      {
        "title": "Eat Out: effect of VAT on the food industry",
        "url": "https://www.eatout.co.za/article/effect-vat-increase-food-industry/",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "VAT",
        "label": "VAT 15%",
        "rate_bp": 1500,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "drink",
        "name": "VAT",
        "label": "VAT 15%",
        "rate_bp": 1500,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "VAT",
        "label": "VAT 15%",
        "rate_bp": 1500,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      }
    ],
    "rounding": {
      "cash_step_minor": null,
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
      "common": true,
      "presets_pct": [
        10,
        12.5,
        15
      ],
      "basis": "post_tax"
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
      },
      {
        "code": "snapscan",
        "name": "SnapScan",
        "kind": "qr"
      },
      {
        "code": "zapper",
        "name": "Zapper",
        "kind": "qr"
      }
    ],
    "allergen_list": "eu14",
    "receipt": {
      "legends": [],
      "tax_id_label": "VAT No."
    },
    "fiscal": {
      "required": false,
      "kind": "none",
      "note_code": ""
    },
    "channels": [
      {
        "code": "mrd",
        "name": "Mr D",
        "kind": "delivery"
      },
      {
        "code": "ubereats",
        "name": "Uber Eats",
        "kind": "delivery"
      },
      {
        "code": "dineplan",
        "name": "Dineplan",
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
      "en",
      "af",
      "zu"
    ],
    "rtl": false,
    "notes": [
      "Tips and gratuities are not subject to VAT."
    ]
  },
};
