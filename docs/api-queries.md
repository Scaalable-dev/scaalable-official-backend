# Contact Query Management API Documentation

Allows public visitors to submit contact queries (rate-limited, sanitized, and Zod-validated) and enables authenticated administrators to review, filter, update, and delete inquiries.

---

## Query Statuses & Valid Transitions

| Current Status | Allowed Next Statuses |
| :--- | :--- |
| `NEW` | `IN_PROGRESS`, `RESOLVED`, `CLOSED` |
| `IN_PROGRESS` | `RESOLVED`, `CLOSED` |
| `RESOLVED` | `IN_PROGRESS`, `CLOSED` |
| `CLOSED` *(terminal)* | None |

---

## Anti-Spam & Input Security

- **Rate Limiting:** `POST /api/queries` is rate-limited per IP (`QUERY_RATE_LIMIT_MAX_ATTEMPTS`, default `10` per `15` minutes), returning `429 Too Many Requests`.
- **Sanitization:** Strips ASCII control characters and HTML tags from `name`, `subject`, and `message` before validation and storage.
- **Honeypot Protection:** Optional hidden `website` field — if populated by automated spam bots, the submission is rejected (`400 Bad Request`).
- **SQL Injection Protection:** All SQL filters and queries use parameterized statements with allowlisted sort columns and escaped `LIKE` wildcards.

---

## Public Endpoint

### 1. Submit Contact Query

`POST /api/queries`

- **Content-Type:** `application/json`
- **Request Body:**
  ```json
  {
    "name": "Priya Verma",
    "email": "priya@example.com",
    "subject": "Question about engineering roles",
    "message": "Hello team, are remote backend positions open for international applicants?"
  }
  ```
- **Validation Rules:**
  - `name`: Required, 2–120 characters
  - `email`: Required, valid email, max 255 characters (normalized to lowercase)
  - `subject`: Required, 3–200 characters
  - `message`: Required, 10–5000 characters
- **Success Response (`201 Created`):**
  ```json
  {
    "success": true,
    "statusCode": 201,
    "message": "Contact query submitted successfully.",
    "data": {
      "query": {
        "id": 1,
        "status": "NEW",
        "submitted_at": "2026-12-27T07:50:00.000Z"
      }
    },
    "timestamp": "2026-12-27T07:50:00.000Z"
  }
  ```
- **Errors:** `400 Bad Request` (validation/honeypot failure), `429 Too Many Requests` (rate limit exceeded).

---

## Admin Endpoints (Requires Authenticated Admin Cookie)

All endpoints below require `authenticateAdmin` + `authorizeAdmin` (`401` when unauthenticated).

### 2. List Contact Queries

`GET /api/queries`

- **Query Parameters:**
  - `search` — Search across `name`, `email`, and `subject`
  - `name` — Search/filter specifically by sender `name`
  - `email` — Search/filter specifically by sender `email`
  - `status` — `NEW | IN_PROGRESS | RESOLVED | CLOSED`
  - `date` — Exact submission date (`YYYY-MM-DD`)
  - `date_from` / `date_to` — Inclusive submission date range (`YYYY-MM-DD`)
  - `sort_by` — `created_at` (default), `updated_at`, `name`, `email`, `subject`, `status`
  - `sort_order` — `asc | desc` (default `desc`)
  - `page` (default `1`), `limit` (`1–100`, default `10`)
- **Response (`200 OK`):** Returns `{ queries, pagination }`.

### 3. Get Single Contact Query

`GET /api/queries/:id`

- **Response (`200 OK`):** Returns `{ query }` with full message content and timestamps.
- **Errors:** `400 Bad Request`, `401 Unauthorized`, `404 Not Found`.

### 4. Update Contact Query Status

`PATCH /api/queries/:id/status`

- **Request Body (`application/json`):**
  ```json
  {
    "status": "IN_PROGRESS"
  }
  ```
- **Response (`200 OK`):** Returns updated `{ query }`.
- **Errors:** `400 Bad Request` (invalid status or disallowed transition), `401 Unauthorized`, `404 Not Found`.

### 5. Delete Contact Query

`DELETE /api/queries/:id`

- **Response (`200 OK`):**
  ```json
  {
    "success": true,
    "statusCode": 200,
    "message": "Contact query deleted successfully.",
    "data": {
      "deletedQueryId": 1
    },
    "timestamp": "2026-12-27T07:55:00.000Z"
  }
  ```
- **Errors:** `400 Bad Request`, `401 Unauthorized`, `404 Not Found`.
