// France country data for HR OS (packs-west).

module.exports = {
  code: 'FR',
  name: 'France',
  currency: 'EUR',
  timezone: 'Europe/Paris',
  date_format: 'DD/MM/YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [{ code: 'nir', label: 'Numero de securite sociale (NIR)', mask: 'last3', pattern: '' }],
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). Prelevement a la source and DSN are not built in.',
  restaurant: {
    "verified": false,
    "sources": [
      {
        "title": "Weblex: self-certified cash register software, the return",
        "url": "https://www.weblex.fr/weblex-actualite/logiciels-de-caisse-auto-certifies-le-retour",
        "retrieved": "2026-11-17"
      },
      {
        "title": "Pennylane: e-invoicing for restaurants",
        "url": "https://www.pennylane.com/fr/fiches-pratiques/facture-electronique/facturation-electronique-pour-les-restaurants-ce-quil-faut-savoir",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "TVA",
        "label": "TVA 10%",
        "rate_bp": 1000,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "drink",
        "name": "TVA",
        "label": "TVA 10%",
        "rate_bp": 1000,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "TVA",
        "label": "TVA 20%",
        "rate_bp": 2000,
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
      "label": "Service",
      "taxable": null,
      "note_code": "fr_service_compris"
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
        "code": "titre_restaurant",
        "name": "Titres-restaurant",
        "kind": "voucher"
      }
    ],
    "allergen_list": "eu14",
    "receipt": {
      "legends": [],
      "tax_id_label": "N° TVA"
    },
    "fiscal": {
      "required": true,
      "kind": "nf525",
      "note_code": "fr_nf525_or_attestation"
    },
    "channels": [
      {
        "code": "ubereats",
        "name": "Uber Eats",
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
      "fr"
    ],
    "rtl": false,
    "notes": [
      "Menu prices include service (service compris).",
      "A POS needs NF525 or LNE certification, or the publisher attestation in your name (since 21 February 2026).",
      "The 10% and 20% rates are the standard restaurant rates; the research notes did not cite them, so check them with your accountant."
    ]
  },
};
