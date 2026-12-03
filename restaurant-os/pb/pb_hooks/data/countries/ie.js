// Ireland country data for HR OS (packs-west).

module.exports = {
  code: 'IE',
  name: 'Ireland',
  currency: 'EUR',
  timezone: 'Europe/Dublin',
  date_format: 'DD/MM/YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [
    {
      code: 'ppsn',
      label: 'Personal Public Service Number (PPSN)',
      mask: 'last3',
      pattern: '^\\d{7}[A-W][A-IW]?$'
    }
  ],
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). PAYE Modernisation, USC and PRSI are not built in.',
  restaurant: {
    "verified": false,
    "sources": [
      {
        "title": "RTE: Budget 2026 hospitality VAT",
        "url": "https://www.rte.ie/news/budget-2026/2025/1007/1537276-budget-hospitality",
        "retrieved": "2026-11-17"
      },
      {
        "title": "Ibec: VAT rates in Ireland 2026, what changed from 1 July",
        "url": "https://www.ibec.ie/sfa/news-insights-and-events/insights/2026/07/14/vat-rates-in-ireland-2026---what-changed-from-1-july",
        "retrieved": "2026-11-17"
      },
      {
        "title": "Central Bank of Ireland: rounding guide for retailers",
        "url": "https://centralbank.ie/docs/default-source/consumer-hub-library/rounding/gns-7-4---rounding---retailer-guidebook.pdf?sfvrsn=4",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "VAT",
        "label": "VAT 9%",
        "rate_bp": 900,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "2026-07-01",
        "effective_to": ""
      },
      {
        "class": "drink",
        "name": "VAT",
        "label": "VAT",
        "rate_bp": null,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "VAT",
        "label": "VAT",
        "rate_bp": null,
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
      "common": true,
      "presets_pct": [
        10,
        12.5,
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
      "tax_id_label": "VAT No."
    },
    "fiscal": {
      "required": false,
      "kind": "none",
      "note_code": ""
    },
    "channels": [
      {
        "code": "deliveroo",
        "name": "Deliveroo",
        "kind": "delivery"
      },
      {
        "code": "justeat",
        "name": "Just Eat",
        "kind": "delivery"
      },
      {
        "code": "ubereats",
        "name": "Uber Eats",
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
      },
      {
        "code": "tripadvisor",
        "name": "Tripadvisor",
        "kind": "reviews"
      }
    ],
    "languages": [
      "en",
      "ga"
    ],
    "rtl": false,
    "notes": [
      "Food and catering moved from 13.5% to 9% on 1 July 2026. The rates for drinks and alcohol served with meals were not verified: fill them."
    ]
  },
};
