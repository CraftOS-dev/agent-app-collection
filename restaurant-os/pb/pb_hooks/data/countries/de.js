// Germany country data for HR OS (packs-west).

module.exports = {
  code: 'DE',
  name: 'Germany',
  currency: 'EUR',
  timezone: 'Europe/Berlin',
  date_format: 'DD.MM.YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [
    { code: 'steuer_id', label: 'Steuerliche Identifikationsnummer', mask: 'last3', pattern: '^\\d{11}$' },
    { code: 'sv_nummer', label: 'Sozialversicherungsnummer', mask: 'last3', pattern: '^\\d{8}[A-Z]\\d{3}$' }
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). Lohnsteuer and social insurance are not built in.',
  restaurant: {
    "verified": true,
    "sources": [
      {
        "title": "Grant Thornton DE: catering from 2026, 7% on food, 19% on beverages",
        "url": "https://www.grantthornton.de/en/insights/2025/catering-from-2026-7-on-food-19-on-beverages/",
        "retrieved": "2026-11-17"
      },
      {
        "title": "Forvis Mazars DE: VAT rate reduction for the gastronomy industry",
        "url": "https://www.forvismazars.com/de/en/services/tax/global-indirect-tax-value-added-tax-and-customs/latest-vat-news/vat-rate-reduction-for-the-gastronomy-industry",
        "retrieved": "2026-11-17"
      },
      {
        "title": "IHK Bonn: notification of cash register systems and TSE",
        "url": "https://ihk-bonn.de/recht-und-steuern/steuern/informationen-zur-praxis/meldepflicht-fuer-elektronische-kassensysteme-und-zertifizierte-technische-sicherheitseinrichtungen-tse-ab-juli-2025",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "MwSt",
        "label": "MwSt 7%",
        "rate_bp": 700,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "2026-01-01",
        "effective_to": ""
      },
      {
        "class": "milk_drink",
        "name": "MwSt",
        "label": "MwSt 7%",
        "rate_bp": 700,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "2026-01-01",
        "effective_to": "",
        "class_name": "Milk drinks (75% milk or more)"
      },
      {
        "class": "drink",
        "name": "MwSt",
        "label": "MwSt 19%",
        "rate_bp": 1900,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "MwSt",
        "label": "MwSt 19%",
        "rate_bp": 1900,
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
      "label": "Service charge",
      "taxable": null,
      "note_code": ""
    },
    "tips": {
      "common": true,
      "presets_pct": [
        5,
        10,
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
        "code": "girocard",
        "name": "girocard",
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
      "legends": [],
      "tax_id_label": "USt-IdNr."
    },
    "fiscal": {
      "required": true,
      "kind": "tse",
      "note_code": "de_tse_elster"
    },
    "channels": [
      {
        "code": "lieferando",
        "name": "Lieferando",
        "kind": "delivery"
      },
      {
        "code": "wolt",
        "name": "Wolt",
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
      "de"
    ],
    "rtl": false,
    "notes": [
      "A set menu with food and drinks needs its price split between the 7% and 19% rates.",
      "A certified technical security device (TSE, cloud allowed) and its notification to the tax office are required before ringing sales."
    ]
  },
};
