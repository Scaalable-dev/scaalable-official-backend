# Admin Dashboard Statistics API Documentation

Provides a single, optimized, admin-only endpoint returning aggregated counts and recent activity across **jobs**, **candidate applications**, and **contact queries**.

---

## Endpoint

### Get Dashboard Statistics

`GET /api/admin/dashboard`

- **Authorization:** Required (`authenticateAdmin` + `authorizeAdmin` via `HttpOnly` cookie `cms_admin_token`).
- **Performance:** Executes 3 single-pass conditional SQL aggregations (`SUM(CASE WHEN ...)`) and 3 indexed `LIMIT 5` queries concurrently via `Promise.all`.
- **Security:** Never exposes `password_hash` or private local resume storage paths (`recentApplications` returns `has_resume` and safe `/api/applications/:id/resume` links).
- **Empty Tables:** Safely returns `0` for all counts and empty arrays (`[]`) for recent lists.

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Dashboard statistics retrieved successfully.",
  "data": {
    "jobs": {
      "total": 12,
      "published": 7,
      "draft": 3,
      "closed": 2
    },
    "applications": {
      "total": 45,
      "pending": 15,
      "underReview": 10,
      "shortlisted": 8,
      "interviewScheduled": 5,
      "rejected": 4,
      "selected": 3
    },
    "queries": {
      "total": 18,
      "new": 6,
      "inProgress": 4,
      "resolved": 5,
      "closed": 3
    },
    "recentApplications": [
      {
        "id": 45,
        "job_id": 10,
        "job_title": "Senior Backend Engineer",
        "name": "Alice Johnson",
        "email": "alice@example.com",
        "status": "PENDING",
        "has_resume": true,
        "resume_download_url": "/api/applications/45/resume",
        "created_at": "2026-12-27T08:30:00.000Z"
      }
    ],
    "recentQueries": [
      {
        "id": 18,
        "name": "Priya Verma",
        "email": "priya@example.com",
        "subject": "Hiring Inquiry",
        "status": "NEW",
        "created_at": "2026-12-27T08:25:00.000Z"
      }
    ],
    "recentJobs": [
      {
        "id": 12,
        "title": "Senior Backend Engineer",
        "department": "Engineering",
        "location": "Remote",
        "employment_type": "FULL_TIME",
        "status": "PUBLISHED",
        "deadline": "2027-06-30",
        "created_at": "2026-12-27T08:00:00.000Z"
      }
    ]
  },
  "timestamp": "2026-12-27T08:35:00.000Z"
}
```

#### Error Responses

- `401 Unauthorized` — Missing, invalid, or expired authentication cookie.
- `403 Forbidden` — Authenticated user lacks administrator role.
