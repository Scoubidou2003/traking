import { z } from 'zod';

/**
 * Mirrors the API password policy (IsStrongPassword): at least 10 characters
 * with upper case, lower case, a digit and a symbol. Messages are i18n keys
 * under `app.auth.policy`, resolved by the forms.
 */
export const passwordSchema = z
  .string()
  .min(10, 'minLength')
  .regex(/[A-Z]/, 'upper')
  .regex(/[a-z]/, 'lower')
  .regex(/[0-9]/, 'digit')
  .regex(/[^A-Za-z0-9]/, 'symbol');

export const forgotPasswordSchema = z.object({
  email: z.string().email('email'),
});

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine(data => data.password === data.confirmPassword, {
    message: 'mismatch',
    path: ['confirmPassword'],
  });

export const changeInitialPasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'required'),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine(data => data.password === data.confirmPassword, {
    message: 'mismatch',
    path: ['confirmPassword'],
  })
  .refine(data => data.password !== data.currentPassword, {
    message: 'sameAsCurrent',
    path: ['password'],
  });

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;
export type ChangeInitialPasswordValues = z.infer<typeof changeInitialPasswordSchema>;
