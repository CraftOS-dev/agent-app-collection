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

    // GET /api/ops/app/schema (ops.pb.js)
    "app.schema": (e) => require(`${__hooks}/lib_util.js`).handle(e, () => require(`${__hooks}/lib_kinds.js`).schema()),

    // GET /api/ops/app/status (ops.pb.js)
    "app.status": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).status(app)),

    // GET /api/ops/app/context (ops.pb.js)
    "app.context": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).context(app)),

    // POST /api/ops/app/ui (ops.pb.js)
    "app.ui": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).ui(app, e, p)),

    // GET /api/ops/settings/get (ops.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).settingsJson(app)),

    // POST /api/ops/settings/update (ops.pb.js)
    "settings.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).settingsUpdate(app, e, p)),

    // GET /api/ops/engine/status (ops.pb.js)
    "engine.status": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_engine.js`).status(app)),

    // POST /api/ops/engine/install (ops.pb.js)
    "engine.install": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const what = u.oneOf(p, 'what', ['core', 'bg', 'bg_detailed'], 'core');
        if (what !== 'core' && u.actor(e) === 'agent') throw u.fail(403, 'Downloading a background model is the person\'s decision (Settings, Background removal); ask them.', { code: 'person_only' });
        return require(`${__hooks}/lib_setup.js`).request(app, what);
      }),

    // POST /api/ops/engine/test (ops.pb.js)
    "engine.test": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const t = Date.now();
        const r = require(`${__hooks}/lib_engine.js`).call(app, { kind: 'ping' }, 60000);
        return { ok: true, engine: r, ms: Date.now() - t };
      }),

    // GET /api/ops/images/list (ops.pb.js)
    "images.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).imagesList(app, p)),

    // GET /api/ops/images/get (ops.pb.js)
    "images.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).imagesGet(app, p)),

    // GET /api/ops/images/info (ops.pb.js)
    "images.info": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).imagesInfo(app, e, p)),

    // POST /api/ops/images/render (ops.pb.js)
    "images.render": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).imagesRender(app, e, p)),

    // POST /api/ops/images/import (ops.pb.js)
    "images.import": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).imagesImport(app, e, p)),

    // POST /api/ops/images/update (ops.pb.js)
    "images.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).imagesUpdate(app, e, p)),

    // POST /api/ops/images/duplicate (ops.pb.js)
    "images.duplicate": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).imagesDuplicate(app, e, p)),

    // POST /api/ops/images/delete (ops.pb.js)
    "images.delete": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).imagesDelete(app, e, p)),

    // POST /api/ops/analyze/image (ops.pb.js)
    "analyze.image": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).analyze(app, e, p)),

    // POST /api/ops/filters/previews (ops.pb.js)
    "filters.previews": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).filterPreviews(app, e, p)),

    // POST /api/ops/edits/add (ops.pb.js)
    "edits.add": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).add(app, e, p)),

    // POST /api/ops/edits/update (ops.pb.js)
    "edits.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).update(app, e, p)),

    // POST /api/ops/edits/move (ops.pb.js)
    "edits.move": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).move(app, e, p)),

    // POST /api/ops/edits/remove (ops.pb.js)
    "edits.remove": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).remove(app, e, p)),

    // POST /api/ops/edits/apply (ops.pb.js)
    "edits.apply": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).apply(app, e, p)),

    // POST /api/ops/edits/copy (ops.pb.js)
    "edits.copy": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).copy(app, e, p)),

    // POST /api/ops/edits/reset (ops.pb.js)
    "edits.reset": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).reset(app, e, p)),

    // GET /api/ops/layers/list (ops.pb.js)
    "layers.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_layers.js`).list(app, p)),

    // POST /api/ops/layers/add (ops.pb.js)
    "layers.add": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_layers.js`).add(app, e, p)),

    // POST /api/ops/layers/update (ops.pb.js)
    "layers.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_layers.js`).update(app, e, p)),

    // POST /api/ops/layers/arrange (ops.pb.js)
    "layers.arrange": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_layers.js`).arrange(app, e, p)),

    // POST /api/ops/layers/remove (ops.pb.js)
    "layers.remove": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_layers.js`).remove(app, e, p)),

    // GET /api/ops/history/list (ops.pb.js)
    "history.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).history(app, p)),

    // POST /api/ops/history/undo (ops.pb.js)
    "history.undo": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).undo(app, e, p)),

    // POST /api/ops/history/redo (ops.pb.js)
    "history.redo": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).redo(app, e, p)),

    // POST /api/ops/history/revert (ops.pb.js)
    "history.revert": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        return require(`${__hooks}/lib_stack.js`).revertBatch(app, e, u.req(p, 'batch', '<batch id from history.list>'), p);
      }),

    // GET /api/ops/proposals/list (ops.pb.js)
    "proposals.list": (e) =>
      require(`${__hooks}/lib_util.js`).handle(e, (p, app) => {
        const u = require(`${__hooks}/lib_util.js`);
        const S = require(`${__hooks}/lib_stack.js`);
        const where = [];
        const bind = {};
        if (u.str(p, 'image', '') !== '') {
          where.push('image = {:i}');
          bind.i = u.str(p, 'image', '');
        }
        const st = u.oneOf(p, 'status', ['pending', 'accepted', 'rejected', 'superseded'], 'pending');
        where.push('status = {:s}');
        bind.s = st;
        return { proposals: app.findRecordsByFilter('proposals', where.join(' && '), '-created', u.int(p, 'limit', 50, 1, 500), 0, bind).map((r) => S.serializeProposal(app, r)) };
      }),

    // POST /api/ops/proposals/accept (ops.pb.js)
    "proposals.accept": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).decide(app, e, p, true)),

    // POST /api/ops/proposals/reject (ops.pb.js)
    "proposals.reject": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_stack.js`).decide(app, e, p, false)),

    // POST /api/ops/export/estimate (ops.pb.js)
    "export.estimate": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_export.js`).estimate(app, e, p)),

    // POST /api/ops/export/compare (ops.pb.js)
    "export.compare": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_export.js`).compare(app, e, p)),

    // POST /api/ops/export/create (ops.pb.js)
    "export.create": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_export.js`).create(app, e, p)),

    // GET /api/ops/exports/list (ops.pb.js)
    "exports.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_export.js`).list(app, p)),

    // POST /api/ops/exports/delete (ops.pb.js)
    "exports.delete": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_export.js`).remove(app, e, p)),

    // GET /api/ops/presets/list (ops.pb.js)
    "presets.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_presets.js`).list(app, p)),

    // POST /api/ops/presets/save (ops.pb.js)
    "presets.save": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_presets.js`).save(app, e, p)),

    // POST /api/ops/presets/delete (ops.pb.js)
    "presets.delete": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_presets.js`).remove(app, e, p)),

    // GET /api/ops/batches/list (ops.pb.js)
    "batches.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_batch.js`).list(app, p)),

    // GET /api/ops/batches/get (ops.pb.js)
    "batches.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_batch.js`).get(app, p)),

    // POST /api/ops/batches/create (ops.pb.js)
    "batches.create": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_batch.js`).create(app, e, p)),

    // POST /api/ops/batches/preview (ops.pb.js)
    "batches.preview": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_batch.js`).preview(app, e, p)),

    // POST /api/ops/batches/run (ops.pb.js)
    "batches.run": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_batch.js`).run(app, e, p)),

    // POST /api/ops/batches/cancel (ops.pb.js)
    "batches.cancel": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_batch.js`).cancel(app, e, p)),

    // POST /api/ops/batches/retry (ops.pb.js)
    "batches.retry": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_batch.js`).retry(app, e, p)),

    // POST /api/ops/batches/delete (ops.pb.js)
    "batches.delete": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_batch.js`).remove(app, e, p)),

    // POST /api/ops/requests/create (ops.pb.js)
    "requests.create": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).requestsCreate(app, e, p)),

    // GET /api/ops/requests/list (ops.pb.js)
    "requests.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).requestsList(app, p)),

    // GET /api/ops/requests/get (ops.pb.js)
    "requests.get": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).requestsGet(app, p)),

    // POST /api/ops/requests/update (ops.pb.js)
    "requests.update": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).requestsUpdate(app, e, p)),

    // GET /api/ops/assets/list (ops.pb.js)
    "assets.list": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).assetsList(app)),

    // POST /api/ops/assets/add (ops.pb.js)
    "assets.add": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).assetsAdd(app, e, p)),

    // POST /api/ops/assets/delete (ops.pb.js)
    "assets.delete": (e) => require(`${__hooks}/lib_util.js`).handle(e, (p, app) => require(`${__hooks}/lib_app.js`).assetsDelete(app, e, p)),
  },
};
