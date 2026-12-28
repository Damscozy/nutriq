import { z } from 'zod';

import type { PasswordPolicy } from '@/types/api';

/** Mirrors the server defaults (PASSWORD_* env). The live policy comes from GET /auth/config when reachable. */
export const DEFAULT_PASSWORD_POLICY: PasswordPolicy = {
  min_length: 8,
  require_letter: true,
  require_number: true,
  require_upper: false,
  require_symbol: false,
  max_length_bytes: 72,
};

export interface PasswordRule {
  id: string;
  label: string;
  test: (p: string) => boolean;
}

function utf8Length(s: string): number {
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

/** The rules shown live under the password field, in the order users read them. */
export function passwordRules(policy: PasswordPolicy = DEFAULT_PASSWORD_POLICY): PasswordRule[] {
  const rules: PasswordRule[] = [
    { id: 'length', label: `At least ${policy.min_length} characters`, test: (p) => [...p].length >= policy.min_length },
  ];
  if (policy.require_letter) rules.push({ id: 'letter', label: 'A letter', test: (p) => /\p{L}/u.test(p) });
  if (policy.require_number) rules.push({ id: 'number', label: 'A number', test: (p) => /\p{N}/u.test(p) });
  if (policy.require_upper) rules.push({ id: 'upper', label: 'An uppercase letter', test: (p) => /\p{Lu}/u.test(p) });
  if (policy.require_symbol) rules.push({ id: 'symbol', label: 'A symbol', test: (p) => /[^\p{L}\p{N}\s]/u.test(p) });
  return rules;
}

/** First unmet requirement as a sentence, or null when the password satisfies the policy. */
export function passwordProblem(p: string, policy: PasswordPolicy = DEFAULT_PASSWORD_POLICY): string | null {
  if (utf8Length(p) > policy.max_length_bytes) return 'That password is too long';
  const missing = passwordRules(policy).find((r) => !r.test(p));
  if (!missing) return null;
  return missing.id === 'length' ? `Use at least ${policy.min_length} characters` : `Include ${missing.label.toLowerCase()}`;
}

// pipe: an empty field shows only "Enter your email address", not also "invalid".
const email = z.string().trim().min(1, 'Enter your email address').pipe(z.email('Enter a valid email address'));

function password(policy: PasswordPolicy) {
  return z.string().superRefine((p, ctx) => {
    const problem = passwordProblem(p, policy);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });
}

export const signInSchema = z.object({ email, password: z.string().min(1, 'Enter your password') });
export type SignInValues = z.infer<typeof signInSchema>;

export function makeRegisterSchema(policy: PasswordPolicy = DEFAULT_PASSWORD_POLICY) {
  return z
    .object({
      full_name: z.string().trim().min(1, 'Enter your full name').max(100, 'That name is too long'),
      email,
      password: password(policy),
      confirm_password: z.string().min(1, 'Confirm your password'),
      accept_terms: z.boolean().refine((v) => v, 'Accept the terms and privacy policy to continue'),
    })
    .refine((v) => v.password === v.confirm_password, { path: ['confirm_password'], message: 'Passwords do not match' });
}
export type RegisterValues = z.infer<ReturnType<typeof makeRegisterSchema>>;

export const codeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from your email') });
export type CodeValues = z.infer<typeof codeSchema>;

export const forgotSchema = z.object({ email });
export type ForgotValues = z.infer<typeof forgotSchema>;

export function makeResetSchema(policy: PasswordPolicy = DEFAULT_PASSWORD_POLICY) {
  return z
    .object({
      token: z.string().trim().min(20, 'Paste the reset link or code from your email'),
      new_password: password(policy),
      confirm_password: z.string().min(1, 'Confirm your new password'),
    })
    .refine((v) => v.new_password === v.confirm_password, { path: ['confirm_password'], message: 'Passwords do not match' });
}
export type ResetValues = z.infer<ReturnType<typeof makeResetSchema>>;

export function makeChangePasswordSchema(policy: PasswordPolicy = DEFAULT_PASSWORD_POLICY) {
  return z
    .object({
      current_password: z.string().min(1, 'Enter your current password'),
      new_password: password(policy),
      confirm_password: z.string().min(1, 'Confirm your new password'),
    })
    .refine((v) => v.new_password === v.confirm_password, { path: ['confirm_password'], message: 'Passwords do not match' });
}
export type ChangePasswordValues = z.infer<ReturnType<typeof makeChangePasswordSchema>>;

/** Accepts a raw token or a pasted reset link (nutriq://reset-password?token=… or an https link). */
export function extractResetToken(input: string): string {
  const s = input.trim();
  const m = /[?&]token=([^&#\s]+)/.exec(s);
  return m ? decodeURIComponent(m[1]!) : s;
}
