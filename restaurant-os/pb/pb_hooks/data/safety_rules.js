// Food safety rules by country (safety module): default temperature limits,
// date marking, the certificates a restaurant keeps, and notes. Keyed by the
// country code of data/countries/<cc>.js.
//
// Honesty rules (BUILD_SPEC 0.3 and 5): a value is filled only when a source
// says it; `verified: true` only when the value was read in the cited source
// (the research notes or the page itself, retrieved on the date given).
// Anything unknown is null: the screens show it empty and the owner sets
// their own limit. Never guess a limit.
//
// temps:  { fridge: { max }, freezer: { max }, hot_hold: { min }, delivery: { max } }
//         each limit is { c, f, verified, src } (f given when the source gives it,
//         otherwise worked out from c), or null when no source gives it.
// labels: { max_days, day_one: 'prep', verified, src } (date marking of ready to
//         eat food kept cold), or null.
// certificates: the country's own kinds, added to UNIVERSAL below:
//         { kind, name, per: 'staff'|'premises', renew_months, required, verified, src }
//         renew_months and required are null when no source says.
// notes:  plain sentences the screens show behind a ? hint.

const R = '2026-11-19';
const SOURCES = {
  fda_code: { title: 'FDA Food Code 2022', url: 'https://www.fda.gov/media/164194/download', retrieved: R },
  fda_date: { title: 'FDA Food Code, section 3-501.17 date marking', url: 'https://www.fda.gov/media/127796/download', retrieved: R },
  gov_uk_chill: { title: 'GOV.UK: Food hygiene for businesses, chilling and freezing', url: 'https://www.gov.uk/food-hygiene-businesses/chilling-and-freezing', retrieved: R },
  fss_temp: { title: 'Food Standards Scotland: Guidance on temperature control legislation', url: 'https://www.foodstandards.gov.scot/sites/default/files/migration/downloads/Guidance_on_temperature_control_legislation.pdf', retrieved: R },
  fhrs: { title: 'GOV.UK: Food Hygiene Rating Scheme guidance for businesses', url: 'https://www.gov.uk/government/publications/food-hygiene-rating-scheme-fhrs-guidance-for-businesses/food-hygiene-rating-scheme-fhrs-guidance-for-businesses', retrieved: '2026-11-17' },
  fsanz_322: { title: 'FSANZ Standard 3.2.2 Food Safety Practices and General Requirements', url: 'https://www.legislation.gov.au/F2008B00576/latest/text', retrieved: R },
  hc_tips: { title: 'Health Canada: General food safety tips', url: 'https://www.canada.ca/en/public-health/services/food-safety/general-food-safety-tips.html', retrieved: R },
  my_fhr: { title: 'Food Hygiene Regulations 2009 (Food Act 1983), as summarised by Outbreak.my', url: 'https://www.outbreak.my/food-safety-hygiene/', retrieved: '2026-11-17' },
  my_moh: { title: 'NST: Health ministry reminds food operators to ensure staff are trained and vaccinated', url: 'https://master.nst.com.my/amp/news/nation/2024/10/1117255/ministry-reminds-food-operators-ensure-staff-trained-vaccinated', retrieved: '2026-11-17' },
  my_pbt: { title: 'Malaysia.gov.my: Food safety in business', url: 'https://www.malaysia.gov.my/en/topics/food-safety-in-business', retrieved: '2026-11-17' },
  my_halal: { title: 'Mishu: Applying for halal certification for a restaurant', url: 'https://mishu.my/blog/business-licenses/apply-halal-restaurant/', retrieved: '2026-11-17' },
};

const L = (c, f, verified, src) => ({ c: c, f: f === null ? Math.round((c * 9) / 5 * 10 + 320) / 10 : f, verified: verified, src: src });

// Kinds every outlet may keep, in any country (names only; no legal claim).
const UNIVERSAL = [
  { kind: 'food_handler', name: 'Food handler training', per: 'staff', renew_months: null, required: null },
  { kind: 'premises_licence', name: 'Premises licence', per: 'premises', renew_months: null, required: null },
  { kind: 'halal', name: 'Halal certificate', per: 'premises', renew_months: null, required: null },
  { kind: 'fire', name: 'Fire safety certificate', per: 'premises', renew_months: null, required: null },
  { kind: 'pest_control', name: 'Pest control contract', per: 'premises', renew_months: null, required: null },
  { kind: 'other', name: 'Other', per: 'premises', renew_months: null, required: null },
];

const NONE = { verified: false, temps: { fridge: null, freezer: null, hot_hold: null, delivery: null }, labels: null, certificates: [], notes: [] };
const blank = () => JSON.parse(JSON.stringify(NONE));

const COUNTRIES = {
  us: {
    verified: true,
    unit: 'f',
    temps: { fridge: { max: L(5, 41, true, 'fda_date') }, freezer: null, hot_hold: { min: L(57, 135, false, 'fda_code') }, delivery: { max: L(5, 41, false, 'fda_code') } },
    labels: { max_days: 7, day_one: 'prep', verified: true, src: 'fda_date' },
    certificates: [],
    notes: ['Ready to eat food kept cold for more than 24 hours is date marked: at 5 °C (41 °F) or below it keeps at most 7 days, and the day it was made counts as day 1 (FDA Food Code 3-501.17). States adopt the Food Code in their own versions.'],
  },
  gb: {
    verified: true,
    temps: { fridge: { max: L(8, null, true, 'gov_uk_chill') }, freezer: null, hot_hold: { min: L(63, null, false, 'fss_temp') }, delivery: { max: L(8, null, true, 'gov_uk_chill') } },
    labels: null,
    certificates: [{ kind: 'hygiene_rating', name: 'Food hygiene rating', per: 'premises', renew_months: null, required: null, verified: true, src: 'fhrs' }],
    notes: ['Chilled food must be kept at 8 °C or below; set fridges to 5 °C or below so food stays cold enough (GOV.UK).', 'Showing the food hygiene rating is required in Wales and Northern Ireland and voluntary in England.'],
  },
  au: {
    verified: true,
    temps: { fridge: { max: L(5, null, true, 'fsanz_322') }, freezer: null, hot_hold: { min: L(60, null, true, 'fsanz_322') }, delivery: { max: L(5, null, true, 'fsanz_322') } },
    labels: null,
    certificates: [],
    notes: ['Potentially hazardous food is kept at 5 °C or below or at 60 °C or above, and accepted on delivery only at those temperatures (FSANZ Standard 3.2.2).'],
  },
  nz: blank(),
  ca: {
    verified: true,
    temps: { fridge: { max: L(4, 40, true, 'hc_tips') }, freezer: null, hot_hold: { min: L(60, 140, true, 'hc_tips') }, delivery: null },
    labels: null,
    certificates: [],
    notes: ['Health Canada advises keeping cold food at 4 °C (40 °F) or below and hot food at 60 °C (140 °F) or above. Each province sets the rules for food premises.'],
  },
  my: {
    verified: true,
    temps: { fridge: null, freezer: null, hot_hold: null, delivery: null },
    labels: null,
    certificates: [
      { kind: 'typhoid', name: 'Typhoid vaccination', per: 'staff', renew_months: 36, required: true, verified: true, src: 'my_fhr' },
      { kind: 'food_handler', name: 'Food handler training', per: 'staff', renew_months: null, required: true, verified: true, src: 'my_moh' },
      { kind: 'premises_licence', name: 'Premises licence (local council)', per: 'premises', renew_months: null, required: true, verified: true, src: 'my_pbt' },
      { kind: 'halal', name: 'JAKIM halal certificate', per: 'premises', renew_months: 24, required: false, verified: true, src: 'my_halal' },
    ],
    notes: [
      'Food handlers need a typhoid vaccination renewed every 3 years and food handler training before they start work; councils check both at inspections (Food Hygiene Regulations 2009).',
      'Food premises are licensed by the local council (PBT).',
      'A JAKIM halal certificate is valid for 2 years; every staff member needs food handler and typhoid certificates before applying.',
    ],
  },
};

for (const cc of ['ae', 'br', 'cn', 'de', 'es', 'fr', 'hk', 'id', 'ie', 'in', 'it', 'jp', 'ke', 'kr', 'mx', 'ng', 'nl', 'ph', 'sa', 'sg', 'th', 'tw', 'vn', 'za']) COUNTRIES[cc] = blank();

module.exports = { SOURCES: SOURCES, UNIVERSAL: UNIVERSAL, COUNTRIES: COUNTRIES };
