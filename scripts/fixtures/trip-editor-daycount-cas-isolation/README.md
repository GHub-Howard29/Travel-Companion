# updateTrip daysDataChanged Lease race — first-layer dynamic test

This harness targets the current investigation baseline only:

- Branch: `develop`
- Expected HEAD: `d1da2eb3ce407f5d9c77429c4c16e3b4fc6ce3ae`
- Hook under test: the real `useTripWorkspace()`
- Lease under test: the real `itineraryCardEditLeaseService`
- Other real modules: `tripRepository`, `tripReconciliation`, `itinerarySync`, `tripStorage`, and `itinerarySyncStorage`

## Run

From the repository root, using the project's pinned Node runtime:

```powershell
$env:PATH = "C:\nvm\v22.23.2;$env:PATH"
node scripts/test-updateTrip-daysDataChanged-race.mjs
```

Chrome must be installed at the default path. To use another Chrome executable:

```powershell
$env:TC_CHROME_EXE = "C:\path\to\chrome.exe"
node scripts/test-updateTrip-daysDataChanged-race.mjs
```

The script verifies Node version, branch and HEAD before running. It does not add an npm script or modify `package.json`.

## Isolation

- Starts a temporary Vite server rooted at this fixture directory.
- Starts two headless Chrome tabs using a newly-created temporary `--user-data-dir`; it never attaches to the user's normal browser profile.
- A and B have separate browser JavaScript realms, React roots, Hook instances and `sessionStorage`. Their actual Lease Client IDs are asserted to differ.
- Both tabs use the same origin, so they share the same browser `localStorage`, matching the multi-tab storage behavior being tested.
- Supabase is not configured. The test's in-memory Fake Cloud server is the only Cloud/RPC endpoint.
- Fake Cloud controls the authoritative record, per-request stale V1 Snapshot, version, Lease owner, RPC results and RPC payload log.
- The real Lease service makes the claim/release calls; only the external RPC responses are simulated.
- The test runs both scenarios independently, resetting the Fake Cloud and localStorage fixture between them.

## Scenarios

1. A adds new cards to D2 and D3; B receives the captured V1 Snapshot and shortens the trip to two days.
2. A edits an existing D3 card; B receives the captured V1 Snapshot and shortens the trip to two days.

The test observes the natural autosync effect after B's Hook state changes. It separately observes the interval after A releases the Lease; it does not manually trigger a retry and label it automatic.

## Output

Each run creates a new timestamped temporary output directory under the repository's ignored `tmp/` directory. This folder contains disposable run output and is not a source fixture; historical run output may be removed independently of this harness.

- `summary.md`: concise scenario results.
- `results.json`: full initial/updated/stale/reconciliation Cloud snapshots, local Trip and Pending states/revisions, Lease Client IDs and owner results, autosync Lease claims, Save RPC payloads, and timestamps.
- On failure, `failure.json` and `failure.txt` preserve the error and Fake Cloud/RPC evidence.

The temporary Chrome profile is removed after the run. The output directory is unique per run; the script does not overwrite existing evidence.

## Scope boundary

This is a first-layer Fake Cloud/Lease test. A Fake Cloud save/readback validates the real client-side service path against the fake endpoint; it is **not** evidence of a real Supabase database write. No production code, database, existing Local Supabase instance, deployment, or existing test suite is changed or invoked.
