/// <reference path="../pb_data/types.d.ts" />
/**
 * What runs each operation in operations.json.
 *
 * Each handler is one the app's screens call too, at the route named above it, so
 * a person and an agent run the same code. The adapter has checked the caller and
 * the arguments, and had a person approve a destructive call, before one runs. See
 * "An operation run by a route handler" in reference/blueprint.md.
 */

module.exports = {
  handlers: {
    // GET /api/ops/app/guide (agent_ops.pb.js)
    "app.guide": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'app.guide');
    },

    // GET /api/ops/resumes/list (agent_ops.pb.js)
    "resumes.list": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'resumes.list');
    },

    // GET /api/ops/resumes/get (agent_ops.pb.js)
    "resumes.get": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'resumes.get');
    },

    // GET /api/ops/resumes/score (agent_ops.pb.js)
    "resumes.score": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'resumes.score');
    },

    // GET /api/ops/resumes/export (agent_ops.pb.js)
    "resumes.export": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'resumes.export');
    },

    // POST /api/ops/resumes/create (agent_ops.pb.js)
    "resumes.create": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'resumes.create');
    },

    // POST /api/ops/resumes/import (agent_ops.pb.js)
    "resumes.import": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'resumes.import');
    },

    // POST /api/ops/resumes/copy (agent_ops.pb.js)
    "resumes.duplicate": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'resumes.duplicate');
    },

    // POST /api/ops/resumes/rename (agent_ops.pb.js)
    "resumes.rename": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'resumes.rename');
    },

    // POST /api/ops/resumes/delete (agent_ops.pb.js)
    "resumes.delete": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'resumes.delete');
    },

    // GET /api/ops/style/options (agent_ops.pb.js)
    "style.options": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'style.options');
    },

    // POST /api/ops/style/set-template (agent_ops.pb.js)
    "style.set-template": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'style.set-template');
    },

    // POST /api/ops/style/update (agent_ops.pb.js)
    "style.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'style.update');
    },

    // POST /api/ops/layout/set-visibility (agent_ops.pb.js)
    "layout.set-visibility": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'layout.set-visibility');
    },

    // POST /api/ops/layout/move (agent_ops.pb.js)
    "layout.move": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'layout.move');
    },

    // POST /api/ops/personal/update (agent_ops.pb.js)
    "personal.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'personal.update');
    },

    // POST /api/ops/personal/set-photo (agent_ops.pb.js)
    "personal.set-photo": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'personal.set-photo');
    },

    // POST /api/ops/philosophy/update (agent_ops.pb.js)
    "philosophy.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'philosophy.update');
    },

    // POST /api/ops/experience/add (agent_ops.pb.js)
    "experience.add": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'experience.add');
    },

    // POST /api/ops/experience/update (agent_ops.pb.js)
    "experience.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'experience.update');
    },

    // POST /api/ops/experience/remove (agent_ops.pb.js)
    "experience.remove": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'experience.remove');
    },

    // POST /api/ops/education/add (agent_ops.pb.js)
    "education.add": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'education.add');
    },

    // POST /api/ops/education/update (agent_ops.pb.js)
    "education.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'education.update');
    },

    // POST /api/ops/education/remove (agent_ops.pb.js)
    "education.remove": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'education.remove');
    },

    // POST /api/ops/skills/add (agent_ops.pb.js)
    "skills.add": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'skills.add');
    },

    // POST /api/ops/skills/update (agent_ops.pb.js)
    "skills.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'skills.update');
    },

    // POST /api/ops/skills/remove (agent_ops.pb.js)
    "skills.remove": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'skills.remove');
    },

    // POST /api/ops/mytime/add (agent_ops.pb.js)
    "mytime.add": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'mytime.add');
    },

    // POST /api/ops/mytime/update (agent_ops.pb.js)
    "mytime.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'mytime.update');
    },

    // POST /api/ops/mytime/remove (agent_ops.pb.js)
    "mytime.remove": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'mytime.remove');
    },

    // POST /api/ops/achievements/add (agent_ops.pb.js)
    "achievements.add": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'achievements.add');
    },

    // POST /api/ops/achievements/update (agent_ops.pb.js)
    "achievements.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'achievements.update');
    },

    // POST /api/ops/achievements/remove (agent_ops.pb.js)
    "achievements.remove": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'achievements.remove');
    },

    // POST /api/ops/projects/add (agent_ops.pb.js)
    "projects.add": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'projects.add');
    },

    // POST /api/ops/projects/update (agent_ops.pb.js)
    "projects.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'projects.update');
    },

    // POST /api/ops/projects/remove (agent_ops.pb.js)
    "projects.remove": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'projects.remove');
    },

    // POST /api/ops/certifications/add (agent_ops.pb.js)
    "certifications.add": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'certifications.add');
    },

    // POST /api/ops/certifications/update (agent_ops.pb.js)
    "certifications.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'certifications.update');
    },

    // POST /api/ops/certifications/remove (agent_ops.pb.js)
    "certifications.remove": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'certifications.remove');
    },

    // POST /api/ops/publications/add (agent_ops.pb.js)
    "publications.add": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'publications.add');
    },

    // POST /api/ops/publications/update (agent_ops.pb.js)
    "publications.update": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'publications.update');
    },

    // POST /api/ops/publications/remove (agent_ops.pb.js)
    "publications.remove": (e) => {
      const agent = require(`${__hooks}/lib_agent.js`);
      return agent.run(e, 'publications.remove');
    },
  },
};
