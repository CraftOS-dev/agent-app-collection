// United Arab Emirates country data for HR OS (packs-west).

module.exports = {
  code: 'AE',
  name: 'United Arab Emirates',
  currency: 'AED',
  timezone: 'Asia/Dubai',
  date_format: 'DD/MM/YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [
    { code: 'emirates_id', label: 'Emirates ID', mask: 'last4', pattern: '^784\\d{12}$' },
    { code: 'passport', label: 'Passport', mask: 'last3', pattern: '' }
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). Salaries are paid through the Wage Protection System (WPS) salary information file, which this app does not generate. Federal government weekend Saturday and Sunday since 2022.',
  restaurant: {
    "verified": true,
    "sources": [
      {
        "title": "Gulf News: Dubai food delivery fees and extra charges explained",
        "url": "https://gulfnews.com/living-in-uae/dubai-food-delivery-fees-extra-charges-explained-1.500724502",
        "retrieved": "2026-11-17"
      },
      {
        "title": "Gulf News: businesses must display prices inclusive of VAT",
        "url": "https://gulfnews.com/amp/story/your-money%2Ftaxation%2Fbusinesses-must-display-prices-inclusive-of-vat-1.2187508",
        "retrieved": "2026-11-17"
      },
      {
        "title": "EY: UAE e-invoicing ministerial decisions",
        "url": "https://taxnews.ey.com/news/2025-1964-uae-ministry-of-finance-publishes-ministerial-decisions-on-e-invoicing",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "VAT",
        "label": "VAT 5%",
        "rate_bp": 500,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "drink",
        "name": "VAT",
        "label": "VAT 5%",
        "rate_bp": 500,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "VAT",
        "label": "VAT 5%",
        "rate_bp": 500,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "service",
        "name": "VAT",
        "label": "VAT 5%",
        "rate_bp": 500,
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
      "common": true,
      "rate_bp": 1000,
      "label": "Service charge",
      "taxable": true,
      "note_code": "ae_fast_food_no_service_charge"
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
      }
    ],
    "allergen_list": "eu14",
    "receipt": {
      "legends": [],
      "tax_id_label": "TRN"
    },
    "fiscal": {
      "required": false,
      "kind": "einvoice_b2b",
      "note_code": "ae_einvoice_2027_b2b_only"
    },
    "channels": [
      {
        "code": "talabat",
        "name": "Talabat",
        "kind": "delivery"
      },
      {
        "code": "deliveroo",
        "name": "Deliveroo",
        "kind": "delivery"
      },
      {
        "code": "careem",
        "name": "Careem",
        "kind": "delivery"
      },
      {
        "code": "noon",
        "name": "Noon Food",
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
      },
      {
        "code": "tripadvisor",
        "name": "Tripadvisor",
        "kind": "reviews"
      }
    ],
    "languages": [
      "en",
      "ar"
    ],
    "rtl": true,
    "notes": [
      "Dubai adds a 7% municipality fee on restaurant bills (other emirates differ): add it as a tax row of the outlet, in stack order after the service charge and before VAT.",
      "Fast-food chains may not add a service charge."
    ]
  },
};
