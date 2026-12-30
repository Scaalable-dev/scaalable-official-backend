import { z } from 'zod';

/**
 * Zod validation schema for POST /api/admin/login.
 */
export const loginSchema = z.object({
  body: z.object({
    email: z
      .string({ error: 'Email is required.' })
      .trim()
      .min(1, 'Email is required.')
      .max(255, 'Email must not exceed 255 characters.')
      .email('Please provide a valid email address.')
      .transform((value) => value.toLowerCase()),
    password: z
      .string({ error: 'Password is required.' })
      .min(1, 'Password is required.')
      .max(128, 'Password must not exceed 128 characters.'),
  }),
});

/**
 * Zod validation schema for the one-time CLI administrator setup script.
 */
export const adminSetupSchema = z.object({
  name: z
    .string({ error: 'Name is required.' })
    .trim()
    .min(2, 'Name must be at least 2 characters long.')
    .max(120, 'Name must not exceed 120 characters.'),
  email: z
    .string({ error: 'Email is required.' })
    .trim()
    .min(1, 'Email is required.')
    .max(255, 'Email must not exceed 255 characters.')
    .email('Please provide a valid email address.')
    .transform((value) => value.toLowerCase()),
  password: z
    .string({ error: 'Password is required.' })
    .min(10, 'Password must be at least 10 characters long.')
    .max(128, 'Password must not exceed 128 characters.')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
    .regex(/[0-9]/, 'Password must contain at least one digit.')
    .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character.'),
});
