# Phase 2 – Authentication API

Base URL (local): `http://localhost:8085`. JSON in/out. Errors always look like:

```json
{ "timestamp": "...", "status": 400, "error": "Bad Request", "message": "Validation failed",
  "fieldErrors": [ { "field": "password", "message": "..." } ] }
```

## Session model
* Login sets two **HttpOnly, SameSite=Strict** cookies: `ch_access` (JWT, 15 min) and `ch_refresh` (opaque, 7 days, path `/api/auth`, rotated on every use). JavaScript can never read them.
* Role and status are re-read from the database on every request, so suspending a user takes effect immediately.
* State-changing requests other than the public auth POSTs need the CSRF header: read the `XSRF-TOKEN` cookie and send it as `X-XSRF-TOKEN`. `GET /api/auth/csrf` makes sure the cookie exists.
* The SPA must send requests with credentials (`axios.defaults.withCredentials = true`).

## Endpoints

| Method & path | Auth | Purpose | Success |
|---|---|---|---|
| `POST /api/auth/register/student` | public | Student sign-up (account starts `PENDING_VERIFICATION`) | 201 |
| `POST /api/auth/register/recruiter` | public | Recruiter + company sign-up (company starts `PENDING`) | 201 |
| `POST /api/auth/verify-email` `{token}` | public | Activate account from email link (idempotent) | 200 |
| `POST /api/auth/resend-verification` `{email}` | public | New verification email (same reply for any address) | 200 |
| `POST /api/auth/login` `{email,password,role?}` | public | Sets cookies, returns the user | 200 |
| `POST /api/auth/refresh` | refresh cookie + CSRF | Rotates refresh token, new access token | 200 |
| `POST /api/auth/logout` | CSRF | Revokes refresh token, clears cookies | 204 |
| `GET /api/auth/me` | logged in | Current user (role, status, companyStatus) | 200 |
| `GET /api/auth/session` | public | Session probe for the SPA: always `200` with `{authenticated, user}` (no failed request when logged out or expired) | 200 |
| `POST /api/auth/change-password` | logged in + CSRF | Verify current password, set new one, sign out other devices | 200 |
| `POST /api/auth/forgot-password` `{email}` | public | Sends reset link (same reply for any address) | 200 |
| `POST /api/auth/reset-password` `{token,password,confirmPassword}` | public | Sets new password, signs out all devices | 200 |
| `GET /api/auth/csrf` | public | Ensures the CSRF cookie exists | 204 |

Status codes: `400` validation / bad or expired token · `401` bad credentials or no session · `403` unverified, suspended, role not allowed or missing CSRF · `409` duplicate email / roll number / company conflict · `423` account locked · `429` rate limited.

## Rules enforced on the server
* Password: 10–64 chars with upper, lower, digit and special; stored as BCrypt (strength 12).
* Registration ignores any `role` field; admin accounts exist only via the `ADMIN_EMAIL`/`ADMIN_PASSWORD` seed.
* Recruiters must use a company email (free providers such as gmail.com are rejected). A second recruiter can join an existing company only from the **same email domain**.
* 5 failed logins lock the account for 15 minutes. Unknown email and wrong password return the same message and take similar time.
* Verification and reset tokens: 256-bit random, only a SHA-256 hash is stored, single use, expiring (24 h / 30 min).
* Reusing an already-rotated refresh token revokes every session of that user.
* Auth POSTs are limited to 10 per minute per IP and path.
* Emails are queued in `email_logs` with a dedupe key and sent asynchronously after the transaction commits.

## Try it (PowerShell)
```powershell
cd backend
.\mvn.ps1 spring-boot:run          # loads backend\.env, runs on :8085
```
With `MAIL_DEV_CONSOLE=true` the verification/reset email is printed in the backend console instead of being sent. Copy the link's `token` into `POST /api/auth/verify-email`.

## Tests
```powershell
cd backend
.\mvn.ps1 test                     # 52 tests: unit + MockMvc integration on the campushire_test database
```
