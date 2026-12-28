import { regionRepository } from './data/repositories/RegionRepositoryImpl';
import { createRegionUseCases } from './domain/usecases/regional';

export const regionUseCases = createRegionUseCases(regionRepository);
