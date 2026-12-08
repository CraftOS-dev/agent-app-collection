// Brazil country data for HR OS (packs-west).

module.exports = {
  code: 'BR',
  name: 'Brazil',
  currency: 'BRL',
  timezone: 'America/Sao_Paulo',
  timezones: ['America/Sao_Paulo', 'America/Manaus', 'America/Fortaleza', 'America/Noronha', 'America/Rio_Branco'],
  date_format: 'DD/MM/YYYY',
  week_start: 0,
  weekend: [0, 6],
  name_order: 'given_first',
  id_types: [
    { code: 'cpf', label: 'CPF', mask: 'last3', pattern: '^\\d{11}$' },
    { code: 'pis', label: 'PIS/PASEP/NIS', mask: 'last3', pattern: '^\\d{11}$' }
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
  notes: 'Metadata only: no built-in payroll pack (the generic pack is enabled, with rates a person sets), no statutory leave minimums and no public holidays (add them as company holidays). IRRF, INSS, FGTS and eSocial are not built in; bank files usually use CNAB 240.',
  restaurant: {
    "verified": false,
    "sources": [
      {
        "title": "Econet: specific regime for bars and restaurants (LC 214/2025)",
        "url": "https://blog.econeteditora.com.br/regime-especifico-bares-restaurantes-reforma-tributaria/",
        "retrieved": "2026-11-17"
      },
      {
        "title": "Jornal Contabil: the tips law (Lei 13.419/2017)",
        "url": "https://jornalcontabil.com.br/noticia/saiba-o-que-muda-com-nova-lei-das-gorjetas/",
        "retrieved": "2026-11-17"
      },
      {
        "title": "Rio Times: Pix share of payments 2026",
        "url": "https://www.riotimesonline.com/brazil-pix-55-percent-payments-central-bank-2026/",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "Consumption taxes",
        "label": "Tributos",
        "rate_bp": null,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "drink",
        "name": "Consumption taxes",
        "label": "Tributos",
        "rate_bp": null,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "Consumption taxes",
        "label": "Tributos",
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
      "common": true,
      "rate_bp": 1000,
      "label": "Taxa de servico",
      "taxable": null,
      "note_code": "br_service_optional_for_guest"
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
        "code": "card_credit",
        "name": "Credit card",
        "kind": "card"
      },
      {
        "code": "card_debit",
        "name": "Debit card",
        "kind": "card"
      },
      {
        "code": "pix",
        "name": "Pix",
        "kind": "qr"
      },
      {
        "code": "meal_voucher",
        "name": "Vale-refeicao",
        "kind": "voucher"
      }
    ],
    "allergen_list": "eu14",
    "receipt": {
      "legends": [],
      "tax_id_label": "CNPJ"
    },
    "fiscal": {
      "required": true,
      "kind": "nfce",
      "note_code": "br_nfce"
    },
    "channels": [
      {
        "code": "ifood",
        "name": "iFood",
        "kind": "delivery"
      },
      {
        "code": "keeta",
        "name": "Keeta",
        "kind": "delivery"
      },
      {
        "code": "rappi",
        "name": "Rappi",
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
      "pt"
    ],
    "rtl": false,
    "notes": [
      "Tax on restaurant sales depends on the tax regime (Simples Nacional or not) and on the state and city, and the IBS and CBS reform phases in from 2026 with a 40% reduction for food and soft drinks prepared on site: enter the rates your accountant gives you.",
      "The 10% service charge is optional for the guest and belongs to the staff (Lei 13.419/2017)."
    ]
  },
};
