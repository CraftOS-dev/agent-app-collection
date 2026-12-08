// Kenya country data for HR OS (packs-west).

module.exports = {
  code: 'KE',
  name: 'Kenya',
  currency: 'KES',
  timezone: 'Africa/Nairobi',
  date_format: 'DD/MM/YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [
    { code: 'national_id', label: 'National ID', mask: 'last3', pattern: '^\\d{7,8}$' },
    { code: 'kra_pin', label: 'KRA PIN', mask: 'last3', pattern: '^[A-Z]\\d{9}[A-Z]$' }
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). PAYE, SHIF, NSSF and the housing levy are not built in.',
  restaurant: {
    "verified": false,
    "sources": [
      {
        "title": "HapaKenya: understanding eTIMS",
        "url": "https://hapakenya.com/2026/01/23/understanding-etims-a-guide-to-kenyas-electronic-tax-invoice-management-system/",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "VAT",
        "label": "VAT 16%",
        "rate_bp": 1600,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "drink",
        "name": "VAT",
        "label": "VAT 16%",
        "rate_bp": 1600,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "VAT",
        "label": "VAT 16%",
        "rate_bp": 1600,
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
        "code": "mpesa",
        "name": "M-PESA",
        "kind": "wallet"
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
      "tax_id_label": "KRA PIN"
    },
    "fiscal": {
      "required": true,
      "kind": "etims",
      "note_code": "ke_etims"
    },
    "channels": [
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
      "en",
      "sw"
    ],
    "rtl": false,
    "notes": [
      "Every business issues electronic tax invoices through eTIMS.",
      "VAT 16% is the standard rate; the research notes did not cite it, and a catering levy may apply: check with your accountant."
    ]
  },
};
