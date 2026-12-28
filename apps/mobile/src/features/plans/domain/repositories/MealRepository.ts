import type { Dashboard, Meal, MealSlotConfig, ScheduleResponse, ScheduleUpdateResponse, Substitute } from '@/types/api';

export interface MealPatch {
  scheduled_time?: string;
  is_favourite?: boolean;
}

export interface MealRepository {
  dashboard(date: string, signal?: AbortSignal): Promise<Dashboard>;
  range(from: string, to: string, signal?: AbortSignal): Promise<Meal[]>;
  get(id: string, signal?: AbortSignal): Promise<Meal>;
  patch(id: string, patch: MealPatch): Promise<Meal>;
  substitutes(id: string, itemId: string, limit: number, signal?: AbortSignal): Promise<Substitute[]>;
  substitute(id: string, itemId: string, foodId: string): Promise<Meal>;
  schedule(signal?: AbortSignal): Promise<ScheduleResponse>;
  saveSchedule(slots: MealSlotConfig[]): Promise<ScheduleUpdateResponse>;
}
