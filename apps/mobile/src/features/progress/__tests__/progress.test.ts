import type { WeightEntry } from '@/types/api';

import { mergeWeighIns, parseWeightKg } from '../domain/usecases/progress';

it('reads a weight in either unit and refuses implausible ones', () => {
  expect(parseWeightKg('72,46', 'kg')).toBe(72.5);
  expect(parseWeightKg('160', 'lb')).toBeCloseTo(72.6, 1);
  for (const bad of ['', '12', '500', 'abc']) expect(parseWeightKg(bad, 'kg')).toBeNull();
});

it('puts weigh-ins that are not sent yet among the saved ones, by date', () => {
  const saved = [{ id: 'a', weight_kg: 70, recorded_at: '2026-12-01T08:00:00Z', note: null }, { id: 'c', weight_kg: 71, recorded_at: '2026-12-20T08:00:00Z', note: null }] as WeightEntry[];
  const merged = mergeWeighIns(saved, [{ client_id: 'b', weight_kg: 70.5, recorded_at: '2026-12-10T08:00:00Z' }]);
  expect(merged.map((w) => [w.id, w.pending])).toEqual([['a', false], ['b', true], ['c', false]]);
});
