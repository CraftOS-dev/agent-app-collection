// Spain country data for HR OS (packs-west).

module.exports = {
  code: 'ES',
  name: 'Spain',
  currency: 'EUR',
  timezone: 'Europe/Madrid',
  timezones: ['Europe/Madrid', 'Atlantic/Canary'],
  date_format: 'DD/MM/YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [
    { code: 'dni', label: 'DNI', mask: 'last3', pattern: '^\\d{8}[A-Z]$' },
    { code: 'nie', label: 'NIE', mask: 'last3', pattern: '^[XYZ]\\d{7}[A-Z]$' },
    { code: 'naf', label: 'Numero de afiliacion a la Seguridad Social', mask: 'last3', pattern: '^\\d{12}$' }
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). IRPF and Seguridad Social are not built in.',
  restaurant: {
    "verified": false,
    "sources": [
      {
        "title": "Grant Thornton ES: Verifactu postponed to 2027",
        "url": "https://www.grantthornton.es/en/insights/tax/verifactu-postpones-its-entry-into-force-to-2027/",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "IVA",
        "label": "IVA 10%",
        "rate_bp": 1000,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "drink",
        "name": "IVA",
        "label": "IVA 10%",
        "rate_bp": 1000,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "IVA",
        "label": "IVA 10%",
        "rate_bp": 1000,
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
      "tax_id_label": "NIF"
    },
    "fiscal": {
      "required": false,
      "kind": "verifactu",
      "from": "2027-01-01",
      "note_code": "es_verifactu_2027"
    },
    "channels": [
      {
        "code": "glovo",
        "name": "Glovo",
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
      "es"
    ],
    "rtl": false,
    "notes": [
      "Verifactu applies from 1 January 2027 for companies and 1 July 2027 for everyone else; TicketBAI applies in the Basque provinces.",
      "The 10% hospitality rate is the standard reduced rate; the research notes did not cite it, so check it with your accountant."
    ]
  },
};
