# NYAN CLOUD SYNC Phase 4b — DATA INTEGRITY / Release candidate checklist
2026-12-04 JST | implementation preview, NOT production-ready

## Scope and implementation
All six approved games have preview adapters on their existing feature branches. Rhythm and Neko Punch excluded.
- Hunt: unique run event ledger with immutable imported baseline; replay derives capture/failure counters, fastest/best and medals; same result ID with differing outcome or different legacy base produces conflict. Resume refuses IDs already present in local/received result history. Terminal upload waits for confirmed records; no automatic sum of legacy totals.
- Dungeon: native progress normalization and completed-run IDs extended with baseline + event ledger. Merge verified events on equal baseline; preserve medals and difficulty unlocks; conflict on differing result or baseline. Confirm both finished adventure and record slots before discarding victory save. These are ordered client-side gates, not atomic multi-slot server transactions.
- All six: raw migration backup and owner-verified local restore to empty or byte-identical keys only. Reject foreign IDs, unknown keys, occupied destinations. Roll back newly restored keys on write failure. No deletion of original legacy storage. Occupied-slot recovery still requires explicit decision and a validated recovery workflow; conflict archives are not yet fully surfaced.
- Cube/dungeon: lossless local envelope compression with bounded decoder/checksum, backwards-compatible plain JSON, original native wire payload unchanged. Synthetic 762,692 chars to 18,974 chars; not a real-game benchmark, network reduction, or latency guarantee. Quota failure remains fail-closed. Large real device saves must be measured.
- Shared SDK: local UTC-month request/response JSON bytes and request count diagnostic. No extra cloud-save reads/writes for telemetry. Diagnostic page cloud-sync-usage.html; per-browser estimates only, excludes TLS/headers/other features and devices. Firebase dashboard is authoritative.

## Executed checks
- 13 actual-source event-ledger/terminal-order assertions, with mock network/storage and stubbed Hunt medal definitions.
- 5 compression roundtrip/corruption checks, including Unicode and synthetic repeated JSON.
- 5 initial same-owner backup restore checks.
- Final replay of 8 repository test cases (core 4, Phase 4b 4) passed in JS assertion shim; not native Node, Firebase Emulator, or browser. Includes quota rollback and terminal dependency.
- Existing repository test scripts registered: tests/cloud-save-core.test.mjs, tests/cloud-save-phase4b.test.mjs.
- Local emulator test script with 21 intended checks registered; NOT executed here. Node and Java available locally, Firebase CLI/test packages/emulator binary absent. No production credentials needed.

## Reproduce on a local checkout
1. Check out feature/cloud-sync-phase2 of anmilited/nyan-portal.
2. Run: node --test tests/cloud-save-core.test.mjs tests/cloud-save-phase4b.test.mjs
3. Install dev-only tools locally: npm install --no-save firebase@11 @firebase/rules-unit-testing@4 firebase-tools@14
4. Run ONLY demo project: npx firebase emulators:exec --config firebase.cloud-sync-test.json --only database --project demo-nyan-cloud-sync "node tests/cloud-save-rules.emulator.mjs"
5. Do not run firebase deploy from this test config. No billing upgrade or production DB write.

## Phase 5 release gates (all must be verified)
- Emulator rule compilation + 21 authorization/CAS tests; existing ranking/observation rules unchanged structurally compared with pre-change source. Test actual browser SDK REST/auth with emulator or isolated approved staging.
- Confirm real device startup and scoped hydration, UID changes, same-origin multiple tabs, offline retry, lost ACK, bfcache and session handoff. Test all six games; no actual devices verified yet.
- Verify old-save import, occupied destination recovery, large 30-floor dungeon and all 14 cube slots on iPhone Safari/PC. Measure sync CPU cost of compression and local quota; validate max UTF-8 payload and retention. Event ledger growth (Hunt 256 KiB, Dungeon records 512 KiB limits) requires size monitoring and safe compaction design before exceeding limit.
- Verify replay/terminal order under concurrent devices and crashes. Hunt and Dungeon result/terminal remain separate slots; ordered confirmation and ID dedupe are not atomic cross-slot transactions. Same-run divergent outcomes need user decision. Legacy counts without IDs cannot be automatically deduplicated.
- Verify Pazu solo resume expiry, menu/restart, online and CPU regressions. Active online matches remain existing online system; CPU match resume not included. Confirm all legacy storage keys and native game state.
- Inspect Spark console actual stored bytes/download/connections; 1 GB monthly extra-download target, not guarantee or quota cap. Use local usage diagnostic as supplemental. Measure normal play with 3–4 users; reserve budget for existing ranking/observation/online traffic. No Blaze, paid service, Cloud Functions or new Firebase project.
- Release order after gates: review actual live rules and backup, deploy additive rules with owner approval, publish portal SDK, enable previews for one user, verify real device handoff, then enable all six. Keep rollback switch and legacy backups. Never delete production saves automatically.

All seven repositories remain on feature branches. No main merge, Firebase deployment, actual billing observation, or public release in Phase 4b.
