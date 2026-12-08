// Italy country data for HR OS (packs-west).

module.exports = {
  code: 'IT',
  name: 'Italy',
  currency: 'EUR',
  timezone: 'Europe/Rome',
  date_format: 'DD/MM/YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [{ code: 'codice_fiscale', label: 'Codice fiscale', mask: 'last3', pattern: '^[A-Z0-9]{16}$' }],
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). IRPEF and INPS are not built in.',
  restaurant: {
    "verified": false,
    "sources": [
      {
        "title": "TeamSystem: linking POS terminals to the telematic register 2026",
        "url": "https://www.teamsystem.com/magazine/gestione-impresa-e-partita-iva/pos-registratore-telematico-scadenza-collegamento/",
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
      },
      {
        "code": "satispay",
        "name": "Satispay",
        "kind": "wallet"
      },
      {
        "code": "buoni_pasto",
        "name": "Buoni pasto",
        "kind": "voucher"
      }
    ],
    "allergen_list": "eu14",
    "receipt": {
      "legends": [],
      "tax_id_label": "P.IVA"
    },
    "fiscal": {
      "required": true,
      "kind": "rt",
      "note_code": "it_rt_pos_link"
    },
    "channels": [
      {
        "code": "glovo",
        "name": "Glovo",
        "kind": "delivery"
      },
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
      "it"
    ],
    "rtl": false,
    "notes": [
      "A telematic register (RT, or a cloud RT) is required, and card terminals must be linked to it.",
      "The 10% rate for food and drink served is the standard reduced rate; the research notes did not cite it, so check it with your accountant. A cover charge (coperto) is a priced menu item, not a service charge."
    ]
  },
};
