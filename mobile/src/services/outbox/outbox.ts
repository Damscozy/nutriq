/**
 * Offline outbox (ADR-005). Meal completions/skips/resets are queued locally with a client_id and the time the
 * user acted, applied optimistically to cached data, and sent in order when the device is online. The server is
 * idempotent by client_id and resolves conflicts last-writer-wins by occurred_at, so replays are safe.
 */
import { onlineManager, type QueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { ApiError } from '@/services/api/errors';
import { mealsApi } from '@/services/api/endpoints';
import { StorageKeys, zustandStorage } from '@/services/storage/async';
import { onSignOut } from '@/stores/session-store';
import type { Meal, MealStatus } from '@/types/api';

export type MealAction = 'complete' | 'skip' | 'reset';

export interface OutboxItem {
  client_id: string;
  kind: 'meal_action';
  meal_id: string;
  action: MealAction;
  occurred_at: string;
  attempts: number;
}

export interface RejectedItem {
  item: OutboxItem;
  message: string;
}

interface OutboxState {
  items: OutboxItem[];
  rejected: RejectedItem[];
  flushing: boolean;
  enqueue: (item: OutboxItem) => void;
  dismissRejected: () => void;
  reset: () => void;
}

export const useOutboxStore = create<OutboxState>()(
  persist(
    (set) => ({
      items: [],
      rejected: [],
      flushing: false,
      enqueue: (item) => set((s) => ({ items: [...s.items, item] })),
      dismissRejected: () => set({ rejected: [] }),
      reset: () => set({ items: [], rejected: [], flushing: false }),
    }),
    { name: StorageKeys.outbox, storage: zustandStorage, partialize: (s) => ({ items: s.items, rejected: s.rejected }) },
  ),
);

export const STATUS_FOR: Record<MealAction, MealStatus> = { complete: 'completed', skip: 'skipped', reset: 'planned' };

function isMeal(v: unknown): v is Meal {
  return typeof v === 'object' && v !== null && 'slot' in v && 'items' in v && 'review_status' in v;
}

/** Returns a copy of `data` with every meal matching `mealId` transformed by `fn` (cache-shape agnostic). */
export function mapMeals<T>(data: T, mealId: string, fn: (m: Meal) => Meal): T {
  if (Array.isArray(data)) {
    const next = data.map((d) => mapMeals(d, mealId, fn));
    return (next.some((v, i) => v !== data[i]) ? next : data) as T;
  }
  if (isMeal(data)) return (data.id === mealId ? fn(data) : data) as T;
  if (typeof data === 'object' && data !== null) {
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      const nv = mapMeals(v, mealId, fn);
      if (nv !== v) changed = true;
      out[k] = nv;
    }
    return (changed ? out : data) as T;
  }
  return data;
}

const MEAL_CACHE_ROOTS = new Set(['dashboard', 'meals', 'mealPlans']);

/** Applies a meal change to every cached query that may contain the meal. */
export function patchMealEverywhere(qc: QueryClient, mealId: string, fn: (m: Meal) => Meal): void {
  for (const q of qc.getQueryCache().findAll()) {
    if (!MEAL_CACHE_ROOTS.has(String(q.queryKey[0]))) continue;
    const before = q.state.data;
    if (before === undefined) continue;
    const after = mapMeals(before, mealId, fn);
    if (after !== before) qc.setQueryData(q.queryKey, after);
  }
}

export function applyLocalAction(qc: QueryClient, item: OutboxItem): void {
  const status = STATUS_FOR[item.action];
  patchMealEverywhere(qc, item.meal_id, (m) => ({
    ...m,
    status,
    completed_at: status === 'completed' ? item.occurred_at : null,
  }));
}

/** Queue a meal action, apply it to the cache immediately and try to send it. */
export function queueMealAction(qc: QueryClient, mealId: string, action: MealAction, now = new Date()): OutboxItem {
  const item: OutboxItem = {
    client_id: Crypto.randomUUID(),
    kind: 'meal_action',
    meal_id: mealId,
    action,
    occurred_at: now.toISOString(),
    attempts: 0,
  };
  useOutboxStore.getState().enqueue(item);
  applyLocalAction(qc, item);
  void flushOutbox(qc);
  return item;
}

function isPermanent(e: unknown): boolean {
  return e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;
}

/** Sends queued items in order. Stops at the first transient failure and retries on the next flush. */
export async function flushOutbox(qc: QueryClient): Promise<void> {
  const store = useOutboxStore;
  if (store.getState().flushing || !onlineManager.isOnline()) return;
  store.setState({ flushing: true });
  let sentAny = false;
  try {
    for (let item = store.getState().items[0]; item; item = store.getState().items[0]) {
      try {
        const meal = await mealsApi[item.action](item.meal_id, { client_id: item.client_id, occurred_at: item.occurred_at });
        store.setState((s) => ({ items: s.items.filter((i) => i.client_id !== item.client_id) }));
        // The server's view wins (it may have kept a newer change from another device).
        patchMealEverywhere(qc, meal.id, () => meal);
        sentAny = true;
      } catch (e) {
        if (isPermanent(e)) {
          const message = e instanceof ApiError ? e.message : 'This change could not be saved.';
          store.setState((s) => ({
            items: s.items.filter((i) => i.client_id !== item.client_id),
            rejected: [...s.rejected, { item, message }],
          }));
          sentAny = true; // refetch so the optimistic change is rolled back
          continue;
        }
        const failed = item;
        store.setState((s) => ({ items: s.items.map((i) => (i.client_id === failed.client_id ? { ...i, attempts: i.attempts + 1 } : i)) }));
        break;
      }
    }
  } finally {
    store.setState({ flushing: false });
  }
  if (sentAny) {
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    void qc.invalidateQueries({ queryKey: ['meals'] });
  }
}

/** Re-applies queued actions on top of freshly fetched data so pending offline changes stay visible. */
export function reapplyPending(qc: QueryClient): void {
  for (const item of useOutboxStore.getState().items) applyLocalAction(qc, item);
}

/** Flush when connectivity returns; clear on sign-out. Returns an unsubscribe function. */
export function startOutbox(qc: QueryClient): () => void {
  const unsubOnline = onlineManager.subscribe((online) => {
    if (online) void flushOutbox(qc);
  });
  const unsubCache = qc.getQueryCache().subscribe((event) => {
    if (event.type === 'updated' && event.action.type === 'success' && MEAL_CACHE_ROOTS.has(String(event.query.queryKey[0]))) {
      const pending = useOutboxStore.getState().items;
      if (pending.length === 0) return;
      const data = event.query.state.data;
      let next = data;
      for (const item of pending) {
        const status = STATUS_FOR[item.action];
        next = mapMeals(next, item.meal_id, (m) => ({ ...m, status, completed_at: status === 'completed' ? item.occurred_at : null }));
      }
      if (next !== data) qc.setQueryData(event.query.queryKey, next);
    }
  });
  const unsubSignOut = onSignOut(() => useOutboxStore.getState().reset());
  void flushOutbox(qc);
  return () => {
    unsubOnline();
    unsubCache();
    unsubSignOut();
  };
}
