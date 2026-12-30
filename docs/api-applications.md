# Candidate Application Management API Documentation

Supports public candidate applications (for published jobs or general applications) with private resume uploads, plus authenticated administrator review, status workflows, private notes, and secure resume downloads.

---

## Resume Upload & Storage Policy

- **Required Field:** `resume` (`multipart/form-data`, single file)
- **Allowed Types:** PDF (`.pdf` / `application/pdf`), DOC (`.doc` / `application/msword`), DOCX (`.docx` / `application/vnd.openxmlformats-officedocument.wordprocessingml.document`)
- **Validation:** Both file extension and MIME type must match an allowed pair.
- **Size Limit:** `5 MB` by default (`UPLOAD_MAX_FILE_SIZE_MB`)
- **Storage Security:**
  - Saved privately under `server/uploads/resumes/` with cryptographically random filenames (`resume_<uuid>.<ext>`).
  - Never exposed via a public static directory.
  - Strict path-traversal validation blocks `..`, slashes, and non-matching keys.
  - Automatically deleted if request validation, job verification, or DB insertion fails.
  - Abstracted via `storageService.js` (`STORAGE_DRIVER=local`) so private cloud object storage (S3/GCS) can be plugged in without changing controllers or services.

---

## Application Statuses & Valid Transitions

| Current Status | Allowed Next Statuses |
| :--- | :--- |
| `PENDING` | `UNDER_REVIEW`, `SHORTLISTED`, `REJECTED` |
| `UNDER_REVIEW` | `SHORTLISTED`, `INTERVIEW_SCHEDULED`, `REJECTED` |
| `SHORTLISTED` | `INTERVIEW_SCHEDULED`, `SELECTED`, `REJECTED` |
| `INTERVIEW_SCHEDULED` | `SELECTED`, `REJECTED` |
| `REJECTED` *(terminal)* | None |
| `SELECTED` *(terminal)* | None |

---

## Public Endpoint

### 1. Submit Application

`POST /api/applications`

- **Content-Type:** `multipart/form-data`
- **Personal Information:**
  - `full_name` *(string, required, 2–120 chars; also accepts `name` alias)*
  - `email` *(string, required, valid email)*
  - `phone` *(string, required, 10–15 digits)*
  - `current_location` *(string, required, 2–150 chars)*
  - `linkedin_url` *(string, optional, valid http/https URL)*
  - `github_url` *(string, optional, valid http/https URL)*
  - `portfolio_url` *(string, optional, valid http/https URL)*
- **Professional Information:**
  - `job_id` *(integer, optional — omit for general application; when supplied, job must exist and be `PUBLISHED`)*
  - `total_experience` *(number, required, `>= 0` and `<= 60`; `0` allowed for freshers/students)*
  - `relevant_experience` *(number, required, `>= 0` and `<= total_experience`)*
  - `current_employment_status` *(enum, required: `STUDENT | EMPLOYED | UNEMPLOYED | FREELANCER`)*
  - `current_company` *(string, optional, max 150 chars)*
  - `current_designation` *(string, optional, max 150 chars)*
  - `current_ctc` *(number, optional, `>= 0`)*
  - `expected_ctc` *(number, required, `>= 0`)*
  - `notice_period` *(enum, required: `IMMEDIATE | 15_DAYS | 30_DAYS | 60_DAYS | 90_DAYS | OTHER`)*
- **Educational Information:**
  - `highest_qualification` *(string, required, 2–150 chars)*
  - `specialization` *(string, required, 2–150 chars)*
  - `college_name` *(string, required, 2–200 chars)*
  - `graduation_year` *(integer, required, `1960` to `currentYear + 6`)*
  - `cgpa_or_percentage` *(string, optional, max 30 chars)*
- **Skills:**
  - `skills` *(required non-empty JSON array of strings, e.g. `["JavaScript","React","Node.js","MySQL"]`)*
- **Documents & Consent:**
  - `resume` *(file, required — PDF, DOC, or DOCX `<= 5 MB`)*
  - `additional_document` *(file, optional — PDF, DOC, or DOCX `<= 5 MB`)*
  - `cover_letter` *(string, optional, max 5000 chars)*
  - `privacy_consent` *(boolean, required — must be `true` / `"true"`)*
- **Success Response (`201 Created`):**
  ```json
  {
    "success": true,
    "statusCode": 201,
    "message": "Application submitted successfully",
    "data": {
      "applicationId": 123,
      "status": "PENDING"
    },
    "timestamp": "2026-12-27T07:45:00.000Z"
  }
  ```
- **Errors:**
  - `400 Bad Request` — Missing resume, invalid file type/MIME, invalid fields, or target job is `DRAFT`/`CLOSED`
  - `404 Not Found` — Specified `job_id` does not exist
  - `409 Conflict` — Candidate already applied to the same job
  - `413 Payload Too Large` — Resume exceeds configured max size (`5 MB`)

---

## Admin Endpoints (Requires Authenticated Admin Cookie)

All endpoints below require `authenticateAdmin` + `authorizeAdmin` (`401` if unauthenticated).

### 2. List Applications

`GET /api/applications`

- **Query Parameters:**
  - `search` — Search by candidate `name` or `email`
  - `job_id` — Positive integer job ID, or `general` (filters `job_id IS NULL`)
  - `status` — `PENDING | UNDER_REVIEW | SHORTLISTED | INTERVIEW_SCHEDULED | REJECTED | SELECTED`
  - `date` — Exact submission date (`YYYY-MM-DD`)
  - `date_from` / `date_to` — Inclusive submission date range (`YYYY-MM-DD`)
  - `sort_by` — `created_at` (default), `updated_at`, `name`, `email`, `status`
  - `sort_order` — `asc | desc` (default `desc`)
  - `page` (default `1`), `limit` (`1–100`, default `10`)
- **Response (`200 OK`):** Returns `{ applications, pagination }`. Each item includes `has_resume` and `resume_download_url: "/api/applications/:id/resume"` (never raw disk paths).

### 3. Get Application Details

`GET /api/applications/:id`

- **Response (`200 OK`):** Returns `{ application }` including `cover_letter`, `job_title`, and `resume_download_url`.
- **Errors:** `400`, `401`, `404`.

### 4. Update Application Status

`PATCH /api/applications/:id/status`

- **Body (`application/json`):** `{ "status": "UNDER_REVIEW" }`
- **Response (`200 OK`):** Returns updated `{ application }`.
- **Errors:** `400` (invalid status or disallowed transition), `401`, `404`.

### 5. Add Private Application Note

`POST /api/applications/:id/notes`

- **Body (`application/json`):** `{ "note": "Strong Node.js and SQL architecture background." }`
- **Response (`201 Created`):** Returns `{ note }` (`id`, `application_id`, `admin_id`, `admin_name`, `note`, `created_at`).

### 6. List Application Notes

`GET /api/applications/:id/notes`

- **Response (`200 OK`):** Returns `{ notes }` ordered newest-first.

### 7. Download Candidate Resume (Secure)

`GET /api/applications/:id/resume`

- Streams the private resume file directly to the authenticated admin with:
  - `Content-Type: application/pdf` (or `.doc` / `.docx` MIME)
  - `Content-Disposition: attachment; filename="<candidate>_resume.<ext>"`
  - `X-Content-Type-Options: nosniff`
  - `Cache-Control: private, no-store`
- **Errors:** `400`, `401`, `404`.
