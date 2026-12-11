# ADR-005: Offline support & synchronisation

**Status:** Accepted

## Decision
- **Read path:** TanStack Query cache is persisted to AsyncStorage (`@tanstack/query-async-storage-persister`) with a
  7-day `gcTime` for meal plans, meals (next 14 days are prefetched), meal details, favourites, settings and hydration.
  Offline users see cached data with an "Offline — showing saved data" banner.
- **Write path:** offline-capable mutations (meal complete/skip/reset, hydration add/delete, weight add) go through an
  **outbox** (Zustand store persisted to AsyncStorage). Each action has a `client_id` (UUID) and `occurred_at`.
  The UI updates optimistically and marks records "Not synced" until acknowledged.
- **Replay:** on reconnect (NetInfo) and app foreground, the outbox drains FIFO. The server is idempotent by `client_id`.
- **Conflicts:** server-side meal status uses last-writer-wins by `occurred_at` (an older action than the meal's current
  `status_changed_at` is ignored and the current server meal is returned). `404`/`409` (e.g. meal no longer in the active
  plan) drops the action and shows a non-blocking notice. 5xx/network errors keep the action with exponential backoff.
- **Never offline:** AI chat, plan generation, meal replacement and substitution are disabled with an explanation.
