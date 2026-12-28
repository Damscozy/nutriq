import { regionsApi } from '@/services/api/endpoints';

import type { RegionRepository } from '../../domain/repositories/RegionRepository';

export const regionRepository: RegionRepository = { catalogue: (signal) => regionsApi.list({ signal }) };
