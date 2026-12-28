import { DEFAULT_PASSWORD_POLICY, extractResetToken, makeRegisterSchema, makeResetSchema, passwordProblem, passwordRules, signInSchema } from '../domain/validators/schemas';

const valid = { full_name: 'Ada Obi', email: 'ada@example.com', password: 'password1', confirm_password: 'password1', accept_terms: true };

function issues(r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) {
  return Object.fromEntries((r.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]));
}

describe('registration validation', () => {
  it('accepts a complete registration', () => {
    expect(makeRegisterSchema().safeParse(valid).success).toBe(true);
  });

  it('requires name, a valid email and accepted terms', () => {
    const e = issues(makeRegisterSchema().safeParse({ full_name: ' ', email: 'nope', password: 'password1', confirm_password: 'password1', accept_terms: false }));
    expect(e.full_name).toBe('Enter your full name');
    expect(e.email).toBe('Enter a valid email address');
    expect(e.accept_terms).toMatch(/Accept the terms/);
  });

  it('flags mismatched passwords on the confirm field', () => {
    const e = issues(makeRegisterSchema().safeParse({ ...valid, confirm_password: 'password2' }));
    expect(e.confirm_password).toBe('Passwords do not match');
  });

  it('follows the server password policy', () => {
    expect(passwordProblem('short1')).toBe('Use at least 8 characters');
    expect(passwordProblem('password')).toBe('Include a number');
    expect(passwordProblem('password1')).toBeNull();
    const strict = { ...DEFAULT_PASSWORD_POLICY, min_length: 10, require_upper: true, require_symbol: true };
    expect(passwordRules(strict).map((r) => r.id)).toEqual(['length', 'letter', 'number', 'upper', 'symbol']);
    expect(passwordProblem('password12', strict)).toBe('Include an uppercase letter');
    expect(passwordProblem('Password12', strict)).toBe('Include a symbol');
    expect(passwordProblem('Password12!', strict)).toBeNull();
    expect(passwordProblem('a1' + 'é'.repeat(40))).toBe('That password is too long'); // 82 bytes > 72
  });
});

describe('sign-in validation', () => {
  it('requires email and password', () => {
    const e = issues(signInSchema.safeParse({ email: '', password: '' }));
    expect(e.email).toBe('Enter your email address');
    expect(e.password).toBe('Enter your password');
  });
});

describe('password reset', () => {
  const token = 'Xy3_abcdefghijklmnopqrstuvwxyz0123456789ABC';
  it('takes the token from a pasted link or a bare token', () => {
    expect(extractResetToken(`nutriq://reset-password?token=${token}`)).toBe(token);
    expect(extractResetToken(`https://app.example/reset?x=1&token=${token}#y`)).toBe(token);
    expect(extractResetToken(`  ${token} `)).toBe(token);
  });
  it('requires matching new passwords', () => {
    const e = issues(makeResetSchema().safeParse({ token, new_password: 'password1', confirm_password: 'password9' }));
    expect(e.confirm_password).toBe('Passwords do not match');
  });
});
