import { z } from 'zod';

const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_TAG_REGEX = /<[^>]*>/g;

/**
 * Strips control characters and HTML tags from single-line plain text inputs.
 */
export const sanitizeSingleLine = (value) => {
  if (typeof value !== 'string') {
    return value;
  }
  return value
    .replace(CONTROL_CHARS_REGEX, '')
    .replace(HTML_TAG_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Strips control characters and HTML tags from multi-line plain text inputs.
 */
export const sanitizeMultiline = (value) => {
  if (typeof value !== 'string') {
    return value;
  }
  return value
    .replace(CONTROL_CHARS_REGEX, '')
    .replace(HTML_TAG_REGEX, '')
    .replace(/\r\n/g, '\n')
    .trim();
};

/**
 * Verifies a string is a real YYYY-MM-DD calendar date.
 */
export const isValidIsoDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

export const createPositiveIdParam = (label) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .regex(/^[1-9]\d*$/, `${label} must be a positive integer.`)
    .transform((val) => Number.parseInt(val, 10));

export const optionalPositiveIntQuery = (defaultValue, max) =>
  z.preprocess(
    (val) => (val === '' || val === undefined ? undefined : val),
    z
      .string()
      .trim()
      .regex(/^[1-9]\d*$/, `Must be a positive integer between 1 and ${max}.`)
      .transform((val) => Number.parseInt(val, 10))
      .refine((val) => val <= max, `Must not exceed ${max}.`)
      .optional()
      .default(defaultValue),
  );

export const optionalQueryString = (maxLen) =>
  z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z.string().trim().max(maxLen, `Must not exceed ${maxLen} characters.`).optional(),
  );

export const optionalEnumQuery = (values, label) =>
  z.preprocess(
    (val) =>
      typeof val === 'string' && val.trim() === ''
        ? undefined
        : typeof val === 'string'
          ? val.trim().toUpperCase()
          : val,
    z
      .enum(values, { error: `${label} must be one of: ${values.join(', ')}.` })
      .optional(),
  );

export const optionalDateQuery = (label) =>
  z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z
      .string()
      .trim()
      .refine(isValidIsoDate, `${label} must be a valid calendar date in YYYY-MM-DD format.`)
      .optional(),
  );

export const createSortByQuery = (allowedFields, defaultField = 'created_at') =>
  z.preprocess(
    (val) =>
      typeof val === 'string' && val.trim() === ''
        ? undefined
        : typeof val === 'string'
          ? val.trim().toLowerCase()
          : val,
    z
      .enum(allowedFields, {
        error: `sort_by must be one of: ${allowedFields.join(', ')}.`,
      })
      .optional()
      .default(defaultField),
  );

export const sortOrderQuery = z.preprocess(
  (val) =>
    typeof val === 'string' && val.trim() === ''
      ? undefined
      : typeof val === 'string'
        ? val.trim().toLowerCase()
        : val,
  z
    .enum(['asc', 'desc'], {
      error: 'sort_order must be either asc or desc.',
    })
    .optional()
    .default('desc'),
);
