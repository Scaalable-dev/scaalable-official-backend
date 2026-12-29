# Security Audit & Code Quality Report

**Project:** Career Management System Backend  
**Audit Date:** 2026-12-27  
**Scope:** Full backend review across Phases 0–7 (Express config, auth/JWT/cookies, CORS, SQL/MySQL, Zod validation, Multer uploads & storage, rate limiting, error handling, logging, dependencies, and code quality).

> **Disclaimer:** Security is an ongoing process, not a binary state. Passing this audit reduces known risk surfaces significantly, but no application can be declared permanently or "perfectly" secure. Regular dependency updates, infrastructure hardening, and ongoing security testing remain essential before and after production deployment.

---

## 1. Security Issues Discovered & Fixes Implemented

| ID | Area | Severity | Issue Discovered | Fix Implemented |
| :--- | :--- | :---: | :--- | :--- |
| **SEC-01** | File Upload Security | **High** | `uploadMiddleware.js` validated file extension and client-supplied HTTP `Content-Type`, allowing spoofed HTML/JS/binary payloads renamed to `.pdf` with `Content-Type: application/pdf`. | Added binary magic-byte signature verification ([`hasValidResumeSignature`](../server/src/middleware/uploadMiddleware.js)) validating `%PDF-`, OLE2 `.doc`, and ZIP/OOXML `.docx` headers and rejecting 0-byte files before saving to storage. |
| **SEC-02** | Rate Limiting / DoS | **High** | Public `POST /api/applications` (accepting up to 5 MB multipart uploads + DB writes) had no dedicated rate limiter, exposing disk/memory exhaustion risk. | Added [`applicationRateLimiter`](../server/src/middleware/rateLimiter.js) (`APPLICATION_RATE_LIMIT_*`, default 15/15 min) mounted **before** `uploadResume` so abusive uploads are rejected prior to Multer buffering. |
| **SEC-03** | JWT / Env Management | **Medium** | Startup only warned if `JWT_SECRET` was empty and did not validate minimum entropy (`>= 32` chars) or halt production boot on weak/missing secrets. | Added [`getSecurityConfigIssues`](../server/src/config/env.js) checking `JWT_SECRET` presence and minimum 32-character length; `server.js` now aborts startup in `NODE_ENV=production` if insecure. |
| **SEC-04** | Reverse Proxy & Global Throttling | **Medium** | No configurable `trust proxy` setting (breaking per-IP rate limiting behind Nginx/Cloudflare/ALB) and no baseline global `/api` rate limiter. | Added `TRUST_PROXY` env configuration in `env.js`/`app.js` and baseline [`apiRateLimiter`](../server/src/middleware/rateLimiter.js) (`API_RATE_LIMIT_*`, default 200/15 min) on `/api`. |
| **SEC-05** | Database Error Handling | **Medium** | Additional MySQL errors (`ER_DATA_TOO_LONG`, `ER_BAD_NULL_ERROR`, `ER_CHECK_CONSTRAINT_VIOLATED`, `ER_TRUNCATED_WRONG_VALUE`, `ER_LOCK_WAIT_TIMEOUT`, `ER_CON_COUNT_ERROR`) fell through to generic `500` responses. | Extended [`errorHandler.js`](../server/src/middleware/errorHandler.js) to map data/constraint errors cleanly to `400` and lock/connection-limit errors to `503` without exposing raw internals. |
| **SEC-06** | Response Caching | **Low** | Authenticated admin endpoints (`/api/admin/me`, `/api/admin/login`, `/api/admin/logout`, `/api/admin/dashboard`) did not explicitly set `Cache-Control: no-store`. | Added `Cache-Control: no-store` in [`authenticateAdmin`](../server/src/middleware/auth.middleware.js) and [`auth.controller.js`](../server/src/controllers/auth.controller.js). |
| **DEP-01** | Dependencies (`npm audit`) | **Moderate (Dev-Only)** | `npm audit --omit=dev` reported **0 production vulnerabilities**. Full audit reported 2 moderate vulnerabilities in `minimatch` (`7.0.0–11.0.7`) pulled exclusively via devDependency `nodemon@3.1.14` (`GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`). | Verified zero production dependency impact (`npm ci --omit=dev` excludes `nodemon`). Tracked as a remaining dev-tooling item until upstream `nodemon` updates `minimatch`. |

---

## 2. Audit Checklist Summary (18 Areas)

1. **Authentication & Authorization:** Single-admin model enforced; no public registration route; all admin endpoints guarded by `authenticateAdmin` + `authorizeAdmin` (`401` unauthenticated, `403` non-admin role).
2. **JWT Handling:** Signed/verified with explicit `HS256` algorithm allowlist (`algorithms: ['HS256']`), `type: 'admin_access'` claim check, expiration & invalid-token rejection (`401`) with automatic cookie clearing.
3. **Password Hashing:** `bcrypt` (`12` salt rounds); constant-time dummy compare on unknown email; `password_hash` never selected on session lookups or returned in any response.
4. **Cookie Security:** `HttpOnly: true`, `Path: '/'`, `SameSite: lax` (configurable), `Secure: true` automatically in production or when `SameSite=none`, matched options on `clearCookie`.
5. **CORS Configuration:** Explicit origin allowlist from `CORS_ORIGIN` with `credentials: true`; wildcard (`*`) rejected; unauthorized origins receive `403`.
6. **SQL Injection Protection:** 100% parameterized queries (`?`), strict allowlists for `ORDER BY` columns and directions, escaped `LIKE` wildcards (`ESCAPE '\\'`), validated `DB_NAME` identifier in `setupDb.js`.
7. **Input Validation:** Strict Zod schemas on all `body`, `params`, and `query` inputs across Auth, Jobs, Applications, and Queries; HTML tags & control characters stripped on contact query inputs; honeypot spam trap.
8. **File Upload Security:** Extension + MIME + magic-byte signature validation, 5 MB limit, UUID filenames, strict path-traversal guard (`resolveSafeLocalPath`), automatic rollback deletion on failure, no static serving.
9. **Resume Download Authorization:** Admin-only streaming via `GET /api/applications/:id/resume` with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`.
10. **Rate Limiting:** Layered limiters for `/api` (baseline), `/api/admin/login`, `/api/applications`, and `/api/queries`.
11. **Error Handling:** Centralized `errorHandler` + `notFoundHandler`, safe MySQL error mapping, stack traces hidden in production, uploaded resume rollback on failure.
12. **Sensitive Data Exposure:** Zero `password_hash`, zero private filesystem paths, zero raw DB credentials in logs or API responses; public endpoints return minimal confirmation payloads and omit `admin_id`.
13. **Environment Variable Management:** All secrets & DB credentials loaded via `dotenv`, `.env` gitignored, `.env.example` sanitized, production startup fails fast on missing/weak `JWT_SECRET`.
14. **Database Connection Handling:** Shared `mysql2/promise` pool, guaranteed `connection.release()` in `finally`, transactional `deleteJob` preserving applications (`job_id = NULL`), idempotent graceful shutdown.
15. **API Access Permissions:** Verified via automated 19-endpoint public-access denial matrix and non-admin `403` role test in `tests/security.test.js`.
16. **Pagination & Filtering:** Bounded `page` (`1–10000`) and `limit` (`1–100`), consistent pagination metadata via shared `utils/pagination.js`.
17. **Logging:** `morgan` (`dev`/`combined`) does not log `Cookie` or `Authorization` headers; DB errors log safe error codes instead of raw auth error strings.
18. **Dependency Vulnerabilities:** `0` vulnerabilities in production dependencies (`npm audit --omit=dev`).

---

## 3. Code Quality Refactorings Completed

- **Removed dead code & deduplicated validators:** Replaced the unused Phase 0 `common.validator.js` with shared Zod helpers (`createPositiveIdParam`, `optionalPositiveIntQuery`, `optionalQueryString`, `optionalEnumQuery`, `optionalDateQuery`, `createSortByQuery`, `sortOrderQuery`, `isValidIsoDate`, `sanitizeSingleLine`, `sanitizeMultiline`) reused across `jobValidator.js`, `applicationValidator.js`, and `queryValidator.js`.
- **Deduplicated pagination & SQL LIKE escaping:** Extracted `escapeLikePattern`, `parsePagination`, and `buildPaginationMeta` into [`src/utils/pagination.js`](../server/src/utils/pagination.js) and removed duplicate implementations from `jobService.js`, `applicationService.js`, and `queryService.js`.
- **Checked schema indexes:** Verified all existing queries align with `database/schema.sql` indexes (`uq_admins_email`, `idx_jobs_status_created_at`, `idx_applications_job_status`, `idx_queries_status_created_at`, `idx_application_notes_app_created`).

---

## 4. Remaining Risks & Production Recommendations

1. **In-Memory Rate Limiting:** `express-rate-limit` currently uses in-memory storage, which resets on process restart and does not synchronize across multiple horizontally scaled Node instances. **Recommendation:** Back `express-rate-limit` with a shared Redis store (`rate-limit-redis`) when running multiple instances.
2. **Stateless JWT Revocation Before Expiry:** Clearing the `HttpOnly` cookie logs out the browser cleanly, but a stolen JWT remains cryptographically valid until `JWT_EXPIRES_IN` expires. **Recommendation:** Keep `JWT_EXPIRES_IN` short (e.g., `4h`–`12h`) or add a token version / Redis denylist if immediate server-side revocation is required.
3. **CSRF Protection for Cross-Site Deployments:** With `SameSite=Lax` (same-site frontend & API), state-changing `POST`/`PUT`/`PATCH`/`DELETE` requests are strongly mitigated against CSRF. **Recommendation:** If deploying frontend and API on different top-level domains requiring `SameSite=None; Secure`, add double-submit CSRF token protection or strict `Origin` header validation on state-changing requests.
4. **Antivirus / Malware Scanning for Resumes:** Magic-byte validation verifies file format headers, not embedded PDF JavaScript or Office macros. **Recommendation:** Scan uploaded resumes asynchronously (e.g., ClamAV or cloud object-storage malware scanning) and migrate `storageService.js` to private S3/GCS with server-side encryption (SSE-KMS).
5. **Local MySQL Live Execution:** Complete `npm run db:setup`, `npm run db:verify`, `npm run admin:setup`, `npm run test:db`, and live `GET /api/health/db` verification once your MySQL 8 instance is running.
6. **Production Transport & Secrets:** Always terminate TLS/HTTPS at your reverse proxy, set `NODE_ENV=production`, `TRUST_PROXY=1`, generate a fresh 64-byte `JWT_SECRET`, install with `npm ci --omit=dev`, and schedule regular `npm audit --omit=dev` checks in CI.
7. **Dev Dependency (`nodemon` / `minimatch`):** Monitor `nodemon` releases (or use Node's built-in `node --watch src/server.js`) to eliminate the dev-only moderate advisory in `minimatch`.

---

## 5. Phase 9 Verification Notes

- Upgraded full automated test suite to **Jest + Supertest** across 6 test files (`auth`, `jobs`, `applications`, `queries`, `dashboard`, `security`) backed by an isolated `career_management_test` safety guard (`NODE_ENV === 'test'` + `_test` suffix check).
- Verified `.gitignore` strictly excludes `.env`, `.env.*` (allowing only `.env.example` and `.env.test.example`), `uploads/*`, `node_modules/`, keys/certificates, and log files.

