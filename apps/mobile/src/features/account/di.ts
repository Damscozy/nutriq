import { accountRepository } from './data/repositories/AccountRepositoryImpl';
import { createAccountUseCases } from './domain/usecases/account';

export const accountUseCases = createAccountUseCases(accountRepository);
