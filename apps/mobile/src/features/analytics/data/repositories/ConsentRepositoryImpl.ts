import { track } from '@/services/analytics/analytics';
import { startBackendAnalytics, stopBackendAnalytics } from '@/services/analytics/backendSink';
import { screenStillOpen } from '@/services/analytics/screens';
import { analyticsApi } from '@/services/api/endpoints';

import type { ConsentRepository } from '../../domain/repositories/ConsentRepository';

export const consentRepository: ConsentRepository = {
  get: (signal) => analyticsApi.consent({ signal }),
  set: (enabled) => analyticsApi.setConsent(enabled),
  startCollecting: () => {
    startBackendAnalytics();
    track('app_opened');
    screenStillOpen();
  },
  stopCollecting: () => stopBackendAnalytics(),
};
