// United Kingdom country data for HR OS (packs-west).

module.exports = {
  code: 'GB',
  name: 'United Kingdom',
  currency: 'GBP',
  timezone: 'Europe/London',
  date_format: 'DD/MM/YYYY',
  week_start: 1,
  weekend: [0, 6],
  name_order: 'given_first',
  regions: [
    { code: 'ENG', name: 'England' },
    { code: 'SCT', name: 'Scotland' },
    { code: 'WLS', name: 'Wales' },
    { code: 'NIR', name: 'Northern Ireland' }
  ],
  id_types: [
    {
      code: 'nino',
      label: 'National Insurance number',
      mask: 'last3',
      pattern: '^[A-CEGHJ-PR-TW-Z]{2}\\d{6}[A-D]$'
    }
  ],
  packs: ['gb'],
  bank_formats: ['bacs_csv', 'generic_csv'],
  schedule: { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:30', break_min: 60 },
  employment_types: [
    { code: 'full_time', name: 'Full time' },
    { code: 'part_time', name: 'Part time' },
    { code: 'fixed_term', name: 'Fixed term' },
    { code: 'zero_hours', name: 'Zero hours' },
    { code: 'apprentice', name: 'Apprentice' }
  ],
  leave_types: [
    {
      code: 'annual',
      name: 'Annual leave',
      paid: true,
      unit: 'day',
      statutory: true,
      days: 28,
      note: '5.6 weeks a year (28 days for a five-day week, pro rata for part time); bank holidays may count toward it.'
    },
    {
      code: 'sick',
      name: 'Sick leave (SSP)',
      paid: true,
      unit: 'day',
      statutory: true,
      days: 0,
      note: 'Statutory Sick Pay from the first day of illness in 2026 to 2027: the lower of £123.25 a week or 80% of average weekly earnings.'
    }
  ],
  min_wage: {
    hourly: 12.71,
    monthly: 0,
    currency: 'GBP',
    note: 'National Living Wage (21 and over) from 1 April 2026; 18 to 20: £10.85; under 18 and apprentices: £8.00.'
  },
  holidays: [
    { day: '2026-01-01', name: 'New Year\'s Day', region: 'ENG', kind: 'public' },
    { day: '2026-01-01', name: 'New Year\'s Day', region: 'NIR', kind: 'public' },
    { day: '2026-01-01', name: 'New Year\'s Day', region: 'SCT', kind: 'public' },
    { day: '2026-01-01', name: 'New Year\'s Day', region: 'WLS', kind: 'public' },
    { day: '2026-01-02', name: '2nd January', region: 'SCT', kind: 'public' },
    { day: '2026-03-17', name: 'St Patrick\'s Day', region: 'NIR', kind: 'public' },
    { day: '2026-04-03', name: 'Good Friday', region: 'ENG', kind: 'public' },
    { day: '2026-04-03', name: 'Good Friday', region: 'NIR', kind: 'public' },
    { day: '2026-04-03', name: 'Good Friday', region: 'SCT', kind: 'public' },
    { day: '2026-04-03', name: 'Good Friday', region: 'WLS', kind: 'public' },
    { day: '2026-04-06', name: 'Easter Monday', region: 'ENG', kind: 'public' },
    { day: '2026-04-06', name: 'Easter Monday', region: 'NIR', kind: 'public' },
    { day: '2026-04-06', name: 'Easter Monday', region: 'WLS', kind: 'public' },
    { day: '2026-05-04', name: 'Early May bank holiday', region: 'ENG', kind: 'public' },
    { day: '2026-05-04', name: 'Early May bank holiday', region: 'NIR', kind: 'public' },
    { day: '2026-05-04', name: 'Early May bank holiday', region: 'SCT', kind: 'public' },
    { day: '2026-05-04', name: 'Early May bank holiday', region: 'WLS', kind: 'public' },
    { day: '2026-05-25', name: 'Spring bank holiday', region: 'ENG', kind: 'public' },
    { day: '2026-05-25', name: 'Spring bank holiday', region: 'NIR', kind: 'public' },
    { day: '2026-05-25', name: 'Spring bank holiday', region: 'SCT', kind: 'public' },
    { day: '2026-05-25', name: 'Spring bank holiday', region: 'WLS', kind: 'public' },
    { day: '2026-06-15', name: 'World Cup bank holiday', region: 'SCT', kind: 'public' },
    {
      day: '2026-07-13',
      name: 'Battle of the Boyne (Orangemen\'s Day) (substitute day)',
      region: 'NIR',
      kind: 'observed'
    },
    { day: '2026-08-03', name: 'Summer bank holiday', region: 'SCT', kind: 'public' },
    { day: '2026-08-31', name: 'Summer bank holiday', region: 'ENG', kind: 'public' },
    { day: '2026-08-31', name: 'Summer bank holiday', region: 'NIR', kind: 'public' },
    { day: '2026-08-31', name: 'Summer bank holiday', region: 'WLS', kind: 'public' },
    { day: '2026-11-30', name: 'St Andrew\'s Day', region: 'SCT', kind: 'public' },
    { day: '2026-12-25', name: 'Christmas Day', region: 'ENG', kind: 'public' },
    { day: '2026-12-25', name: 'Christmas Day', region: 'NIR', kind: 'public' },
    { day: '2026-12-25', name: 'Christmas Day', region: 'SCT', kind: 'public' },
    { day: '2026-12-25', name: 'Christmas Day', region: 'WLS', kind: 'public' },
    { day: '2026-12-28', name: 'Boxing Day (substitute day)', region: 'ENG', kind: 'observed' },
    { day: '2026-12-28', name: 'Boxing Day (substitute day)', region: 'NIR', kind: 'observed' },
    { day: '2026-12-28', name: 'Boxing Day (substitute day)', region: 'SCT', kind: 'observed' },
    { day: '2026-12-28', name: 'Boxing Day (substitute day)', region: 'WLS', kind: 'observed' },
    { day: '2027-01-01', name: 'New Year\'s Day', region: 'ENG', kind: 'public' },
    { day: '2027-01-01', name: 'New Year\'s Day', region: 'NIR', kind: 'public' },
    { day: '2027-01-01', name: 'New Year\'s Day', region: 'SCT', kind: 'public' },
    { day: '2027-01-01', name: 'New Year\'s Day', region: 'WLS', kind: 'public' },
    { day: '2027-01-04', name: '2nd January (substitute day)', region: 'SCT', kind: 'observed' },
    { day: '2027-03-17', name: 'St Patrick\'s Day', region: 'NIR', kind: 'public' },
    { day: '2027-03-26', name: 'Good Friday', region: 'ENG', kind: 'public' },
    { day: '2027-03-26', name: 'Good Friday', region: 'NIR', kind: 'public' },
    { day: '2027-03-26', name: 'Good Friday', region: 'SCT', kind: 'public' },
    { day: '2027-03-26', name: 'Good Friday', region: 'WLS', kind: 'public' },
    { day: '2027-03-29', name: 'Easter Monday', region: 'ENG', kind: 'public' },
    { day: '2027-03-29', name: 'Easter Monday', region: 'NIR', kind: 'public' },
    { day: '2027-03-29', name: 'Easter Monday', region: 'WLS', kind: 'public' },
    { day: '2027-05-03', name: 'Early May bank holiday', region: 'ENG', kind: 'public' },
    { day: '2027-05-03', name: 'Early May bank holiday', region: 'NIR', kind: 'public' },
    { day: '2027-05-03', name: 'Early May bank holiday', region: 'SCT', kind: 'public' },
    { day: '2027-05-03', name: 'Early May bank holiday', region: 'WLS', kind: 'public' },
    { day: '2027-05-31', name: 'Spring bank holiday', region: 'ENG', kind: 'public' },
    { day: '2027-05-31', name: 'Spring bank holiday', region: 'NIR', kind: 'public' },
    { day: '2027-05-31', name: 'Spring bank holiday', region: 'SCT', kind: 'public' },
    { day: '2027-05-31', name: 'Spring bank holiday', region: 'WLS', kind: 'public' },
    { day: '2027-07-12', name: 'Battle of the Boyne (Orangemen\'s Day)', region: 'NIR', kind: 'public' },
    { day: '2027-08-02', name: 'Summer bank holiday', region: 'SCT', kind: 'public' },
    { day: '2027-08-30', name: 'Summer bank holiday', region: 'ENG', kind: 'public' },
    { day: '2027-08-30', name: 'Summer bank holiday', region: 'NIR', kind: 'public' },
    { day: '2027-08-30', name: 'Summer bank holiday', region: 'WLS', kind: 'public' },
    { day: '2027-11-30', name: 'St Andrew\'s Day', region: 'SCT', kind: 'public' },
    { day: '2027-12-27', name: 'Christmas Day (substitute day)', region: 'ENG', kind: 'observed' },
    { day: '2027-12-27', name: 'Christmas Day (substitute day)', region: 'NIR', kind: 'observed' },
    { day: '2027-12-27', name: 'Christmas Day (substitute day)', region: 'SCT', kind: 'observed' },
    { day: '2027-12-27', name: 'Christmas Day (substitute day)', region: 'WLS', kind: 'observed' },
    { day: '2027-12-28', name: 'Boxing Day (substitute day)', region: 'ENG', kind: 'observed' },
    { day: '2027-12-28', name: 'Boxing Day (substitute day)', region: 'NIR', kind: 'observed' },
    { day: '2027-12-28', name: 'Boxing Day (substitute day)', region: 'SCT', kind: 'observed' },
    { day: '2027-12-28', name: 'Boxing Day (substitute day)', region: 'WLS', kind: 'observed' }
  ],
  filings: [
    {
      code: 'gb_fps',
      name: 'RTI Full Payment Submission',
      frequency: 'per_pay_date',
      due: 'on or before each pay date'
    },
    {
      code: 'gb_eps',
      name: 'RTI Employer Payment Summary',
      frequency: 'monthly',
      due: '19th after the tax month'
    },
    { code: 'gb_p60', name: 'P60', frequency: 'annual', due: '31 May' },
    { code: 'gb_p11d', name: 'P11D and P11D(b)', frequency: 'annual', due: '6 July' }
  ],
  sources: [
    {
      title: 'GOV.UK bank holidays feed (England and Wales, Scotland, Northern Ireland)',
      url: 'https://www.gov.uk/bank-holidays.json',
      retrieved: '2026-11-04'
    },
    {
      title: 'GOV.UK Holiday entitlement',
      url: 'https://www.gov.uk/holiday-entitlement-rights',
      retrieved: '2026-11-04'
    },
    {
      title: 'HMRC Rates and thresholds for employers 2026 to 2027 (National Minimum Wage, SSP)',
      url: 'https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027',
      retrieved: '2026-11-04'
    }
  ],
  notes: 'Holidays by nation: England and Wales rows are tagged ENG and WLS, Scotland SCT (including the 2026 World Cup bank holiday on 15 June), Northern Ireland NIR; substitute days are kind observed. Bacs payments through a bureau or bank file (a documented simple CSV); Faster Payments by bank upload.',
  restaurant: {
    "verified": true,
    "sources": [
      {
        "title": "GOV.UK: catering, takeaway food and VAT (Notice 709/1)",
        "url": "https://www.gov.uk/guidance/catering-takeaway-food-and-vat-notice-7091",
        "retrieved": "2026-11-17"
      },
      {
        "title": "GOV.UK: code of practice on fair distribution of tips",
        "url": "https://gov.uk/government/publications/distributing-tips-fairly-statutory-code-of-practice/code-of-practice-on-fair-and-transparent-distribution-of-tips-html-version",
        "retrieved": "2026-11-17"
      },
      {
        "title": "FSA: allergen guidance for the out of home sector",
        "url": "https://www.food.gov.uk/news-alerts/news/updated-industry-guidance-issued-for-food-allergen-information-in-the-out-of-home-sector",
        "retrieved": "2026-11-17"
      }
    ],
    "tax_mode": "inclusive",
    "tax": [
      {
        "class": "food",
        "name": "VAT",
        "label": "VAT 20%",
        "rate_bp": 2000,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "food_cold",
        "name": "VAT",
        "label": "VAT 20%",
        "rate_bp": 2000,
        "mode": "dine_in",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": "",
        "class_name": "Cold takeaway food"
      },
      {
        "class": "food_cold",
        "name": "VAT",
        "label": "Zero rated",
        "rate_bp": 0,
        "mode": "takeaway",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": "",
        "class_name": "Cold takeaway food"
      },
      {
        "class": "drink",
        "name": "VAT",
        "label": "VAT 20%",
        "rate_bp": 2000,
        "mode": "all",
        "stack_order": 0,
        "effective_from": "",
        "effective_to": ""
      },
      {
        "class": "alcohol",
        "name": "VAT",
        "label": "VAT 20%",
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
      "common": true,
      "rate_bp": null,
      "label": "Service charge",
      "taxable": null,
      "note_code": "gb_discretionary_service"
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
        "code": "ubereats",
        "name": "Uber Eats",
        "kind": "delivery"
      },
      {
        "code": "justeat",
        "name": "Just Eat",
        "kind": "delivery"
      },
      {
        "code": "opentable",
        "name": "OpenTable",
        "kind": "reservations"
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
      "en"
    ],
    "rtl": false,
    "notes": [
      "Eat-in food and hot takeaway are standard rated; cold takeaway food is zero rated unless eaten on the premises (confectionery, crisps and sweetened baked goods stay standard rated): give such items the Cold takeaway food class only when they qualify.",
      "Employers pass on all tips and need a written tipping policy (Employment (Allocation of Tips) Act 2023).",
      "Card surcharges on consumers are banned."
    ]
  },
};
