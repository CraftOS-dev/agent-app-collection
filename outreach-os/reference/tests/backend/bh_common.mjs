// Shared helpers for the bug-hunt tests ported from SCR/bug-hunt/e2e (scratch copies only).
import { readFileSync } from 'node:fs';

export function mk(t) {
  const { api } = t;
  const token = () => readFileSync(t.dir + '/.agent-token', 'utf8').trim();
  const reqs = () => {
    const db = t.sql();
    try {
      return db
        .prepare('SELECT id, trigger, params, status, created, updated FROM agent_requests ORDER BY created, id')
        .all()
        .map((r) => Object.assign({}, r, { params: JSON.parse(r.params || '{}') }));
    } finally {
      db.close();
    }
  };
  const q = (sql, ...args) => {
    const db = t.sql();
    try {
      return db.prepare(sql).all(...args);
    } finally {
      db.close();
    }
  };
  const get = async (id) => (await api.op('outreach.get', { outreach: id, brief: true })).outreach;

  /** Inspect each pending request before the agent works on it: is there anything for it to do? */
  async function audit(r) {
    const p = r.params || {};
    const notes = [];
    try {
      if (r.trigger === 'qualify_people' || r.trigger === 'prepare_people') {
        const ids = String(p.person_ids || '').split(',').filter(Boolean);
        const st = [];
        for (const id of ids) {
          const g = await api.call('people.get', { person: id }, { as: 'agent' });
          st.push(g.status === 200 ? g.body.person.stage + (g.body.person.qualify ? '/q' : '') : 'gone');
        }
        const useful = r.trigger === 'qualify_people' ? st.some((s) => s === 'qualifying' || s === 'queued') : st.some((s) => /^(queued|researching|drafting|qualified)/.test(s));
        return { useful, detail: st.join(',') };
      }
      if (r.trigger === 'find_people') {
        const o = await get(p.outreach_id);
        const a = o.autopilot;
        const useful = o.status === 'running' && a.kept + a.in_screen < a.lead_target;
        return { useful, detail: o.status + ' kept ' + a.kept + ' screen ' + a.in_screen + ' / ' + a.lead_target + ' state ' + a.state + ' count ' + p.count };
      }
      if (r.trigger === 'plan_outreach') {
        const plans = q("SELECT COUNT(*) AS n FROM plans WHERE outreach = ? AND kind = 'plan'", p.outreach_id)[0].n;
        const useful = p.scope === 'sample_email' ? true : plans === 0;
        return { useful, detail: 'plans ' + plans + ' scope ' + (p.scope || 'all') };
      }
      if (r.trigger === 'handle_replies') {
        const ids = String(p.reply_ids || '').split(',').filter(Boolean);
        const st = [];
        for (const id of ids) {
          const g = await api.call('replies.get', { reply: id }, { as: 'agent' });
          st.push(g.status === 200 ? g.body.reply.label || 'unlabelled' : 'gone');
        }
        return { useful: st.some((s) => s === 'unlabelled'), detail: st.join(',') };
      }
      if (r.trigger === 'review_results') {
        const o = await get(p.outreach_id);
        return { useful: true, detail: 'sent ' + JSON.stringify(o.autopilot) };
      }
      return { useful: true, detail: '' };
    } catch (e) {
      notes.push(String(e.message));
      return { useful: true, detail: notes.join(';') };
    }
  }

  /** Pending requests grouped: duplicates = more than one pending of one trigger for one outreach. */
  function duplicates() {
    const pend = reqs().filter((r) => r.status === 'pending');
    const seen = {};
    const dups = [];
    for (const r of pend) {
      const k = r.trigger + ':' + (r.params.outreach_id || r.params.person_id || r.params.reply_ids);
      if (seen[k]) dups.push(k + ' ' + seen[k] + ' & ' + r.id);
      else seen[k] = r.id;
    }
    return dups;
  }
  return { reqs, q, get, audit, duplicates, token };
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
