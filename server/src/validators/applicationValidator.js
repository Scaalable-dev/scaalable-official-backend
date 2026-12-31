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

export const APPLICATION_STATUSES = [
  'PENDING',
  'UNDER_REVIEW',
  'SHORTLISTED',
  'INTERVIEW_SCHEDULED',
  'REJECTED',
  'SELECTED',
];

export const EMPLOYMENT_STATUSES = [
  'STUDENT',
  'EMPLOYED',
  'UNEMPLOYED',
  'FREELANCER',
];

export const NOTICE_PERIODS = [
  'IMMEDIATE',
  '15_DAYS',
  '30_DAYS',
  '60_DAYS',
  '90_DAYS',
  'OTHER',
];

export const APPLICATION_SORT_FIELDS = [
  'created_at',
  'updated_at',
  'name',
  'email',
  'status',
  'total_experience',
  'expected_ctc',
  'graduation_year',
];

const PHONE_PATTERN = /^[+]?[\d\s().-]{10,25}$/;
const MAX_GRADUATION_YEAR = new Date().getUTCFullYear() + 6;

const isValidPhone = (value) => {
  if (!PHONE_PATTERN.test(value)) {
    return false;
  }
  const digits = value.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
};

const isValidHttpUrl = (value) => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const DRIVE_ID_PATTERN = /^[a-zA-Z0-9_-]{10,}$/;

/**
 * Validates and canonicalizes a public Google Drive (or Google Docs) HTTPS URL.
 * Rejects non-HTTPS, non-Google-Drive hosts, and malformed/empty resource IDs.
 * Returns the canonical URL string or null if invalid.
 */
export const normalizeGoogleDriveUrl = (value, { allowFolders = false } = {}) => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  if (host === 'drive.google.com') {
    const fileMatch = parsed.pathname.match(/^\/file\/d\/([a-zA-Z0-9_-]+)(?:\/|$)/);
    if (fileMatch && DRIVE_ID_PATTERN.test(fileMatch[1])) {
      return `https://drive.google.com/file/d/${fileMatch[1]}/view`;
    }

    if (parsed.pathname === '/open' || parsed.pathname === '/uc') {
      const id = parsed.searchParams.get('id');
      if (id && DRIVE_ID_PATTERN.test(id)) {
        return `https://drive.google.com/file/d/${id}/view`;
      }
    }

    if (allowFolders) {
      const folderMatch = parsed.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)(?:\/|$)/);
      if (folderMatch && DRIVE_ID_PATTERN.test(folderMatch[1])) {
        return `https://drive.google.com/drive/folders/${folderMatch[1]}`;
      }
    }

    return null;
  }

  if (host === 'docs.google.com') {
    const docMatch = parsed.pathname.match(/^\/document\/d\/([a-zA-Z0-9_-]+)(?:\/|$)/);
    if (docMatch && DRIVE_ID_PATTERN.test(docMatch[1])) {
      return `https://docs.google.com/document/d/${docMatch[1]}/view`;
    }
  }

  return null;
};

export const isValidGoogleDriveUrl = (value, options) =>
  normalizeGoogleDriveUrl(value, options) !== null;

const normalizeBodyAliases = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }
  const normalized = { ...raw };
  const aliasPairs = [
    ['full_name', 'name'],
    ['full_name', 'fullName'],
    ['current_location', 'currentLocation'],
    ['linkedin_url', 'linkedinUrl'],
    ['github_url', 'githubUrl'],
    ['portfolio_url', 'portfolioUrl'],
    ['resume_url', 'resumeUrl'],
    ['resume_url', 'cv_url'],
    ['resume_url', 'cvUrl'],
    ['additional_document_url', 'additionalDocumentUrl'],
    ['job_id', 'jobId'],
    ['total_experience', 'totalExperience'],
    ['relevant_experience', 'relevantExperience'],
    ['current_employment_status', 'currentEmploymentStatus'],
    ['current_company', 'currentCompany'],
    ['current_designation', 'currentDesignation'],
    ['current_ctc', 'currentCtc'],
    ['expected_ctc', 'expectedCtc'],
    ['notice_period', 'noticePeriod'],
    ['highest_qualification', 'highestQualification'],
    ['college_name', 'collegeName'],
    ['graduation_year', 'graduationYear'],
    ['cgpa_or_percentage', 'cgpaOrPercentage'],
    ['cover_letter', 'coverLetter'],
    ['privacy_consent', 'privacyConsent'],
  ];

  for (const [canonical, alias] of aliasPairs) {
    if (normalized[canonical] === undefined && normalized[alias] !== undefined) {
      normalized[canonical] = normalized[alias];
    }
  }

  return normalized;
};

const normalizeQueryAliases = (raw) => {
  if (!raw || typeof raw !== 'object') {
    return raw;
  }
  const normalized = { ...raw };
  const aliasPairs = [
    ['job_id', 'jobId'],
    ['date_from', 'dateFrom'],
    ['date_to', 'dateTo'],
    ['sort_by', 'sortBy'],
    ['sort_order', 'sortOrder'],
    ['current_employment_status', 'employmentStatus'],
    ['notice_period', 'noticePeriod'],
  ];
  for (const [canonical, alias] of aliasPairs) {
    if (normalized[canonical] === undefined && normalized[alias] !== undefined) {
      normalized[canonical] = normalized[alias];
    }
  }
  return normalized;
};

const positiveApplicationIdParam = createPositiveIdParam('Application ID');

const optionalNullableJobId = z.preprocess(
  (val) => {
    if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
      return null;
    }
    return String(val).trim();
  },
  z
    .string()
    .regex(/^[1-9]\d*$/, 'Job ID must be a positive integer.')
    .transform((val) => Number.parseInt(val, 10))
    .nullable(),
);

const optionalNullableText = (maxLen, multiline = false) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null) return null;
      if (typeof val === 'string') {
        const cleaned = multiline ? sanitizeMultiline(val) : sanitizeSingleLine(val);
        return cleaned === '' ? null : cleaned;
      }
      return val;
    },
    z
      .string({ error: 'Must be a string.' })
      .max(maxLen, `Must not exceed ${maxLen} characters.`)
      .nullable(),
  );

const optionalNullableUrl = (label) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null) return null;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        return trimmed === '' ? null : trimmed;
      }
      return val;
    },
    z
      .string({ error: `${label} must be a valid URL.` })
      .max(500, `${label} must not exceed 500 characters.`)
      .refine(isValidHttpUrl, `${label} must be a valid http or https URL.`)
      .nullable(),
  );

const requiredNonNegativeNumber = (label, max) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
        return undefined;
      }
      const num = Number(val);
      return Number.isNaN(num) ? val : num;
    },
    z
      .number({ error: `${label} is required and must be a valid number.` })
      .finite(`${label} must be a finite number.`)
      .min(0, `${label} must be greater than or equal to 0.`)
      .max(max, `${label} must not exceed ${max}.`),
  );

const optionalNullableNonNegativeNumber = (label, max) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
        return null;
      }
      const num = Number(val);
      return Number.isNaN(num) ? val : num;
    },
    z
      .number({ error: `${label} must be a valid number.` })
      .finite(`${label} must be a finite number.`)
      .min(0, `${label} must be greater than or equal to 0.`)
      .max(max, `${label} must not exceed ${max}.`)
      .nullable(),
  );

const parseSkillsInput = (raw) => {
  if (raw === undefined || raw === null) {
    return undefined;
  }

  let items;
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return [];
    }
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (!Array.isArray(parsed)) {
          return raw;
        }
        items = parsed;
      } catch {
        return raw;
      }
    } else {
      items = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
  } else {
    return raw;
  }

  // Deduplicate case-insensitively while preserving display casing
  const seen = new Set();
  const cleaned = [];
  for (const item of items) {
    if (typeof item !== 'string') {
      return items; // let Zod report non-string error
    }
    const sanitized = sanitizeSingleLine(item);
    if (!sanitized) continue;
    const key = sanitized.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      cleaned.push(sanitized);
    }
  }
  return cleaned;
};

const parseBooleanConsent = (raw) => {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'true' || lower === '1') return true;
    if (lower === 'false' || lower === '0') return false;
  }
  return raw;
};

export const createApplicationSchema = z.object({
  body: z.preprocess(
    normalizeBodyAliases,
    z
      .object({
        // 1. Personal information
        full_name: z.preprocess(
          sanitizeSingleLine,
          z
            .string({ error: 'Full name is required.' })
            .min(2, 'Full name must be at least 2 characters long.')
            .max(120, 'Full name must not exceed 120 characters.'),
        ),
        email: z
          .string({ error: 'Email is required.' })
          .trim()
          .min(1, 'Email is required.')
          .max(255, 'Email must not exceed 255 characters.')
          .email('Please provide a valid email address.')
          .transform((val) => val.toLowerCase()),
        phone: z
          .string({ error: 'Phone number is required.' })
          .trim()
          .min(10, 'Please provide a valid phone number (10–15 digits).')
          .max(30, 'Phone number must not exceed 30 characters.')
          .refine(isValidPhone, 'Please provide a valid phone number (10–15 digits).'),
        current_location: z.preprocess(
          sanitizeSingleLine,
          z
            .string({ error: 'Current location is required.' })
            .min(2, 'Current location must be at least 2 characters long.')
            .max(150, 'Current location must not exceed 150 characters.'),
        ),
        linkedin_url: optionalNullableUrl('LinkedIn URL'),
        github_url: optionalNullableUrl('GitHub URL'),
        portfolio_url: optionalNullableUrl('Portfolio URL'),

        // 2. Professional information
        job_id: optionalNullableJobId,
        total_experience: requiredNonNegativeNumber('Total experience', 60),
        relevant_experience: requiredNonNegativeNumber('Relevant experience', 60),
        current_employment_status: z.preprocess(
          (val) => (typeof val === 'string' ? val.trim().toUpperCase() : val),
          z.enum(EMPLOYMENT_STATUSES, {
            error: `Current employment status must be one of: ${EMPLOYMENT_STATUSES.join(', ')}.`,
          }),
        ),
        current_company: optionalNullableText(150),
        current_designation: optionalNullableText(150),
        current_ctc: optionalNullableNonNegativeNumber('Current CTC', 9999999999.99),
        expected_ctc: requiredNonNegativeNumber('Expected CTC', 9999999999.99),
        notice_period: z.preprocess(
          (val) => (typeof val === 'string' ? val.trim().toUpperCase() : val),
          z.enum(NOTICE_PERIODS, {
            error: `Notice period must be one of: ${NOTICE_PERIODS.join(', ')}.`,
          }),
        ),

        // 3. Educational information
        highest_qualification: z.preprocess(
          sanitizeSingleLine,
          z
            .string({ error: 'Highest qualification is required.' })
            .min(2, 'Highest qualification must be at least 2 characters long.')
            .max(150, 'Highest qualification must not exceed 150 characters.'),
        ),
        specialization: z.preprocess(
          sanitizeSingleLine,
          z
            .string({ error: 'Specialization is required.' })
            .min(2, 'Specialization must be at least 2 characters long.')
            .max(150, 'Specialization must not exceed 150 characters.'),
        ),
        college_name: z.preprocess(
          sanitizeSingleLine,
          z
            .string({ error: 'College name is required.' })
            .min(2, 'College name must be at least 2 characters long.')
            .max(200, 'College name must not exceed 200 characters.'),
        ),
        graduation_year: z.preprocess(
          (val) => {
            if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
              return undefined;
            }
            const parsed = Number(val);
            return Number.isNaN(parsed) ? val : parsed;
          },
          z
            .number({ error: 'Graduation year is required and must be a valid year.' })
            .int('Graduation year must be a whole number.')
            .min(1960, 'Graduation year must be 1960 or later.')
            .max(
              MAX_GRADUATION_YEAR,
              `Graduation year must not exceed ${MAX_GRADUATION_YEAR}.`,
            ),
        ),
        cgpa_or_percentage: optionalNullableText(30),

        // 4. Skills (JSON array)
        skills: z.preprocess(
          parseSkillsInput,
          z
            .array(
              z
                .string({ error: 'Each skill must be a non-empty string.' })
                .min(1, 'Skill cannot be empty.')
                .max(60, 'Each skill must not exceed 60 characters.'),
              { error: 'Skills must be a non-empty array of strings.' },
            )
            .min(1, 'At least one skill is required.')
            .max(50, 'A maximum of 50 skills may be provided.'),
        ),

        // 5. Public Google Drive document URLs & optional cover letter
        resume_url: z
          .string({ error: 'Public Google Drive CV / resume URL is required.' })
          .trim()
          .min(1, 'Public Google Drive CV / resume URL is required.')
          .max(500, 'Resume URL must not exceed 500 characters.')
          .refine(
            (val) => isValidGoogleDriveUrl(val, { allowFolders: false }),
            'Please provide a valid public Google Drive file or Google Docs HTTPS URL.',
          )
          .transform((val) => normalizeGoogleDriveUrl(val, { allowFolders: false })),
        additional_document_url: z.preprocess(
          (val) => {
            if (val === undefined || val === null) return null;
            if (typeof val === 'string') {
              const trimmed = val.trim();
              return trimmed === '' ? null : trimmed;
            }
            return val;
          },
          z
            .string({ error: 'Additional document URL must be a string.' })
            .max(500, 'Additional document URL must not exceed 500 characters.')
            .refine(
              (val) => isValidGoogleDriveUrl(val, { allowFolders: true }),
              'Additional document URL must be a valid public Google Drive file, Google Docs, or folder HTTPS URL.',
            )
            .transform((val) => normalizeGoogleDriveUrl(val, { allowFolders: true }))
            .nullable(),
        ),
        cover_letter: optionalNullableText(5000, true),

        // 6. Privacy consent (must be explicitly true)
        privacy_consent: z.preprocess(
          parseBooleanConsent,
          z.literal(true, {
            error: 'You must explicitly agree to the privacy policy (privacy_consent must be true).',
          }),
        ),
      })
      .refine((data) => data.relevant_experience <= data.total_experience, {
        message: 'Relevant experience cannot exceed total experience.',
        path: ['relevant_experience'],
      }),
  ),
});

export const applicationIdParamSchema = z.object({
  params: z.object({
    id: positiveApplicationIdParam,
  }),
});

export const updateApplicationStatusSchema = z.object({
  params: z.object({
    id: positiveApplicationIdParam,
  }),
  body: z.object({
    status: z.preprocess(
      (val) => (typeof val === 'string' ? val.trim().toUpperCase() : val),
      z.enum(APPLICATION_STATUSES, {
        error: `Status must be one of: ${APPLICATION_STATUSES.join(', ')}.`,
      }),
    ),
  }),
});

export const createApplicationNoteSchema = z.object({
  params: z.object({
    id: positiveApplicationIdParam,
  }),
  body: z.object({
    note: z
      .string({ error: 'Note text is required.' })
      .trim()
      .min(1, 'Note text cannot be empty.')
      .max(5000, 'Note must not exceed 5000 characters.'),
  }),
});

export const adminApplicationListQuerySchema = z.object({
  query: z.preprocess(
    normalizeQueryAliases,
    z
      .object({
        page: optionalPositiveIntQuery(1, 10000),
        limit: optionalPositiveIntQuery(10, 100),
        search: optionalQueryString(120),
        job_id: z.preprocess(
          (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
          z
            .string()
            .trim()
            .refine(
              (val) => val.toLowerCase() === 'general' || /^[1-9]\d*$/.test(val),
              'job_id must be a positive integer or "general".',
            )
            .transform((val) => (val.toLowerCase() === 'general' ? 'general' : Number.parseInt(val, 10)))
            .optional(),
        ),
        status: optionalEnumQuery(APPLICATION_STATUSES, 'Status'),
        current_employment_status: optionalEnumQuery(EMPLOYMENT_STATUSES, 'Employment status'),
        notice_period: optionalEnumQuery(NOTICE_PERIODS, 'Notice period'),
        date: optionalDateQuery('date'),
        date_from: optionalDateQuery('date_from'),
        date_to: optionalDateQuery('date_to'),
        sort_by: createSortByQuery(APPLICATION_SORT_FIELDS),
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
