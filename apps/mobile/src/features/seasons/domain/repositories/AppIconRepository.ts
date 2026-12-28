/** The icon on the phone's home screen. Null is the everyday one. */
export interface AppIconRepository {
  supported: boolean;
  current(): string | null;
  set(icon: string | null): Promise<void>;
}
