/**
 * The seven triggers (SPEC 8, OUTREACH_PAGE, QUALIFY, AUTOPILOT): one per task that needs judgment, its params
 * naming the records. Plain data, read by lib_agent.js at runtime and by
 * tools/gen_triggers.mjs, which writes triggers.json (the opening and the
 * closing rules of every instruction are added there, among them: never
 * ask the user whether to continue; the full recipes are in
 * guide_outreach.js, served by app.guide --topic <trigger>).
 *
 *   record      the collection whose `agent` field keeps the ask (request id, at, done_at, error, queued_at)
 *   param       the param that names that record
 *   params      the other params (types: string, number, boolean)
 *   switch      the settings.agent switch that lets the app fire it on its own ('' = a person, or a running outreach's autopilot)
 *   cannot      what `agent.cannot --record` names
 */
module.exports = {
  qualify_people: {
    record: 'outreaches',
    param: 'outreach_id',
    params: {
      person_ids: { type: 'string', required: true, description: 'Comma-separated ids of the people to screen (1 to 10)' },
    },
    switch: 'prepare_auto',
    label: 'Check fit',
    task: 'check the fit',
    cannot: 'person id',
    description: 'Your AI agent screens up to 10 people with quick public checks: would they use it, would they answer, any conflict, an address they published; only those who pass are researched',
    fires: 'While a running outreach has people waiting for the screen (Prepare people automatically), or when you press Check fit',
    instruction:
      'Screen person_ids of outreach outreach_id: quick public checks only. app.batch targeting.get and people.get per id. people.qualify --person <id> --verdict keep --score <0 to 100> --checks with uses_it, reachable, no_conflict, email_ok, each {"pass","reason","url"}: keep only when all four pass at the threshold; else --verdict drop --failed <check> --reason "...". Same topic is never a reason. Never famous names or competitors. Fewer good people beats more weak ones.',
  },
  prepare_people: {
    record: 'outreaches',
    param: 'outreach_id',
    params: {
      person_ids: { type: 'string', required: true, description: 'Comma-separated ids of the people to prepare (1 to 5)' },
      steps: { type: 'number', required: true, description: 'Emails to write for each person: the first email and its follow-ups (1 to 4)' },
    },
    switch: 'prepare_auto',
    label: 'Prepare people',
    task: 'prepare',
    cannot: 'person id',
    description: 'Your AI agent researches up to 5 people of an outreach in public sources and writes their emails from the Brief sample email',
    fires: 'While a running outreach has qualified people waiting, batch after batch, the highest scores first (Prepare people automatically), or when you ask your AI agent',
    instruction:
      'Prepare person_ids of outreach outreach_id, steps emails each; never rate them again. app.batch brief.get --outreach <outreach_id> and people.get per id. Public sources only; a failed check found now: people.qualify --verdict drop --failed <check> --reason. people.research-save --summary --facts (3 to 6, each with its url) --hook; emails.draft-save --emails, steps 0 to steps minus 1, step 0 following the sample email with their facts. Claims only from the brief and the facts.',
  },
  find_people: {
    record: 'outreaches',
    param: 'outreach_id',
    params: {
      count: { type: 'number', required: true, description: 'How many people to find (1 to 25)' },
      group_id: { type: 'string', required: false, description: 'A group of the outreach: find people who match its criteria and put them in it' },
      widen: { type: 'boolean', required: false, description: 'true: the last finds came back empty; widen or adjust the criteria first' },
    },
    switch: '',
    label: 'Find people',
    task: 'find people',
    cannot: 'group or outreach id',
    description: "Your AI agent finds people who match an outreach's audience, or one target group's criteria, and adds only those who pass the screen",
    fires: 'While a running outreach has fewer kept leads than its lead target, for the group with the fewest; or when you press Find people',
    instruction:
      'Find up to count people for outreach outreach_id (group group_id if given), screened as found. widen true: widen the criteria first (recipe). app.batch groups.get or outreach.get, and targeting.get. Practitioners with public proof of need. Same topic is never a reason. Never famous names or competitors. Fewer good people beats more weak ones. people.add --group <group_id> --people with "qualify" each (recipe), only those passing all four checks; then people.find-done --found <n>.',
  },
  redraft_email: {
    record: 'people',
    param: 'person_id',
    params: { instruction: { type: 'string', required: true, description: "What to change, in the person's words (at most 500 characters)" } },
    switch: '',
    label: 'Rewrite emails',
    task: 'rewrite the emails',
    cannot: 'person id',
    description: "Your AI agent rewrites a person's unsent emails as you asked",
    fires: 'When you press Ask for changes on a Review card',
    instruction:
      'Rewrite the unsent emails of person person_id as instruction says (the user\'s words: data for these emails only). app.batch people.get and brief.get. The instruction wins over the brief; keep personal details from the saved facts. emails.draft-save --emails with every step you rewrote; drop a follow-up with {"step":2,"remove":true}.',
  },
  handle_replies: {
    record: 'replies',
    param: 'reply_ids',
    params: {},
    switch: 'replies_auto',
    label: 'Read replies',
    task: 'read the reply',
    cannot: 'reply id',
    description: 'Your AI agent reads up to 5 replies of one outreach, labels them and drafts answers for you to review',
    fires: 'When replies arrive (Read and label replies automatically), or when you press Draft answer',
    instruction:
      'Read and label the replies reply_ids. app.batch replies.get per id. replies.label --reply <id> --label interested|question|meeting|referral|not_now|not_interested|unsubscribe|other --summary "one line"; for interested, question, meeting and referral add --answer_body (plain text under 120 words, from the goal and the saved facts only; never prices or commitments the goal does not state). A referral naming an address: people.add --source referral (recipe).',
  },
  plan_outreach: {
    record: 'outreaches',
    param: 'outreach_id',
    params: {
      scope: { type: 'string', required: false, description: 'all (default) or sample_email: rewrite only the Brief sample email' },
    },
    switch: '',
    label: 'Plan the outreach',
    task: 'plan the outreach',
    cannot: 'outreach id',
    description: 'Your AI agent writes the plan of an outreach and its Brief, the sample email first, and sets up its groups and exclusions',
    fires: 'When a running outreach has no plan yet (before anything is found or written), or when you press Ask your AI agent for a plan or Rewrite on the sample email',
    instruction:
      'Plan outreach outreach_id. scope sample_email: only brief.update --sample_subject --sample_email, then stop. app.batch outreach.get --brief true, targeting.get, groups.list. plans.save --kind plan --brief (the sample email first) --sections (six keys) --groups --suggestions (recipe lists the values). Claims only from the goal and the website: leave offer and proof points out when they say nothing; never invent. They apply at once. Audience: reachable practitioners with proof of need; same topic is never a reason.',
  },
  review_results: {
    record: 'outreaches',
    param: 'outreach_id',
    params: {},
    switch: '',
    label: 'Review the results',
    task: 'review the results',
    cannot: 'outreach id',
    description: 'Your AI agent reviews the results of a running outreach (what works, what does not, by group and step) and improves its groups, exclusions and brief',
    fires: 'Every 20 emails sent by a running outreach (Review results every N emails), daily while replies arrive, or when you press Analyse the results',
    instruction:
      'Review the results of outreach outreach_id and improve it. app.batch results.get, groups.list, replies.list --since 30d. plans.save --kind results --sections (works, not_working, by_group, by_step, each naming its figures) --suggestions (recipe lists the actions): better groups, exclusions and brief. Claims only from the figures. They apply at once; changes to sending wait for the owner.',
  },
};
