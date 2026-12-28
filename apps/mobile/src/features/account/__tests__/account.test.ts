import { canDelete, createAccountUseCases } from '../domain/usecases/account';

const repo = () => ({ exportData: jest.fn(), pause: jest.fn(async () => undefined), delete: jest.fn(async () => undefined) });

it('needs a password, or the word DELETE for accounts without one', () => {
  expect(canDelete('', true)).toBe(false);
  expect(canDelete('secret', true)).toBe(true);
  expect(canDelete('delete', false)).toBe(false);
  expect(canDelete(' DELETE ', false)).toBe(true);
});

it('stays signed in when the server refuses to delete the account', async () => {
  const r = repo();
  const endSession = jest.fn(async () => undefined);
  await createAccountUseCases(r).delete('DELETE', false, endSession);
  expect(r.delete).toHaveBeenCalledWith({ confirm: 'DELETE' });
  expect(endSession).toHaveBeenCalledTimes(1);

  r.delete.mockRejectedValueOnce(new Error('no'));
  await expect(createAccountUseCases(r).delete('wrong', true, endSession)).rejects.toThrow('no');
  expect(endSession).toHaveBeenCalledTimes(1);
});
