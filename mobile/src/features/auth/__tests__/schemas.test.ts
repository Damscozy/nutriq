import { resetSchema, signUpSchema } from '../schemas';

describe('auth schemas', () => {
  it('enforces the server password policy', () => {
    expect(signUpSchema.safeParse({ first_name: 'A', email: 'a@b.co', password: 'password' }).success).toBe(false);
    expect(signUpSchema.safeParse({ first_name: 'A', email: 'a@b.co', password: 'password1' }).success).toBe(true);
  });
  it('requires matching passwords on reset', () => {
    const r = resetSchema.safeParse({ email: 'a@b.co', code: '123456', new_password: 'password1', confirm: 'password2' });
    expect(r.success).toBe(false);
  });
});
