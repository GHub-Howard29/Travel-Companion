# updateTrip daysDataChanged Lease race — first-layer Fake Cloud

Generated: 2026-11-29T16:47:12.139Z
HEAD: d1da2eb3ce407f5d9c77429c4c16e3b4fc6ce3ae (develop)

## A 新增 D2／D3 卡片，B 舊快照縮短天數
- A Client ID: cfc0f796-6be9-4348-b5e4-102f7d069113
- B Client ID: 7b658412-01c4-4aff-aa25-d27679bfad20
- A Cloud version: 1 → 2
- A Cloud Save RPC time: 2026-11-29T16:47:09.309Z
- B local Trip written after Lease denial: true
- B Pending written/changed: true
- Reconciliation read authoritative V2: true
- Pending base version mismatches stale V1: true (Pending=2, Snapshot=1)
- Conflict produced: false
- B autosync naturally attempted: true
- B autosync Save RPC count: 0
- B autosync sent old data: false
- Pending status after reconciliation: synced

## A 修改 D3 既有卡片，B 舊快照縮短天數
- A Client ID: cfc0f796-6be9-4348-b5e4-102f7d069113
- B Client ID: 7b658412-01c4-4aff-aa25-d27679bfad20
- A Cloud version: 1 → 2
- A Cloud Save RPC time: 2026-11-29T16:47:11.304Z
- B local Trip written after Lease denial: true
- B Pending written/changed: true
- Reconciliation read authoritative V2: true
- Pending base version mismatches stale V1: true (Pending=2, Snapshot=1)
- Conflict produced: true
- B autosync naturally attempted: true
- B autosync Save RPC count: 0
- B autosync sent old data: false
- Pending status after reconciliation: conflict

Full snapshots, Pending revisions, RPC logs and payloads are in results.json.