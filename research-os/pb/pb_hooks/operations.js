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
    // GET /api/ops/demo/preview (routes.pb.js)
    "demo.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'demo.preview'),

    // POST /api/ops/demo/reset (routes.pb.js)
    "demo.reset": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'demo.reset'),

    // GET /api/ops/app/guide (routes.pb.js)
    "app.guide": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.guide'),

    // GET /api/ops/app/status (routes.pb.js)
    "app.status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'app.status'),

    // GET /api/ops/home/summary (routes.pb.js)
    "home.summary": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'home.summary'),

    // GET /api/ops/find/all (routes.pb.js)
    "find.all": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'find.all'),

    // GET /api/ops/settings/get (routes.pb.js)
    "settings.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'settings.get'),

    // GET /api/ops/activity/list (routes.pb.js)
    "activity.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'activity.list'),

    // POST /api/ops/activity/undo (routes.pb.js)
    "activity.undo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'activity.undo'),

    // GET /api/ops/files/engine-test (routes.pb.js)
    "files.engine-test": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'files.engine-test'),

    // POST /api/ops/works/add (routes.pb.js)
    "works.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.add'),

    // POST /api/ops/works/identify (routes.pb.js)
    "works.identify": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.identify'),

    // POST /api/ops/works/identify-start (routes.pb.js)
    "works.identify-start": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.identify-start'),

    // POST /api/ops/works/identify-fail (routes.pb.js)
    "works.identify-fail": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.identify-fail'),

    // POST /api/ops/works/update (routes.pb.js)
    "works.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.update'),

    // POST /api/ops/works/refresh (routes.pb.js)
    "works.refresh": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.refresh'),

    // POST /api/ops/works/set-state (routes.pb.js)
    "works.set-state": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.set-state'),

    // POST /api/ops/works/trash (routes.pb.js)
    "works.trash": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.trash'),

    // POST /api/ops/works/restore (routes.pb.js)
    "works.restore": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.restore'),

    // POST /api/ops/works/merge (routes.pb.js)
    "works.merge": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.merge'),

    // GET /api/ops/works/duplicates (routes.pb.js)
    "works.duplicates": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.duplicates'),

    // GET /api/ops/works/list (routes.pb.js)
    "works.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.list'),

    // GET /api/ops/works/get (routes.pb.js)
    "works.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.get'),

    // GET /api/ops/works/counts (routes.pb.js)
    "works.counts": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'works.counts'),

    // GET /api/ops/collections/list (routes.pb.js)
    "collections.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'collections.list'),

    // POST /api/ops/collections/create (routes.pb.js)
    "collections.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'collections.create'),

    // POST /api/ops/collections/update (routes.pb.js)
    "collections.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'collections.update'),

    // POST /api/ops/collections/add (routes.pb.js)
    "collections.add": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'collections.add'),

    // POST /api/ops/collections/remove (routes.pb.js)
    "collections.remove": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'collections.remove'),

    // GET /api/ops/tags/list (routes.pb.js)
    "tags.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tags.list'),

    // POST /api/ops/tags/create (routes.pb.js)
    "tags.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tags.create'),

    // POST /api/ops/tags/update (routes.pb.js)
    "tags.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tags.update'),

    // POST /api/ops/tags/apply (routes.pb.js)
    "tags.apply": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tags.apply'),

    // POST /api/ops/import/preview (routes.pb.js)
    "import.preview": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'import.preview'),

    // POST /api/ops/import/run (routes.pb.js)
    "import.run": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'import.run'),

    // POST /api/ops/import/undo (routes.pb.js)
    "import.undo": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'import.undo'),

    // GET /api/ops/import/list (routes.pb.js)
    "import.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'import.list'),

    // GET /api/ops/export/works (routes.pb.js)
    "export.works": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'export.works'),

    // GET /api/ops/export/notes (routes.pb.js)
    "export.notes": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'export.notes'),

    // GET /api/ops/cite/format (routes.pb.js)
    "cite.format": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'cite.format'),

    // POST /api/ops/files/upload (routes.pb.js)
    "files.upload": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'files.upload'),

    // POST /api/ops/files/fetch-oa (routes.pb.js)
    "files.fetch-oa": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'files.fetch-oa'),

    // GET /api/ops/files/content (routes.pb.js)
    "files.content": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'files.content'),

    // GET /api/ops/files/thumb (routes.pb.js)
    "files.thumb": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'files.thumb'),

    // GET /api/ops/files/get (routes.pb.js)
    "files.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'files.get'),

    // POST /api/ops/files/delete (routes.pb.js)
    "files.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'files.delete'),

    // POST /api/ops/files/retry-text (routes.pb.js)
    "files.retry-text": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'files.retry-text'),

    // GET /api/ops/pages/text (routes.pb.js)
    "pages.text": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pages.text'),

    // GET /api/ops/pages/get (routes.pb.js)
    "pages.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pages.get'),

    // GET /api/ops/pages/find (routes.pb.js)
    "pages.find": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pages.find'),

    // POST /api/ops/pages/set-ocr (routes.pb.js)
    "pages.set-ocr": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pages.set-ocr'),

    // GET /api/ops/pages/ocr-list (routes.pb.js)
    "pages.ocr-list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'pages.ocr-list'),

    // POST /api/ops/anchors/create (routes.pb.js)
    "anchors.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'anchors.create'),

    // GET /api/ops/anchors/get (routes.pb.js)
    "anchors.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'anchors.get'),

    // GET /api/ops/annotations/list (routes.pb.js)
    "annotations.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'annotations.list'),

    // GET /api/ops/projects/list (routes.pb.js)
    "projects.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.list'),

    // GET /api/ops/projects/get (routes.pb.js)
    "projects.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.get'),

    // POST /api/ops/projects/create (routes.pb.js)
    "projects.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.create'),

    // POST /api/ops/projects/update (routes.pb.js)
    "projects.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.update'),

    // GET /api/ops/projects/works (routes.pb.js)
    "projects.works": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.works'),

    // POST /api/ops/projects/add-works (routes.pb.js)
    "projects.add-works": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.add-works'),

    // POST /api/ops/projects/remove-works (routes.pb.js)
    "projects.remove-works": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.remove-works'),

    // POST /api/ops/projects/set-work (routes.pb.js)
    "projects.set-work": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'projects.set-work'),

    // POST /api/ops/nodes/create (routes.pb.js)
    "nodes.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'nodes.create'),

    // POST /api/ops/nodes/create-many (routes.pb.js)
    "nodes.create-many": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'nodes.create-many'),

    // POST /api/ops/nodes/update (routes.pb.js)
    "nodes.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'nodes.update'),

    // POST /api/ops/nodes/move (routes.pb.js)
    "nodes.move": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'nodes.move'),

    // POST /api/ops/graph/tidy (routes.pb.js)
    "graph.tidy": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'graph.tidy'),

    // POST /api/ops/nodes/delete (routes.pb.js)
    "nodes.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'nodes.delete'),

    // POST /api/ops/nodes/add-passage (routes.pb.js)
    "nodes.add-passage": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'nodes.add-passage'),

    // POST /api/ops/nodes/remove-passage (routes.pb.js)
    "nodes.remove-passage": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'nodes.remove-passage'),

    // GET /api/ops/nodes/list (routes.pb.js)
    "nodes.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'nodes.list'),

    // GET /api/ops/nodes/get (routes.pb.js)
    "nodes.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'nodes.get'),

    // GET /api/ops/graph/map (routes.pb.js)
    "graph.map": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'graph.map'),

    // POST /api/ops/relations/create (routes.pb.js)
    "relations.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'relations.create'),

    // POST /api/ops/relations/update (routes.pb.js)
    "relations.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'relations.update'),

    // POST /api/ops/relations/delete (routes.pb.js)
    "relations.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'relations.delete'),

    // GET /api/ops/boards/list (routes.pb.js)
    "boards.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boards.list'),

    // GET /api/ops/boards/get (routes.pb.js)
    "boards.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boards.get'),

    // POST /api/ops/boards/create (routes.pb.js)
    "boards.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boards.create'),

    // POST /api/ops/boards/update (routes.pb.js)
    "boards.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boards.update'),

    // POST /api/ops/boards/place (routes.pb.js)
    "boards.place": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boards.place'),

    // POST /api/ops/boards/update-item (routes.pb.js)
    "boards.update-item": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boards.update-item'),

    // POST /api/ops/boards/move (routes.pb.js)
    "boards.move": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boards.move'),

    // POST /api/ops/boards/remove-items (routes.pb.js)
    "boards.remove-items": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'boards.remove-items'),

    // GET /api/ops/notes/list (routes.pb.js)
    "notes.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.list'),

    // GET /api/ops/notes/get (routes.pb.js)
    "notes.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.get'),

    // POST /api/ops/notes/create (routes.pb.js)
    "notes.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.create'),

    // POST /api/ops/notes/for-work (routes.pb.js)
    "notes.for-work": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.for-work'),

    // POST /api/ops/notes/update (routes.pb.js)
    "notes.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.update'),

    // POST /api/ops/notes/append (routes.pb.js)
    "notes.append": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.append'),

    // POST /api/ops/notes/add-image (routes.pb.js)
    "notes.add-image": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.add-image'),

    // GET /api/ops/notes/image (routes.pb.js)
    "notes.image": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.image'),

    // POST /api/ops/notes/delete (routes.pb.js)
    "notes.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'notes.delete'),

    // GET /api/ops/agent/needs-you (routes.pb.js)
    "agent.needs-you": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'agent.needs-you'),

    // GET /api/ops/agent/scorecard (routes.pb.js)
    "agent.scorecard": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'agent.scorecard'),

    // GET /api/ops/asks/list (routes.pb.js)
    "asks.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.list'),

    // GET /api/ops/asks/get (routes.pb.js)
    "asks.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.get'),

    // POST /api/ops/asks/working (routes.pb.js)
    "asks.working": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.working'),

    // POST /api/ops/asks/answer (routes.pb.js)
    "asks.answer": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.answer'),

    // POST /api/ops/asks/fail (routes.pb.js)
    "asks.fail": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'asks.fail'),

    // GET /api/ops/proposals/list (routes.pb.js)
    "proposals.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.list'),

    // POST /api/ops/proposals/withdraw (routes.pb.js)
    "proposals.withdraw": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'proposals.withdraw'),

    // POST /api/ops/marks/set (routes.pb.js)
    "marks.set": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'marks.set'),

    // POST /api/ops/marks/clear (routes.pb.js)
    "marks.clear": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'marks.clear'),

    // POST /api/ops/search/run (routes.pb.js)
    "search.run": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'search.run'),

    // GET /api/ops/search/list (routes.pb.js)
    "search.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'search.list'),

    // GET /api/ops/search/get (routes.pb.js)
    "search.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'search.get'),

    // POST /api/ops/search/update (routes.pb.js)
    "search.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'search.update'),

    // GET /api/ops/candidates/list (routes.pb.js)
    "candidates.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.list'),

    // POST /api/ops/candidates/file (routes.pb.js)
    "candidates.file": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.file'),

    // POST /api/ops/candidates/assess (routes.pb.js)
    "candidates.assess": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'candidates.assess'),

    // GET /api/ops/citations/map (routes.pb.js)
    "citations.map": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'citations.map'),

    // GET /api/ops/references/list (routes.pb.js)
    "references.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'references.list'),

    // GET /api/ops/citations/citing (routes.pb.js)
    "citations.citing": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'citations.citing'),

    // GET /api/ops/ms/list (routes.pb.js)
    "ms.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.list'),

    // GET /api/ops/ms/get (routes.pb.js)
    "ms.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.get'),

    // GET /api/ops/ms/text (routes.pb.js)
    "ms.text": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.text'),

    // GET /api/ops/ms/latex (routes.pb.js)
    "ms.latex": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.latex'),

    // POST /api/ops/ms/build (routes.pb.js)
    "ms.build": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.build'),

    // GET /api/ops/ms/build-status (routes.pb.js)
    "ms.build-status": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.build-status'),

    // GET /api/ops/ms/pdf (routes.pb.js)
    "ms.pdf": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.pdf'),

    // POST /api/ops/ms/create (routes.pb.js)
    "ms.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.create'),

    // POST /api/ops/ms/update (routes.pb.js)
    "ms.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.update'),

    // POST /api/ops/ms/propose (routes.pb.js)
    "ms.propose": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.propose'),

    // POST /api/ops/ms/snapshot (routes.pb.js)
    "ms.snapshot": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.snapshot'),

    // GET /api/ops/ms/snapshots (routes.pb.js)
    "ms.snapshots": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.snapshots'),

    // GET /api/ops/ms/export (routes.pb.js)
    "ms.export": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'ms.export'),

    // GET /api/ops/responses/list (routes.pb.js)
    "responses.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'responses.list'),

    // POST /api/ops/responses/add-items (routes.pb.js)
    "responses.add-items": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'responses.add-items'),

    // POST /api/ops/responses/update (routes.pb.js)
    "responses.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'responses.update'),

    // POST /api/ops/responses/delete-item (routes.pb.js)
    "responses.delete-item": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'responses.delete-item'),

    // GET /api/ops/responses/letter (routes.pb.js)
    "responses.letter": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'responses.letter'),

    // GET /api/ops/screen/list (routes.pb.js)
    "screen.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'screen.list'),

    // GET /api/ops/screen/summary (routes.pb.js)
    "screen.summary": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'screen.summary'),

    // POST /api/ops/screen/import (routes.pb.js)
    "screen.import": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'screen.import'),

    // GET /api/ops/screen/records (routes.pb.js)
    "screen.records": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'screen.records'),

    // GET /api/ops/screen/next (routes.pb.js)
    "screen.next": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'screen.next'),

    // POST /api/ops/screen/decide (routes.pb.js)
    "screen.decide": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'screen.decide'),

    // POST /api/ops/screen/undo-decision (routes.pb.js)
    "screen.undo-decision": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'screen.undo-decision'),

    // GET /api/ops/screen/export (routes.pb.js)
    "screen.export": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'screen.export'),

    // GET /api/ops/tasks/list (routes.pb.js)
    "tasks.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.list'),

    // GET /api/ops/tasks/get (routes.pb.js)
    "tasks.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.get'),

    // GET /api/ops/tasks/summary (routes.pb.js)
    "tasks.summary": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.summary'),

    // POST /api/ops/tasks/create (routes.pb.js)
    "tasks.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.create'),

    // POST /api/ops/tasks/update (routes.pb.js)
    "tasks.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.update'),

    // POST /api/ops/tasks/complete (routes.pb.js)
    "tasks.complete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.complete'),

    // POST /api/ops/tasks/move (routes.pb.js)
    "tasks.move": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.move'),

    // POST /api/ops/tasks/check (routes.pb.js)
    "tasks.check": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.check'),

    // POST /api/ops/tasks/delete (routes.pb.js)
    "tasks.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'tasks.delete'),

    // GET /api/ops/exp/list (routes.pb.js)
    "exp.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.list'),

    // GET /api/ops/exp/get (routes.pb.js)
    "exp.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.get'),

    // GET /api/ops/exp/runs (routes.pb.js)
    "exp.runs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.runs'),

    // GET /api/ops/exp/entries (routes.pb.js)
    "exp.entries": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.entries'),

    // GET /api/ops/exp/results (routes.pb.js)
    "exp.results": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.results'),

    // GET /api/ops/exp/export (routes.pb.js)
    "exp.export": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.export'),

    // GET /api/ops/exp/file (routes.pb.js)
    "exp.file": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.file'),

    // GET /api/ops/exp/templates (routes.pb.js)
    "exp.templates": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.templates'),

    // POST /api/ops/exp/create (routes.pb.js)
    "exp.create": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.create'),

    // POST /api/ops/exp/repeat (routes.pb.js)
    "exp.repeat": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.repeat'),

    // POST /api/ops/exp/update (routes.pb.js)
    "exp.update": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.update'),

    // POST /api/ops/exp/step (routes.pb.js)
    "exp.step": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.step'),

    // POST /api/ops/exp/add-runs (routes.pb.js)
    "exp.add-runs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.add-runs'),

    // POST /api/ops/exp/plan-runs (routes.pb.js)
    "exp.plan-runs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.plan-runs'),

    // POST /api/ops/exp/update-run (routes.pb.js)
    "exp.update-run": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.update-run'),

    // POST /api/ops/exp/delete-runs (routes.pb.js)
    "exp.delete-runs": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.delete-runs'),

    // POST /api/ops/exp/log (routes.pb.js)
    "exp.log": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.log'),

    // POST /api/ops/exp/correct (routes.pb.js)
    "exp.correct": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.correct'),

    // POST /api/ops/exp/strike (routes.pb.js)
    "exp.strike": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.strike'),

    // POST /api/ops/exp/conclude (routes.pb.js)
    "exp.conclude": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.conclude'),

    // POST /api/ops/exp/save-template (routes.pb.js)
    "exp.save-template": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'exp.save-template'),

    // GET /api/ops/repo/list (routes.pb.js)
    "repo.list": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.list'),

    // GET /api/ops/repo/get (routes.pb.js)
    "repo.get": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.get'),

    // GET /api/ops/repo/versions (routes.pb.js)
    "repo.versions": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.versions'),

    // GET /api/ops/repo/read (routes.pb.js)
    "repo.read": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.read'),

    // GET /api/ops/repo/file (routes.pb.js)
    "repo.file": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.file'),

    // POST /api/ops/repo/init (routes.pb.js)
    "repo.init": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.init'),

    // POST /api/ops/repo/mkdir (routes.pb.js)
    "repo.mkdir": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.mkdir'),

    // POST /api/ops/repo/upload (routes.pb.js)
    "repo.upload": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.upload'),

    // POST /api/ops/repo/write (routes.pb.js)
    "repo.write": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.write'),

    // POST /api/ops/repo/rename (routes.pb.js)
    "repo.rename": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.rename'),

    // POST /api/ops/repo/move (routes.pb.js)
    "repo.move": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.move'),

    // POST /api/ops/repo/delete (routes.pb.js)
    "repo.delete": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.delete'),

    // POST /api/ops/repo/restore (routes.pb.js)
    "repo.restore": (e) => require(`${__hooks}/lib_ops.js`).run(e, 'repo.restore'),
  },
};
