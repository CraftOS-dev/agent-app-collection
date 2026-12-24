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

  handlers: {
    // GET /api/ops/advances/get (routes.pb.js)
    "advances.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'advances.get'),

    // GET /api/ops/advances/list (routes.pb.js)
    "advances.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'advances.list'),

    // GET /api/ops/agent/triggers (routes.pb.js)
    "agent.triggers": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'agent.triggers'),

    // GET /api/ops/app/guide (routes.pb.js)
    "app.guide": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.guide'),

    // GET /api/ops/app/home (routes.pb.js)
    "app.home": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.home'),

    // GET /api/ops/app/status (routes.pb.js)
    "app.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.status'),

    // POST /api/ops/applications/add (routes.pb.js)
    "applications.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'applications.add'),

    // GET /api/ops/applications/get (routes.pb.js)
    "applications.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'applications.get'),

    // GET /api/ops/applications/list (routes.pb.js)
    "applications.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'applications.list'),

    // GET /api/ops/approval-flows/list (routes.pb.js)
    "approval-flows.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'approval-flows.list'),

    // GET /api/ops/approvals/get (routes.pb.js)
    "approvals.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'approvals.get'),

    // GET /api/ops/approvals/list (routes.pb.js)
    "approvals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'approvals.list'),

    // POST /api/ops/assets/add (routes.pb.js)
    "assets.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.add'),

    // GET /api/ops/assets/get (routes.pb.js)
    "assets.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.get'),

    // POST /api/ops/assets/import (routes.pb.js)
    "assets.import": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.import'),

    // POST /api/ops/assets/import-check (routes.pb.js)
    "assets.import-check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.import-check'),

    // POST /api/ops/assets/issue (routes.pb.js)
    "assets.issue": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.issue'),

    // GET /api/ops/assets/list (routes.pb.js)
    "assets.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.list'),

    // POST /api/ops/assets/return (routes.pb.js)
    "assets.return": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.return'),

    // POST /api/ops/assets/update (routes.pb.js)
    "assets.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'assets.update'),

    // GET /api/ops/attendance-requests/list (routes.pb.js)
    "attendance-requests.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attendance-requests.list'),

    // GET /api/ops/attendance/board (routes.pb.js)
    "attendance.board": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attendance.board'),

    // GET /api/ops/attendance/get (routes.pb.js)
    "attendance.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attendance.get'),

    // GET /api/ops/attendance/list (routes.pb.js)
    "attendance.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attendance.list'),

    // POST /api/ops/attendance/mark (routes.pb.js)
    "attendance.mark": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attendance.mark'),

    // POST /api/ops/attendance/mark-bulk (routes.pb.js)
    "attendance.mark-bulk": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attendance.mark-bulk'),

    // GET /api/ops/attendance/month (routes.pb.js)
    "attendance.month": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attendance.month'),

    // POST /api/ops/attendance/process (routes.pb.js)
    "attendance.process": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attendance.process'),

    // POST /api/ops/attendance/reset (routes.pb.js)
    "attendance.reset": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'attendance.reset'),

    // GET /api/ops/audit/list (routes.pb.js)
    "audit.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'audit.list'),

    // GET /api/ops/auth/me (routes.pb.js)
    "auth.me": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'auth.me'),

    // POST /api/ops/backpay/apply (routes.pb.js)
    "backpay.apply": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'backpay.apply'),

    // GET /api/ops/backpay/preview (routes.pb.js)
    "backpay.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'backpay.preview'),

    // GET /api/ops/bank/list (routes.pb.js)
    "bank.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bank.list'),

    // GET /api/ops/bankfiles/list (routes.pb.js)
    "bankfiles.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'bankfiles.list'),

    // POST /api/ops/benefits/end (routes.pb.js)
    "benefits.end": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'benefits.end'),

    // POST /api/ops/benefits/enroll (routes.pb.js)
    "benefits.enroll": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'benefits.enroll'),

    // GET /api/ops/benefits/list (routes.pb.js)
    "benefits.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'benefits.list'),

    // POST /api/ops/benefits/plan-save (routes.pb.js)
    "benefits.plan-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'benefits.plan-save'),

    // GET /api/ops/benefits/plans (routes.pb.js)
    "benefits.plans": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'benefits.plans'),

    // POST /api/ops/calendars/add (routes.pb.js)
    "calendars.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'calendars.add'),

    // GET /api/ops/calendars/get (routes.pb.js)
    "calendars.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'calendars.get'),

    // GET /api/ops/calendars/list (routes.pb.js)
    "calendars.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'calendars.list'),

    // POST /api/ops/calendars/seed (routes.pb.js)
    "calendars.seed": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'calendars.seed'),

    // POST /api/ops/calendars/update (routes.pb.js)
    "calendars.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'calendars.update'),

    // GET /api/ops/calendars/working-days (routes.pb.js)
    "calendars.working-days": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'calendars.working-days'),

    // GET /api/ops/calibration/view (routes.pb.js)
    "calibration.view": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'calibration.view'),

    // POST /api/ops/candidates/add (routes.pb.js)
    "candidates.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.add'),

    // GET /api/ops/candidates/check (routes.pb.js)
    "candidates.check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.check'),

    // GET /api/ops/candidates/get (routes.pb.js)
    "candidates.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.get'),

    // POST /api/ops/candidates/import (routes.pb.js)
    "candidates.import": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.import'),

    // GET /api/ops/candidates/list (routes.pb.js)
    "candidates.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.list'),

    // POST /api/ops/candidates/note (routes.pb.js)
    "candidates.note": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.note'),

    // GET /api/ops/candidates/resume (routes.pb.js)
    "candidates.resume": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.resume'),

    // POST /api/ops/candidates/resume-set (routes.pb.js)
    "candidates.resume-set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.resume-set'),

    // POST /api/ops/candidates/update (routes.pb.js)
    "candidates.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.update'),

    // POST /api/ops/checkins/add (routes.pb.js)
    "checkins.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checkins.add'),

    // GET /api/ops/checkins/flagged (routes.pb.js)
    "checkins.flagged": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checkins.flagged'),

    // GET /api/ops/checkins/list (routes.pb.js)
    "checkins.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checkins.list'),

    // POST /api/ops/checkins/void (routes.pb.js)
    "checkins.void": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checkins.void'),

    // POST /api/ops/checklist-templates/copy (routes.pb.js)
    "checklist-templates.copy": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklist-templates.copy'),

    // GET /api/ops/checklist-templates/get (routes.pb.js)
    "checklist-templates.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklist-templates.get'),

    // GET /api/ops/checklist-templates/list (routes.pb.js)
    "checklist-templates.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklist-templates.list'),

    // POST /api/ops/checklist-templates/save (routes.pb.js)
    "checklist-templates.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklist-templates.save'),

    // POST /api/ops/checklist-templates/seed (routes.pb.js)
    "checklist-templates.seed": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklist-templates.seed'),

    // POST /api/ops/checklists/first-day (routes.pb.js)
    "checklists.first-day": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklists.first-day'),

    // GET /api/ops/checklists/get (routes.pb.js)
    "checklists.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklists.get'),

    // GET /api/ops/checklists/list (routes.pb.js)
    "checklists.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklists.list'),

    // POST /api/ops/checklists/start (routes.pb.js)
    "checklists.start": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'checklists.start'),

    // POST /api/ops/claim-lines/add (routes.pb.js)
    "claim-lines.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claim-lines.add'),

    // POST /api/ops/claim-lines/delete (routes.pb.js)
    "claim-lines.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claim-lines.delete'),

    // POST /api/ops/claim-lines/flag (routes.pb.js)
    "claim-lines.flag": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claim-lines.flag'),

    // POST /api/ops/claim-lines/read-failed (routes.pb.js)
    "claim-lines.read-failed": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claim-lines.read-failed'),

    // POST /api/ops/claim-lines/read-result (routes.pb.js)
    "claim-lines.read-result": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claim-lines.read-result'),

    // GET /api/ops/claim-lines/receipt (routes.pb.js)
    "claim-lines.receipt": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claim-lines.receipt'),

    // POST /api/ops/claim-lines/update (routes.pb.js)
    "claim-lines.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claim-lines.update'),

    // GET /api/ops/claim-lines/waiting (routes.pb.js)
    "claim-lines.waiting": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claim-lines.waiting'),

    // POST /api/ops/claims/create (routes.pb.js)
    "claims.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.create'),

    // POST /api/ops/claims/delete (routes.pb.js)
    "claims.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.delete'),

    // GET /api/ops/claims/get (routes.pb.js)
    "claims.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.get'),

    // GET /api/ops/claims/list (routes.pb.js)
    "claims.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.list'),

    // POST /api/ops/claims/reopen (routes.pb.js)
    "claims.reopen": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.reopen'),

    // POST /api/ops/claims/update (routes.pb.js)
    "claims.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'claims.update'),

    // GET /api/ops/clock/status (routes.pb.js)
    "clock.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'clock.status'),

    // GET /api/ops/comp/list (routes.pb.js)
    "comp.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'comp.list'),

    // POST /api/ops/comp/request (routes.pb.js)
    "comp.request": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'comp.request'),

    // GET /api/ops/components/list (routes.pb.js)
    "components.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'components.list'),

    // POST /api/ops/components/save (routes.pb.js)
    "components.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'components.save'),

    // POST /api/ops/components/seed (routes.pb.js)
    "components.seed": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'components.seed'),

    // POST /api/ops/cost-centers/add (routes.pb.js)
    "cost-centers.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'cost-centers.add'),

    // GET /api/ops/cost-centers/list (routes.pb.js)
    "cost-centers.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'cost-centers.list'),

    // POST /api/ops/cost-centers/update (routes.pb.js)
    "cost-centers.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'cost-centers.update'),

    // GET /api/ops/countries/get (routes.pb.js)
    "countries.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'countries.get'),

    // GET /api/ops/countries/list (routes.pb.js)
    "countries.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'countries.list'),

    // POST /api/ops/cycles/create (routes.pb.js)
    "cycles.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'cycles.create'),

    // GET /api/ops/cycles/defaults (routes.pb.js)
    "cycles.defaults": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'cycles.defaults'),

    // GET /api/ops/cycles/get (routes.pb.js)
    "cycles.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'cycles.get'),

    // GET /api/ops/cycles/list (routes.pb.js)
    "cycles.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'cycles.list'),

    // GET /api/ops/cycles/preview (routes.pb.js)
    "cycles.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'cycles.preview'),

    // POST /api/ops/cycles/update (routes.pb.js)
    "cycles.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'cycles.update'),

    // GET /api/ops/declarations/file (routes.pb.js)
    "declarations.file": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'declarations.file'),

    // GET /api/ops/declarations/get (routes.pb.js)
    "declarations.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'declarations.get'),

    // GET /api/ops/declarations/list (routes.pb.js)
    "declarations.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'declarations.list'),

    // POST /api/ops/declarations/proof (routes.pb.js)
    "declarations.proof": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'declarations.proof'),

    // POST /api/ops/declarations/save (routes.pb.js)
    "declarations.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'declarations.save'),

    // GET /api/ops/declarations/types (routes.pb.js)
    "declarations.types": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'declarations.types'),

    // POST /api/ops/departments/add (routes.pb.js)
    "departments.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'departments.add'),

    // GET /api/ops/departments/list (routes.pb.js)
    "departments.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'departments.list'),

    // POST /api/ops/departments/update (routes.pb.js)
    "departments.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'departments.update'),

    // POST /api/ops/documents/add (routes.pb.js)
    "documents.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'documents.add'),

    // GET /api/ops/documents/file (routes.pb.js)
    "documents.file": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'documents.file'),

    // GET /api/ops/documents/list (routes.pb.js)
    "documents.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'documents.list'),

    // POST /api/ops/documents/update (routes.pb.js)
    "documents.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'documents.update'),

    // GET /api/ops/employee-skills/list (routes.pb.js)
    "employee-skills.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employee-skills.list'),

    // POST /api/ops/employee-skills/remove (routes.pb.js)
    "employee-skills.remove": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employee-skills.remove'),

    // POST /api/ops/employee-skills/set (routes.pb.js)
    "employee-skills.set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employee-skills.set'),

    // POST /api/ops/employment-types/add (routes.pb.js)
    "employment-types.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employment-types.add'),

    // GET /api/ops/employment-types/list (routes.pb.js)
    "employment-types.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employment-types.list'),

    // POST /api/ops/employment-types/update (routes.pb.js)
    "employment-types.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employment-types.update'),

    // POST /api/ops/employments/update (routes.pb.js)
    "employments.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'employments.update'),

    // POST /api/ops/entities/add (routes.pb.js)
    "entities.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'entities.add'),

    // GET /api/ops/entities/get (routes.pb.js)
    "entities.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'entities.get'),

    // GET /api/ops/entities/list (routes.pb.js)
    "entities.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'entities.list'),

    // POST /api/ops/entities/update (routes.pb.js)
    "entities.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'entities.update'),

    // GET /api/ops/exit-forms/list (routes.pb.js)
    "exit-forms.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exit-forms.list'),

    // POST /api/ops/exit-forms/save (routes.pb.js)
    "exit-forms.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exit-forms.save'),

    // GET /api/ops/expense-categories/list (routes.pb.js)
    "expense-categories.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'expense-categories.list'),

    // POST /api/ops/expense-categories/save (routes.pb.js)
    "expense-categories.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'expense-categories.save'),

    // POST /api/ops/expense-categories/seed (routes.pb.js)
    "expense-categories.seed": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'expense-categories.seed'),

    // GET /api/ops/expenses/home (routes.pb.js)
    "expenses.home": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'expenses.home'),

    // GET /api/ops/expenses/me (routes.pb.js)
    "expenses.me": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'expenses.me'),

    // GET /api/ops/expenses/policy (routes.pb.js)
    "expenses.policy": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'expenses.policy'),

    // POST /api/ops/expenses/policy-save (routes.pb.js)
    "expenses.policy-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'expenses.policy-save'),

    // GET /api/ops/expenses/spend (routes.pb.js)
    "expenses.spend": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'expenses.spend'),

    // GET /api/ops/feedback/list (routes.pb.js)
    "feedback.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'feedback.list'),

    // GET /api/ops/filings/calendar (routes.pb.js)
    "filings.calendar": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'filings.calendar'),

    // POST /api/ops/filings/generate (routes.pb.js)
    "filings.generate": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'filings.generate'),

    // GET /api/ops/filings/get (routes.pb.js)
    "filings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'filings.get'),

    // GET /api/ops/filings/list (routes.pb.js)
    "filings.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'filings.list'),

    // POST /api/ops/filings/prepare (routes.pb.js)
    "filings.prepare": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'filings.prepare'),

    // POST /api/ops/filings/set-due (routes.pb.js)
    "filings.set-due": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'filings.set-due'),

    // GET /api/ops/fx/list (routes.pb.js)
    "fx.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'fx.list'),

    // POST /api/ops/fx/refresh (routes.pb.js)
    "fx.refresh": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'fx.refresh'),

    // POST /api/ops/goals/checkin (routes.pb.js)
    "goals.checkin": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.checkin'),

    // POST /api/ops/goals/create (routes.pb.js)
    "goals.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.create'),

    // GET /api/ops/goals/get (routes.pb.js)
    "goals.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.get'),

    // POST /api/ops/goals/import (routes.pb.js)
    "goals.import": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.import'),

    // POST /api/ops/goals/import-check (routes.pb.js)
    "goals.import-check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.import-check'),

    // GET /api/ops/goals/list (routes.pb.js)
    "goals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.list'),

    // GET /api/ops/goals/tree (routes.pb.js)
    "goals.tree": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.tree'),

    // POST /api/ops/goals/update (routes.pb.js)
    "goals.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'goals.update'),

    // POST /api/ops/grades/add (routes.pb.js)
    "grades.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'grades.add'),

    // GET /api/ops/grades/list (routes.pb.js)
    "grades.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'grades.list'),

    // POST /api/ops/grades/update (routes.pb.js)
    "grades.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'grades.update'),

    // GET /api/ops/grievance-types/list (routes.pb.js)
    "grievance-types.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'grievance-types.list'),

    // POST /api/ops/grievance-types/save (routes.pb.js)
    "grievance-types.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'grievance-types.save'),

    // GET /api/ops/grievances/get (routes.pb.js)
    "grievances.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'grievances.get'),

    // GET /api/ops/grievances/list (routes.pb.js)
    "grievances.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'grievances.list'),

    // POST /api/ops/grievances/note (routes.pb.js)
    "grievances.note": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'grievances.note'),

    // GET /api/ops/handbook/acks (routes.pb.js)
    "handbook.acks": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'handbook.acks'),

    // GET /api/ops/handbook/get (routes.pb.js)
    "handbook.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'handbook.get'),

    // GET /api/ops/handbook/list (routes.pb.js)
    "handbook.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'handbook.list'),

    // POST /api/ops/handbook/save (routes.pb.js)
    "handbook.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'handbook.save'),

    // GET /api/ops/handbook/text (routes.pb.js)
    "handbook.text": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'handbook.text'),

    // GET /api/ops/hiring/calendar (routes.pb.js)
    "hiring.calendar": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'hiring.calendar'),

    // GET /api/ops/hiring/home (routes.pb.js)
    "hiring.home": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'hiring.home'),

    // GET /api/ops/hiring/people (routes.pb.js)
    "hiring.people": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'hiring.people'),

    // GET /api/ops/hiring/retention (routes.pb.js)
    "hiring.retention": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'hiring.retention'),

    // GET /api/ops/hiring/settings (routes.pb.js)
    "hiring.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'hiring.settings'),

    // POST /api/ops/holds/hold (routes.pb.js)
    "holds.hold": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'holds.hold'),

    // GET /api/ops/holds/list (routes.pb.js)
    "holds.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'holds.list'),

    // POST /api/ops/holidays/add (routes.pb.js)
    "holidays.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'holidays.add'),

    // POST /api/ops/holidays/update (routes.pb.js)
    "holidays.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'holidays.update'),

    // GET /api/ops/home/admin (routes.pb.js)
    "home.admin": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'home.admin'),

    // GET /api/ops/home/directory (routes.pb.js)
    "home.directory": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'home.directory'),

    // GET /api/ops/home/manager (routes.pb.js)
    "home.manager": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'home.manager'),

    // GET /api/ops/home/me (routes.pb.js)
    "home.me": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'home.me'),

    // GET /api/ops/ids/list (routes.pb.js)
    "ids.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ids.list'),

    // GET /api/ops/imports/list (routes.pb.js)
    "imports.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'imports.list'),

    // POST /api/ops/inbox/route (routes.pb.js)
    "inbox.route": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'inbox.route'),

    // GET /api/ops/interview-kits/list (routes.pb.js)
    "interview-kits.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'interview-kits.list'),

    // POST /api/ops/interview-kits/save (routes.pb.js)
    "interview-kits.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'interview-kits.save'),

    // GET /api/ops/interviews/get (routes.pb.js)
    "interviews.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'interviews.get'),

    // GET /api/ops/interviews/list (routes.pb.js)
    "interviews.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'interviews.list'),

    // POST /api/ops/interviews/schedule (routes.pb.js)
    "interviews.schedule": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'interviews.schedule'),

    // POST /api/ops/interviews/summary (routes.pb.js)
    "interviews.summary": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'interviews.summary'),

    // POST /api/ops/interviews/update (routes.pb.js)
    "interviews.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'interviews.update'),

    // POST /api/ops/job/edit (routes.pb.js)
    "job.edit": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'job.edit'),

    // GET /api/ops/job/history (routes.pb.js)
    "job.history": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'job.history'),

    // POST /api/ops/job/update (routes.pb.js)
    "job.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'job.update'),

    // GET /api/ops/journal/accounts (routes.pb.js)
    "journal.accounts": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journal.accounts'),

    // POST /api/ops/journal/accounts-set (routes.pb.js)
    "journal.accounts-set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journal.accounts-set'),

    // GET /api/ops/journal/preview (routes.pb.js)
    "journal.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'journal.preview'),

    // GET /api/ops/kiosk/devices (routes.pb.js)
    "kiosk.devices": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'kiosk.devices'),

    // GET /api/ops/kiosk/pin-status (routes.pb.js)
    "kiosk.pin-status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'kiosk.pin-status'),

    // POST /api/ops/leave/adjust (routes.pb.js)
    "leave.adjust": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.adjust'),

    // GET /api/ops/leave/approval-context (routes.pb.js)
    "leave.approval-context": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.approval-context'),

    // POST /api/ops/leave/assign (routes.pb.js)
    "leave.assign": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.assign'),

    // POST /api/ops/leave/assign-bulk (routes.pb.js)
    "leave.assign-bulk": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.assign-bulk'),

    // GET /api/ops/leave/assignments (routes.pb.js)
    "leave.assignments": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.assignments'),

    // GET /api/ops/leave/attachment (routes.pb.js)
    "leave.attachment": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.attachment'),

    // GET /api/ops/leave/attention (routes.pb.js)
    "leave.attention": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.attention'),

    // GET /api/ops/leave/balance (routes.pb.js)
    "leave.balance": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.balance'),

    // GET /api/ops/leave/balances (routes.pb.js)
    "leave.balances": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.balances'),

    // POST /api/ops/leave/block-save (routes.pb.js)
    "leave.block-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.block-save'),

    // GET /api/ops/leave/blocks (routes.pb.js)
    "leave.blocks": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.blocks'),

    // GET /api/ops/leave/calendar (routes.pb.js)
    "leave.calendar": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.calendar'),

    // GET /api/ops/leave/check (routes.pb.js)
    "leave.check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.check'),

    // POST /api/ops/leave/comp-off-request (routes.pb.js)
    "leave.comp-off-request": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.comp-off-request'),

    // GET /api/ops/leave/comp-offs (routes.pb.js)
    "leave.comp-offs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.comp-offs'),

    // GET /api/ops/leave/encashments (routes.pb.js)
    "leave.encashments": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.encashments'),

    // GET /api/ops/leave/get (routes.pb.js)
    "leave.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.get'),

    // POST /api/ops/leave/grant-bulk (routes.pb.js)
    "leave.grant-bulk": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.grant-bulk'),

    // GET /api/ops/leave/home (routes.pb.js)
    "leave.home": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.home'),

    // GET /api/ops/leave/ledger (routes.pb.js)
    "leave.ledger": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.ledger'),

    // GET /api/ops/leave/mine (routes.pb.js)
    "leave.mine": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.mine'),

    // GET /api/ops/leave/obligation (routes.pb.js)
    "leave.obligation": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.obligation'),

    // GET /api/ops/leave/out (routes.pb.js)
    "leave.out": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.out'),

    // GET /api/ops/leave/policies (routes.pb.js)
    "leave.policies": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.policies'),

    // GET /api/ops/leave/policy (routes.pb.js)
    "leave.policy": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.policy'),

    // POST /api/ops/leave/policy-save (routes.pb.js)
    "leave.policy-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.policy-save'),

    // GET /api/ops/leave/register (routes.pb.js)
    "leave.register": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.register'),

    // POST /api/ops/leave/request (routes.pb.js)
    "leave.request": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.request'),

    // GET /api/ops/leave/requests (routes.pb.js)
    "leave.requests": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.requests'),

    // POST /api/ops/leave/seed-defaults (routes.pb.js)
    "leave.seed-defaults": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.seed-defaults'),

    // POST /api/ops/leave/sync (routes.pb.js)
    "leave.sync": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.sync'),

    // GET /api/ops/leave/sync-log (routes.pb.js)
    "leave.sync-log": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.sync-log'),

    // GET /api/ops/leave/types (routes.pb.js)
    "leave.types": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.types'),

    // POST /api/ops/leave/types-save (routes.pb.js)
    "leave.types-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'leave.types-save'),

    // GET /api/ops/letter-templates/get (routes.pb.js)
    "letter-templates.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'letter-templates.get'),

    // GET /api/ops/letter-templates/list (routes.pb.js)
    "letter-templates.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'letter-templates.list'),

    // POST /api/ops/letter-templates/save (routes.pb.js)
    "letter-templates.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'letter-templates.save'),

    // POST /api/ops/letters/draft (routes.pb.js)
    "letters.draft": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'letters.draft'),

    // GET /api/ops/letters/get (routes.pb.js)
    "letters.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'letters.get'),

    // GET /api/ops/letters/list (routes.pb.js)
    "letters.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'letters.list'),

    // GET /api/ops/letters/preview (routes.pb.js)
    "letters.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'letters.preview'),

    // POST /api/ops/letters/update (routes.pb.js)
    "letters.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'letters.update'),

    // GET /api/ops/lifecycle/home (routes.pb.js)
    "lifecycle.home": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'lifecycle.home'),

    // GET /api/ops/lifecycle/profile (routes.pb.js)
    "lifecycle.profile": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'lifecycle.profile'),

    // GET /api/ops/lifecycle/welcome (routes.pb.js)
    "lifecycle.welcome": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'lifecycle.welcome'),

    // GET /api/ops/loans/get (routes.pb.js)
    "loans.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'loans.get'),

    // GET /api/ops/loans/list (routes.pb.js)
    "loans.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'loans.list'),

    // POST /api/ops/loans/request (routes.pb.js)
    "loans.request": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'loans.request'),

    // POST /api/ops/loans/reschedule (routes.pb.js)
    "loans.reschedule": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'loans.reschedule'),

    // POST /api/ops/locations/add (routes.pb.js)
    "locations.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'locations.add'),

    // GET /api/ops/locations/list (routes.pb.js)
    "locations.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'locations.list'),

    // POST /api/ops/locations/update (routes.pb.js)
    "locations.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'locations.update'),

    // GET /api/ops/members/get (routes.pb.js)
    "members.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'members.get'),

    // GET /api/ops/members/list (routes.pb.js)
    "members.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'members.list'),

    // GET /api/ops/notifications/list (routes.pb.js)
    "notifications.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notifications.list'),

    // GET /api/ops/offer-templates/list (routes.pb.js)
    "offer-templates.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'offer-templates.list'),

    // POST /api/ops/offer-templates/save (routes.pb.js)
    "offer-templates.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'offer-templates.save'),

    // GET /api/ops/offer-terms/list (routes.pb.js)
    "offer-terms.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'offer-terms.list'),

    // POST /api/ops/offer-terms/save (routes.pb.js)
    "offer-terms.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'offer-terms.save'),

    // GET /api/ops/offers/get (routes.pb.js)
    "offers.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'offers.get'),

    // GET /api/ops/offers/hire-draft (routes.pb.js)
    "offers.hire-draft": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'offers.hire-draft'),

    // GET /api/ops/offers/letter (routes.pb.js)
    "offers.letter": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'offers.letter'),

    // GET /api/ops/offers/list (routes.pb.js)
    "offers.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'offers.list'),

    // POST /api/ops/openings/add (routes.pb.js)
    "openings.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'openings.add'),

    // GET /api/ops/openings/board (routes.pb.js)
    "openings.board": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'openings.board'),

    // GET /api/ops/openings/get (routes.pb.js)
    "openings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'openings.get'),

    // GET /api/ops/openings/list (routes.pb.js)
    "openings.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'openings.list'),

    // GET /api/ops/openings/open-roles (routes.pb.js)
    "openings.open-roles": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'openings.open-roles'),

    // POST /api/ops/openings/stages (routes.pb.js)
    "openings.stages": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'openings.stages'),

    // POST /api/ops/openings/update (routes.pb.js)
    "openings.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'openings.update'),

    // GET /api/ops/overtime-requests/list (routes.pb.js)
    "overtime-requests.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'overtime-requests.list'),

    // GET /api/ops/overtime-rules/defaults (routes.pb.js)
    "overtime-rules.defaults": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'overtime-rules.defaults'),

    // GET /api/ops/overtime-rules/list (routes.pb.js)
    "overtime-rules.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'overtime-rules.list'),

    // POST /api/ops/overtime-rules/reset (routes.pb.js)
    "overtime-rules.reset": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'overtime-rules.reset'),

    // POST /api/ops/overtime-rules/save (routes.pb.js)
    "overtime-rules.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'overtime-rules.save'),

    // GET /api/ops/overtime-rules/try (routes.pb.js)
    "overtime-rules.try": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'overtime-rules.try'),

    // POST /api/ops/packs/ask-update (routes.pb.js)
    "packs.ask-update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.ask-update'),

    // POST /api/ops/packs/check-updates (routes.pb.js)
    "packs.check-updates": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.check-updates'),

    // POST /api/ops/packs/checked (routes.pb.js)
    "packs.checked": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.checked'),

    // POST /api/ops/packs/draft (routes.pb.js)
    "packs.draft": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.draft'),

    // GET /api/ops/packs/get (routes.pb.js)
    "packs.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.get'),

    // GET /api/ops/packs/list (routes.pb.js)
    "packs.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.list'),

    // POST /api/ops/packs/test (routes.pb.js)
    "packs.test": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'packs.test'),

    // GET /api/ops/participants/get (routes.pb.js)
    "participants.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'participants.get'),

    // GET /api/ops/participants/list (routes.pb.js)
    "participants.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'participants.list'),

    // POST /api/ops/pay-inputs/add (routes.pb.js)
    "pay-inputs.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay-inputs.add'),

    // POST /api/ops/pay-inputs/import (routes.pb.js)
    "pay-inputs.import": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay-inputs.import'),

    // POST /api/ops/pay-inputs/import-check (routes.pb.js)
    "pay-inputs.import-check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay-inputs.import-check'),

    // GET /api/ops/pay-inputs/list (routes.pb.js)
    "pay-inputs.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay-inputs.list'),

    // POST /api/ops/pay-inputs/update (routes.pb.js)
    "pay-inputs.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay-inputs.update'),

    // POST /api/ops/pay-inputs/void (routes.pb.js)
    "pay-inputs.void": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay-inputs.void'),

    // GET /api/ops/pay-schedules/calendar (routes.pb.js)
    "pay-schedules.calendar": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay-schedules.calendar'),

    // GET /api/ops/pay-schedules/list (routes.pb.js)
    "pay-schedules.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay-schedules.list'),

    // POST /api/ops/pay-schedules/save (routes.pb.js)
    "pay-schedules.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay-schedules.save'),

    // POST /api/ops/pay/edit (routes.pb.js)
    "pay.edit": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay.edit'),

    // GET /api/ops/pay/history (routes.pb.js)
    "pay.history": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay.history'),

    // POST /api/ops/pay/update (routes.pb.js)
    "pay.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pay.update'),

    // GET /api/ops/payout/formats (routes.pb.js)
    "payout.formats": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payout.formats'),

    // GET /api/ops/payout/list (routes.pb.js)
    "payout.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payout.list'),

    // GET /api/ops/payout/overview (routes.pb.js)
    "payout.overview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payout.overview'),

    // GET /api/ops/payout/run (routes.pb.js)
    "payout.run": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payout.run'),

    // GET /api/ops/payout/settings (routes.pb.js)
    "payout.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payout.settings'),

    // GET /api/ops/payreports/cost (routes.pb.js)
    "payreports.cost": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payreports.cost'),

    // GET /api/ops/payreports/headcount (routes.pb.js)
    "payreports.headcount": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payreports.headcount'),

    // GET /api/ops/payreports/register (routes.pb.js)
    "payreports.register": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payreports.register'),

    // GET /api/ops/payreports/remittance (routes.pb.js)
    "payreports.remittance": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payreports.remittance'),

    // GET /api/ops/payreports/ytd (routes.pb.js)
    "payreports.ytd": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payreports.ytd'),

    // GET /api/ops/payroll/fields (routes.pb.js)
    "payroll.fields": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.fields'),

    // GET /api/ops/payroll/home (routes.pb.js)
    "payroll.home": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.home'),

    // POST /api/ops/payroll/person-set (routes.pb.js)
    "payroll.person-set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.person-set'),

    // GET /api/ops/payroll/settings (routes.pb.js)
    "payroll.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.settings'),

    // POST /api/ops/payroll/settings-save (routes.pb.js)
    "payroll.settings-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payroll.settings-save'),

    // POST /api/ops/payruns/calculate (routes.pb.js)
    "payruns.calculate": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.calculate'),

    // POST /api/ops/payruns/create (routes.pb.js)
    "payruns.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.create'),

    // POST /api/ops/payruns/explain (routes.pb.js)
    "payruns.explain": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.explain'),

    // GET /api/ops/payruns/get (routes.pb.js)
    "payruns.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.get'),

    // GET /api/ops/payruns/issues (routes.pb.js)
    "payruns.issues": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.issues'),

    // GET /api/ops/payruns/list (routes.pb.js)
    "payruns.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.list'),

    // GET /api/ops/payruns/next (routes.pb.js)
    "payruns.next": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.next'),

    // POST /api/ops/payruns/note (routes.pb.js)
    "payruns.note": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.note'),

    // POST /api/ops/payruns/note-resolve (routes.pb.js)
    "payruns.note-resolve": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.note-resolve'),

    // GET /api/ops/payruns/notes (routes.pb.js)
    "payruns.notes": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.notes'),

    // POST /api/ops/payruns/people (routes.pb.js)
    "payruns.people": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.people'),

    // POST /api/ops/payruns/review (routes.pb.js)
    "payruns.review": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.review'),

    // POST /api/ops/payruns/submit (routes.pb.js)
    "payruns.submit": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.submit'),

    // GET /api/ops/payruns/variance (routes.pb.js)
    "payruns.variance": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.variance'),

    // GET /api/ops/payruns/verify (routes.pb.js)
    "payruns.verify": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payruns.verify'),

    // GET /api/ops/payslips/get (routes.pb.js)
    "payslips.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payslips.get'),

    // GET /api/ops/payslips/line (routes.pb.js)
    "payslips.line": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payslips.line'),

    // GET /api/ops/payslips/list (routes.pb.js)
    "payslips.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payslips.list'),

    // GET /api/ops/payslips/mine (routes.pb.js)
    "payslips.mine": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payslips.mine'),

    // GET /api/ops/payslips/recent (routes.pb.js)
    "payslips.recent": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'payslips.recent'),

    // GET /api/ops/people/directory (routes.pb.js)
    "people.directory": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.directory'),

    // GET /api/ops/people/get (routes.pb.js)
    "people.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.get'),

    // POST /api/ops/people/hire (routes.pb.js)
    "people.hire": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.hire'),

    // POST /api/ops/people/import (routes.pb.js)
    "people.import": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.import'),

    // POST /api/ops/people/import-check (routes.pb.js)
    "people.import-check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.import-check'),

    // GET /api/ops/people/org-chart (routes.pb.js)
    "people.org-chart": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.org-chart'),

    // GET /api/ops/people/photo (routes.pb.js)
    "people.photo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.photo'),

    // POST /api/ops/people/photo-set (routes.pb.js)
    "people.photo-set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.photo-set'),

    // GET /api/ops/people/timeline (routes.pb.js)
    "people.timeline": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.timeline'),

    // POST /api/ops/people/update (routes.pb.js)
    "people.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'people.update'),

    // GET /api/ops/perf/home (routes.pb.js)
    "perf.home": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'perf.home'),

    // GET /api/ops/perf/inbox (routes.pb.js)
    "perf.inbox": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'perf.inbox'),

    // GET /api/ops/perf/profile (routes.pb.js)
    "perf.profile": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'perf.profile'),

    // GET /api/ops/perf/settings (routes.pb.js)
    "perf.settings": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'perf.settings'),

    // POST /api/ops/proposals/create (routes.pb.js)
    "proposals.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.create'),

    // GET /api/ops/proposals/get (routes.pb.js)
    "proposals.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.get'),

    // GET /api/ops/proposals/list (routes.pb.js)
    "proposals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.list'),

    // POST /api/ops/proposals/withdraw (routes.pb.js)
    "proposals.withdraw": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.withdraw'),

    // POST /api/ops/questions/answer (routes.pb.js)
    "questions.answer": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'questions.answer'),

    // GET /api/ops/questions/get (routes.pb.js)
    "questions.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'questions.get'),

    // GET /api/ops/questions/list (routes.pb.js)
    "questions.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'questions.list'),

    // POST /api/ops/recurring/end (routes.pb.js)
    "recurring.end": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recurring.end'),

    // GET /api/ops/recurring/list (routes.pb.js)
    "recurring.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recurring.list'),

    // POST /api/ops/recurring/save (routes.pb.js)
    "recurring.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'recurring.save'),

    // GET /api/ops/referrals/list (routes.pb.js)
    "referrals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'referrals.list'),

    // GET /api/ops/referrals/mine (routes.pb.js)
    "referrals.mine": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'referrals.mine'),

    // GET /api/ops/rejection-reasons/list (routes.pb.js)
    "rejection-reasons.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'rejection-reasons.list'),

    // POST /api/ops/rejection-reasons/save (routes.pb.js)
    "rejection-reasons.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'rejection-reasons.save'),

    // GET /api/ops/reports/absence (routes.pb.js)
    "reports.absence": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.absence'),

    // GET /api/ops/reports/comp-bands (routes.pb.js)
    "reports.comp-bands": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.comp-bands'),

    // GET /api/ops/reports/cost (routes.pb.js)
    "reports.cost": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.cost'),

    // GET /api/ops/reports/diversity (routes.pb.js)
    "reports.diversity": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.diversity'),

    // GET /api/ops/reports/headcount (routes.pb.js)
    "reports.headcount": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.headcount'),

    // GET /api/ops/reports/hiring (routes.pb.js)
    "reports.hiring": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.hiring'),

    // GET /api/ops/reports/leave-liability (routes.pb.js)
    "reports.leave-liability": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.leave-liability'),

    // GET /api/ops/reports/list (routes.pb.js)
    "reports.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.list'),

    // GET /api/ops/reports/movement (routes.pb.js)
    "reports.movement": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.movement'),

    // GET /api/ops/reports/span (routes.pb.js)
    "reports.span": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.span'),

    // GET /api/ops/reports/tenure (routes.pb.js)
    "reports.tenure": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.tenure'),

    // GET /api/ops/reports/training (routes.pb.js)
    "reports.training": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reports.training'),

    // GET /api/ops/requisitions/get (routes.pb.js)
    "requisitions.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'requisitions.get'),

    // GET /api/ops/requisitions/list (routes.pb.js)
    "requisitions.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'requisitions.list'),

    // POST /api/ops/requisitions/save (routes.pb.js)
    "requisitions.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'requisitions.save'),

    // POST /api/ops/review-summaries/submit (routes.pb.js)
    "review-summaries.submit": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'review-summaries.submit'),

    // POST /api/ops/review-templates/create (routes.pb.js)
    "review-templates.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'review-templates.create'),

    // GET /api/ops/review-templates/get (routes.pb.js)
    "review-templates.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'review-templates.get'),

    // GET /api/ops/review-templates/list (routes.pb.js)
    "review-templates.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'review-templates.list'),

    // POST /api/ops/review-templates/update (routes.pb.js)
    "review-templates.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'review-templates.update'),

    // GET /api/ops/reviews/context (routes.pb.js)
    "reviews.context": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.context'),

    // GET /api/ops/reviews/get (routes.pb.js)
    "reviews.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.get'),

    // GET /api/ops/reviews/list (routes.pb.js)
    "reviews.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'reviews.list'),

    // GET /api/ops/roles/list (routes.pb.js)
    "roles.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'roles.list'),

    // POST /api/ops/schedules/add (routes.pb.js)
    "schedules.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'schedules.add'),

    // GET /api/ops/schedules/list (routes.pb.js)
    "schedules.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'schedules.list'),

    // POST /api/ops/schedules/update (routes.pb.js)
    "schedules.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'schedules.update'),

    // GET /api/ops/scorecards/get (routes.pb.js)
    "scorecards.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'scorecards.get'),

    // GET /api/ops/scorecards/mine (routes.pb.js)
    "scorecards.mine": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'scorecards.mine'),

    // GET /api/ops/search/query (routes.pb.js)
    "search.query": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'search.query'),

    // GET /api/ops/separations/get (routes.pb.js)
    "separations.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'separations.get'),

    // GET /api/ops/separations/list (routes.pb.js)
    "separations.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'separations.list'),

    // GET /api/ops/separations/settlement (routes.pb.js)
    "separations.settlement": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'separations.settlement'),

    // GET /api/ops/settings/get (routes.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.get'),

    // GET /api/ops/setup/countries (routes.pb.js)
    "setup.countries": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'setup.countries'),

    // GET /api/ops/setup/status (routes.pb.js)
    "setup.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'setup.status'),

    // GET /api/ops/shift-patterns/list (routes.pb.js)
    "shift-patterns.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shift-patterns.list'),

    // POST /api/ops/shift-patterns/save (routes.pb.js)
    "shift-patterns.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shift-patterns.save'),

    // GET /api/ops/shift-requests/list (routes.pb.js)
    "shift-requests.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shift-requests.list'),

    // POST /api/ops/shift-types/add (routes.pb.js)
    "shift-types.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shift-types.add'),

    // GET /api/ops/shift-types/list (routes.pb.js)
    "shift-types.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shift-types.list'),

    // POST /api/ops/shift-types/update (routes.pb.js)
    "shift-types.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shift-types.update'),

    // POST /api/ops/shifts/assign-pattern (routes.pb.js)
    "shifts.assign-pattern": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.assign-pattern'),

    // GET /api/ops/shifts/colleagues (routes.pb.js)
    "shifts.colleagues": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.colleagues'),

    // POST /api/ops/shifts/copy-week (routes.pb.js)
    "shifts.copy-week": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.copy-week'),

    // POST /api/ops/shifts/discard (routes.pb.js)
    "shifts.discard": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.discard'),

    // GET /api/ops/shifts/mine (routes.pb.js)
    "shifts.mine": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.mine'),

    // GET /api/ops/shifts/of (routes.pb.js)
    "shifts.of": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.of'),

    // POST /api/ops/shifts/publish (routes.pb.js)
    "shifts.publish": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.publish'),

    // POST /api/ops/shifts/set (routes.pb.js)
    "shifts.set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.set'),

    // GET /api/ops/shifts/week (routes.pb.js)
    "shifts.week": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'shifts.week'),

    // POST /api/ops/skills/add (routes.pb.js)
    "skills.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'skills.add'),

    // GET /api/ops/skills/list (routes.pb.js)
    "skills.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'skills.list'),

    // GET /api/ops/skills/matrix (routes.pb.js)
    "skills.matrix": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'skills.matrix'),

    // POST /api/ops/skills/update (routes.pb.js)
    "skills.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'skills.update'),

    // GET /api/ops/staffing-plans/get (routes.pb.js)
    "staffing-plans.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'staffing-plans.get'),

    // POST /api/ops/staffing-plans/line-save (routes.pb.js)
    "staffing-plans.line-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'staffing-plans.line-save'),

    // GET /api/ops/staffing-plans/list (routes.pb.js)
    "staffing-plans.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'staffing-plans.list'),

    // POST /api/ops/staffing-plans/save (routes.pb.js)
    "staffing-plans.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'staffing-plans.save'),

    // POST /api/ops/tasks/add (routes.pb.js)
    "tasks.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.add'),

    // POST /api/ops/tasks/complete (routes.pb.js)
    "tasks.complete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.complete'),

    // GET /api/ops/tasks/list (routes.pb.js)
    "tasks.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.list'),

    // POST /api/ops/tasks/reopen (routes.pb.js)
    "tasks.reopen": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.reopen'),

    // POST /api/ops/tasks/update (routes.pb.js)
    "tasks.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.update'),

    // POST /api/ops/tax/edit (routes.pb.js)
    "tax.edit": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tax.edit'),

    // GET /api/ops/tax/history (routes.pb.js)
    "tax.history": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tax.history'),

    // POST /api/ops/tax/update (routes.pb.js)
    "tax.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tax.update'),

    // GET /api/ops/taxprofile/get (routes.pb.js)
    "taxprofile.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'taxprofile.get'),

    // POST /api/ops/taxprofile/submit (routes.pb.js)
    "taxprofile.submit": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'taxprofile.submit'),

    // GET /api/ops/time/pay-inputs (routes.pb.js)
    "time.pay-inputs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'time.pay-inputs'),

    // GET /api/ops/time/payroll-check (routes.pb.js)
    "time.payroll-check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'time.payroll-check'),

    // GET /api/ops/time/review (routes.pb.js)
    "time.review": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'time.review'),

    // POST /api/ops/timesheet-reviews/done (routes.pb.js)
    "timesheet-reviews.done": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheet-reviews.done'),

    // GET /api/ops/timesheet-reviews/get (routes.pb.js)
    "timesheet-reviews.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheet-reviews.get'),

    // GET /api/ops/timesheet-reviews/list (routes.pb.js)
    "timesheet-reviews.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheet-reviews.list'),

    // GET /api/ops/timesheets/get (routes.pb.js)
    "timesheets.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.get'),

    // GET /api/ops/timesheets/list (routes.pb.js)
    "timesheets.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.list'),

    // GET /api/ops/timesheets/mine (routes.pb.js)
    "timesheets.mine": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.mine'),

    // POST /api/ops/timesheets/save-entries (routes.pb.js)
    "timesheets.save-entries": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'timesheets.save-entries'),

    // POST /api/ops/titles/add (routes.pb.js)
    "titles.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'titles.add'),

    // GET /api/ops/titles/list (routes.pb.js)
    "titles.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'titles.list'),

    // POST /api/ops/titles/update (routes.pb.js)
    "titles.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'titles.update'),

    // GET /api/ops/training-attendees/file (routes.pb.js)
    "training-attendees.file": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'training-attendees.file'),

    // POST /api/ops/training-programs/add (routes.pb.js)
    "training-programs.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'training-programs.add'),

    // GET /api/ops/training-programs/list (routes.pb.js)
    "training-programs.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'training-programs.list'),

    // POST /api/ops/training-programs/update (routes.pb.js)
    "training-programs.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'training-programs.update'),

    // POST /api/ops/training-requirements/add (routes.pb.js)
    "training-requirements.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'training-requirements.add'),

    // GET /api/ops/training-requirements/list (routes.pb.js)
    "training-requirements.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'training-requirements.list'),

    // POST /api/ops/training-requirements/update (routes.pb.js)
    "training-requirements.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'training-requirements.update'),

    // POST /api/ops/trainings/add (routes.pb.js)
    "trainings.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trainings.add'),

    // POST /api/ops/trainings/attendance (routes.pb.js)
    "trainings.attendance": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trainings.attendance'),

    // GET /api/ops/trainings/compliance (routes.pb.js)
    "trainings.compliance": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trainings.compliance'),

    // POST /api/ops/trainings/enrol (routes.pb.js)
    "trainings.enrol": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trainings.enrol'),

    // GET /api/ops/trainings/get (routes.pb.js)
    "trainings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trainings.get'),

    // GET /api/ops/trainings/list (routes.pb.js)
    "trainings.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trainings.list'),

    // POST /api/ops/trainings/update (routes.pb.js)
    "trainings.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'trainings.update'),

    // GET /api/ops/travel/get (routes.pb.js)
    "travel.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'travel.get'),

    // GET /api/ops/travel/list (routes.pb.js)
    "travel.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'travel.list'),

    // POST /api/ops/travel/save (routes.pb.js)
    "travel.save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'travel.save'),

    // GET /api/ops/yearend/document (routes.pb.js)
    "yearend.document": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'yearend.document'),

    // GET /api/ops/yearend/issued (routes.pb.js)
    "yearend.issued": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'yearend.issued'),

    // GET /api/ops/yearend/mine (routes.pb.js)
    "yearend.mine": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'yearend.mine'),

    // GET /api/ops/yearend/overview (routes.pb.js)
    "yearend.overview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'yearend.overview'),

    // GET /api/ops/yearend/view (routes.pb.js)
    "yearend.view": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'yearend.view'),

    // POST /api/ops/ytd/import (routes.pb.js)
    "ytd.import": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ytd.import'),

    // POST /api/ops/ytd/import-check (routes.pb.js)
    "ytd.import-check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ytd.import-check'),

    // GET /api/ops/ytd/list (routes.pb.js)
    "ytd.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ytd.list'),

    // POST /api/ops/ytd/set (routes.pb.js)
    "ytd.set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ytd.set'),

    // GET /api/ops/ytd/sheet (routes.pb.js)
    "ytd.sheet": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ytd.sheet'),

    // POST /api/ops/ytd/sheet-save (routes.pb.js)
    "ytd.sheet-save": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ytd.sheet-save'),
  },
};
