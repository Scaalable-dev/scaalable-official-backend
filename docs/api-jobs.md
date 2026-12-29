# Job Management API Documentation

Provides public job browsing (strictly `PUBLISHED` jobs) and authenticated administrator job management (CRUD, lifecycle transitions, search, filtering, sorting, and pagination).

---

## Enums & Validation Rules

- **`employment_type`**: `FULL_TIME`, `PART_TIME`, `INTERNSHIP`, `CONTRACT` (default: `FULL_TIME`)
- **`status`**: `DRAFT`, `PUBLISHED`, `CLOSED` (default on create: `DRAFT`)
- **`salary_min` / `salary_max`**: Optional non-negative numbers (`salary_max >= salary_min`)
- **`deadline`**: Optional calendar date in `YYYY-MM-DD` format
- **`sort_by`** (allowlisted): `created_at` (default), `updated_at`, `title`, `deadline`, `salary_min`, `salary_max`, `department`, `location`
- **`sort_order`**: `asc` | `desc` (default: `desc`)
- **Pagination**: `page` (`1–10000`, default `1`), `limit` (`1–100`, default `10`)

---

## Public Endpoints (No Authentication Required)

> Public endpoints strictly filter to `status = 'PUBLISHED'`. `DRAFT` and `CLOSED` jobs are never returned, and internal `admin_id` fields are omitted.

### 1. List Published Jobs

`GET /api/jobs`

- **Query Parameters:**
  - `search` — Search by job title (case-insensitive substring match)
  - `department` — Exact department filter
  - `location` — Exact location filter
  - `employment_type` — `FULL_TIME | PART_TIME | INTERNSHIP | CONTRACT`
  - `page` — Page number (default `1`)
  - `limit` — Items per page (`1–100`, default `10`)
  - `sort_by` — Allowlisted sort field (default `created_at`)
  - `sort_order` — `asc | desc` (default `desc`)
- **Response (`200 OK`):**
  ```json
  {
    "success": true,
    "statusCode": 200,
    "message": "Published jobs retrieved successfully.",
    "data": {
      "jobs": [
        {
          "id": 1,
          "title": "Senior Backend Engineer",
          "department": "Engineering",
          "description": "Design and build scalable Node.js REST APIs.",
          "requirements": "5+ years Node.js and MySQL experience.",
          "responsibilities": "Own backend services and database architecture.",
          "location": "Remote",
          "employment_type": "FULL_TIME",
          "experience": "5+ years",
          "salary_min": 100000,
          "salary_max": 140000,
          "deadline": "2027-03-31",
          "status": "PUBLISHED",
          "created_at": "2026-12-27T07:00:00.000Z",
          "updated_at": "2026-12-27T07:00:00.000Z"
        }
      ],
      "pagination": {
        "page": 1,
        "limit": 10,
        "total": 1,
        "totalPages": 1,
        "hasNextPage": false,
        "hasPrevPage": false
      }
    },
    "timestamp": "2026-12-27T07:30:00.000Z"
  }
  ```

### 2. Get Published Job Details

`GET /api/jobs/:id`

- **Success (`200 OK`):** Returns `{ job }` for a `PUBLISHED` job (without `admin_id`).
- **Errors:**
  - `400 Bad Request` — Invalid non-positive or non-numeric job ID
  - `404 Not Found` — Job does not exist or is `DRAFT` / `CLOSED`

---

## Admin Endpoints (Requires Authenticated Admin Cookie)

All admin endpoints require a valid `HttpOnly` authentication cookie (`cms_admin_token`) issued by `POST /api/admin/login`. Unauthenticated requests receive `401 Unauthorized`.

### 3. Create Job

`POST /api/jobs`

- **Body (`application/json`):**
  ```json
  {
    "title": "Backend Engineer",
    "department": "Engineering",
    "description": "Build and maintain REST APIs with Node.js and MySQL.",
    "requirements": "3+ years Node.js, Express, and SQL.",
    "responsibilities": "Develop backend features and write tests.",
    "location": "Bengaluru",
    "employment_type": "FULL_TIME",
    "experience": "3-5 years",
    "salary_min": 80000,
    "salary_max": 110000,
    "deadline": "2027-06-30",
    "status": "DRAFT"
  }
  ```
- **Response (`201 Created`):** Returns `{ job }` including `admin_id`.
- **Errors:** `400 Bad Request` (Zod validation errors), `401 Unauthorized`.

### 4. List All Jobs (Admin)

`GET /api/jobs/admin/all`

- Supports all public query parameters **plus**:
  - `status` — Filter by `DRAFT | PUBLISHED | CLOSED`
- **Response (`200 OK`):** Returns `{ jobs, pagination }` across all statuses.

### 5. Get Job Details (Admin)

`GET /api/jobs/admin/:id`

- Retrieves any job (`DRAFT`, `PUBLISHED`, or `CLOSED`) by ID.
- **Errors:** `400 Bad Request`, `401 Unauthorized`, `404 Not Found`.

### 6. Update Job

`PUT /api/jobs/:id`

- Updates one or more job fields (validated with Zod; enforces `salary_max >= salary_min` against both incoming and existing values).
- **Response (`200 OK`):** Returns updated `{ job }`.
- **Errors:** `400 Bad Request`, `401 Unauthorized`, `404 Not Found`.

### 7. Publish Draft Job

`PATCH /api/jobs/:id/publish`

- Transitions a `DRAFT` job to `PUBLISHED`.
- **Response (`200 OK`):** Returns updated `{ job }`.
- **Errors:**
  - `400 Bad Request` — Job is already published or is closed
  - `401 Unauthorized`
  - `404 Not Found`

### 8. Close Published Job

`PATCH /api/jobs/:id/close`

- Transitions a `PUBLISHED` job to `CLOSED`.
- **Response (`200 OK`):** Returns updated `{ job }`.
- **Errors:**
  - `400 Bad Request` — Job is already closed or is still a draft
  - `401 Unauthorized`
  - `404 Not Found`

### 9. Delete Job

`DELETE /api/jobs/:id`

- Runs inside a database transaction:
  1. Preserves all associated applications by setting `applications.job_id = NULL` (reinforced by `ON DELETE SET NULL` foreign key).
  2. Deletes the job record from `jobs`.
- **Response (`200 OK`):**
  ```json
  {
    "success": true,
    "statusCode": 200,
    "message": "Job deleted successfully.",
    "data": {
      "deletedJobId": 1,
      "preservedApplications": 2
    },
    "timestamp": "2026-12-27T07:35:00.000Z"
  }
  ```
- **Errors:** `400 Bad Request`, `401 Unauthorized`, `404 Not Found`.
