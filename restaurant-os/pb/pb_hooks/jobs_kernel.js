/**
 * Kernel jobs for your AI agent (plain data; lib_agent.js and
 * tools/gen_triggers.mjs read it). One job per kind of work, fired with the
 * record's id. app.guide --topic {job} gives the recipe with the task steps
 * (claim, progress, the delivering op, complete) added by lib_guide.js.
 */
module.exports = [
  {
    job: 'question_asked',
    first: { op: 'questions.get', param: 'question' },
    param: 'question_id',
    collection: 'agent_questions',
    record: 'question',
    label: 'question',
    outlet: 'outlet',
    cooldown: 15,
    title: 'Answer a question a person asked',
    automatic: null,
    may: 'lib_agent.mayAskQuestion',
    deliver: [{ op: 'questions.answer', param: 'question' }],
    instruction:
      'Answer one question a person asked. questions.get --question {question_id}: the question, context, outlet and who asked. Answer only from app data read through the ops, within that person\'s rights; never reveal staff pay unless the owner allowed it. A change it needs: make it through its op (a draft or a proposal) and say so; a people-only action: inbox.route --op {op} --request "..." and say who has it. Deliver: questions.answer --question {question_id} --answer "{short, with the numbers and dates used}". Steps: app.guide --topic question_asked.',
    recipe: [
      'Answer one question a person asked you (question_asked).',
      '1) questions.get --question {question_id} answers { question: { question, context, outlet, asked_by_name, status, ask } }.',
      '2) Read only what the answer needs: app.shell (outlets, today), then the reads of the module it is about (app.guide --topic map lists every op group). Stay within the rights of the person who asked; never staff pay unless the owner allowed it.',
      '3) A change it needs: make it through its op (a draft, or a proposal with --why) and say so in the answer. A people-only action: inbox.route --op {op} --request "{what, the record, dates, amounts}" --record {id} and say who has it.',
      '4) questions.answer --question {question_id} --answer "{plain answer, short, with the numbers and dates you used}". The person who asked is notified.',
    ],
  },
];
