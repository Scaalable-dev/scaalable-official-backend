# Career Management System — Complete API Documentation

**Base URL (Local):** `http://localhost:5000`  
**Total API Endpoints:** 28 endpoints under `/api/*` (plus `GET /` root metadata)  
**Postman Collection:** `docs/postman/Career_Management_System.postman_collection.json`  
**Postman Environment:** `docs/postman/Career_Management_System.postman_environment.json`

---

## Response Envelope & Error Contract

Every JSON response follows a consistent structure:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Short summary",
  "data": {},
  "timestamp": "2026-12-27T08:00:00.000Z"
}
```

Errors return:

```json
{
  "success": false,
  "statusCode": 400,
  "message": "Request validation failed.",
  "errors": [{ "field": "email", "message": "Please provide a valid email address." }],
  "timestamp": "2026-12-27T08:00:00.000Z"
}
```

---

## Authentication & Security Model

- **Single Administrator:** No public registration route exists. Provision the administrator once via `npm run admin:setup`.
- **HttpOnly JWT Cookie:** `POST /api/admin/login` verifies credentials with `bcrypt` and sets an `HttpOnly` cookie (`cms_admin_token` by default) containing an `HS256` JWT. Tokens are never returned in JSON or stored in `localStorage`.
- **Frontend Requests:** Must send `credentials: 'include'` (Fetch) or `withCredentials: true` (Axios) from an explicitly allowlisted `CORS_ORIGIN`.
- **Rate Limits:** Applied globally on `/api` (`200/15m`), on `POST /api/admin/login` (`10/15m`), on `POST /api/applications` (`15/15m`), and on `POST /api/queries` (`10/15m`).

---

## Complete Endpoint Reference

### 1. Health Checks (2 Endpoints)

| Method | Path | Access | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/health` | Public | Server liveness metadata (`200 OK`) |
| `GET` | `/api/health/db` | Public | Live MySQL `SELECT 1` connectivity & latency check (`200` / `503`) |

---

### 2. Admin Authentication (3 Endpoints)

| Method | Path | Access | Description |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/admin/login` | Public *(rate-limited)* | Authenticates admin with `{ email, password }`; sets `HttpOnly` JWT cookie; omits `password_hash` |
| `GET` | `/api/admin/me` | Admin | Returns currently authenticated admin profile (`Cache-Control: no-store`) |
| `POST` | `/api/admin/logout` | Public/Admin | Clears the `HttpOnly` auth cookie (`Cache-Control: no-store`) |

*(See `docs/api-auth.md` for detailed request/response payloads.)*

---

### 3. Job Management (9 Endpoints)

**Enums:**
- `employment_type`: `FULL_TIME`, `PART_TIME`, `INTERNSHIP`, `CONTRACT`
- `status`: `DRAFT`, `PUBLISHED`, `CLOSED`

| Method | Path | Access | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/jobs` | Public | Lists `PUBLISHED` jobs only (`search`, `department`, `location`, `employment_type`, `sort_by`, `sort_order`, `page`, `limit`; omits `admin_id`) |
| `GET` | `/api/jobs/:id` | Public | Single `PUBLISHED` job (`404` for `DRAFT` / `CLOSED`) |
| `POST` | `/api/jobs` | Admin | Creates a job posting (defaults to `DRAFT`) |
| `GET` | `/api/jobs/admin/all` | Admin | Lists all jobs across all statuses (adds `status` filter) |
| `GET` | `/api/jobs/admin/:id` | Admin | Retrieves any job regardless of status |
| `PUT` | `/api/jobs/:id` | Admin | Updates job fields (enforces `salary_max >= salary_min`) |
| `PATCH` | `/api/jobs/:id/publish` | Admin | Publishes a `DRAFT` job (`DRAFT -> PUBLISHED`) |
| `PATCH` | `/api/jobs/:id/close` | Admin | Closes a `PUBLISHED` job (`PUBLISHED -> CLOSED`) |
| `DELETE` | `/api/jobs/:id` | Admin | Deletes job inside a transaction while setting linked `applications.job_id = NULL` |

*(See `docs/api-jobs.md` for full payload and validation examples.)*

---

### 4. Candidate Application Management (8 Endpoints)

**Enums & Options:**
- `current_employment_status`: `STUDENT`, `EMPLOYED`, `UNEMPLOYED`, `FREELANCER`
- `notice_period`: `IMMEDIATE`, `15_DAYS`, `30_DAYS`, `60_DAYS`, `90_DAYS`, `OTHER`
- `status`: `PENDING`, `UNDER_REVIEW`, `SHORTLISTED`, `INTERVIEW_SCHEDULED`, `REJECTED`, `SELECTED`

**Statuses & Valid Transitions:**
- `PENDING` -> `UNDER_REVIEW`, `SHORTLISTED`, `REJECTED`
- `UNDER_REVIEW` -> `SHORTLISTED`, `INTERVIEW_SCHEDULED`, `REJECTED`
- `SHORTLISTED` -> `INTERVIEW_SCHEDULED`, `SELECTED`, `REJECTED`
- `INTERVIEW_SCHEDULED` -> `SELECTED`, `REJECTED`
- `REJECTED`, `SELECTED` -> terminal states

**Resume & Document Upload Behavior:**
- `POST /api/applications` accepts `multipart/form-data` with required `resume` and optional `additional_document`.
- Accepts `.pdf`, `.doc`, and `.docx` only, validated by **extension, MIME type, and binary magic bytes** (`<= 5 MB` each).
- Saved privately under `server/uploads/resumes/` with random UUID filenames (`resume_<uuid>.<ext>`, `doc_<uuid>.<ext>`); never exposed statically; rolled back automatically if validation or DB insertion fails.
- Freshers/students may submit `total_experience: 0`, `relevant_experience: 0`, and omit `current_company`, `current_designation`, and `current_ctc`.
- `privacy_consent` must be explicitly `true` (`"true"` in multipart form-data).

**Public Submission Response (`201 Created`):**
```json
{
  "success": true,
  "statusCode": 201,
  "message": "Application submitted successfully",
  "data": {
    "applicationId": 123,
    "status": "PENDING"
  },
  "timestamp": "2026-12-27T08:00:00.000Z"
}
```

| Method | Path | Access | Description |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/applications` | Public *(rate-limited)* | Submit full IT/service-company application (personal, social URLs, professional, education, JSON `skills`, `privacy_consent`, required `resume`, optional `cover_letter` & `additional_document`) |
| `GET` | `/api/applications` | Admin | Lists complete applications (`search` name/email, `job_id` or `general`, `status`, `current_employment_status`, `notice_period`, `date`/`date_from`/`date_to`, `sort_by`, `sort_order`, `page`, `limit`) |
| `GET` | `/api/applications/:id` | Admin | Retrieves complete structured candidate details (personal, professional, education, skills, social profiles, documents, status, timestamps) |
| `PATCH` | `/api/applications/:id/status` | Admin | Updates application status with transition checks |
| `POST` | `/api/applications/:id/notes` | Admin | Adds a private review note |
| `GET` | `/api/applications/:id/notes` | Admin | Lists private notes for an application |
| `GET` | `/api/applications/:id/resume` | Admin | Streams candidate resume as attachment (`X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`) |
| `GET` | `/api/applications/:id/document` | Admin | Streams optional additional document as attachment |

*(See `docs/api-applications.md` for full field-by-field multipart request examples.)*

---

### 5. Contact Query Management (5 Endpoints)

**Statuses & Valid Transitions:**
- `NEW` -> `IN_PROGRESS`, `RESOLVED`, `CLOSED`
- `IN_PROGRESS` -> `RESOLVED`, `CLOSED`
- `RESOLVED` -> `IN_PROGRESS`, `CLOSED`
- `CLOSED` -> terminal state

| Method | Path | Access | Description |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/queries` | Public *(rate-limited)* | Submits a contact query (strips HTML/control chars, optional `website` honeypot check) |
| `GET` | `/api/queries` | Admin | Lists queries (`search`, `name`, `email`, `status`, `date`/`date_from`/`date_to`, `sort_by`, `sort_order`, `page`, `limit`) |
| `GET` | `/api/queries/:id` | Admin | Views full query details |
| `PATCH` | `/api/queries/:id/status` | Admin | Updates query status |
| `DELETE` | `/api/queries/:id` | Admin | Permanently deletes a contact query |

*(See `docs/api-queries.md` for full examples.)*

---

### 6. Admin Dashboard Statistics (1 Endpoint)

| Method | Path | Access | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/admin/dashboard` | Admin | Single-request aggregated counts for jobs, applications, and queries + latest 5 applications, queries, and published jobs |

*(See `docs/api-dashboard.md` for full response schema.)*
