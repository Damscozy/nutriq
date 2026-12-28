export interface AccountRepository {
  /** Hands the user a copy of their data. `unavailable`: this device cannot share files. */
  exportData(): Promise<'shared' | 'unavailable'>;
  pause(): Promise<void>;
  delete(proof: { password?: string; confirm?: string }): Promise<void>;
}
