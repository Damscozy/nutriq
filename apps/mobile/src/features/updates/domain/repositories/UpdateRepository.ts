/** Over-the-air updates of the app's own code. */
export interface UpdateRepository {
  /** False in development and in builds that cannot update themselves. */
  supported(): boolean;
  /** Whether the server has something newer. */
  available(): Promise<boolean>;
  /** Fetches it for the next start. False when there was nothing new after all. */
  download(): Promise<boolean>;
  restart(): Promise<void>;
}
