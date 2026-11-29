# Connection Storm Observation — 2026-11-29

## Scope and environment

- The two test cards Save Storm Card A T5 (Weather=true) and Save Storm Card B T7 (Weather=false) remain in the existing synthetic Trip; no cleanup or deletion was performed.

- Isolated Supabase stack only: API `http://127.0.0.1:28626`, PostgreSQL `127.0.0.1:27871`.
- App: `http://127.0.0.1:4176/Travel-Companion/`.
- Synthetic Trip: `trip-b1d06019-6682-4691-9aae-8ffc65150252`, departure date `2026-12-10`, D1.
- No production access, product code changes, migrations, or deployment.

## Files

- `browser-network.ndjson`: 572 sanitized browser/Realtime events. Only API paths and the manifest readiness probe are retained. No URL query strings, request/response headers, request/response bodies, or WebSocket payloads are stored. WebSocket frames retain only opcode and payload length.
- `db-activity.ndjson`: 707 read-only `pg_stat_activity` snapshots, including host/DB UTC timestamps, total/active/idle/idle-in-transaction/waiting counts, and grouped role/application/client/state/backend type.
- `cdp-network-collector.ps1`: CDP Network + WebSocket event collector; Content-Length is whitelisted when exposed.
- `db-activity-sampler.ps1`: one-second read-only PostgreSQL sampler; its own session (`PGAPPNAME=storm-observer`) is excluded.

## T0–T8 observations (UTC)

| Segment | Operation | Browser result | DB result |
|---|---|---|---|
| T0 | No-op baseline; verify synthetic Trip/D1 and endpoints | No Save/Weather | total 20–21; active 1; idle 11–13; idle-in-transaction=1 in 4 samples |
| T1 | Re-open same synthetic Trip by page reload | Trips GET 3, participant-map POST 3, Other Info GET 5 in the main reload window; app-data revision and checklist reads also observed | total 23–24; active max 1; two isolated idle-in-transaction samples |
| T2 | Management mode and blank draft | Lease claim 1 POST 200; renewals observed; no Save/Weather | total 23–24; active max 2; idle-in-transaction=1 in 4 samples |
| T3 | Search/select Shinjuku Station | Initial search returned candidates but UI later exited before selection; re-entered and selected Shinjuku. Selected run: travel-route POST 2, HTTP 200 | total 23; active 1 |
| T4 | Toggle Weather on in draft; do not save | No Save/Weather POST from checkbox toggle; route-estimate 502 is excluded side branch | total 23–24; active max 2; idle-in-transaction=1 in 1 sample |
| T5 | Save `Save Storm Card A T5` with Weather=true | Save RPC 1×200; version read 1×200; Weather POST 1×200. Weather began at 11:03:42.818, Save RPC at 11:03:44.168 (Weather preceded Save by ~1.35s). Hydration: Trips GET 4, participant-map POST 4, Other Info GET 6 | total 23–24; active max 1; idle-in-transaction 0 |
| T6 | Draft/search/select Shibuya Station; Weather remains false | travel-route POST 2×200; no Save/Weather. Realtime WebSocket retries begin | total 23–24; active max 2; idle-in-transaction 0 |
| T7 | Save `Save Storm Card B T7` with Weather=false | Save RPC 1×200; version read 1×200; Weather POST 0. Hydration again: Trips GET 4, participant-map POST 4, Other Info GET 6 | total 24; active max 1; idle-in-transaction 0 |
| T8 | No UI operation; idle observation | No additional Save/Weather; two lease-renew POSTs; 18 WebSocket create/handshake attempts, 18 frame errors and closes, no handshake response; no Realtime rate-limit log | total 23–24; active max 2; idle-in-transaction=1 in 4 samples; final snapshot returned to 0 |

## Findings

1. The controlled run did **not** reproduce the formal 43-Save / 35-Weather event or a PostgreSQL connection storm. Across 707 DB samples, total connections remained 20–25 and active 1–2. `idle-in-transaction=1` appeared in 17 samples only: 4 in T0, 2 in T1, 4 in T2, 1 in T4, 2 between T5/T6, and 4 in T8. Sixteen samples were one `supabase_admin` client backend; one was `supabase_auth_admin`. None occurred during T5/T7 Save windows; the final snapshot was 0.
2. T4 proves that toggling Weather in an unsaved draft does not itself send Weather. T5 shows Weather POST begins before the cloud Save RPC after the local card state changes. T7 shows saving a second non-Weather card does not resend the existing Weather target.
3. T1, T5 and T7 show a repeatable workspace read pattern. Each Save window had Trips GET 4, participant-map RPC POST 4, and Other Info GET 6. Source inspection found a plausible path: `saveItineraryTripDetail` sets `currentTrip` to the local record before cloud save and sets it again after success; App's `loadChecklistCopySources` effect depends on `currentTrip` and reloads cloud Trip records and Other Info. `getCloudTripRecords` hydrates participant maps per Trip. Exact per-request caller attribution remains unproven because CDP initiator stacks were not retained.
4. The `ItineraryPage` Weather effect is keyed by `weatherTargetSignature`; the local Weather-enabled card changes that signature and starts `requestTripWeather`, explaining the observed Weather-before-Save ordering. The current in-flight dedup keys include trip ID, departure date, and target fingerprint. Formal 43-Save causality remains open; the ineligible-weather writeback branch can call the Save callback, but this run did not capture response eligibility body and did not observe a secondary Save.
5. The Weather response was HTTP 200; Edge log showed coordinate lookup success. No `weather_daily_forecasts` row was created for `2026-12-10`; exact response eligibility remains unknown. Route-estimate 502 and Realtime reconnect behavior are recorded as separate side branches, not treated as Save root causes.
6. Realtime had 18 WebSocket create/handshake attempts over ~3m43s, each followed by frame error/close and no handshake response. Isolated Realtime logs showed no `SocketJoinRateLimitReached`/`RateLimit` event. This branch remains outside the approved root-cause scope.

## Next bounded step

Do not rerun T0–T8. The next evidence gap is caller attribution for the repeated hydration requests and the Weather response eligibility status. A targeted isolated Save reproduction would need CDP `initiator` / `requestWillBeSentExtraInfo` capture (whitelisting Content-Length only) and a non-body eligibility signal from the Weather response. No product changes, production queries, or commit/push are authorized by this record.
