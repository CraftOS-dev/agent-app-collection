/**
 * app.guide section: rule packs (the dated, sourced and tested rules of each
 * country, state and city) and an outlet's rules.
 */
module.exports = {
  title: 'Rule packs',
  rules: [
    'packs.list and packs.get --pack <code or id>: each pack has data by domain (tax, fees, labour, consent, food, payments, documents, fiscal), sources with retrieval dates, unknowns, gaps and vectors (figures worked out by hand and run through the register\'s tax engine and the team\'s rule checker). A pack is active only when nothing is unknown, every value has a source and every vector passes.',
    'An outlet\'s stack: its country pack, its region\'s pack (the outlet region code) and the city pack its owner chose. outlet-packs.get --outlet <id> shows what is in force, the bans, the dated changes to come and what Apply would change; outlet-packs.resolve --domain tax and outlet-packs.check --option card_surcharge answer one question.',
    'Bans hold from the stack whether or not it was applied: card surcharges where they are banned, an automatic tip in Mexico, a mandatory fee the menu does not show in California and Minnesota. The register refuses an automatic service charge with the reason.',
    'Your AI agent drafts: packs.draft --body <whole pack JSON> with a new version, dated rows, src on every value and vectors; a value you cannot verify stays null in unknowns. Never guess a rate. packs.checked says nothing changed.',
    'People only: completing a draft\'s unknowns (packs.complete), activating and retiring (PIN), applying to an outlet and undoing it (PIN), the outlet\'s city pack and its fee confirmation (PIN).',
  ],
  events: [
    'pack.activated { pack, code, version, retired }: a person activated a version.',
    'pack.applied { outlet, pack, code, version, from, apply }: a pack was applied to an outlet.',
    'pack.undone { outlet, apply, code }: an apply was taken back.',
  ],
};
