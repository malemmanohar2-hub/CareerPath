# CampusHire â€“ Architecture

## 1. Overview

```
 React SPA (Vite, Tailwind)  --HTTPS/JSON-->  Spring Boot REST API  --JDBC-->  MySQL 8 (localhost)
        :5174                                      :8085                          :3306 / campushire
                                                      |
                                                      +--> Private file storage (../storage, not web-served)
                                                      +--> SMTP / Gmail (async, retried, logged)
```

Two independent projects: `frontend/` and `backend/`. They talk only through the REST API.

## 2. Backend layering (`com.campushire`)

| Package | Responsibility |
|---------|----------------|
| `config` | Security, CORS, async executor, OpenAPI, properties |
| `controller` | HTTP only: validate input, call service, map to DTO |
| `service` | Business rules, transactions, eligibility engine |
| `repository` | Spring Data JPA interfaces |
| `entity` | JPA entities (match Flyway schema; `ddl-auto=validate`) |
| `dto` / `mapper` | Request/response objects; entities are never returned directly |
| `security` | JWT filter, user principal, ownership checks |
| `exception` | Global `@RestControllerAdvice`, uniform error body |
| `validation` | Custom validators (password strength, PDF check, college email) |
| `notification` | Email templates, async sender, retry, dedupe |
| `scheduler` | Interview reminders, email retry, token cleanup |

## 3. Security design

| Concern | Decision |
|---------|----------|
| Passwords | BCrypt (strength 12) |
| Auth | Short-lived JWT access token (15 min) in an HttpOnly, Secure, SameSite=Strict cookie + rotating refresh token (7 days), stored hashed in `refresh_tokens`. Logout revokes server-side. |
| CSRF | Cookie-based auth, so CSRF protection stays on (double-submit token header) |
| Roles | Set only by the server at registration. Admin accounts are seeded or created by an existing admin, never self-registered. |
| Authorization | `@PreAuthorize` per endpoint + ownership checks in services (a recruiter only sees applicants of their own company's jobs) |
| Brute force | Per-account lockout (`failed_login_count`, `locked_until`) + per-IP Bucket4j rate limit |
| Tokens | Verification/reset tokens are random 256-bit, stored as SHA-256 hash, single use, expiring |
| Files | PDF only (magic-bytes check, not extension), 5 MB cap, random storage key, served only through an authorized endpoint |
| Secrets | Environment variables / `.env`, never committed or logged |
| Audit | Admin and status-changing actions written to `audit_logs` |

## 4. Core workflows

**Application status machine** (enforced in `ApplicationService`, every change writes `application_history`):

```
APPLIED -> UNDER_REVIEW -> SHORTLISTED -> ASSESSMENT -> TECHNICAL_INTERVIEW -> HR_INTERVIEW -> SELECTED -> OFFER_ACCEPTED
   \__________________\______________\___________\______________\_____________\--> REJECTED
SELECTED -> OFFER_DECLINED ;  any open state -> WITHDRAWN (student)
```

**Eligibility engine** (server-side, returns reasons): CGPA, department, graduation year, active backlogs, required skills, deadline, job `PUBLISHED`. Result is `ELIGIBLE`, `NOT_ELIGIBLE` (with failing rules) or `UNVERIFIED` (profile incomplete or enrollment not verified).

**Recruiter onboarding:** register -> verify email -> company `PENDING` -> placement officer approves -> recruiter can post jobs.

**Advisory scoring:** weighted criteria per job (`review_criteria`), auto-score plus a human-readable reason per criterion, recruiter may override with a reason. Scores never change status automatically.

## 5. REST API surface (per prompt section 20)

Common conventions: base `/api`, JSON, pagination `?page=0&size=20&sort=...`, error body
`{ "timestamp", "status", "error", "message", "fieldErrors": [...] }`.

| Module | Endpoints |
|--------|-----------|
| Auth | `POST /auth/register/student`, `/auth/register/recruiter`, `/auth/login`, `/auth/logout`, `/auth/refresh`, `/auth/verify-email`, `/auth/forgot-password`, `/auth/reset-password` |
| Students | `GET/PUT /students/me`, `POST /students/resume`, `GET /students/resume/{id}`, `POST/PUT/DELETE /students/projects`, `GET /students/eligible-jobs` |
| Recruiters | `GET /recruiters/me`, `POST /recruiters/companies`, `GET /recruiters/applications`, `GET /recruiters/candidates/{id}`, `POST /recruiters/jobs`, `PUT /recruiters/jobs/{id}` |
| Applications | `POST /applications`, `GET /applications/me`, `GET /applications/{id}`, `PATCH /applications/{id}/status` |
| Interviews | `POST /interviews`, `GET /interviews/me`, `PUT /interviews/{id}` |
| Notifications | `GET /notifications`, `PATCH /notifications/{id}/read` |
| Mock interview coach | `POST/GET /students/mock-interviews`, `GET/DELETE /students/mock-interviews/{id}`, `POST /students/mock-interviews/{id}/answers`, `POST /students/mock-interviews/{id}/finish` (contract: `docs/API_MOCK_INTERVIEW.md`) |
| Best-fit candidates | `GET /recruiters/jobs/{id}/best-fit?limit&minScore` (approved recruiters; invites reuse `POST /recruiters/candidates/{profileId}/invite`; contract: `docs/API_BEST_FIT_LEADERBOARD.md`) |
| Leaderboard (opt-in) | `GET /students/leaderboard?scope=college\|department&period=week\|all`, `PUT /students/leaderboard/opt-in` (contract: `docs/API_BEST_FIT_LEADERBOARD.md`) |
| Admin | `GET /admin/dashboard`, `/admin/students`, `/admin/recruiters`, `PATCH /admin/recruiters/{id}/approval`, `GET /admin/reports` |

## 6. Frontend structure

```
src/
  assets/  components/  layouts/  pages/{auth,student,recruiter,admin}/
  routes/  services/ (axios)  hooks/  context/ (AuthContext)  utils/  styles/
```
Route guards read the role from the server-validated session (`GET /auth/me`), never from local storage alone.

## 7. Build phases

| Phase | Scope | Status |
|-------|-------|--------|
| 1 | Architecture, database design | done |
| 2 | Spring Boot setup + authentication | done (52 tests passing) |
| 3 | React shell + shared UI | done (22 frontend tests passing) |
| 4 | Student profile, resume, projects, skills + dashboard | done |
| 5 | Recruiter onboarding + admin verification | done (106 backend / 91 frontend tests passing) |
| 6 | Jobs, eligibility engine, applications + UI polish | done (152 backend / 178 frontend tests passing) |
| 7 | Resume review + shortlisting | done (candidate review page, advisory match scores with per-job criteria, comparison, bulk shortlisting, audited resume access |
| 8 | Email + interviews + offers | done (281 backend / 409 frontend tests passing): in-app notifications, interview scheduling + calendar, dark mode, offers (publish / accept / decline / withdraw / expire + PDF summary), reliable email (retry with backoff, HTML layout, delivery monitoring) |
| 9 | Analytics, reports, announcements, drives, calendar, audit log, settings, candidate search | done: see docs/API_PHASE9.md |
| 10 | Security testing + deployment | done (368 backend / 749 frontend tests passing): route-by-route security audit, production profile, Docker Compose + Caddy, backups, CI. See docs/SECURITY.md and docs/DEPLOYMENT.md |
