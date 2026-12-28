import { authApi } from '@/services/api/endpoints';
import { tokenManager } from '@/services/api/token-manager';

import type { AuthRepository, Biometrics, GoogleSignIn, ScreenPrivacy } from '../../domain/repositories/AuthRepository';
import { biometricLabel, confirmBiometrics, isAskingForBiometrics } from '../datasources/biometrics';
import { deviceName } from '../datasources/device';
import { googleUnavailableReason, signInWithGoogle } from '../datasources/google';
import { hideFromAppSwitcher } from '../datasources/screenPrivacy';

export const authRepository: AuthRepository = {
  config: (signal) => authApi.config({ signal }),
  login: (v) => authApi.login({ email: v.email, password: v.password, device: deviceName() }),
  register: (v) => authApi.register(v),
  google: (idToken, acceptTerms) => authApi.google({ id_token: idToken, accept_terms: acceptTerms, device: deviceName() }),
  verifyEmail: (code) => authApi.verifyEmail(code),
  resendVerification: async () => {
    await authApi.resendVerification();
  },
  forgotPassword: async (email) => {
    await authApi.forgotPassword(email);
  },
  resetPassword: async (v) => {
    await authApi.resetPassword(v);
  },
  changePassword: async (v) => {
    await tokenManager.setTokens(await authApi.changePassword(v));
  },
};

export const googleSignIn: GoogleSignIn = { unavailableReason: googleUnavailableReason, signIn: signInWithGoogle };

export const biometrics: Biometrics = { label: biometricLabel, confirm: confirmBiometrics, isAsking: isAskingForBiometrics };

export const screenPrivacy: ScreenPrivacy = { hide: hideFromAppSwitcher };
