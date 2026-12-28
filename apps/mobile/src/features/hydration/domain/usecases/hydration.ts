import type { HydrationRepository } from '../repositories/HydrationRepository';

export const DRINK_LIMITS = { min: 10, max: 3000 };
export const GOAL_LIMITS = { min: 500, max: 6000 };

/** Whole millilitres within the limits, or null. */
export function parseMl(text: string, { min, max }: { min: number; max: number }): number | null {
  const ml = Number(text);
  return text.trim() !== '' && Number.isInteger(ml) && ml >= min && ml <= max ? ml : null;
}

/** How much of the day's goal is drunk, from 0 to 1. */
export const goalShare = (totalMl: number, targetMl: number): number => (targetMl > 0 ? Math.min(1, totalMl / targetMl) : 0);

export function createHydrationUseCases(repo: HydrationRepository) {
  return {
    day: (date: string, signal?: AbortSignal) => repo.day(date, signal),
    history: (from: string, to: string, signal?: AbortSignal) => repo.history(from, to, signal),
    recommendation: (signal?: AbortSignal) => repo.recommendation(signal),
    deleteEntry: (id: string) => repo.deleteEntry(id),
    setTarget: (ml: number) => repo.setTarget(ml),
  };
}
