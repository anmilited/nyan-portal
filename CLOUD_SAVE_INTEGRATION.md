# NYAN CLOUD SYNC — Phase 2 CORE / v0.2 (development only)
2026-12-03 JST | HYPER NEET GAMES

## Scope
jara, pazu, cross, hunt, cube, dungeon only; rhythm and neko-punch excluded. Existing four-digit portal login -> existing Auth UID. No new Firebase project, Google login, Cloud Functions, paid service, or changes to ranking/spectating/online DB. Feature branch only; do not publish rules until Emulator and device integration gates pass.

## API
```js
import {openCloudSave} from './cloud-save-sdk.js';
const sync = await openCloudSave({game:'cross'}); // null for guest
if (sync) {
  let s = await sync.hydrate('normal');
  // Only apply validated data at a safe menu/resume boundary.
  // First migration requires explicit owner confirmation, original backup,
  // and no remote progress overwrite. Do not stage an empty initial state.
  // On an actual confirmed game save:
  s = await sync.stage('normal', {
    expectedToken: s.token, payload: JSON.stringify(validatedGameState),
    status: 'active'
  });
  s = await sync.flush('normal'); // normal attempts at least 30 sec apart per slot
  // On death/discard/reset persist a small tombstone, then flush({critical:true}).
  // On conflict preserve local record; explicit acceptRemote archives before replacement.
  sync.close();
}
```

Slots and UTF-8 byte limits are exported in cloud-save-core.mjs (29 total). Server validates string character counts; dungeon adventure has existing 3,500,000-character cap and client 4 MB cap. Limits are provisional pending real save measurements. Preserve native validators, Map/Set encoding, and game-specific semantics. Tombstone maximum 4096 bytes client-side. No raw localStorage scan, debug data, PIN, guest data, live room state, or observer state uploaded.

## Protocol
cloudSaves/v1/{uid}/{game}/{slot}/{meta,body}. Meta = revision, operationId, schemaVersion, status; body repeats all meta plus JSON payload. Atomic PUT slot, server rules require revision + 1, reject deletion/unknown slots/fields/other UID. No broad read permissions; meta/body reads separately. Timestamp omitted for this initial core; revision is authoritative, clocks are never used to select winning data. Existing rules preserved structurally. REST uses current Firebase ID token with HTTPS, no-store/no-referrer; never record request URLs or tokens. Token rechecked around async work; close aborts in-flight requests, but a previously sent request may already have committed for original UID. Rehydrate to reconcile.

IndexedDB journal per UID/game/slot; Web Locks serializes same-origin tabs. Browser unsupported, guest, or storage failure: keep original game save; do not claim cloud success. Keep local native save as primary, then stage to journal, then flush when safe. Return status and token are essential. Only confirmed REST success or matching operationId from server metadata acknowledges a write. 'offline', 'pending', 'deferred', 'conflict', 'changed_retry', 'unavailable' are not synced. Re-read on explicit conflict; never overwrite active game in memory. Journal archive on acceptRemote is local only; adapters must offer export/recovery and retention policy. Local journal and current session are not the migration itself.

## Traffic policy
No cloud-save realtime listener. Fetch metadata only; body only when revision changes (or explicit resolution). REST PUT uses print=silent (204) to avoid payload echo. No per-frame or per-move remote request; local autosave unchanged. Adapter must debounce stage/flush and choose critical events (clear, death, discard, explicit handoff) sparingly. No background polling by default. Retry only after connectivity recovery / next safe checkpoint; add backoff on repeated errors. Large payloads must be measured; if actual save approaches limit, evaluate compression or floor partition before release. Target incremental download <=1GB/month across all six, not a guaranteed hard quota. Spark 1 GB stored, 10 GB/month download, 100 concurrent connections; existing ranking and watching share portal allowance. Current console usage unverified. Do not upgrade to Blaze. https://firebase.google.com/docs/database/usage/billing

## Gates and next work
- Mock execution performed for core (12 assertions: journal, device handoff, conflicts, stale tombstone, idempotence, unchanged-body avoidance, offline and auth). Reproducible Node suite: node --test tests/cloud-save-core.test.mjs. Added suite not yet run on Node; Firebase rules and REST adapter have not been tested against emulator.
- Phase 2 gate: emulator tests authorized UID / another UID / guest / admin-only / slot validation / deletion / parent read / CAS / atomic pair / oversize. Rules must pass before main merge or deployment.
- Phase 3: adapters jara/pazu -> cross/hunt -> cube/dungeon. Per-game key whitelist, native validation, local scoped migration, auto scheduling, status UI, event accounting; add persistence for previously unsaved solo progress. No cross-device active online room migration. Conflict of same-run tombstone vs offline play must be resolved by game adapter, not by generic core. No forced local write over remote tombstone.
- Phase 4: legacy backup/UID confirmation, rollback, counts dedupe, export/recovery.
- Phase 5: actual iPhone Safari/PC, simultaneous and offline play, auth changes, ranking/spectate regression, actual quota dashboard and measured payload/traffic. Only then publish rules and enable games. Never erase production data.
