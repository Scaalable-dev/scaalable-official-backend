# Career Management System — Backend

Standalone, production-structured REST API backend for the **Career Management System**, built from scratch with **Node.js**, **Express.js**, **MySQL (`mysql2/promise`)**, and **JavaScript ES Modules**.

---

## Project Overview

The backend powers a single-administrator Career Management System with public-facing career browsing/submissions and secure admin workflows:

- **Health & Observability:** Server liveness (`/api/health`) and live MySQL connectivity (`/api/health/db`).
- **Admin Authentication & Authorization:** Single-admin login/logout/session profile using `bcrypt`, `HS256` JWTs in `HttpOnly` cookies, Zod validation, and brute-force rate limiting (no public registration route).
- **Job Management:** Public browsing of `PUBLISHED` jobs and admin CRUD, `DRAFT -> PUBLISHED -> CLOSED` lifecycle controls, search, filtering, sorting, pagination, and application-preserving job deletion (`job_id = NULL`).
- **Candidate Application Management:** Public job-specific & general applications with private PDF/DOC/DOCX resume uploads (validated by extension, MIME, and binary magic bytes), admin review, status transitions, private notes, and authenticated resume streaming.
- **Contact Query Management:** Public rate-limited & sanitized contact form submissions (with honeypot spam protection) and admin search/filter/status/delete workflows.
- **Admin Dashboard Statistics:** Single-endpoint aggregated counts across jobs, applications, and contact queries plus the latest 5 applications, queries, and published jobs.

---

## Technology Stack

- **Runtime & Framework:** Node.js (`>= 18.0.0`, ES Modules), Express.js (`5.x`)
- **Database:** MySQL (`8.0+`, InnoDB, `utf8mb4`), `mysql2/promise` connection pool
- **Security & Validation:** `bcrypt`, `jsonwebtoken`, `cookie-parser`, `zod`, `helmet`, `cors`, `express-rate-limit`, `morgan`
- **File Uploads:** `multer` + pluggable `storageService.js` (local private storage, ready for private S3/GCS)
- **Testing:** `jest`, `supertest`, `cross-env`, isolated MySQL test database (`career_management_test`)

---

## Folder Structure

```text
career-management-system/
├── .gitignore
├── README.md
├── docs/
│   ├── API_DOCUMENTATION.md
│   ├── DATABASE_DESIGN.md
│   ├── SECURITY_AUDIT.md
│   ├── api-applications.md
│   ├── api-auth.md
│   ├── api-dashboard.md
│   ├── api-jobs.md
│   ├── api-queries.md
│   ├── database.md
│   └── postman/
│       ├── Career_Management_System.postman_collection.json
│       └── Career_Management_System.postman_environment.json
└── server/
    ├── .env                  # Gitignored local environment config
    ├── .env.example          # Tracked environment template
    ├── .env.test             # Gitignored isolated test DB config
    ├── .env.test.example     # Tracked test environment template
    ├── .gitignore
    ├── jest.config.js
    ├── package.json
    ├── database/
    │   ├── migrations/
    │   │   └── 002_enhance_applications_table.sql
    │   └── schema.sql
    ├── scripts/
    │   ├── checkDb.js
    │   ├── createAdmin.js
    │   ├── migrateDb.js
    │   ├── setupDb.js
    │   └── verifyDb.js
    ├── src/
    │   ├── app.js
    │   ├── server.js
    │   ├── config/
    │   │   ├── db.js
    │   │   └── env.js
    │   ├── controllers/
    │   │   ├── applicationController.js
    │   │   ├── auth.controller.js
    │   │   ├── dashboardController.js
    │   │   ├── health.controller.js
    │   │   ├── jobController.js
    │   │   └── queryController.js
    │   ├── middleware/
    │   │   ├── auth.middleware.js
    │   │   ├── errorHandler.js
    │   │   ├── notFound.js
    │   │   ├── rateLimiter.js
    │   │   ├── uploadMiddleware.js
    │   │   └── validate.js
    │   ├── routes/
    │   │   ├── admin.routes.js
    │   │   ├── applicationRoutes.js
    │   │   ├── dashboardRoutes.js
    │   │   ├── health.routes.js
    │   │   ├── index.js
    │   │   ├── jobRoutes.js
    │   │   └── queryRoutes.js
    │   ├── services/
    │   │   ├── applicationService.js
    │   │   ├── auth.service.js
    │   │   ├── dashboardService.js
    │   │   ├── health.service.js
    │   │   ├── jobService.js
    │   │   ├── queryService.js
    │   │   └── storageService.js
    │   ├── utils/
    │   │   ├── ApiError.js
    │   │   ├── ApiResponse.js
    │   │   ├── asyncHandler.js
    │   │   ├── cookie.js
    │   │   ├── jwt.js
    │   │   ├── pagination.js
    │   │   └── password.js
    │   └── validators/
    │       ├── applicationValidator.js
    │       ├── auth.validator.js
    │       ├── common.validator.js
    │       ├── jobValidator.js
    │       └── queryValidator.js
    ├── tests/
    │   ├── setup/
    │   │   └── testDb.js
    │   ├── applications.test.js
    │   ├── auth.test.js
    │   ├── dashboard.test.js
    │   ├── jobs.test.js
    │   ├── queries.test.js
    │   └── security.test.js
    └── uploads/
        └── .gitkeep          # Uploaded resumes stored privately in uploads/resumes/ (gitignored)
```

---

## Installation & Local Setup

### 1. Install Dependencies

```bash
cd career-management-system/server
npm install
```

### 2. Configure Environment Variables

Copy the example templates and update credentials to match your local MySQL instance:

```powershell
Copy-Item .env.example .env
Copy-Item .env.test.example .env.test
```

Generate a strong `JWT_SECRET` (minimum 32 characters; 64-byte hex recommended):

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

#### Environment Variables (`server/.env`)

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `NODE_ENV` | `development`, `test`, or `production` | `development` |
| `PORT` | HTTP listening port | `5000` |
| `TRUST_PROXY` | Reverse proxy hops (`false` locally, `1` behind Nginx/ALB) | `false` |
| `CORS_ORIGIN` | Explicit allowed frontend origin(s), comma-separated (no `*`) | `http://localhost:3000` |
| `DB_HOST` | MySQL host | `127.0.0.1` |
| `DB_PORT` | MySQL port | `3306` |
| `DB_USER` | MySQL username | `root` |
| `DB_PASSWORD` | MySQL password | *(your password)* |
| `DB_NAME` | Primary database name | `career_management` |
| `DB_CONNECTION_LIMIT` | Max pooled connections | `10` |
| `DB_QUEUE_LIMIT` | Max queued pool requests (`0` = unlimited) | `0` |
| `DB_CONNECT_TIMEOUT` | Connection timeout (ms) | `10000` |
| `JWT_SECRET` | Secret key for HS256 JWT signing (`>= 32` chars; required in prod) | *(64-char hex)* |
| `JWT_EXPIRES_IN` | JWT lifetime | `1d` |
| `AUTH_COOKIE_NAME` | HttpOnly auth cookie name | `cms_admin_token` |
| `AUTH_COOKIE_MAX_AGE_MS` | Cookie lifetime (ms) | `86400000` |
| `AUTH_COOKIE_SAMESITE` | `lax`, `strict`, or `none` | `lax` |
| `BCRYPT_SALT_ROUNDS` | bcrypt cost factor (`10–15`) | `12` |
| `API_RATE_LIMIT_WINDOW_MS` / `_MAX_ATTEMPTS` | Global `/api` rate limit | `900000` / `200` |
| `LOGIN_RATE_LIMIT_WINDOW_MS` / `_MAX_ATTEMPTS` | Login brute-force rate limit | `900000` / `10` |
| `APPLICATION_RATE_LIMIT_WINDOW_MS` / `_MAX_ATTEMPTS` | Application upload rate limit | `900000` / `15` |
| `QUERY_RATE_LIMIT_WINDOW_MS` / `_MAX_ATTEMPTS` | Contact query anti-spam rate limit | `900000` / `10` |
| `STORAGE_DRIVER` | Resume storage adapter (`local`; extensible for S3/GCS) | `local` |
| `UPLOAD_MAX_FILE_SIZE_MB` | Max resume upload size (MB) | `5` |

### 3. MySQL Setup & Verification

Start your local MySQL 8 server, then run from `career-management-system/server`:

```bash
npm run db:setup    # Creates career_management (if needed) and applies database/schema.sql
npm run db:migrate  # Safely adds new candidate application columns to existing databases (non-destructive)
npm run db:verify   # Confirms all 5 tables, primary keys, foreign keys, and indexes
npm run db:check    # Tests live connection pool
```

### 4. One-Time Administrator Account Setup

Create the single administrator account via the interactive CLI script (refuses duplicates):

```bash
npm run admin:setup
```

### 5. Start the Server

```bash
# Development mode (auto-reload with nodemon)
npm run dev

# Production mode
npm start
```

### 6. Run Automated Tests (Jest + Supertest)

```bash
# Runs the full Jest + Supertest suite using isolated career_management_test
# (falls back to isolated in-memory test adapter if local MySQL is stopped)
npm test

# Strictly requires a live local MySQL career_management_test database
npm run test:db
```

---

## Documentation & Postman

- **Full API Reference (28 endpoints):** [docs/API_DOCUMENTATION.md](./docs/API_DOCUMENTATION.md)
- **Database Design & ER Diagram:** [docs/DATABASE_DESIGN.md](./docs/DATABASE_DESIGN.md)
- **Security Audit Report:** [docs/SECURITY_AUDIT.md](./docs/SECURITY_AUDIT.md)
- **Postman Collection:** Import `docs/postman/Career_Management_System.postman_collection.json` and `docs/postman/Career_Management_System.postman_environment.json` into Postman, run **Admin Login**, and Postman will automatically attach the `HttpOnly` cookie to all admin requests.

---

## Authentication & Resume Upload Behavior

- **Authentication:** `POST /api/admin/login` stores an HS256 JWT in an `HttpOnly` cookie (`SameSite=Lax` locally; `Secure=true` in production or when `SameSite=None`). Passwords are hashed with `bcrypt`, and `password_hash` is never returned.
- **Resume Uploads:** `POST /api/applications` accepts a single `resume` file (`<= 5 MB`) validated by extension (`.pdf`, `.doc`, `.docx`), MIME type, and binary magic bytes. Files are written to `server/uploads/resumes/` with random UUID names, never served statically, downloaded only by authenticated admins via `GET /api/applications/:id/resume`, and deleted automatically if application validation or DB persistence fails.

---

## Known Limitations

1. **In-Memory Rate Limiting:** Default `express-rate-limit` counters reset on restart and are per-process; use Redis (`rate-limit-redis`) for multi-instance production deployments.
2. **Stateless JWT Logout:** Clearing the `HttpOnly` cookie ends the browser session immediately, while a copied token remains valid until `JWT_EXPIRES_IN` unless backed by a server-side denylist or token-version check.
3. **Local Resume Storage & Malware Scanning:** Local disk storage (`uploads/resumes/`) is intended for single-node/local setups; migrate `storageService.js` to private cloud object storage (S3/GCS) with antivirus scanning for production scale.
4. **Dev Dependency Advisory:** `npm audit --omit=dev` has **0 production vulnerabilities**; dev-only `nodemon` currently pulls `minimatch` with 2 moderate advisories (excluded from production installs via `npm ci --omit=dev`).
