/**
 * Offline outbox (ADR-005). Meal completions/skips/resets, water logs and weight logs are queued locally with a
 * client_id and the time the user acted, shown optimistically, and sent in order when the device is online. The
 * server is idempotent by client_id (and last-writer-wins by occurred_at for meals), so replays are safe.
 */
import { onlineManager, type QueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { ApiError } from '@/services/api/errors';
import { hydrationApi, mealsApi, progressApi } from '@/services/api/endpoints';
import { StorageKeys, zustandStorage } from '@/services/storage/async';
import { onSignOut } from '@/stores/session-store';
import type { Meal, MealStatus } from '@/types/api';

export type MealAction = 'complete' | 'skip' | 'reset';

export interface MealActionItem {
  client_id: string;
  kind: 'meal_action';
  meal_id: string;
  action: MealAction;
  occurred_at: string;
  attempts: number;
}

export interface WaterItem {
  client_id: string;
  kind: 'water';
  amount_ml: number;
  logged_at: string;
  attempts: number;
}

export interface WeightItem {
  client_id: string;
  kind: 'weight';
  weight_kg: number;
  recorded_at: string;
  note?: string;
  attempts: number;
}

export type OutboxItem = MealActionItem | WaterItem | WeightItem;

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

/**
 * The meal as it looks once a queued action is applied. Returns the same object when nothing changes: startOutbox
 * writes to the cache from a cache listener, so a fresh copy every time would make it call itself without end.
 */
function withAction(m: Meal, item: MealActionItem): Meal {
  const status = STATUS_FOR[item.action];
  const completed_at = status === 'completed' ? item.occurred_at : null;
  return m.status === status && m.completed_at === completed_at ? m : { ...m, status, completed_at };
}

export function applyLocalAction(qc: QueryClient, item: OutboxItem): void {
  if (item.kind !== 'meal_action') return;
  patchMealEverywhere(qc, item.meal_id, (m) => withAction(m, item));
}

/** Queue a meal action, apply it to the cache immediately and try to send it. */
export function queueMealAction(qc: QueryClient, mealId: string, action: MealAction, now = new Date()): MealActionItem {
  const item: MealActionItem = {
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

/** Queue a water log. Screens add pending water to server totals via `pendingWaterMl`. */
export function queueWater(qc: QueryClient, amountMl: number, now = new Date()): WaterItem {
  const item: WaterItem = { client_id: Crypto.randomUUID(), kind: 'water', amount_ml: amountMl, logged_at: now.toISOString(), attempts: 0 };
  useOutboxStore.getState().enqueue(item);
  void flushOutbox(qc);
  return item;
}

/** Queue a weight log. Screens show pending weights via `pendingWeights`. */
export function queueWeight(qc: QueryClient, weightKg: number, recordedAt = new Date(), note?: string): WeightItem {
  const item: WeightItem = {
    client_id: Crypto.randomUUID(),
    kind: 'weight',
    weight_kg: weightKg,
    recorded_at: recordedAt.toISOString(),
    note: note?.trim() || undefined,
    attempts: 0,
  };
  useOutboxStore.getState().enqueue(item);
  void flushOutbox(qc);
  return item;
}

/** Local calendar date (YYYY-MM-DD) of an ISO timestamp. */
function localDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Water queued but not yet sent, for a local calendar date. */
export function pendingWaterMl(items: OutboxItem[], date: string): number {
  return items.reduce((sum, i) => (i.kind === 'water' && localDate(i.logged_at) === date ? sum + i.amount_ml : sum), 0);
}

export function pendingWeights(items: OutboxItem[]): WeightItem[] {
  return items.filter((i): i is WeightItem => i.kind === 'weight');
}

/** Sends one item; meal actions also write the server's version of the meal back into the cache. */
async function send(qc: QueryClient, item: OutboxItem): Promise<void> {
  switch (item.kind) {
    case 'meal_action': {
      const meal = await mealsApi[item.action](item.meal_id, { client_id: item.client_id, occurred_at: item.occurred_at });
      // The server's view wins (it may have kept a newer change from another device).
      patchMealEverywhere(qc, meal.id, () => meal);
      return;
    }
    case 'water':
      await hydrationApi.addEntry({ client_id: item.client_id, amount_ml: item.amount_ml, logged_at: item.logged_at });
      return;
    case 'weight':
      await progressApi.addWeight({ client_id: item.client_id, weight_kg: item.weight_kg, recorded_at: item.recorded_at, note: item.note });
      return;
  }
}

function isPermanent(e: unknown): boolean {
  return e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;
}

/** Sends queued items in order. Stops at the first transient failure and retries on the next flush. */
export async function flushOutbox(qc: QueryClient): Promise<void> {
  const store = useOutboxStore;
  if (store.getState().flushing || !onlineManager.isOnline()) return;
  store.setState({ flushing: true });
  const sentKinds = new Set<OutboxItem['kind']>();
  try {
    for (let item = store.getState().items[0]; item; item = store.getState().items[0]) {
      try {
        await send(qc, item);
        store.setState((s) => ({ items: s.items.filter((i) => i.client_id !== item.client_id) }));
        sentKinds.add(item.kind);
      } catch (e) {
        if (isPermanent(e)) {
          const message = e instanceof ApiError ? e.message : 'This change could not be saved.';
          store.setState((s) => ({
            items: s.items.filter((i) => i.client_id !== item.client_id),
            rejected: [...s.rejected, { item, message }],
          }));
          sentKinds.add(item.kind); // refetch so the optimistic change is rolled back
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
  if (sentKinds.size > 0) void qc.invalidateQueries({ queryKey: ['dashboard'] });
  if (sentKinds.has('meal_action')) void qc.invalidateQueries({ queryKey: ['meals'] });
  if (sentKinds.has('water')) void qc.invalidateQueries({ queryKey: ['hydration'] });
  if (sentKinds.has('weight')) {
    void qc.invalidateQueries({ queryKey: ['progress'] });
    void qc.invalidateQueries({ queryKey: ['profile'] });
    void qc.invalidateQueries({ queryKey: ['nutrition', 'targets'] });
  }
  if (sentKinds.has('meal_action') || sentKinds.has('water')) void qc.invalidateQueries({ queryKey: ['progress', 'summary'] });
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
      // Only the last action per meal counts. Replaying an older one first (eaten, then undone) would change the meal
      // back and forth and always produce a new object.
      const latest = new Map<string, MealActionItem>();
      for (const item of pending) if (item.kind === 'meal_action') latest.set(item.meal_id, item);
      for (const item of latest.values()) next = mapMeals(next, item.meal_id, (m) => withAction(m, item));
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
