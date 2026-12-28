import type { ExperimentConversionInput, FlagEvaluation, RecordedResult } from '@/types/api';

/** Flags and variants are decided on the server; the app never picks its own. */
export interface ExperimentRepository {
  evaluate(signal?: AbortSignal): Promise<FlagEvaluation>;
  recordExposure(key: string): Promise<RecordedResult>;
  recordConversion(key: string, input: ExperimentConversionInput): Promise<RecordedResult>;
}
