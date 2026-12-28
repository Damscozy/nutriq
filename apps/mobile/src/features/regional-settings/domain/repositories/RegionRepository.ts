import type { RegionCatalogue } from '@/types/api';

export interface RegionRepository {
  catalogue(signal?: AbortSignal): Promise<RegionCatalogue>;
}
