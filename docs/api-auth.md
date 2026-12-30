# Admin Authentication & Authorization API

This API manages authentication for the single Career Management System administrator using **bcrypt**, **HS256 JWTs**, **HttpOnly cookies**, **Zod validation**, and **rate limiting**.

> **Security Note:** There is intentionally **no public registration endpoint**. The single administrator account is provisioned once via the CLI setup script (`npm run admin:setup`).

---

## Security Architecture

- **Password Storage:** Hashed with `bcrypt` (default `12` salt rounds). `password_hash` is never returned in any API response.
- **Session Storage:** Signed JWT stored exclusively in an `HttpOnly` cookie (`AUTH_COOKIE_NAME`, default `cms_admin_token`). Never returned in JSON or stored in `localStorage`.
- **Cookie Flags:**
  - `HttpOnly`: Always `true`
  - `SameSite`: `lax` by default in local development (`AUTH_COOKIE_SAMESITE=lax`); set `none` only over HTTPS in cross-site production
  - `Secure`: `false` on local HTTP (`NODE_ENV=development` + `SameSite=lax`), automatically `true` in production (`NODE_ENV=production`) or whenever `SameSite=none`
- **CORS:** Explicitly allowlisted origins from `CORS_ORIGIN` with `credentials: true`. Wildcard (`*`) origins are rejected.
- **Rate Limiting:** `POST /api/admin/login` is rate-limited per IP (default `10` requests per `15` minutes), returning `429 Too Many Requests`.

---

## Endpoints

### 1. Admin Login

`POST /api/admin/login`

- **Auth:** Public (rate-limited, Zod-validated)
- **Request Body (`application/json`):**
  ```json
  {
    "email": "admin@example.com",
    "password": "YourStrongPassword!1"
  }
  ```
- **Success Response (`200 OK`):**
  - Sets `Set-Cookie: cms_admin_token=<jwt>; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`
  ```json
  {
    "success": true,
    "statusCode": 200,
    "message": "Login successful.",
    "data": {
      "admin": {
        "id": 1,
        "name": "System Administrator",
        "email": "admin@example.com",
        "role": "ADMIN",
        "isActive": true,
        "createdAt": "2026-12-27T07:00:00.000Z",
        "updatedAt": "2026-12-27T07:00:00.000Z"
      }
    },
    "timestamp": "2026-12-27T07:05:00.000Z"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` — Missing or malformed `email` / `password`
  - `401 Unauthorized` — Invalid email or password
  - `403 Forbidden` — Administrator account is inactive
  - `429 Too Many Requests` — Rate limit exceeded

---

### 2. Get Currently Authenticated Admin

`GET /api/admin/me`

- **Auth:** Required (`authenticateAdmin` + `authorizeAdmin` via `HttpOnly` cookie)
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "statusCode": 200,
    "message": "Authenticated administrator retrieved successfully.",
    "data": {
      "admin": {
        "id": 1,
        "name": "System Administrator",
        "email": "admin@example.com",
        "role": "ADMIN",
        "isActive": true,
        "createdAt": "2026-12-27T07:00:00.000Z",
        "updatedAt": "2026-12-27T07:00:00.000Z"
      }
    },
    "timestamp": "2026-12-27T07:05:05.000Z"
  }
  ```
- **Error Responses:**
  - `401 Unauthorized` — Missing cookie, invalid JWT, expired JWT, or inactive session (clears cookie automatically on invalid/expired token)
  - `403 Forbidden` — Insufficient privileges

---

### 3. Admin Logout

`POST /api/admin/logout`

- **Auth:** Optional (clears cookie regardless of current session state)
- **Success Response (`200 OK`):**
  - Clears `cms_admin_token` cookie (`Expires=Thu, 01 Jan 1970 00:00:00 GMT`)
  ```json
  {
    "success": true,
    "statusCode": 200,
    "message": "Logged out successfully.",
    "data": null,
    "timestamp": "2026-12-27T07:06:00.000Z"
  }
  ```

---

## Testing with Postman

Postman automatically stores and sends `HttpOnly` cookies per domain (`localhost`).

1. **Test protected route without login:**
   - `GET http://localhost:5000/api/admin/me` -> Expect `401 Unauthorized`
2. **Test missing / invalid credentials:**
   - `POST http://localhost:5000/api/admin/login` with `{}` -> Expect `400 Bad Request`
   - `POST http://localhost:5000/api/admin/login` with wrong email or password -> Expect `401 Unauthorized`
3. **Test valid login:**
   - `POST http://localhost:5000/api/admin/login` with JSON body `{ "email": "...", "password": "..." }`
   - Expect `200 OK`, no `password_hash` in JSON, and `cms_admin_token` visible under Postman's **Cookies** tab with `HttpOnly` enabled
4. **Test protected route after login:**
   - `GET http://localhost:5000/api/admin/me` -> Expect `200 OK` returning `{ data: { admin: { ... } } }`
5. **Test invalid / expired cookie:**
   - Open Postman's **Cookies** tab for `localhost`, edit `cms_admin_token` to `invalid.token.value`, and call `GET http://localhost:5000/api/admin/me` -> Expect `401 Unauthorized`
6. **Test logout & post-logout access:**
   - Log in again, then call `POST http://localhost:5000/api/admin/logout` -> Expect `200 OK`
   - Call `GET http://localhost:5000/api/admin/me` -> Expect `401 Unauthorized`
