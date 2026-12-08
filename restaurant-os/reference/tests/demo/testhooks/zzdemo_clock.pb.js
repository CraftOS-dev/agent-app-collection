/// <reference path="../pb_data/types.d.ts" />
/**
 * SCRATCH ONLY (demo seed). Never shipped, never copied into APP's pb_hooks.
 * Routes of the demo clock helper (zzdemo_lib.js) and the record hooks that
 * move created/updated stamps to the replayed call's moment while a replay
 * runs (`zd_stamp` in $app.store(), shared by every VM).
 */
routerAdd('GET', '/api/zzdemo/ping', (e) => require(`${__hooks}/zzdemo_lib.js`).ping(e));
routerAdd('POST', '/api/zzdemo/cron', (e) => require(`${__hooks}/zzdemo_lib.js`).cron(e));
routerAdd('POST', '/api/zzdemo/replay', (e) => require(`${__hooks}/zzdemo_lib.js`).replay(e));

onRecordAfterCreateSuccess((e) => {
  e.next();
  try {
    const t = $app.store().get('zd_stamp');
    if (!t) return;
    const c = e.record.collection();
    if (c.name.charAt(0) === '_' || !c.fields.getByName('created') || !c.fields.getByName('updated')) return;
    $app.db().newQuery('UPDATE [[' + c.name + ']] SET [[created]] = {:t}, [[updated]] = {:t} WHERE [[id]] = {:id}').bind({ t: t, id: e.record.id }).execute();
  } catch (err) {
    console.error('[zzdemo] restamp on create failed:', err);
  }
});

onRecordAfterUpdateSuccess((e) => {
  e.next();
  try {
    const t = $app.store().get('zd_stamp');
    if (!t) return;
    const c = e.record.collection();
    if (c.name.charAt(0) === '_' || !c.fields.getByName('created') || !c.fields.getByName('updated')) return;
    // An update writes the in-memory created back: a real-time one (made earlier in this replay) moves too.
    const r0 = $app.store().get('zd_real0') || '9999';
    $app.db().newQuery('UPDATE [[' + c.name + ']] SET [[updated]] = {:t}, [[created]] = CASE WHEN [[created]] >= {:r} THEN {:t} ELSE [[created]] END WHERE [[id]] = {:id}').bind({ t: t, r: r0, id: e.record.id }).execute();
  } catch (err) {
    console.error('[zzdemo] restamp on update failed:', err);
  }
});
