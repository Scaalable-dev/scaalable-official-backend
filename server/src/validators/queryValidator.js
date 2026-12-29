import { z } from 'zod';
import {
  createPositiveIdParam,
  createSortByQuery,
  optionalDateQuery,
  optionalEnumQuery,
  optionalPositiveIntQuery,
  optionalQueryString,
  sanitizeMultiline,
  sanitizeSingleLine,
  sortOrderQuery,
} from './common.validator.js';

export const QUERY_STATUSES = ['NEW', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

export const QUERY_SORT_FIELDS = [
  'created_at',
  'updated_at',
  'name',
  'email',
  'subject',
  'status',
];

const normalizeQueryAliases = (raw) => {
  if (!raw || typeof raw !== 'object') {
    return raw;
  }
  const normalized = { ...raw };
  if (normalized.date_from === undefined && normalized.dateFrom !== undefined) {
    normalized.date_from = normalized.dateFrom;
  }
  if (normalized.date_to === undefined && normalized.dateTo !== undefined) {
    normalized.date_to = normalized.dateTo;
  }
  if (normalized.sort_by === undefined && normalized.sortBy !== undefined) {
    normalized.sort_by = normalized.sortBy;
  }
  if (normalized.sort_order === undefined && normalized.sortOrder !== undefined) {
    normalized.sort_order = normalized.sortOrder;
  }
  return normalized;
};

const positiveQueryIdParam = createPositiveIdParam('Query ID');

export const createQuerySchema = z.object({
  body: z.object({
    name: z.preprocess(
      sanitizeSingleLine,
      z
        .string({ error: 'Name is required.' })
        .min(2, 'Name must be at least 2 characters long.')
        .max(120, 'Name must not exceed 120 characters.'),
    ),
    email: z
      .string({ error: 'Email is required.' })
      .trim()
      .min(1, 'Email is required.')
      .max(255, 'Email must not exceed 255 characters.')
      .email('Please provide a valid email address.')
      .transform((val) => val.toLowerCase()),
    subject: z.preprocess(
      sanitizeSingleLine,
      z
        .string({ error: 'Subject is required.' })
        .min(3, 'Subject must be at least 3 characters long.')
        .max(200, 'Subject must not exceed 200 characters.'),
    ),
    message: z.preprocess(
      sanitizeMultiline,
      z
        .string({ error: 'Message is required.' })
        .min(10, 'Message must be at least 10 characters long.')
        .max(5000, 'Message must not exceed 5000 characters.'),
    ),
    // Optional anti-spam honeypot field: bots filling this hidden field are rejected
    website: z
      .string()
      .max(0, 'Invalid submission detected.')
      .optional(),
  }),
});

export const queryIdParamSchema = z.object({
  params: z.object({
    id: positiveQueryIdParam,
  }),
});

export const updateQueryStatusSchema = z.object({
  params: z.object({
    id: positiveQueryIdParam,
  }),
  body: z.object({
    status: z.preprocess(
      (val) => (typeof val === 'string' ? val.trim().toUpperCase() : val),
      z.enum(QUERY_STATUSES, {
        error: `Status must be one of: ${QUERY_STATUSES.join(', ')}.`,
      }),
    ),
  }),
});

export const adminQueryListSchema = z.object({
  query: z.preprocess(
    normalizeQueryAliases,
    z
      .object({
        page: optionalPositiveIntQuery(1, 10000),
        limit: optionalPositiveIntQuery(10, 100),
        search: optionalQueryString(120),
        name: optionalQueryString(120),
        email: optionalQueryString(255),
        status: optionalEnumQuery(QUERY_STATUSES, 'Status'),
        date: optionalDateQuery('date'),
        date_from: optionalDateQuery('date_from'),
        date_to: optionalDateQuery('date_to'),
        sort_by: createSortByQuery(QUERY_SORT_FIELDS),
        sort_order: sortOrderQuery,
      })
      .refine(
        (data) => !data.date_from || !data.date_to || data.date_to >= data.date_from,
        {
          message: 'date_to must be greater than or equal to date_from.',
          path: ['date_to'],
        },
      ),
  ),
});
