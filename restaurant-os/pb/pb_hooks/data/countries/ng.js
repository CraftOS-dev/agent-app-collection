// Nigeria country data for HR OS (packs-west).

module.exports = {
  code: 'NG',
  name: 'Nigeria',
  currency: 'NGN',
  timezone: 'Africa/Lagos',
  date_format: 'DD/MM/YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [
    { code: 'nin', label: 'National Identification Number (NIN)', mask: 'last4', pattern: '^\\d{11}$' },
    { code: 'tin', label: 'Tax Identification Number', mask: 'last3', pattern: '' },
    { code: 'bvn', label: 'Bank Verification Number', mask: 'last4', pattern: '^\\d{11}$' }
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). PAYE, pension (PenCom) and NHF are not built in.',
  restaurant: {
    "verified": false,
    "sources": [
      {
        "title": "TechCabal: e-invoicing in Nigeria",
        "url": "https://techcabal.com/2026/04/16/all-you-need-to-know-about-e-invoicing-in-nigeria/",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "VAT",
        "label": "VAT",
        "rate_bp": null,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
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
        "code": "card",
        "name": "Card",
        "kind": "card"
      },
      {
        "code": "bank_transfer",
        "name": "Bank transfer",
        "kind": "other"
      }
    ],
    "allergen_list": "eu14",
    "receipt": {
      "legends": [],
      "tax_id_label": "TIN"
    },
    "fiscal": {
      "required": false,
      "kind": "mbs",
      "note_code": "ng_mbs_large_taxpayers"
    },
    "channels": [
      {
        "code": "chowdeck",
        "name": "Chowdeck",
        "kind": "delivery"
      },
      {
        "code": "glovo",
        "name": "Glovo",
        "kind": "delivery"
      },
      {
        "code": "google",
        "name": "Google",
        "kind": "reviews"
      }
    ],
    "languages": [
      "en"
    ],
    "rtl": false,
    "notes": [
      "The VAT rate after the 2025 tax acts and the state consumption taxes on hospitality were not verified: fill the rates."
    ]
  },
};
