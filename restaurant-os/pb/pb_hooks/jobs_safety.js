/**
 * Food safety jobs for your AI agent (plain data; lib_agent.js and
 * tools/gen_triggers.mjs read it; BUILD_SPEC 9). One job: drafting the
 * HACCP plan of an outlet, fired by a person's "Draft with agent". Never by
 * a timer. The ask lives on the outlet's safety row (safety_outlets, whose
 * id is the outlet id) and closes when the draft is saved (haccp.save).
 */
module.exports = [
  {
    job: 'safety_plan_draft',
    first: { op: 'haccp.context', param: 'outlet' },
    param: 'outlet_id',
    collection: 'safety_outlets',
    record: 'outlet',
    label: '',
    outlet: 'outlet',
    cooldown: 30,
    title: 'Draft the HACCP plan of an outlet',
    automatic: null,
    deliver: [{ op: 'haccp.save', param: 'outlet' }],
    instruction:
      "Draft the HACCP plan of outlet {outlet_id}. haccp.context --outlet {outlet_id}: country rules with sources, storage, temperature points, checklists, menu, recipes, plans so far, the standard steps. Keep the standard steps this kitchen has and add its own; per step: hazards, CCP or not, limit, monitoring, corrective action, verification, records. Limits only from the rules or sources; an unknown legal limit stays empty and the note says so. Deliver: haccp.save --outlet {outlet_id} --points '[...]' --note \"...\". It stays a draft until a manager activates it.",
    recipe: [
      "Draft the HACCP plan of one outlet (safety_plan_draft).",
      "1) haccp.context --outlet {outlet_id} answers the country rules (limits with sources), storage areas, temperature points, checklists, menu categories, recipes, the current plans and the standard steps with known limits.",
      "2) Start from the standard steps: keep the steps this kitchen has (cooking, cooling, hot holding only when its dishes need them) and add its own (sous vide, raw fish).",
      "3) haccp.save --outlet {outlet_id} --note \"{what to check}\" --points '[{\"step\":\"Cold storage\",\"ccp\":true,\"hazards\":[{\"kind\":\"biological\",\"text\":\"growth of bacteria\"}],\"limit\":\"5 C or below (source)\",\"monitoring\":\"probe twice a day\",\"corrective\":\"move stock, discard over 2 hours\",\"verification\":\"weekly log review\",\"records\":\"temperature log\"}]' (or --standard true to start from the standard steps). Limits only from the rules or sources; an unknown one stays empty and the note says so.",
      "4) It stays a draft until a manager activates it.",
    ],
  },
];
