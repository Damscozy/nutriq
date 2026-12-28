import { authRepository, biometrics, googleSignIn, screenPrivacy } from './data/repositories/AuthRepositoryImpl';
import { sessionRepository } from './data/repositories/SessionRepositoryImpl';
import { createAuthUseCases } from './domain/usecases/auth';
import { createSessionUseCases } from './domain/usecases/session';

export const authUseCases = createAuthUseCases(authRepository, googleSignIn);
export const sessionUseCases = createSessionUseCases(sessionRepository);
/** Nothing to decide here, so view models use the phone's own features directly. */
export { biometrics, screenPrivacy };
