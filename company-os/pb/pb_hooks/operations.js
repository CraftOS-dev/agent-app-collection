/// <reference path="../pb_data/types.d.ts" />
/**
 * What runs each operation in operations.json, and what this app asks its
 * agent for.
 *
 * Each handler is one the app's screens call too, at the route named above it, so
 * a person and an agent run the same code. The adapter has checked the caller and
 * the arguments, and had a person approve a destructive call, before one runs. See
 * "An operation run by a route handler" in reference/blueprint.md.
 */
const HOOKS = typeof __hooks === "undefined" ? __dirname : __hooks; // plain Node reads this file too

module.exports = {
  // Declared in events.json: what each may carry and how often it may be asked.
  events: require(`${HOOKS}/../../events.json`).events,
  onTask: (task, a2app) => require(`${__hooks}/agent_requests.js`).follow(task, a2app.app),
  readOnly: { agent_requests: ["status", "fired_by", "claimed_by", "result", "error"] },

  // This app keeps its own people and sign-in page.
  accounts: {
    collection: "users",
    person: (r) => ({ role: ["owner", "admin"].indexOf(r.getString("role")) !== -1 ? "owner" : "member", active: r.getBool("approved") }),
  },

  handlers: {
    // POST /api/ops/journey-autocheck (ops.pb.js)
    "journey.autocheck": (e) => {
      const lib = require(`${__hooks}/lib_company.js`);
      if (!e.auth) return e.json(401, { error: 'Sign in required' });
      if (!e.auth.isSuperuser() && !e.auth.getBool('approved')) {
        return e.json(403, { error: 'This account is not approved yet. An owner or admin grants access on the Team page.' });
      }
      try {
        return e.json(200, lib.runAutocheck(e.app));
      } catch (err) {
        console.error('journey-autocheck failed:', err);
        return e.json(500, { error: String(err) });
      }
    },

    // POST /api/ops/stage-recompute (ops.pb.js)
    "stage.recompute": (e) => {
      const lib = require(`${__hooks}/lib_company.js`);
      if (!e.auth) return e.json(401, { error: 'Sign in required' });
      if (!e.auth.isSuperuser() && !e.auth.getBool('approved')) {
        return e.json(403, { error: 'This account is not approved yet. An owner or admin grants access on the Team page.' });
      }
      try {
        return e.json(200, lib.runStageCheck(e.app));
      } catch (err) {
        console.error('stage-recompute failed:', err);
        return e.json(500, { error: String(err) });
      }
    },

    // POST /api/ops/stage-advance (ops.pb.js)
    "stage.advance": (e) => {
      const lib = require(`${__hooks}/lib_company.js`);
      if (!e.auth) return e.json(401, { error: 'Sign in required' });
      if (!e.auth.isSuperuser() && !e.auth.getBool('approved')) {
        return e.json(403, { error: 'This account is not approved yet. An owner or admin grants access on the Team page.' });
      }
      try {
        const body = e.requestInfo().body || {};
        if (!body.stage) return e.json(400, { error: 'stage is required' });
        return e.json(200, lib.advanceStage(e.app, String(body.stage)));
      } catch (err) {
        console.error('stage-advance failed:', err);
        return e.json(400, { error: String(err) });
      }
    },

    // POST /api/ops/workflows-run (ops.pb.js)
    "workflows.run": (e) => {
      const lib = require(`${__hooks}/lib_company.js`);
      const bridge = require(`${__hooks}/craftbot.js`);
      if (!e.auth) return e.json(401, { error: 'Sign in required' });
      if (!e.auth.isSuperuser() && !e.auth.getBool('approved')) {
        return e.json(403, { error: 'This account is not approved yet. An owner or admin grants access on the Team page.' });
      }
      const body = e.requestInfo().body || {};
      const workflow = String(body.workflow || '');
      try {
        let result;
        if (workflow === 'weekly_digest') {
          let digest = lib.buildDigest(e.app);
          // Minimal AI: one optional summary paragraph; deterministic digest
          // stands alone when the bridge is absent.
          try {
            const take = bridge.callLLM(
              'Here is a small company\'s weekly review data:\n\n' + digest,
              'In 2-3 plain, friendly sentences, point out the single most important thing to act on this week. No jargon, no bullet points.',
            );
            if (typeof take === 'string' && take.trim() !== '') {
              digest += '\n\n## CraftBot\'s take\n' + take.trim();
            }
          } catch (aiErr) {
            console.error('digest AI polish skipped:', aiErr);
          }
          const note = lib.saveDigestNote(e.app, digest);
          result = { note_id: note.id, title: note.getString('title') };
          lib.recordRun(e.app, 'weekly_digest', 'ok', 'Digest note created: ' + note.getString('title'));
        } else if (workflow === 'journey_autocheck') {
          result = lib.runAutocheck(e.app);
          lib.recordRun(e.app, 'journey_autocheck', 'ok', result.completed.length + ' step(s) auto-completed');
        } else if (workflow === 'stage_check') {
          result = lib.runStageCheck(e.app);
          lib.recordRun(e.app, 'stage_check', 'ok', result.suggested ? 'Suggested stage: ' + result.suggested : 'No change suggested');
        } else if (workflow === 'attention_sweep') {
          result = lib.runAttentionSweep(e.app);
          lib.recordRun(e.app, 'attention_sweep', 'ok', result.created + ' suggestion(s) created');
        } else {
          return e.json(400, { error: 'Unknown workflow: ' + workflow });
        }
        return e.json(200, { workflow: workflow, result: result });
      } catch (err) {
        console.error('workflows-run failed:', err);
        try {
          const lib2 = require(`${__hooks}/lib_company.js`);
          lib2.recordRun(e.app, workflow, 'error', String(err));
        } catch {
          /* recording is best-effort */
        }
        return e.json(500, { error: String(err) });
      }
    },

    // POST /api/ops/ai-draft-plan (ops.pb.js)
    "ai.draft-plan": (e) => {
      const lib = require(`${__hooks}/lib_company.js`);
      const bridge = require(`${__hooks}/craftbot.js`);
      if (!e.auth) return e.json(401, { error: 'Sign in required' });
      if (!e.auth.isSuperuser() && !e.auth.getBool('approved')) {
        return e.json(403, { error: 'This account is not approved yet. An owner or admin grants access on the Team page.' });
      }
      try {
        const company = lib.getCompany(e.app);
        if (company === null) return e.json(400, { error: 'No company yet' });
        const raw = bridge.callLLM(
          'Company name: ' + company.getString('name') +
            '\nWhat it does: ' + company.getString('what_it_does') +
            '\nType: ' + company.getString('company_type') +
            '\nStage: ' + company.getString('stage'),
          'Draft a one-page plan for this small company. Reply with STRICT JSON only: ' +
            '{"mission": "...", "who_we_serve": "...", "offer": "...", "how_money": "..."}. ' +
            'One or two plain, friendly sentences per field. No jargon.',
        );
        if (typeof raw !== 'string' || raw.trim() === '') {
          return e.json(503, { error: 'AI assist unavailable, the app works fine without it' });
        }
        let parsed;
        try {
          const cleaned = raw.trim().replace(/^```(json)?/i, '').replace(/```$/, '').trim();
          parsed = JSON.parse(cleaned);
        } catch {
          return e.json(502, { error: 'AI returned an unusable draft, try again' });
        }
        const filled = [];
        for (const field of ['mission', 'who_we_serve', 'offer', 'how_money']) {
          if (
            String(company.getString(field)).trim() === '' &&
            typeof parsed[field] === 'string' &&
            parsed[field].trim() !== ''
          ) {
            company.set(field, parsed[field].trim());
            filled.push(field);
          }
        }
        if (filled.length > 0) e.app.save(company);
        return e.json(200, { filled: filled });
      } catch (err) {
        console.error('ai-draft-plan failed:', err);
        return e.json(500, { error: String(err) });
      }
    },

    // POST /api/ops/ai-campaign-ideas (ops.pb.js)
    "marketing.ai_campaign_ideas": (e) => {
      const lib = require(`${__hooks}/lib_company.js`);
      const bridge = require(`${__hooks}/craftbot.js`);
      if (!e.auth) return e.json(401, { error: 'Sign in required' });
      if (!e.auth.isSuperuser() && !e.auth.getBool('approved')) {
        return e.json(403, { error: 'This account is not approved yet. An owner or admin grants access on the Team page.' });
      }
      try {
        const company = lib.getCompany(e.app);
        if (company === null) return e.json(400, { error: 'No company yet' });
        const body = e.requestInfo().body || {};
        const GOAL_TEXT = {
          awareness: 'get known (reach new people)',
          leads: 'get leads (people who show interest)',
          sales: 'get sales (turn interest into money)',
          loyalty: 'keep customers (repeat business and referrals)',
        };
        const goal = GOAL_TEXT[body.goal] ? body.goal : 'leads';
        const channelNames = app => {
          const rows = app.findRecordsByFilter('channels', "active = true", 'name', 0, 20);
          return rows.map((r) => r.getString('name')).filter((n) => n !== '');
        };
        const chans = channelNames(e.app);
        const raw = bridge.callLLM(
          'Company: ' + company.getString('name') +
            '\nWhat it does: ' + company.getString('what_it_does') +
            '\nWho we serve: ' + company.getString('who_we_serve') +
            '\nOffer: ' + company.getString('offer') +
            '\nStage: ' + company.getString('stage') +
            '\nChannels they already use: ' + (chans.length ? chans.join(', ') : 'none yet') +
            '\nMarketing goal for these ideas: ' + GOAL_TEXT[goal],
          'You help a very small business plan marketing. Suggest 3 concrete, low-cost campaign ideas for the stated goal. ' +
            'Reply with STRICT JSON only: {"ideas":[{"name":"short catchy name","angle":"one plain sentence on the idea","first_step":"one small first action"}]}. ' +
            'No jargon, no budgets over what a small business can afford, nothing requiring a big team.',
        );
        if (typeof raw !== 'string' || raw.trim() === '') {
          return e.json(503, { error: 'AI assist unavailable, plan campaigns manually for now' });
        }
        let parsed;
        try {
          const cleaned = raw.trim().replace(/^```(json)?/i, '').replace(/```$/, '').trim();
          parsed = JSON.parse(cleaned);
        } catch {
          return e.json(502, { error: 'AI returned an unusable draft, try again' });
        }
        const ideas = Array.isArray(parsed.ideas) ? parsed.ideas.slice(0, 5).filter((i) => i && typeof i.name === 'string') : [];
        if (ideas.length === 0) return e.json(502, { error: 'AI returned no usable ideas, try again' });
        return e.json(200, { goal: goal, ideas: ideas });
      } catch (err) {
        console.error('ai-campaign-ideas failed:', err);
        return e.json(500, { error: String(err) });
      }
    },

    // POST /api/ops/ai-content-draft (ops.pb.js)
    "marketing.ai_content_draft": (e) => {
      const lib = require(`${__hooks}/lib_company.js`);
      const bridge = require(`${__hooks}/craftbot.js`);
      if (!e.auth) return e.json(401, { error: 'Sign in required' });
      if (!e.auth.isSuperuser() && !e.auth.getBool('approved')) {
        return e.json(403, { error: 'This account is not approved yet. An owner or admin grants access on the Team page.' });
      }
      try {
        const company = lib.getCompany(e.app);
        if (company === null) return e.json(400, { error: 'No company yet' });
        const body = e.requestInfo().body || {};
        let promo = null;
        let title = String(body.title || '').trim();
        let format = String(body.format || '').trim();
        if (body.promoId) {
          try {
            promo = e.app.findRecordById('promos', String(body.promoId));
            if (title === '') title = promo.getString('title');
            if (format === '') format = promo.getString('format');
          } catch {
            /* fall back to raw params */
          }
        }
        if (title === '') return e.json(400, { error: 'A title is required to draft copy' });
        const FORMAT_TEXT = {
          post: 'a short social media post (a few lines, friendly, one call to action)',
          email: 'a short marketing email (subject line on the first line, then 2-3 short paragraphs)',
          ad: 'a short ad (one punchy headline, one line of body, one call to action)',
          article: 'a blog article outline (a title and 4-6 bullet section headings)',
          event: 'a short event announcement (what, when, why come)',
          other: 'a short piece of marketing copy',
        };
        const raw = bridge.callLLM(
          'Business: ' + company.getString('name') +
            '\nWhat it does: ' + company.getString('what_it_does') +
            '\nWho we serve: ' + company.getString('who_we_serve') +
            '\nOffer: ' + company.getString('offer') +
            '\nContent title/topic: ' + title,
          'Write ' + (FORMAT_TEXT[format] || FORMAT_TEXT.other) + ' for this small business. ' +
            'Plain, warm, human. No hashtags spam, no jargon, no emojis unless natural. Return ONLY the copy, no preamble.',
        );
        if (typeof raw !== 'string' || raw.trim() === '') {
          return e.json(503, { error: 'AI assist unavailable, write the copy yourself for now' });
        }
        const copy = raw.trim();
        let saved = false;
        if (promo !== null && String(promo.getString('note')).trim() === '') {
          promo.set('note', copy);
          e.app.save(promo);
          saved = true;
        }
        return e.json(200, { copy: copy, saved: saved });
      } catch (err) {
        console.error('ai-content-draft failed:', err);
        return e.json(500, { error: String(err) });
      }
    },

    // GET /api/ops/company-overview (agent_ops.pb.js)
    "company.overview": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).companyOverview(app, p, ctx)),

    // GET /api/ops/journey-status (agent_ops.pb.js)
    "journey.status": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).journeyStatus(app, p, ctx)),

    // GET /api/ops/customers-pipeline (agent_ops.pb.js)
    "customers.pipeline": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).customersPipeline(app, p, ctx)),

    // GET /api/ops/money-summary (agent_ops.pb.js)
    "money.summary": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).moneySummary(app, p, ctx)),

    // GET /api/ops/goals-scorecard (agent_ops.pb.js)
    "goals.scorecard": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).goalsScorecard(app, p, ctx)),

    // GET /api/ops/marketing-dashboard (agent_ops.pb.js)
    "marketing.dashboard": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).marketingDashboard(app, p, ctx)),

    // GET /api/ops/team-list (agent_ops.pb.js)
    "team.list": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).teamList(app, p, ctx)),

    // GET /api/ops/files-download (agent_ops.pb.js)
    "files.download": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).filesDownload(app, p, ctx)),

    // POST /api/ops/company-update (agent_ops.pb.js)
    "company.update": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).companyUpdate(app, p, ctx)),

    // POST /api/ops/journey-set-step (agent_ops.pb.js)
    "journey.set_step": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).journeySetStep(app, p, ctx)),

    // POST /api/ops/customers-save (agent_ops.pb.js)
    "customers.save": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).customersSave(app, p, ctx)),

    // POST /api/ops/money-record-invoice-income (agent_ops.pb.js)
    "money.record_invoice_income": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).moneyRecordInvoiceIncome(app, p, ctx)),

    // POST /api/ops/marketing-record-spend (agent_ops.pb.js)
    "marketing.record_spend": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).marketingRecordSpend(app, p, ctx)),

    // POST /api/ops/goals-set-number (agent_ops.pb.js)
    "goals.set_number": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).goalsSetNumber(app, p, ctx)),

    // POST /api/ops/roadmap-link (agent_ops.pb.js)
    "roadmap.link": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).roadmapLink(app, p, ctx)),

    // POST /api/ops/processes-use-template (agent_ops.pb.js)
    "processes.use_template": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).processesUseTemplate(app, p, ctx)),

    // POST /api/ops/files-upload (agent_ops.pb.js)
    "files.upload": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).filesUpload(app, p, ctx)),

    // POST /api/ops/kanban-attach (agent_ops.pb.js)
    "kanban.attach": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).kanbanAttach(app, p, ctx)),

    // POST /api/ops/kanban-detach (agent_ops.pb.js)
    "kanban.detach": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).kanbanDetach(app, p, ctx)),

    // POST /api/ops/roadmap-auto-layout (agent_ops.pb.js)
    "roadmap.auto_layout": (e) => require(`${__hooks}/lib_agent.js`).handle(e, (p, app, ctx) => require(`${__hooks}/lib_agent.js`).roadmapAutoLayout(app, p, ctx)),
  },
};
