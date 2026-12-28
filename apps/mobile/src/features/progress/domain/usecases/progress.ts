import type { WeightEntry, WeightUnit } from '@/types/api';
import { lbToKg, round1 } from '@/utils/units';

import type { Period } from '../models/period';
import type { ProgressRepository } from '../repositories/ProgressRepository';

const WEIGHT_KG = { min: 20, max: 400 };

/** Reads a typed weight in the person's unit. Null when it is not a plausible weight. */
export function parseWeightKg(text: string, unit: WeightUnit): number | null {
  const n = Number(text.replace(',', '.'));
  const kg = unit === 'lb' ? lbToKg(n) : n;
  return Number.isFinite(kg) && kg >= WEIGHT_KG.min && kg <= WEIGHT_KG.max ? round1(kg) : null;
}

export interface WeighIn {
  id: string;
  kg: number;
  at: string;
  note: string | null;
  /** Saved on this phone, not sent yet. */
  pending: boolean;
}

/** Saved weigh-ins together with those still waiting to be sent, oldest first. */
export function mergeWeighIns(saved: WeightEntry[], waiting: { client_id: string; weight_kg: number; recorded_at: string; note?: string }[]): WeighIn[] {
  return [
    ...saved.map((w) => ({ id: w.id, kg: w.weight_kg, at: w.recorded_at, note: w.note, pending: false })),
    ...waiting.map((p) => ({ id: p.client_id, kg: p.weight_kg, at: p.recorded_at, note: p.note ?? null, pending: true })),
  ].sort((a, b) => a.at.localeCompare(b.at));
}

export function createProgressUseCases(repo: ProgressRepository) {
  return {
    summary: (period: Period, end: string, signal?: AbortSignal) => repo.summary(period, end, signal),
    weights: (from: string, to: string, signal?: AbortSignal) => repo.weights(from, to, signal),
    deleteWeight: (id: string) => repo.deleteWeight(id),
    insights: (period: Period) => repo.insights(period),
  };
}
