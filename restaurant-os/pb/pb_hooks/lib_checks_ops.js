/// <reference path="../pb_data/types.d.ts" />
/**
 * Check operations that do not move money (cat_register_checks.js): open,
 * read, add and change lines, seats and courses, send and hold, print the
 * check, move, merge, transfer and split, guest allergies. Each write runs in one
 * transaction, re-prices the check and bumps its version; a write that
 * names an older expected_version is refused as `stale`.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function C() {
  return L('lib_checks');
}

/** Run fn(c) in one transaction with the caller's context on the transaction handle. */
function tx(ctx, fn) {
  let out;
  ctx.app.runInTransaction((t) => {
    out = fn(L('lib_auth').withApp(ctx, t), t);
  });
  return out;
}

function note(ctx, rec, words, before) {
  L('lib_audit').note(ctx, { collection: 'checks', record: rec.id, outlet: rec.getString('outlet'), summary: words, before: before, after: undefined });
}

function versionOf(p) {
  const v = u().num(p, 'expected_version', { whole: true, min: 0 });
  return v === null ? null : v;
}

/** A list of ids: a JSON list, a real list, or one id. */
function idList(p, name) {
  const util = u();
  if (!util.has(p, name)) return [];
  const v = util.scalar(p[name]);
  if (typeof v === 'string' && v.trim() !== '' && v.trim().charAt(0) !== '[') return [v.trim()];
  const raw = util.list(p, name) || [];
  return raw.map((x) => String(x || '').trim()).filter((x) => x !== '');
}

/* ---------------------------------------------------------------- reads */

/** checks.get: one check with lines, totals and payments (by id, or by today's number at the outlet). */
function getOp(ctx, p) {
  const util = u();
  const id = util.str(p, 'check', '');
  if (id !== '') return C().view(ctx.app, C().seen(ctx, id));
  const n = util.int(p, 'number', null, 1, 100000000);
  if (n === null) throw util.fail(400, 'Give the check id, or its number (today at the outlet).', 'missing_param', { param: 'check' });
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const day = util.day(p, 'day', L('lib_days').peek(ctx.app, outlet.id).day);
  const rec = util.findOne(ctx.app, 'checks', 'outlet = {:o} && day = {:d} && number = {:n}', { o: outlet.id, d: day, n: n });
  if (rec === null) throw util.fail(404, 'No check ' + n + ' on ' + day + '.', 'not_found');
  return C().view(ctx.app, rec);
}

/** checks.list: checks of an outlet, open by default, newest last. */
function listOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { checks: [], total: 0 };
  const where = ['outlet = {:o}'];
  const sql = ['outlet = {:o}'];
  const bind = { o: outlet.id };
  const add = (f, s) => {
    where.push(f);
    sql.push(s);
  };
  const status = util.oneOf(p, 'status', ['open', 'paid', 'void', 'merged', 'all'], 'open');
  if (status !== 'all') {
    add('status = {:s}', 'status = {:s}');
    bind.s = status;
  }
  const day = util.day(p, 'day', '');
  if (day !== '') {
    add('day = {:d}', 'day = {:d}');
    bind.d = day;
  }
  const staff = util.str(p, 'staff', '');
  if (staff !== '') {
    add('staff = {:st}', 'staff = {:st}');
    bind.st = staff;
  }
  const table = util.str(p, 'table', '');
  if (table !== '') {
    add('table = {:t}', '[[table]] = {:t}');
    bind.t = table;
  }
  const mode = util.str(p, 'mode', '');
  if (mode !== '') {
    add('mode = {:m}', 'mode = {:m}');
    bind.m = mode;
  }
  const q = util.squash(util.str(p, 'q', ''));
  if (q !== '') {
    const n = Number(q.replace(/^#/, ''));
    if (Number.isInteger(n) && n > 0) {
      add('number = {:qn}', 'number = {:qn}');
      bind.qn = n;
    } else {
      add('(label ~ {:q} || name ~ {:q} || staff_name ~ {:q})', "(label LIKE {:ql} ESCAPE '\\' OR name LIKE {:ql} ESCAPE '\\' OR staff_name LIKE {:ql} ESCAPE '\\')");
      bind.q = q;
      bind.ql = util.like(q);
    }
  }
  const pg = util.page(p, 100, 500);
  const sort = status === 'open' ? 'opened_at' : '-closed_at,-opened_at';
  const rows = util.findMany(ctx.app, 'checks', where.join(' && '), sort, pg.limit + pg.offset, bind).slice(pg.offset);
  return { checks: rows.map(C().summary), total: util.count(ctx.app, 'SELECT COUNT(*) AS n FROM checks WHERE ' + sql.join(' AND '), bind) };
}

/* ---------------------------------------------------------------- open */

/** checks.open: a new check (with lines when given). Your AI agent's checks are drafts: never sent or paid by it. */
function openOp(ctx, p) {
  const util = u();
  const lines = util.list(p, 'lines') || [];
  const input = {
    outlet: util.str(p, 'outlet', ''),
    mode: util.str(p, 'mode', ''),
    table: util.str(p, 'table', ''),
    covers: util.int(p, 'covers', null, 0, 500),
    name: util.text(p, 'name', 120, ''),
    channel: util.str(p, 'channel', ''),
    source: util.str(p, 'source', ''),
    external_ref: util.text(p, 'external_ref', 120, ''),
    guest: util.str(p, 'guest', ''),
    booking: util.str(p, 'booking', ''),
    note: util.text(p, 'note', 1000, ''),
    another: util.bool(p, 'another', false),
    lines: lines,
  };
  const id = tx(ctx, (c) => {
    const rec = C().create(c, input);
    if (c.isAgent && lines.length > 0 && L('lib_days').settingsOf(c.app, rec.getString('outlet')).agent_auto_fire) C().fire(c, rec.id, {});
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, (ctx.isAgent ? 'Your AI agent drafted check ' : 'Opened check ') + rec.getInt('number') + (rec.getString('label') !== '' ? ' (' + rec.getString('label') + ')' : ''));
  return C().view(ctx.app, rec);
}

/* ---------------------------------------------------------------- lines */

/** checks.add-lines: priced lines on an open check (seat and course default from the params). */
function addLinesOp(ctx, p) {
  const util = u();
  const id = util.req(p, 'check');
  const lines = util.list(p, 'lines');
  if (lines === undefined) throw util.fail(400, 'lines is required, e.g. [{"item":"<menu item id>","qty":2}].', 'missing_param', { param: 'lines' });
  const seat = util.int(p, 'seat', null, 0, 99);
  const course = util.str(p, 'course', '');
  const hold = util.bool(p, 'hold', false);
  const out = tx(ctx, (c) => {
    const rec = C().editable(c, id, versionOf(p));
    if (c.isAgent && rec.getString('first_sent_at') !== '') throw util.fail(403, 'This check was sent already: a person adds to it now.', 'agent_not_permitted');
    const r = C().addLines(c, rec.id, lines, null, { seat: seat, course: course, hold: hold });
    if (c.isAgent && L('lib_days').settingsOf(c.app, rec.getString('outlet')).agent_auto_fire) C().fire(c, rec.id, {});
    return r;
  });
  note(ctx, out.check, 'Added ' + out.added.length + ' line' + (out.added.length === 1 ? '' : 's') + ' to check ' + out.check.getInt('number'));
  const v = C().view(ctx.app, ctx.app.findRecordById('checks', out.check.id));
  v.added = out.added;
  return v;
}

/** checks.remove-line: take an unsent line off (a sent line is voided instead). */
function removeLineOp(ctx, p) {
  const util = u();
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    const line = C().lineRef(c.app, rec, util.req(p, 'line'));
    if (line.getString('state') !== 'held') throw util.fail(409, line.getString('name') + ' was sent to the kitchen: void it instead.', 'line_sent', { line: line.id });
    words = 'Removed ' + line.getInt('qty') + ' x ' + line.getString('name') + ' from check ' + rec.getInt('number');
    c.app.delete(line);
    C().commit(c.app, rec);
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, words);
  return C().view(ctx.app, rec);
}

/**
 * checks.update-line: quantity, modifiers, course and note of an unsent
 * line; the seat of any line; a price override (approval price_override).
 */
function updateLineOp(ctx, p) {
  const util = u();
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    const line = C().lineRef(c.app, rec, util.req(p, 'line'));
    const unsent = line.getString('state') === 'held';
    if (line.getString('state') === 'void') throw util.fail(409, 'That line is voided.', 'line_void');
    const qty = util.int(p, 'qty', null, 1, 999);
    const seat = util.int(p, 'seat', null, 0, 99);
    const course = util.str(p, 'course', null);
    const lnote = util.text(p, 'note', 300, undefined);
    const mods = util.list(p, 'mods');
    const currency = c.app.findRecordById('outlets', rec.getString('outlet')).getString('currency');
    const unit = util.money(p, 'unit', currency);
    if (!unsent && (qty !== null || course !== null || lnote !== undefined || mods !== undefined || unit !== null)) throw util.fail(409, line.getString('name') + ' was sent to the kitchen: only its seat changes now. Void it and add it again to change it.', 'line_sent', { line: line.id });
    const changed = [];
    let allergyMoved = false;
    if (unit !== null && unit !== line.getInt('unit_minor')) {
      L('lib_approve').need(c, { rule: 'price_override' });
      line.set('unit_minor', unit);
      changed.push('price');
    }
    if (mods !== undefined) {
      const snap = C().snapshot(c.app, rec, { item: line.getString('item'), mods: mods.map((m) => ({ group: String((m && m.group) || ''), option: String((m && m.option) || ''), qty: m && m.qty ? Number(m.qty) : 1 })) });
      line.set('mods', snap.mods || []);
      line.set('parts', snap.parts || []);
      line.set('base_minor', Math.round(Number(snap.base_minor !== undefined ? snap.base_minor : snap.unit_minor) || 0));
      if (unit === null) line.set('unit_minor', C().unitOf(snap));
      changed.push('choices');
    }
    if (qty !== null) {
      line.set('qty', qty);
      changed.push('quantity');
    }
    if (seat !== null && seat !== line.getInt('seat')) {
      // A guest's allergy marked on the old seat follows the line to the new seat's guest.
      const had = util.jsonOf(line, 'allergy', null);
      if (C().sameAllergy(had, C().seatAllergy(rec, line.getInt('seat')))) {
        const next = C().seatAllergy(rec, seat);
        if (!C().sameAllergy(had, next)) {
          line.set('allergy', next);
          allergyMoved = true;
        }
      }
      line.set('seat', seat);
      changed.push('seat');
    }
    if (course !== null) {
      line.set('course', util.clip(course, 40));
      changed.push('course');
    }
    if (lnote !== undefined) {
      line.set('note', util.squash(lnote));
      changed.push('note');
    }
    if (changed.length === 0) return rec.id;
    c.app.save(line);
    C().commit(c.app, rec);
    if (allergyMoved && !unsent) L('lib_events').emit(c, 'check.allergy', { check: C().summary(rec), lines: [C().lineView(line, null)] });
    words = 'Changed the ' + changed.join(', ') + ' of ' + line.getString('name') + ' on check ' + rec.getInt('number');
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  if (words !== '') note(ctx, rec, words);
  return C().view(ctx.app, rec);
}

/**
 * checks.allergy: a guest's allergy (codes from the outlet's allergen list
 * and a note) on one line, on a seat (its lines now and the ones added
 * later) or on the whole check (every line, now and later). Empty codes and
 * note clear the mark. Lines already in the kitchen change there too
 * (check.allergy { check, lines }). The whole check's mark of a check with a
 * guest is for this visit; save_to_guest also writes it on the guest's
 * profile (people only).
 */
function allergyOp(ctx, p) {
  const util = u();
  const lineId = util.str(p, 'line', '');
  const seat = util.int(p, 'seat', null, 1, 99);
  if (lineId !== '' && seat !== null) throw util.fail(400, 'Give line or seat, not both (neither marks the whole check).', 'invalid_param', { param: 'seat' });
  const toGuest = util.bool(p, 'save_to_guest', false) === true;
  if (toGuest && (lineId !== '' || seat !== null)) throw util.fail(400, 'save_to_guest goes with the whole check (no line, no seat).', 'invalid_param', { param: 'save_to_guest' });
  if (toGuest && ctx.isAgent) throw util.fail(403, 'Your AI agent changes the allergies on a guest profile through guests.update (proposed). ' + L('lib_auth').handOff('guests.update'), 'agent_not_permitted');
  let words = '';
  let saved = null;
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    const mark = C().readAllergy(c.app, rec.getString('outlet'), p);
    if (toGuest) {
      const g = rec.getString('guest') !== '' ? util.byId(c.app, 'guests', rec.getString('guest')) : null;
      if (g === null) throw util.fail(409, 'Put the guest on the check first (guests.attach).', 'no_guest', { param: 'save_to_guest' });
      g.set('allergies', mark === null ? { codes: [], note: '' } : { codes: mark.codes, note: mark.note });
      c.app.save(g);
      L('lib_guests').retag(c.app, g);
      saved = g;
    }
    const changed = [];
    const put = (l, a) => {
      if (C().sameAllergy(util.jsonOf(l, 'allergy', null), a)) return;
      l.set('allergy', a);
      c.app.save(l);
      changed.push(l);
    };
    let where;
    if (lineId !== '') {
      const l = C().lineRef(c.app, rec, lineId);
      if (l.getString('state') === 'void') throw util.fail(409, 'That line is voided.', 'line_void');
      put(l, mark);
      where = l.getString('name');
    } else {
      const key = seat !== null ? String(seat) : 'all';
      const marks = Object.assign({}, util.jsonOf(rec, 'allergies', {}) || {});
      if (mark === null) delete marks[key];
      else marks[key] = saved !== null ? Object.assign({}, mark, { guest: saved.id }) : mark;
      rec.set('allergies', marks);
      for (const l of C().lineRecs(c.app, rec.id)) {
        if (l.getString('state') === 'void' || (seat !== null && l.getInt('seat') !== seat)) continue;
        put(l, C().seatAllergy(rec, l.getInt('seat')));
      }
      where = seat !== null ? 'seat ' + seat : 'the whole check';
    }
    C().commit(c.app, rec);
    const sent = changed.filter((l) => l.getString('state') !== 'held');
    if (sent.length > 0) L('lib_events').emit(c, 'check.allergy', { check: C().summary(rec), lines: sent.map((l) => C().lineView(l, null)) });
    words = (mark === null ? 'Cleared the allergy on ' : 'Marked an allergy on ') + where + ' of check ' + rec.getInt('number') + (mark !== null ? ': ' + mark.codes.concat(mark.note !== '' ? [mark.note] : []).join(', ') : '');
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, words);
  if (saved !== null) L('lib_audit').note(ctx, { collection: 'guests', record: saved.id, summary: 'Allergies of ' + saved.getString('name') + ' saved from check ' + rec.getInt('number') });
  return C().view(ctx.app, rec);
}

/** checks.update: covers, name, note, eat in or take away, and the service charge (waiving it needs approval price_override). */
function updateOp(ctx, p) {
  const util = u();
  let words = [];
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    const covers = util.int(p, 'covers', null, 0, 500);
    const name = util.text(p, 'name', 120, undefined);
    const cnote = util.text(p, 'note', 1000, undefined);
    const mode = util.oneOf(p, 'mode', C().MODES, '');
    const service = util.oneOf(p, 'service', ['waive', 'apply'], '');
    if (covers !== null && covers !== rec.getInt('covers')) {
      rec.set('covers', covers);
      words.push('guests ' + covers);
    }
    if (name !== undefined) {
      rec.set('name', util.squash(name));
      words.push('name');
    }
    if (cnote !== undefined) {
      rec.set('note', util.squash(cnote));
      words.push('note');
    }
    if (mode !== '' && mode !== rec.getString('mode')) {
      if (C().paymentRecs(c.app, rec.id, false).length > 0) throw util.fail(409, 'This check has payments: take them off before changing how it is eaten.', 'has_payments');
      rec.set('mode', mode);
      words.push(mode === 'takeaway' ? 'take away' : mode === 'counter' || mode === 'dine_in' ? 'eat in' : mode);
    }
    if (service !== '') {
      const sc = util.jsonOf(rec, 'service_charge', {}) || {};
      const waived = sc.waived === true;
      if (service === 'waive' && !waived) {
        const ap = L('lib_approve').need(c, { rule: 'price_override' });
        rec.set('service_charge', { waived: true, by: c.name || '', approver: ap ? ap.approver.name : '' });
        words.push('service charge waived');
      } else if (service === 'apply' && waived) {
        // Rule packs: a service charge the outlet's rules forbid is refused with the reason.
        const block = L('lib_packs').serviceBlock(c.app, rec.getString('outlet'), rec.getString('day'));
        if (block !== null) throw util.fail(409, block.reason, 'forbidden_option', block);
        rec.set('service_charge', {});
        words.push('service charge back on');
      }
    }
    rec.set('label', util.clip(C().labelOf(rec), 160));
    if (words.length === 0) return rec.id;
    C().commit(c.app, rec);
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  if (words.length > 0) note(ctx, rec, 'Check ' + rec.getInt('number') + ': ' + words.join(', '));
  return C().view(ctx.app, rec);
}

/* --------------------------------------------------------- send and hold */

/** checks.fire: send lines to the kitchen (Send and Stay send every unsent line not held back; or the lines, or a course). */
function fireOp(ctx, p) {
  const util = u();
  const lines = idList(p, 'lines');
  const course = util.str(p, 'course', '');
  const out = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    return C().fire(c, rec.id, { lines: lines, course: course === '' ? undefined : course });
  });
  const rec = ctx.app.findRecordById('checks', out.check.id);
  if (out.fired.length > 0) note(ctx, rec, 'Sent ' + out.fired.length + ' line' + (out.fired.length === 1 ? '' : 's') + ' of check ' + rec.getInt('number') + ' to the kitchen');
  const v = C().view(ctx.app, rec);
  v.fired = out.fired;
  return v;
}

/** checks.hold: hold unsent lines back from Send (or let them go with hold false); by lines or a course. */
function holdOp(ctx, p) {
  const util = u();
  const lines = idList(p, 'lines');
  const course = util.str(p, 'course', '');
  const hold = util.bool(p, 'hold', true);
  let n = 0;
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    if (lines.length === 0 && course === '') throw util.fail(400, 'Give lines or a course.', 'missing_param', { param: 'lines' });
    for (const r of C().lineRecs(c.app, rec.id)) {
      if (r.getString('state') !== 'held') continue;
      if (lines.length > 0 ? lines.indexOf(r.id) < 0 : r.getString('course') !== course) continue;
      if (r.getBool('hold') === hold) continue;
      r.set('hold', hold);
      c.app.save(r);
      n++;
    }
    if (n > 0) C().commit(c.app, rec);
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  if (n > 0) note(ctx, rec, (hold ? 'Held ' : 'Released ') + n + ' line' + (n === 1 ? '' : 's') + ' on check ' + rec.getInt('number'));
  return C().view(ctx.app, rec);
}

/** checks.print: the check is printed for the guest (the floor shows it as printed). */
function printOp(ctx, p) {
  const util = u();
  const rec = C().seen(ctx, util.req(p, 'check'));
  if (rec.getString('status') !== 'open') throw util.fail(409, 'Only an open check is printed as a check; reprint the receipt of a paid one.', 'check_closed');
  // The register prints the check it shows: a check changed on another screen is shown again first.
  C().expectVersion(ctx.app, rec, versionOf(p));
  rec.set('printed_at', util.nowIso());
  ctx.app.save(rec);
  note(ctx, rec, 'Printed check ' + rec.getInt('number'));
  return C().view(ctx.app, rec);
}

/* --------------------------------------------- move, merge, transfer, split */

/** checks.move: the check to another table. */
function moveOp(ctx, p) {
  const util = u();
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    const table = util.req(p, 'table');
    if (table === rec.getString('table')) return rec.id;
    const t = util.byId(c.app, 'floor_items', table);
    if (t === null) throw util.fail(404, 'No table ' + table + '.', 'not_found', { param: 'table' });
    const area = util.byId(c.app, 'areas', t.getString('area'));
    if (area !== null && area.getString('outlet') !== rec.getString('outlet')) throw util.fail(400, 'That table is at another outlet.', 'invalid_param', { param: 'table' });
    const busy = util.findOne(c.app, 'checks', "table = {:t} && status = 'open' && id != {:id}", { t: table, id: rec.id });
    if (busy !== null && !util.bool(p, 'share', false)) throw util.fail(409, (busy.getString('table_label') || 'That table') + ' has check ' + busy.getInt('number') + ' open. Merge the checks instead, or share the table.', 'table_busy', { check: busy.id });
    const from = rec.getString('table_label');
    const fromTable = rec.getString('table');
    const fromMode = rec.getString('mode');
    rec.set('table', table);
    rec.set('table_label', util.clip(C().tableLabel(c.app, table), 40));
    if (rec.getString('mode') === 'counter' || rec.getString('mode') === 'takeaway') rec.set('mode', 'dine_in');
    rec.set('label', util.clip(C().labelOf(rec), 160));
    C().commit(c.app, rec);
    L('lib_events').emit(c, 'check.moved', { check: C().summary(rec), from_table: fromTable, from_label: from, from_mode: fromMode });
    words = 'Moved check ' + rec.getInt('number') + (from !== '' ? ' from ' + from : '') + ' to ' + rec.getString('table_label');
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  if (words !== '') note(ctx, rec, words);
  return C().view(ctx.app, rec);
}

/** checks.merge: other open checks into this one (their lines and covers; they close as merged). */
function mergeOp(ctx, p) {
  const util = u();
  const from = idList(p, 'from');
  if (from.length === 0) throw util.fail(400, 'from is the check (or a list of checks) to merge into this one.', 'missing_param', { param: 'from' });
  let numbers = [];
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    let sort = C().nextSort(c.app, rec.id);
    const merged = [];
    for (const fid of from) {
      if (fid === rec.id) throw util.fail(400, 'A check cannot merge into itself.', 'invalid_param', { param: 'from' });
      const src = C().seen(c, fid);
      if (src.getString('status') !== 'open') throw util.fail(409, 'Check ' + src.getInt('number') + ' is not open.', 'check_closed');
      if (src.getString('outlet') !== rec.getString('outlet')) throw util.fail(400, 'Checks of two outlets do not merge.', 'invalid_param', { param: 'from' });
      if (C().paymentRecs(c.app, src.id, false).length > 0) throw util.fail(409, 'Check ' + src.getInt('number') + ' has payments: settle or take them off first.', 'has_payments');
      if ((util.jsonOf(src, 'discounts', []) || []).length > 0 && (util.jsonOf(rec, 'discounts', []) || []).length === 0) rec.set('discounts', util.jsonOf(src, 'discounts', []));
      for (const l of C().lineRecs(c.app, src.id)) {
        l.set('check', rec.id);
        l.set('sort', sort);
        sort += 10;
        c.app.save(l);
      }
      const marks = Object.assign({}, util.jsonOf(rec, 'allergies', {}) || {});
      const theirs = util.jsonOf(src, 'allergies', {}) || {};
      for (const k of Object.keys(theirs)) marks[k] = C().mergeAllergy(marks[k], theirs[k]);
      rec.set('allergies', marks);
      rec.set('covers', rec.getInt('covers') + src.getInt('covers'));
      if (rec.getString('first_sent_at') === '' && src.getString('first_sent_at') !== '') rec.set('first_sent_at', src.getString('first_sent_at'));
      src.set('status', 'merged');
      src.set('merged_into', rec.id);
      src.set('closed_at', util.nowIso());
      C().commit(c.app, src);
      numbers.push(src.getInt('number'));
      merged.push(C().summary(src));
    }
    C().commit(c.app, rec);
    L('lib_events').emit(c, 'check.merged', { check: C().summary(rec), from: merged });
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, 'Merged check' + (numbers.length === 1 ? ' ' : 's ') + numbers.join(', ') + ' into check ' + rec.getInt('number'));
  return C().view(ctx.app, rec);
}

/** checks.transfer: the check to another server (to_staff), or lines to another open check (lines, to_check). */
function transferOp(ctx, p) {
  const util = u();
  const toStaff = util.str(p, 'to_staff', '');
  const toCheck = util.str(p, 'to_check', '');
  const lines = idList(p, 'lines');
  if (toStaff === '' && toCheck === '') throw util.fail(400, 'Give to_staff (a new owner) or to_check with lines.', 'missing_param', { param: 'to_staff' });
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    if (toStaff !== '') {
      const s = L('lib_staff').ref(c.app, toStaff);
      if (!s.getBool('active')) throw util.fail(409, (s.getString('display_name') || s.getString('name')) + ' is archived.', 'invalid_param', { param: 'to_staff' });
      const outs = L('lib_staff').outletsOf(s);
      if (outs.length > 0 && outs.indexOf(rec.getString('outlet')) < 0) throw util.fail(400, (s.getString('display_name') || s.getString('name')) + ' does not work at this outlet.', 'invalid_param', { param: 'to_staff' });
      const fromStaff = rec.getString('staff');
      const fromName = rec.getString('staff_name');
      rec.set('staff', s.id);
      rec.set('staff_name', util.clip(s.getString('display_name') || s.getString('name'), 120));
      C().commit(c.app, rec);
      L('lib_events').emit(c, 'check.transferred', { check: C().summary(rec), kind: 'staff', from_staff: fromStaff, from_staff_name: fromName });
      words = 'Gave check ' + rec.getInt('number') + ' to ' + rec.getString('staff_name');
      return rec.id;
    }
    if (lines.length === 0) throw util.fail(400, 'lines is the list of line ids to move.', 'missing_param', { param: 'lines' });
    const dest = C().editable(c, toCheck, null);
    if (dest.id === rec.id) throw util.fail(400, 'Pick another check.', 'invalid_param', { param: 'to_check' });
    if (dest.getString('outlet') !== rec.getString('outlet')) throw util.fail(400, 'Checks of two outlets do not share lines.', 'invalid_param', { param: 'to_check' });
    let sort = C().nextSort(c.app, dest.id);
    let n = 0;
    const movedIds = [];
    for (const lid of lines) {
      const l = C().lineRef(c.app, rec, lid);
      l.set('check', dest.id);
      l.set('sort', sort);
      sort += 10;
      c.app.save(l);
      movedIds.push(l.id);
      n++;
    }
    C().commit(c.app, rec);
    C().commit(c.app, dest);
    L('lib_events').emit(c, 'check.transferred', { check: C().summary(rec), kind: 'lines', to_check: C().summary(dest), lines: movedIds });
    words = 'Moved ' + n + ' line' + (n === 1 ? '' : 's') + ' from check ' + rec.getInt('number') + ' to check ' + dest.getInt('number');
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, words);
  return C().view(ctx.app, rec);
}

/** A new open check copying a check's table, staff and mode (a split). */
function sibling(c, rec, covers) {
  const util = u();
  const app = c.app;
  const n = util.nextNumber(app, 'order:' + rec.getString('outlet') + ':' + rec.getString('day'));
  const r = util.newRecord(app, 'checks');
  for (const f of ['outlet', 'day', 'mode', 'table', 'table_label', 'name', 'staff', 'staff_name', 'channel', 'source', 'device', 'guest', 'booking']) r.set(f, rec.get(f));
  r.set('allergies', u().jsonOf(rec, 'allergies', {}) || {});
  r.set('number', n);
  r.set('status', 'open');
  r.set('covers', covers);
  r.set('opened_at', util.nowIso());
  r.set('opened_by', util.clip(c.name || '', 160));
  r.set('first_sent_at', rec.getString('first_sent_at'));
  r.set('version', 0);
  r.set('discounts', []);
  r.set('service_charge', util.jsonOf(rec, 'service_charge', {}) || {});
  r.set('split', {});
  r.set('training', rec.getBool('training'));
  r.set('agent_draft', false);
  r.set('agent_asks', {});
  r.set('split_from', rec.id);
  r.set('label', util.clip(C().labelOf(r), 160));
  C().reprice(app, r, [], []);
  app.save(r);
  return r;
}

/**
 * checks.split: by seat (each seat with lines gets its own check; shared
 * lines stay), by item (the lines given go to a new check), or evenly
 * (the check is paid in `parts` equal shares; nothing moves).
 */
function splitOp(ctx, p) {
  const util = u();
  const by = util.oneOf(p, 'by', ['seat', 'item', 'even'], '');
  if (by === '') throw util.fail(400, 'by is seat, item or even.', 'missing_param', { param: 'by' });
  const made = [];
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    if (by === 'even') {
      const parts = util.int(p, 'parts', null, 1, 50);
      if (parts === null) throw util.fail(400, 'parts is the number of equal shares (2 to 50; 1 undoes the split).', 'missing_param', { param: 'parts' });
      rec.set('split', parts > 1 ? { even: parts, by: c.name || '' } : {});
      C().commit(c.app, rec);
      L('lib_events').emit(c, 'check.split', { check: C().summary(rec), by: 'even', parts: parts, checks: [] });
      words = parts > 1 ? 'Split check ' + rec.getInt('number') + ' into ' + parts + ' equal shares' : 'Undid the even split of check ' + rec.getInt('number');
      return rec.id;
    }
    if (C().paymentRecs(c.app, rec.id, false).length > 0) throw util.fail(409, 'This check has payments already: split it evenly, or take the payments off first.', 'has_payments');
    const all = C().lineRecs(c.app, rec.id);
    const lines = all.filter((l) => l.getString('state') !== 'void');
    const groups = [];
    if (by === 'seat') {
      const seats = [];
      for (const l of lines) if (l.getInt('seat') > 0 && seats.indexOf(l.getInt('seat')) < 0) seats.push(l.getInt('seat'));
      seats.sort((a, b) => a - b);
      if (seats.length < 2 && !(seats.length === 1 && lines.some((l) => l.getInt('seat') === 0))) throw util.fail(409, 'Put the items on two or more seats first.', 'nothing_to_split');
      // The first seat (with the shared lines) stays on this check; every other seat moves.
      // Voided lines go with their seat (history stays with the guest's check).
      for (const s of seats.slice(1)) groups.push({ lines: all.filter((l) => l.getInt('seat') === s), covers: 1, seat: s });
    } else {
      const ids = idList(p, 'lines');
      if (ids.length === 0) throw util.fail(400, 'lines is the list of line ids for the new check.', 'missing_param', { param: 'lines' });
      const pick = ids.map((x) => C().lineRef(c.app, rec, x));
      if (pick.length >= lines.length) throw util.fail(409, 'Leave at least one item on this check.', 'nothing_to_split');
      groups.push({ lines: pick, covers: 0 });
    }
    for (const g of groups) {
      const r = sibling(c, rec, g.covers);
      let sort = 10;
      for (const l of g.lines) {
        l.set('check', r.id);
        l.set('sort', sort);
        sort += 10;
        c.app.save(l);
      }
      C().commit(c.app, r);
      made.push(r.id);
    }
    if (by === 'seat' && rec.getInt('covers') > 0) rec.set('covers', Math.max(1, rec.getInt('covers') - groups.length));
    C().commit(c.app, rec);
    L('lib_events').emit(c, 'check.split', { check: C().summary(rec), by: by, parts: made.length + 1, checks: made.map((x) => C().summary(c.app.findRecordById('checks', x))) });
    words = 'Split check ' + rec.getInt('number') + ' ' + (by === 'seat' ? 'by seat' : 'by item') + ' into ' + (made.length + 1) + ' checks';
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, words);
  const v = C().view(ctx.app, rec);
  v.checks = made.map((x) => C().view(ctx.app, ctx.app.findRecordById('checks', x)));
  return v;
}

module.exports = {
  tx: tx,
  getOp: getOp,
  listOp: listOp,
  openOp: openOp,
  addLinesOp: addLinesOp,
  removeLineOp: removeLineOp,
  updateLineOp: updateLineOp,
  updateOp: updateOp,
  allergyOp: allergyOp,
  fireOp: fireOp,
  holdOp: holdOp,
  printOp: printOp,
  moveOp: moveOp,
  mergeOp: mergeOp,
  transferOp: transferOp,
  splitOp: splitOp,
};
