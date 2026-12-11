import { z } from 'zod';

const email = z.string().trim().min(1, 'Enter your email address').email('Enter a valid email address');
export const passwordRule = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(72, 'Use at most 72 characters')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');

export const signInSchema = z.object({ email, password: z.string().min(1, 'Enter your password') });
export type SignInValues = z.infer<typeof signInSchema>;

export const signUpSchema = z.object({
  first_name: z.string().trim().min(1, 'Tell us your first name').max(60, 'That name is too long'),
  email,
  password: passwordRule,
});
export type SignUpValues = z.infer<typeof signUpSchema>;

export const codeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from your email') });
export type CodeValues = z.infer<typeof codeSchema>;

export const forgotSchema = z.object({ email });
export type ForgotValues = z.infer<typeof forgotSchema>;

export const resetSchema = z
  .object({
    email,
    code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from your email'),
    new_password: passwordRule,
    confirm: z.string(),
  })
  .refine((v) => v.new_password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
export type ResetValues = z.infer<typeof resetSchema>;
