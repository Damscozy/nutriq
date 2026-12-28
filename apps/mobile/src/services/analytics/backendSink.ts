/**
 * Sends product analytics to the NutriQ backend in small batches. Events stay in memory only (lost if the app is
 * killed before a flush); that is acceptable for usage analytics and keeps nothing on disk. Failed batches are
 * retried once on the next flush, then dropped. The server de-duplicates by event id.
 */
import * as Crypto from 'expo-crypto';
import { AppState, Platform } from 'react-native';

import { analyticsApi } from '@/services/api/endpoints';
import type { AnalyticsEventInput } from '@/types/api';

import { setAnalyticsSink, type AnalyticsEvent, type AnalyticsProps } from './analytics';
import { appLeft, screenStillOpen } from './screens';

const BATCH = 20;
const MAX_QUEUE = 200;
const FLUSH_MS = 30_000;

let queue: AnalyticsEventInput[] = [];
let retry: AnalyticsEventInput[] = [];
let timer: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;
let flushing = false;
let away = false;

function platform(): AnalyticsEventInput['platform'] {
  return Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
}

export async function flushAnalytics(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    const batch = [...retry, ...queue].slice(0, 50);
    const sent = new Set(batch.map((e) => e.id));
    queue = queue.filter((e) => !sent.has(e.id));
    retry = retry.filter((e) => !sent.has(e.id));
    if (batch.length === 0) return;
    try {
      await analyticsApi.send(batch);
    } catch {
      // One retry on the next flush; events already retried once are dropped.
      const firstTry = batch.filter((e) => !(e as AnalyticsEventInput & { retried?: boolean }).retried);
      retry = firstTry.map((e) => ({ ...e, retried: true }) as AnalyticsEventInput);
    }
  } finally {
    flushing = false;
  }
}

function enqueue(event: AnalyticsEvent, props: AnalyticsProps) {
  queue.push({ id: Crypto.randomUUID(), name: event, occurred_at: new Date().toISOString(), properties: props as Record<string, string | number | boolean>, platform: platform() });
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  if (queue.length >= BATCH) void flushAnalytics();
}

/** Starts sending (signed in and not opted out). */
export function startBackendAnalytics(): void {
  setAnalyticsSink(enqueue);
  if (!timer) timer = setInterval(() => void flushAnalytics(), FLUSH_MS);
  appStateSub ??= AppState.addEventListener('change', (s) => {
    if (s === 'background') {
      away = true;
      appLeft();
      void flushAnalytics();
    } else if (s === 'active' && away) {
      away = false;
      screenStillOpen();
    }
  });
}

/** Stops sending and discards anything not yet sent (sign-out or opt-out). */
export function stopBackendAnalytics(): void {
  setAnalyticsSink(null);
  queue = [];
  retry = [];
  if (timer) clearInterval(timer);
  timer = null;
  appStateSub?.remove();
  appStateSub = null;
  away = false;
}

/** Test helper. */
export function pendingAnalytics(): number {
  return queue.length + retry.length;
}
