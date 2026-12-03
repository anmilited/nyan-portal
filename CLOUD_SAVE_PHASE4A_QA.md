# NYAN CLOUD SYNC Phase 4a — SAFE MIGRATION & SOLO RESUME
2026-12-03 JST | development branches only

## Changes
- Core: track attempted operation IDs; reconcile lost acknowledgement before replacing pending payload; unconfirmed tombstone cannot be coalesced into new active save.
- All six game preview branches: UID-scoped ordered terminal queues (where relevant), explicit local-only raw migration backup of allowlisted legacy and scoped keys. No deletion of original localStorage, no upload of backups/credentials/queue data.
- Lightweight bridge: corrupted scoped JSON is retained and produces local_error instead of silently defaulting during sync; UI read fallback does not authorize overwriting.
- Cube/dungeon: failed/dead/discard terminal records queued before subsequent run, pending local payload preserved. Legacy import cannot replace populated remote slot. Dungeon legacy write-fault marker blocks import. Quota failure blocks preview rather than deleting original. Advanced preview retains manual migration decision after preparation; a skipped import needs a separately designed retry path.
- Pazu: solo run slot for endless and timed, saved at settled turn boundaries. Resume retains result ID, board, score, turn, specials/shakes, absolute timed deadline, starting best. Expired timed run follows existing time-out logic. No CPU or live match migration in this phase. Intermediate animation states excluded. New run replacement requires confirmation when saved run exists. Identity checked after hydration.
- Preview flag only, no merge or Firebase console changes.

## Tests performed
12 mock assertions from actual repo core/profile/advanced adapters and Pazu engine: lost ACK; offline uncertain operation; recover revision; terminal barrier; real engine checkpoint; deadline; transient tile rejection; ordered terminal/active saves for lightweight and advanced; malformed scoped data retained.
5 additional mock assertions: raw backup exact content, unrelated key exclusion; legacy fault; simulated quota failure; original preservation; existing cloud wins. Total 17 assertions (not browser or emulator). Syntax checked modified adapter code and Pazu app via JS compile.
 
## Release gates / unfinished work
- Phase 4 is not signed off. Need real browser large legacy snapshot migration (localStorage duplication can exceed quota; currently fail closed), durable IndexedDB migration strategy if measured large saves require it, backup import/recovery UI including archived conflicts, retry skipped legacy migration, concurrent device and same-tab races.
- Hunt divergent cumulative counters, Dungeon medal/clear accounting, result/terminal atomicity across separate slots remain open; do not auto sum or overwrite records. Existing ranking resultId deduplication alone is not atomic multi-slot commit. Need explicit event reconciliation and tests before release.
- Pazu CPU matches are not resumable; live online matches use existing online room system. Pazu solo preview needs browser tests including expiry, identity switch, menu, finish and simultaneous devices.
- Emulator security rules + live REST, Safari/PC, actual data sizes and Spark quota dashboard not verified. Keep production main, ranking, watching and Firebase unchanged; no paid services.
