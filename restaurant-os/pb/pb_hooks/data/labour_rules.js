/**
 * Labour rule packs by country (and jurisdiction inside a country), read by
 * lib_team_rules.resolve. Plain data: no PocketBase globals.
 *
 * Every value is in minutes or a multiplier. A value nobody verified is
 * either null (unknown: the owner fills it under More options) or filled
 * from a well established statute and marked `verified: false` with the
 * statute named in `basis`. `verified: true` means every non-null value of
 * that block is in the research notes' cited findings
 * (research_notes/Restaurant operations software UI UX survey/, retrieved
 * November 2026).
 *
 * rules:
 *   normal_day_min   ordinary hours a day (holiday overtime starts above it)
 *   max_day_min      worked minutes a day above which a shift is flagged
 *   max_span_min     first start to last end in a day (Malaysia's 12 hour spread)
 *   max_week_min     worked minutes a week above which the week is flagged (a cap)
 *   ot               [{ when: 'daily_over'|'weekly_over', threshold_min, multiplier }] overtime pay tiers
 *   holiday          { multiplier, ot_multiplier } pay on a public holiday, or null
 *   min_rest_min     rest between the end of one shift and the start of the next (clopening)
 *   breaks           [{ after_min, break_min, paid, premium_hours }] a shift longer than after_min needs break_min
 *   notice_days      a change to a published shift inside this many days of it is flagged
 *   notice_pay       true when a change inside the notice window owes predictability pay
 *   minor            { under_age, max_day_min, max_week_min, latest_end } or null
 *   changes          [{ from: 'YYYY-MM-DD', set: { ...rules } }] rules that take effect on a date
 * week_start: 0 = Sunday, 1 = Monday (the schedule week).
 */

const NOTES = 'research_notes/Restaurant operations software UI UX survey';

const SRC = {
  homebase_fww: { title: 'Homebase 2026 predictive scheduling guide (vendor)', url: 'https://www.joinhomebase.com/blog/predictive-scheduling-laws', retrieved: '2026-11' },
  rippling_fww: { title: 'Rippling: predictive scheduling laws', url: 'https://www.rippling.com/blog/predictive-scheduling-laws', retrieved: '2026-11' },
  ca_breaks: { title: 'California Employment Law Report (Seyfarth): meal and rest breaks', url: 'https://www.californiaemploymentlawreport.com/2025/09/five-compliance-reminders-on-meal-and-rest-breaks-to-protect-against-costly-claims/', retrieved: '2026-11' },
  my_hours: { title: 'RinggitPlus: pay, leave and overtime rights in 2026', url: 'https://ringgitplus.com/en/blog/the-experts-corner/your-pay-leave-and-overtime-rights-in-2026.html', retrieved: '2026-11' },
  mx_hours: { title: 'Vega Guerrero: reduction of working hours in Mexico', url: 'https://vegaguerrero.com/labor-law/reduction-of-working-hours-in-mexico-reform-that-activates-the-transition-to-a-40-hour-workweek-published/?lang=en', retrieved: '2026-11' },
  notes_q6: { title: NOTES + ': back_of_house_inventory_labor.md Q6 (overtime over 40 hours a week)', url: '', retrieved: '2026-11' },
};

const EMPTY = {
  normal_day_min: null,
  max_day_min: null,
  max_span_min: null,
  max_week_min: null,
  ot: [],
  holiday: null,
  min_rest_min: null,
  breaks: [],
  notice_days: null,
  notice_pay: false,
  minor: null,
  changes: [],
};

/** EU Working Time Directive baseline (2003/88/EC): 48 hour average week, 11 hours daily rest. Not re-cited by the notes. */
const WTD = { max_week_min: 2880, min_rest_min: 660 };

module.exports = {
  EMPTY: EMPTY,
  SOURCES: SRC,
  packs: {
    US: {
      name: 'United States (federal)',
      verified: false,
      basis: 'FLSA: overtime over 40 hours a week at 1.5 times (the notes name the 40 hour week); FLSA child labour rules for 14 and 15 year olds outside school weeks (not cited).',
      sources: [SRC.notes_q6],
      week_start: 0,
      rules: {
        ot: [{ when: 'weekly_over', threshold_min: 2400, multiplier: 1.5 }],
        minor: { under_age: 16, max_day_min: 480, max_week_min: 2400, latest_end: '19:00' },
      },
      regions: {
        'US-CA': {
          name: 'California',
          verified: false,
          basis: 'Meal break before the end of the 5th and the 10th hour with one hour of premium pay per missed break (cited); daily overtime over 8 and 12 hours (Labor Code 510, not cited).',
          sources: [SRC.ca_breaks],
          rules: {
            ot: [
              { when: 'daily_over', threshold_min: 480, multiplier: 1.5 },
              { when: 'daily_over', threshold_min: 720, multiplier: 2 },
              { when: 'weekly_over', threshold_min: 2400, multiplier: 1.5 },
            ],
            breaks: [
              { after_min: 300, break_min: 30, paid: false, premium_hours: 1 },
              { after_min: 600, break_min: 60, paid: false, premium_hours: 1 },
            ],
          },
        },
        'US-OR': { name: 'Oregon (Fair Workweek)', verified: false, basis: '14 days notice (cited); 10 hours rest between shifts (ORS 653.442, not cited).', sources: [SRC.homebase_fww, SRC.rippling_fww], rules: { notice_days: 14, notice_pay: true, min_rest_min: 600 } },
        'US-NYC': { name: 'New York City (Fair Workweek)', verified: false, basis: '14 days notice (cited); 11 hours rest for fast food workers (NYC Admin Code 20-1231, not cited).', sources: [SRC.homebase_fww, SRC.rippling_fww], rules: { notice_days: 14, notice_pay: true, min_rest_min: 660 } },
        'US-SF': { name: 'San Francisco (Fair Workweek)', inherits: 'US-CA', verified: false, basis: '14 days notice (cited); California rules.', sources: [SRC.homebase_fww], rules: { notice_days: 14, notice_pay: true } },
        'US-SEA': { name: 'Seattle (Secure Scheduling)', verified: false, basis: '14 days notice (cited); 10 hours rest (SMC 14.22.035, not cited).', sources: [SRC.homebase_fww, SRC.rippling_fww], rules: { notice_days: 14, notice_pay: true, min_rest_min: 600 } },
        'US-PHL': { name: 'Philadelphia (Fair Workweek)', verified: false, basis: '14 days notice (cited); 9 hours rest (Phila. Code 9-4600, not cited).', sources: [SRC.homebase_fww], rules: { notice_days: 14, notice_pay: true, min_rest_min: 540 } },
        'US-CHI': { name: 'Chicago (Fair Workweek)', verified: false, basis: '14 days notice (cited); 10 hours rest (Chicago Municipal Code 6-110, not cited).', sources: [SRC.homebase_fww], rules: { notice_days: 14, notice_pay: true, min_rest_min: 600 } },
        'US-LA': { name: 'Los Angeles City (Fair Workweek)', inherits: 'US-CA', verified: false, basis: '14 days notice (cited); 10 hours rest (LAMC 185, not cited).', sources: [SRC.homebase_fww], rules: { notice_days: 14, notice_pay: true, min_rest_min: 600 } },
        'US-LAC': { name: 'Los Angeles County (Fair Workweek, from 1 Jul 2025)', inherits: 'US-CA', verified: false, basis: '14 days notice (cited); 10 hours rest (not cited).', sources: [SRC.homebase_fww], rules: { notice_days: 14, notice_pay: true, min_rest_min: 600 } },
        'US-BRK': { name: 'Berkeley (Fair Workweek)', inherits: 'US-CA', verified: false, basis: '14 days notice (cited); 11 hours rest (not cited).', sources: [SRC.homebase_fww], rules: { notice_days: 14, notice_pay: true, min_rest_min: 660 } },
        'US-EMY': { name: 'Emeryville (Fair Workweek)', inherits: 'US-CA', verified: false, basis: '14 days notice (cited); 11 hours rest (not cited).', sources: [SRC.homebase_fww], rules: { notice_days: 14, notice_pay: true, min_rest_min: 660 } },
        'US-EVA': { name: 'Evanston (Fair Workweek)', verified: false, basis: '14 days notice (cited); 11 hours rest (not cited).', sources: [SRC.homebase_fww], rules: { notice_days: 14, notice_pay: true, min_rest_min: 660 } },
      },
    },
    MY: {
      name: 'Malaysia (Employment Act 1955)',
      verified: true,
      basis: '8 hours a day or 45 hours a week, 12 hour spread, overtime 1.5 times, public holiday 2 times and 3 times for overtime (all cited). The 30 minute break after 5 hours (s.60A) is not cited.',
      sources: [SRC.my_hours],
      week_start: 1,
      rules: {
        normal_day_min: 480,
        max_span_min: 720,
        max_week_min: 2700,
        ot: [
          { when: 'daily_over', threshold_min: 480, multiplier: 1.5 },
          { when: 'weekly_over', threshold_min: 2700, multiplier: 1.5 },
        ],
        holiday: { multiplier: 2, ot_multiplier: 3 },
        breaks: [{ after_min: 300, break_min: 30, paid: false, premium_hours: null, verified: false }],
      },
    },
    GB: {
      name: 'United Kingdom (Working Time Regulations 1998)',
      verified: false,
      basis: '48 hour average week, 11 hours daily rest, 20 minutes after 6 hours; young workers 8 hours a day, 40 a week, not after 22:00 (not re-verified by the notes).',
      sources: [],
      week_start: 1,
      rules: { max_week_min: 2880, min_rest_min: 660, breaks: [{ after_min: 360, break_min: 20, paid: false, premium_hours: null }], minor: { under_age: 18, max_day_min: 480, max_week_min: 2400, latest_end: '22:00' } },
    },
    IE: { name: 'Ireland (Organisation of Working Time Act 1997)', verified: false, basis: 'WTD baseline; 15 minutes after 4.5 hours, 30 after 6 (not cited).', sources: [], week_start: 1, rules: Object.assign({}, WTD, { breaks: [{ after_min: 270, break_min: 15, paid: false }, { after_min: 360, break_min: 30, paid: false }] }) },
    DE: { name: 'Germany (Arbeitszeitgesetz)', verified: false, basis: '8 hours a day (10 with averaging), 11 hours rest, 30 minutes after 6 hours and 45 after 9 (not cited).', sources: [], week_start: 1, rules: Object.assign({}, WTD, { normal_day_min: 480, max_day_min: 600, breaks: [{ after_min: 360, break_min: 30, paid: false }, { after_min: 540, break_min: 45, paid: false }] }) },
    FR: { name: 'France (Code du travail)', verified: false, basis: '35 hour legal week with overtime at 1.25 then 1.5 after 8 hours, 10 hours a day, 11 hours rest, 20 minutes after 6 hours (not cited).', sources: [], week_start: 1, rules: Object.assign({}, WTD, { max_day_min: 600, ot: [{ when: 'weekly_over', threshold_min: 2100, multiplier: 1.25 }, { when: 'weekly_over', threshold_min: 2580, multiplier: 1.5 }], breaks: [{ after_min: 360, break_min: 20, paid: false }] }) },
    ES: { name: 'Spain (Estatuto de los Trabajadores)', verified: false, basis: '40 hour week, 9 hours a day, 12 hours rest, 15 minutes after 6 hours (not cited).', sources: [], week_start: 1, rules: { max_week_min: 2400, max_day_min: 540, min_rest_min: 720, breaks: [{ after_min: 360, break_min: 15, paid: false }] } },
    IT: { name: 'Italy (D.Lgs. 66/2003)', verified: false, basis: 'WTD baseline; 40 hour normal week; 10 minutes after 6 hours (not cited).', sources: [], week_start: 1, rules: Object.assign({}, WTD, { breaks: [{ after_min: 360, break_min: 10, paid: false }] }) },
    NL: { name: 'Netherlands (Arbeidstijdenwet)', verified: false, basis: '12 hours a day, 60 a week, 11 hours rest, 30 minutes after 5.5 hours (not cited).', sources: [], week_start: 1, rules: { max_day_min: 720, max_week_min: 3600, min_rest_min: 660, breaks: [{ after_min: 330, break_min: 30, paid: false }] } },
    AU: { name: 'Australia (NES and Hospitality Award MA000009)', verified: false, basis: '38 ordinary hours a week (NES); 10 hours between shifts and a 30 minute unpaid meal break after 5 hours (award, not cited). Penalty rates were not pulled by the notes.', sources: [], week_start: 1, rules: { ot: [{ when: 'weekly_over', threshold_min: 2280, multiplier: 1.5 }], min_rest_min: 600, breaks: [{ after_min: 300, break_min: 30, paid: false }] } },
    MX: {
      name: 'Mexico (Ley Federal del Trabajo, Art. 123 reform)',
      verified: false,
      basis: '48 hour week in 2026 stepping down to 40 by 2030 (cited); overtime at 2 times (LFT art. 67, not cited).',
      sources: [SRC.mx_hours],
      week_start: 1,
      rules: {
        max_week_min: 2880,
        ot: [{ when: 'weekly_over', threshold_min: 2880, multiplier: 2 }],
        changes: [
          { from: '2027-01-01', set: { max_week_min: 2760, ot: [{ when: 'weekly_over', threshold_min: 2760, multiplier: 2 }] } },
          { from: '2028-01-01', set: { max_week_min: 2640, ot: [{ when: 'weekly_over', threshold_min: 2640, multiplier: 2 }] } },
          { from: '2029-01-01', set: { max_week_min: 2520, ot: [{ when: 'weekly_over', threshold_min: 2520, multiplier: 2 }] } },
          { from: '2030-01-01', set: { max_week_min: 2400, ot: [{ when: 'weekly_over', threshold_min: 2400, multiplier: 2 }] } },
        ],
      },
    },
    JP: { name: 'Japan (Labour Standards Act)', verified: false, basis: '8 hours a day, 40 a week, overtime at 1.25, 45 minutes after 6 hours and 60 after 8 (not cited).', sources: [], week_start: 0, rules: { normal_day_min: 480, ot: [{ when: 'daily_over', threshold_min: 480, multiplier: 1.25 }, { when: 'weekly_over', threshold_min: 2400, multiplier: 1.25 }], breaks: [{ after_min: 360, break_min: 45, paid: false }, { after_min: 480, break_min: 60, paid: false }] } },
    KR: { name: 'South Korea (Labour Standards Act)', verified: false, basis: '40 hour week with 12 hours overtime at most, overtime at 1.5, 30 minutes per 4 hours (not cited).', sources: [], week_start: 1, rules: { max_week_min: 3120, ot: [{ when: 'daily_over', threshold_min: 480, multiplier: 1.5 }, { when: 'weekly_over', threshold_min: 2400, multiplier: 1.5 }], breaks: [{ after_min: 240, break_min: 30, paid: false }, { after_min: 480, break_min: 60, paid: false }] } },
    SG: { name: 'Singapore (Employment Act)', verified: false, basis: '44 hour week, 12 hours a day at most, overtime at 1.5 (not cited).', sources: [], week_start: 1, rules: { max_day_min: 720, ot: [{ when: 'weekly_over', threshold_min: 2640, multiplier: 1.5 }] } },
    CA: {
      name: 'Canada (provincial)',
      verified: false,
      basis: 'Employment standards are provincial; pick the province.',
      sources: [],
      week_start: 0,
      rules: {},
      regions: { 'CA-ON': { name: 'Ontario (ESA)', verified: false, basis: 'Overtime after 44 hours a week at 1.5, 11 hours daily rest, 30 minutes after 5 hours (not cited).', sources: [], rules: { ot: [{ when: 'weekly_over', threshold_min: 2640, multiplier: 1.5 }], min_rest_min: 660, breaks: [{ after_min: 300, break_min: 30, paid: false }] } } },
    },
  },
};
