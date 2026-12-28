import { billingProvider } from './data/datasources/revenueCatService';
import { subscriptionRepository } from './data/repositories/SubscriptionRepositoryImpl';
import { createSubscriptionUseCases } from './domain/usecases/purchases';

export const subscriptionUseCases = createSubscriptionUseCases(subscriptionRepository, billingProvider);
