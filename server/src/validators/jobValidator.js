import { z } from 'zod';
import {
  createPositiveIdParam,
  createSortByQuery,
  isValidIsoDate,
  optionalEnumQuery,
  optionalPositiveIntQuery,
  optionalQueryString,
  sortOrderQuery,
} from './common.validator.js';

export const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT'];
export const JOB_STATUSES = ['DRAFT', 'PUBLISHED', 'CLOSED'];
export const JOB_SORT_FIELDS = [
  'created_at',
  'updated_at',
  'title',
  'deadline',
  'salary_min',
  'salary_max',
  'department',
  'location',
];

const normalizeOptionalBodyAliases = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }
  const normalized = { ...raw };
  if (normalized.employment_type === undefined && normalized.employmentType !== undefined) {
    normalized.employment_type = normalized.employmentType;
  }
  if (normalized.salary_min === undefined && normalized.salaryMin !== undefined) {
    normalized.salary_min = normalized.salaryMin;
  }
  if (normalized.salary_max === undefined && normalized.salaryMax !== undefined) {
    normalized.salary_max = normalized.salaryMax;
  }
  return normalized;
};

const normalizeQueryAliases = (raw) => {
  if (!raw || typeof raw !== 'object') {
    return raw;
  }
  const normalized = { ...raw };
  if (normalized.employment_type === undefined && normalized.employmentType !== undefined) {
    normalized.employment_type = normalized.employmentType;
  }
  if (normalized.sort_by === undefined && normalized.sortBy !== undefined) {
    normalized.sort_by = normalized.sortBy;
  }
  if (normalized.sort_order === undefined && normalized.sortOrder !== undefined) {
    normalized.sort_order = normalized.sortOrder;
  }
  return normalized;
};

const nullableText = (maxLen) =>
  z.preprocess(
    (val) => (val === '' ? null : val),
    z
      .string({ error: 'Must be a string.' })
      .trim()
      .max(maxLen, `Must not exceed ${maxLen} characters.`)
      .nullable()
      .optional(),
  );

const nullableSalary = z.preprocess(
  (val) => {
    if (val === '' || val === null) return null;
    if (val === undefined) return undefined;
    const num = Number(val);
    return Number.isNaN(num) ? val : num;
  },
  z
    .number({ error: 'Salary must be a valid number.' })
    .finite('Salary must be a finite number.')
    .min(0, 'Salary must be greater than or equal to 0.')
    .max(9999999999.99, 'Salary exceeds maximum allowed value.')
    .nullable()
    .optional(),
);

const nullableDeadline = z.preprocess(
  (val) => (val === '' ? null : val),
  z
    .string({ error: 'Deadline must be a date string in YYYY-MM-DD format.' })
    .trim()
    .refine(isValidIsoDate, 'Deadline must be a valid calendar date in YYYY-MM-DD format.')
    .nullable()
    .optional(),
);

const positiveJobIdParam = createPositiveIdParam('Job ID');

const hasValidSalaryRange = (data) =>
  data.salary_min === undefined ||
  data.salary_min === null ||
  data.salary_max === undefined ||
  data.salary_max === null ||
  data.salary_max >= data.salary_min;

const jobCreateBodySchema = z.preprocess(
  normalizeOptionalBodyAliases,
  z
    .object({
      title: z
        .string({ error: 'Job title is required.' })
        .trim()
        .min(3, 'Job title must be at least 3 characters long.')
        .max(200, 'Job title must not exceed 200 characters.'),
      department: z
        .string({ error: 'Department is required.' })
        .trim()
        .min(2, 'Department must be at least 2 characters long.')
        .max(120, 'Department must not exceed 120 characters.'),
      description: z
        .string({ error: 'Job description is required.' })
        .trim()
        .min(10, 'Job description must be at least 10 characters long.')
        .max(20000, 'Job description must not exceed 20000 characters.'),
      requirements: nullableText(10000),
      responsibilities: nullableText(10000),
      location: z
        .string({ error: 'Location is required.' })
        .trim()
        .min(2, 'Location must be at least 2 characters long.')
        .max(150, 'Location must not exceed 150 characters.'),
      employment_type: z
        .enum(EMPLOYMENT_TYPES, {
          error: `Employment type must be one of: ${EMPLOYMENT_TYPES.join(', ')}.`,
        })
        .default('FULL_TIME'),
      experience: nullableText(100),
      salary_min: nullableSalary,
      salary_max: nullableSalary,
      deadline: nullableDeadline,
      status: z
        .enum(JOB_STATUSES, {
          error: `Job status must be one of: ${JOB_STATUSES.join(', ')}.`,
        })
        .default('DRAFT'),
    })
    .refine(hasValidSalaryRange, {
      message: 'Maximum salary must be greater than or equal to minimum salary.',
      path: ['salary_max'],
    }),
);

const jobUpdateBodySchema = z.preprocess(
  normalizeOptionalBodyAliases,
  z
    .object({
      title: z
        .string({ error: 'Job title must be a string.' })
        .trim()
        .min(3, 'Job title must be at least 3 characters long.')
        .max(200, 'Job title must not exceed 200 characters.')
        .optional(),
      department: z
        .string({ error: 'Department must be a string.' })
        .trim()
        .min(2, 'Department must be at least 2 characters long.')
        .max(120, 'Department must not exceed 120 characters.')
        .optional(),
      description: z
        .string({ error: 'Job description must be a string.' })
        .trim()
        .min(10, 'Job description must be at least 10 characters long.')
        .max(20000, 'Job description must not exceed 20000 characters.')
        .optional(),
      requirements: nullableText(10000),
      responsibilities: nullableText(10000),
      location: z
        .string({ error: 'Location must be a string.' })
        .trim()
        .min(2, 'Location must be at least 2 characters long.')
        .max(150, 'Location must not exceed 150 characters.')
        .optional(),
      employment_type: z
        .enum(EMPLOYMENT_TYPES, {
          error: `Employment type must be one of: ${EMPLOYMENT_TYPES.join(', ')}.`,
        })
        .optional(),
      experience: nullableText(100),
      salary_min: nullableSalary,
      salary_max: nullableSalary,
      deadline: nullableDeadline,
      status: z
        .enum(JOB_STATUSES, {
          error: `Job status must be one of: ${JOB_STATUSES.join(', ')}.`,
        })
        .optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update the job.',
    })
    .refine(hasValidSalaryRange, {
      message: 'Maximum salary must be greater than or equal to minimum salary.',
      path: ['salary_max'],
    }),
);

export const jobIdParamSchema = z.object({
  params: z.object({
    id: positiveJobIdParam,
  }),
});

export const createJobSchema = z.object({
  body: jobCreateBodySchema,
});

export const updateJobSchema = z.object({
  params: z.object({
    id: positiveJobIdParam,
  }),
  body: jobUpdateBodySchema,
});

const baseListQuerySchema = z.object({
  page: optionalPositiveIntQuery(1, 10000),
  limit: optionalPositiveIntQuery(10, 100),
  search: optionalQueryString(120),
  department: optionalQueryString(120),
  location: optionalQueryString(150),
  employment_type: optionalEnumQuery(EMPLOYMENT_TYPES, 'Employment type'),
  sort_by: createSortByQuery(JOB_SORT_FIELDS),
  sort_order: sortOrderQuery,
});

export const publicJobListQuerySchema = z.object({
  query: z.preprocess(normalizeQueryAliases, baseListQuerySchema),
});

export const adminJobListQuerySchema = z.object({
  query: z.preprocess(
    normalizeQueryAliases,
    baseListQuerySchema.extend({
      status: optionalEnumQuery(JOB_STATUSES, 'Job status'),
    }),
  ),
});
