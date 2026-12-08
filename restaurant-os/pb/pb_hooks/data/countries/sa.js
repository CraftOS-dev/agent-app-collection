// Saudi Arabia country data for HR OS (packs-west).

module.exports = {
  code: 'SA',
  name: 'Saudi Arabia',
  currency: 'SAR',
  timezone: 'Asia/Riyadh',
  date_format: 'DD/MM/YYYY',
  week_start: 0,
  weekend: [5, 6],
  name_order: 'given_first',
  id_types: [
    { code: 'national_id', label: 'National ID', mask: 'last4', pattern: '^1\\d{9}$' },
    { code: 'iqama', label: 'Iqama (resident ID)', mask: 'last4', pattern: '^2\\d{9}$' }
  ],
  packs: ['generic'],
  bank_formats: ['generic_csv'],
  schedule: { days: [0, 1, 2, 3, 4], start: '09:00', end: '17:00', break_min: 60 },
  holidays: [],
  sources: [
    {
      title: 'ISO 4217 currency and IANA time zone database identifiers; national identifier formats',
      url: 'https://www.iso.org/iso-4217-currency-codes.html',
      retrieved: '2026-11-04',
      note: 'Metadata only; no statutory rates, leave minimums or holidays were researched.'
    }
  ],
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). Wage Protection System files go through Mudad, which this app does not generate. GOSI contributions are not built in; use the generic pack with your rates.',
  restaurant: {
    "verified": true,
    "sources": [
      {
        "title": "ZATCA: guideline for tax invoicing",
        "url": "https://zatca.gov.sa/en/HelpCenter/guidelines/Documents/Guideline-for-Tax-Invoicing-and-Records-under-VAT-Provisions.pdf",
        "retrieved": "2026-11-17"
      },
      {
        "title": "KPMG: Saudi e-invoicing wave 25",
        "url": "https://kpmg.com/us/en/taxnewsflash/news/2026/07/saudi-arabia-e-invoicing-mandatory-for-taxpayers-with-revenue-above-sar-187500.html",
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
      },
      {
        "class": "service",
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
        "code": "mada",
        "name": "mada",
        "kind": "card"
      },
      {
        "code": "card",
        "name": "Card",
        "kind": "card"
      }
    ],
    "allergen_list": "eu14",
    "receipt": {
      "legends": [
        "فاتورة ضريبية مبسطة",
        "Simplified Tax Invoice"
      ],
      "tax_id_label": "VAT No."
    },
    "fiscal": {
      "required": true,
      "kind": "zatca",
      "note_code": "sa_zatca_waves"
    },
    "channels": [
      {
        "code": "hungerstation",
        "name": "HungerStation",
        "kind": "delivery"
      },
      {
        "code": "jahez",
        "name": "Jahez",
        "kind": "delivery"
      },
      {
        "code": "keeta",
        "name": "Keeta",
        "kind": "delivery"
      },
      {
        "code": "google",
        "name": "Google",
        "kind": "reviews"
      }
    ],
    "languages": [
      "ar",
      "en"
    ],
    "rtl": true,
    "notes": [
      "Tax invoices are in Arabic (bilingual allowed), in SAR, with the VAT rate and a sequential number; simplified invoices carry a QR code.",
      "ZATCA e-invoicing phase 2 applies by revenue wave (above SAR 187,500 by 1 February 2027)."
    ]
  },
};
