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
    // GET /api/ops/app/guide (ops.pb.js)
    "app.guide": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_guide.js`).guide(app)),

    // GET /api/ops/app/status (ops.pb.js)
    "app.status": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_misc.js`).status(app)),

    // GET /api/ops/settings/get (ops.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_misc.js`).settingsGet(app)),

    // POST /api/ops/settings/update (ops.pb.js)
    "settings.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_misc.js`).settingsUpdate(app, p)),

    // POST /api/ops/jobs/run (ops.pb.js)
    "jobs.run": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_misc.js`).jobsRun(app, p)),

    // GET /api/ops/parts/list (ops.pb.js)
    "parts.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_parts.js`).list(app, p)),

    // GET /api/ops/parts/get (ops.pb.js)
    "parts.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_parts.js`).get(app, p)),

    // POST /api/ops/parts/create (ops.pb.js)
    "parts.create": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_parts.js`).create(app, ev, p)),

    // POST /api/ops/parts/update (ops.pb.js)
    "parts.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_parts.js`).update(app, ev, p)),

    // POST /api/ops/parts/duplicate (ops.pb.js)
    "parts.duplicate": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_parts.js`).duplicate(app, ev, p)),

    // POST /api/ops/params/set (ops.pb.js)
    "params.set": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_edit.js`).paramsSet(app, ev, p)),

    // GET /api/ops/features/schema (ops.pb.js)
    "features.schema": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p) => {
        const u = require(`${__hooks}/lib_util.js`);
        const kinds = require(`${__hooks}/lib_kinds.js`);
        if (u.bool(p, 'full', false)) return kinds.full();
        return kinds.describe(u.str(p, 'kind', ''));
      }),

    // POST /api/ops/features/add (ops.pb.js)
    "features.add": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_edit.js`).featuresAdd(app, ev, p)),

    // POST /api/ops/features/update (ops.pb.js)
    "features.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_edit.js`).featuresUpdate(app, ev, p)),

    // POST /api/ops/features/move (ops.pb.js)
    "features.move": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_edit.js`).featuresMove(app, ev, p)),

    // POST /api/ops/features/roll-to (ops.pb.js)
    "features.roll-to": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_edit.js`).featuresRollTo(app, ev, p)),

    // POST /api/ops/edits/batch (ops.pb.js)
    "edits.batch": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_edit.js`).batchEdit(app, ev, p)),

    // GET /api/ops/builds/get (ops.pb.js)
    "builds.get": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const B = require(`${__hooks}/lib_builds.js`);
        const buildId = u.str(p, 'build', '');
        if (buildId !== '') {
          const b = u.byId(app, 'builds', buildId);
          if (b === null) throw u.fail(404, 'No build ' + buildId);
          return { build: B.describe(app, b) };
        }
        const part = require(`${__hooks}/lib_tree.js`).part(app, u.req(p, 'part', '<part id or name>'));
        const pending = app.findRecordsByFilter('builds', "part = {:p} && preview = false && (status = 'queued' || status = 'running')", '-created', 1, 0, { p: part.id });
        return {
          part: part.getString('name'),
          status: part.getString('status'),
          current: part.getString('current_build') !== '' && u.byId(app, 'builds', part.getString('current_build')).getString('input_hash') === part.getString('tree_hash'),
          build: B.describe(app, u.byId(app, 'builds', part.getString('current_build'))),
          pending: pending.length ? B.describe(app, pending[0]) : null,
        };
      }),

    // POST /api/ops/builds/run (ops.pb.js)
    "builds.run": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => {
        const u = require(`${__hooks}/lib_util.js`);
        const B = require(`${__hooks}/lib_builds.js`);
        const part = require(`${__hooks}/lib_tree.js`).part(app, u.req(p, 'part', '<part id or name>'));
        require(`${__hooks}/lib_misc.js`).refreshHash(app, part.id);
        const b = B.enqueue(app, part.id, u.actor(ev), { force: u.bool(p, 'force', false) });
        if (b === null) return { part: part.getString('name'), build: null, note: 'The part has no features yet.' };
        const waitS = u.number(p, 'wait_s', { min: 0, max: 25 });
        const st = B.kick(app, b, (waitS === null ? (u.fromAgent(ev) ? 20 : 0) : waitS) * 1000);
        return { part: part.getString('name'), status: st === null ? 'queued' : st, build: B.describe(app, app.findRecordById('builds', b.id)) };
      }),

    // POST /api/ops/builds/cancel (ops.pb.js)
    "builds.cancel": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const part = require(`${__hooks}/lib_tree.js`).part(app, u.req(p, 'part', '<part id or name>'));
        return require(`${__hooks}/lib_builds.js`).cancel(app, part.id);
      }),

    // GET /api/ops/model/describe (ops.pb.js)
    "model.describe": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_model.js`).describe(app, p)),

    // GET /api/ops/model/measure (ops.pb.js)
    "model.measure": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_model.js`).measure(app, p)),

    // GET /api/ops/model/properties (ops.pb.js)
    "model.properties": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_model.js`).properties(app, p)),

    // GET /api/ops/model/check (ops.pb.js)
    "model.check": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_model.js`).check(app, p)),

    // GET /api/ops/refs/resolve (ops.pb.js)
    "refs.resolve": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_model.js`).resolve(app, p)),

    // POST /api/ops/views/render (ops.pb.js)
    "views.render": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_model.js`).render(app, p)),

    // POST /api/ops/compare/builds (ops.pb.js)
    "compare.builds": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_model.js`).compare(app, ev, p)),

    // POST /api/ops/exports/create (ops.pb.js)
    "exports.create": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_exports.js`).create(app, ev, p)),

    // GET /api/ops/exports/list (ops.pb.js)
    "exports.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_exports.js`).list(app, p)),

    // GET /api/ops/changes/list (ops.pb.js)
    "changes.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_changes.js`).list(app, p)),

    // POST /api/ops/changes/revert (ops.pb.js)
    "changes.revert": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_changes.js`).revert(app, ev, p)),

    // GET /api/ops/selection/get (ops.pb.js)
    "selection.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_misc.js`).selectionGet(app, p)),

    // POST /api/ops/selection/set (ops.pb.js)
    "selection.set": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_misc.js`).selectionSet(app, ev, p)),

    // GET /api/ops/checks/list (ops.pb.js)
    "checks.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_misc.js`).checksList(app, p)),

    // POST /api/ops/checks/save (ops.pb.js)
    "checks.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_misc.js`).checksSave(app, ev, p)),

    // POST /api/ops/checks/run (ops.pb.js)
    "checks.run": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_misc.js`).checksRun(app, ev, p)),

    // POST /api/ops/assets/add (ops.pb.js)
    "assets.add": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_misc.js`).assetsAdd(app, ev, p)),

    // GET /api/ops/assets/list (ops.pb.js)
    "assets.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_misc.js`).assetsList(app, p)),

    // POST /api/ops/requests/create (ops.pb.js)
    "requests.create": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_misc.js`).briefsCreate(app, ev, p)),

    // GET /api/ops/requests/list (ops.pb.js)
    "requests.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_misc.js`).briefsList(app, p)),

    // GET /api/ops/requests/get (ops.pb.js)
    "requests.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_misc.js`).briefsGet(app, p)),

    // POST /api/ops/requests/update (ops.pb.js)
    "requests.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_misc.js`).briefsUpdate(app, ev, p)),

    // POST /api/ops/records/delete (ops.pb.js)
    "records.delete": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app, ev) => require(`${__hooks}/lib_delete.js`).del(app, ev, p)),
  },
};
