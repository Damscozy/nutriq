import type { AuthConfig, AuthResponse, User } from '@/types/api';

import type { ChangePasswordValues, RegisterValues, SignInValues } from '../validators/schemas';

export interface AuthRepository {
  config(signal?: AbortSignal): Promise<AuthConfig>;
  login(values: SignInValues): Promise<AuthResponse>;
  register(values: RegisterValues): Promise<AuthResponse>;
  google(idToken: string, acceptTerms: boolean): Promise<AuthResponse>;
  verifyEmail(code: string): Promise<User>;
  resendVerification(): Promise<void>;
  forgotPassword(email: string): Promise<void>;
  resetPassword(values: { token: string; new_password: string; confirm_password: string }): Promise<void>;
  /** Also keeps the new session tokens. */
  changePassword(values: ChangePasswordValues): Promise<void>;
}

export type GoogleResult = { type: 'success'; idToken: string } | { type: 'cancelled' } | { type: 'unavailable'; reason: string };

/** Google's own sign-in on the phone. */
export interface GoogleSignIn {
  unavailableReason(): string | null;
  signIn(): Promise<GoogleResult>;
}

/** The phone's face, fingerprint or passcode check. */
export interface Biometrics {
  /** What this phone calls it, or null when none is set up. */
  label(): Promise<string | null>;
  confirm(reason: string): Promise<boolean>;
  isAsking(): boolean;
}

/** Hides the app's pages from the recent apps list. */
export interface ScreenPrivacy {
  hide(on: boolean): Promise<void>;
}
