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
- **Onboarding (Phase 2):** answers are kept in a persisted Zustand store as the user types. Each step is saved with
  `PUT /onboarding/step/{n}`; when that fails for network reasons the step is marked unsynced, the user can carry on,
  and unsynced steps are replayed in order on reconnect (a 422 on replay marks the step "needs attention" on the review
  screen). "Complete My Profile" needs a connection and an empty unsynced list. The store is cleared on sign-out and on
  completion. It holds profile answers including allergies, so it is device storage, not secure storage: acceptable for
  a short-lived draft, and noted as a limitation.
- **Never offline:** AI chat, plan generation, meal replacement and substitution are disabled with an explanation.
