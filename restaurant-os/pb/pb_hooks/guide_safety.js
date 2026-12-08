/**
 * app.guide section: food safety (checklists and runs, temperature logs,
 * labels and shelf lives, the HACCP plan, certificates, the allergen matrix,
 * records for inspectors).
 */
module.exports = {
  title: 'Food safety',
  rules: [
    'safety.today --outlet {id}: checklists due with their state, temperature points with the last reading and state, certificates expiring, the HACCP plan state. safety.records --from --to is what an inspector reads.',
    'Checklists: checklists.save drafts one (items: check, temp with a point or min and max, number, photo, note; schedule days and due). Yours stay drafts; a person makes them live (checklists.activate). checklists.starters gives opening, closing and cleaning templates with this outlet\'s points.',
    'People only: doing and signing runs (runs.start, runs.answer, runs.sign), logging temperatures (temps.log), annotations, printing labels, activating the HACCP plan, signing off allergens, archiving and exports. A signed run and every temperature log are locked: they take annotations only. Never ask a person to log a reading for you.',
    'Temperature points: temps.point-save sets one up. Limits come from safety.rules (the outlet country, with sources); a limit no source gives is null: ask the person for theirs, never guess one.',
    'Labels: labels.shelf-life-save sets how long a stock item or recipe keeps (hours exact, or days where the day made is day 1). People print labels; use-by is worked out in the outlet time zone.',
    'HACCP: haccp.context, then haccp.save --points [...] saves the draft (job safety_plan_draft). Keep limits from the rules; leave unknown ones empty with a note. A manager activates it.',
    'Certificates: certificates.save records food handler training, typhoid vaccination, halal, the premises licence and the country\'s own kinds with their expiry (attach a scan with path). Reminders go out by themselves 30 days ahead.',
    'Allergens: allergens.matrix shows each menu item against the outlet\'s list (from recipes and from the menu). Change a dish\'s allergens through its recipe or the menu item; a manager signs the matrix off.',
  ],
  events: [],
};
