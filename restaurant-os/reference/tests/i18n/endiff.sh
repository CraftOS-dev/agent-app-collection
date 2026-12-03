#!/bin/bash
# English before/after: the starting build (pub_before) and this build, served one after the other
# from the same database (English for the owner, the outlet's language English), 21 key pages at
# 1440 light and the same at 390, then a pixel diff.
HERE="C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros/i18n"
APP="$HERE/app"
OUT="$HERE/shots/endiff"
rm -rf "$OUT" && mkdir -p "$OUT"
node --input-type=module -e "
import { pathToFileURL } from 'node:url';
const { client } = await import(pathToFileURL('$APP/tools/dev/api.mjs').href);
const api = client({ port: 3257, app: '$APP' });
const t = await api.call('auth.login', { email: 'owner@restaurant.test', password: 'demo-pass-1' }, { as: 'anon' });
api.setToken('owner@restaurant.test', t.body.token);
await api.op('auth.update-profile', { prefs: { language: '' } }, { as: 'owner' });
const sh = await api.op('app.shell', {}, { as: 'owner' });
await api.op('outlets.update', { outlet: sh.outlet, language: 'en' }, { as: 'owner' });
console.log('english set');
"
mv "$APP/pb/pb_public" "$APP/pb/pb_public_new"
cp -r "$HERE/pub_before" "$APP/pb/pb_public"
node "$HERE/tools/keyshots.mjs" 3257 "$OUT/before" 1440 light
node "$HERE/tools/keyshots.mjs" 3257 "$OUT/before390" 390 light
rm -rf "$APP/pb/pb_public"
mv "$APP/pb/pb_public_new" "$APP/pb/pb_public"
node "$HERE/tools/keyshots.mjs" 3257 "$OUT/after" 1440 light
node "$HERE/tools/keyshots.mjs" 3257 "$OUT/after390" 390 light
node "$HERE/tools/diff.mjs" "$OUT/before" "$OUT/after" "$OUT/diff1440" | tail -25
node "$HERE/tools/diff.mjs" "$OUT/before390" "$OUT/after390" "$OUT/diff390" | tail -25
