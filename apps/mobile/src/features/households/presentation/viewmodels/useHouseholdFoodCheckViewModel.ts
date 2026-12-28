import { useLocalSearchParams } from 'expo-router';

import { checkSummary } from '../../domain/usecases/households';
import { useHouseholdFoodCheck } from '../queries';

export function useHouseholdFoodCheckViewModel() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useHouseholdFoodCheck(id ?? '');
  return {
    state: { loading: q.isPending, error: q.isError ? q.error : null, check: q.data ? { ...q.data, ...checkSummary(q.data) } : undefined },
    actions: { retry: () => void q.refetch() },
  };
}
