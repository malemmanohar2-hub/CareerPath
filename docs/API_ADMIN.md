# Phase 5 – Recruiter onboarding and placement-office verification

## Workflow

```
Recruiter registers (company-email only) -> verifies email -> company = PENDING
   -> uploads verification documents (optional but recommended)
   -> placement officers are emailed ("waiting for verification")
Placement officer reviews (documents, domain-vs-website check) -> APPROVE or REJECT (reason required)
   -> recruiter is emailed; APPROVED unlocks job posting (Phase 6 uses RecruiterService.requireApprovedRecruiter)
REJECTED -> recruiter fixes the issues -> "Resubmit" -> PENDING again
APPROVED -> admin can later SUSPEND (reason required) or REJECT; SUSPENDED -> APPROVE reinstates
```
Students: register -> verify email -> enrolment `UNVERIFIED` -> officer VERIFY, or REJECT with a reason the student sees.

## Admin endpoints (ADMIN only; URL rule + `@PreAuthorize`; mutations need CSRF)
| Method & path | Purpose |
|---|---|
| `GET /api/admin/dashboard` | Student / recruiter / company counters |
| `GET /api/admin/students?q&enrollment&status&page&size` | Searchable, filterable, paged list (size capped at 100; `%`/`_` in `q` are stripped) |
| `PATCH /api/admin/students/{profileId}/enrollment` `{decision: VERIFY|REJECT, remarks}` | Reject needs `remarks`; the student is emailed |
| `PATCH /api/admin/users/{userId}/status` `{status: ACTIVE|SUSPENDED, reason}` | Suspension ends all sessions immediately; cannot target yourself |
| `GET /api/admin/recruiters?q&status&page&size` | Recruiters with their company status |
| `PATCH /api/admin/recruiters/{id}/approval` `{decision: APPROVE|REJECT, remarks}` | Acts on the recruiter's company |
| `GET /api/admin/companies?q&status&page&size` | Companies with recruiter and document counts |
| `PATCH /api/admin/companies/{id}/status` `{status: APPROVED|REJECTED|SUSPENDED, remarks}` | Non-approvals need `remarks` |
| `GET /api/admin/companies/{id}/documents` and `.../documents/{docId}/file?inline=` | Review uploaded documents |

Rules enforced on the server: a company cannot be approved until at least one of its recruiters has verified an email; deciding the same status twice returns `409`; every decision is written to `audit_logs` with the acting admin; decision emails use a per-decision dedupe key so repeated clicks never double-send.

## Recruiter endpoints (RECRUITER only; company always derived from the login)
| Method & path | Purpose |
|---|---|
| `GET /api/recruiters/me` | Profile, company, `canPostJobs`, onboarding checklist |
| `PUT /api/recruiters/me` | Name, phone, designation |
| `PUT /api/recruiters/company` | Website, industry, size, HQ, description. **Name and email domain cannot be changed** (identity fields); status cannot be set here. Blocked while suspended |
| `POST /api/recruiters/company/resubmit` | Only for a REJECTED company |
| `GET/POST /api/recruiters/company/documents`, `DELETE .../{id}`, `GET .../{id}/file` | Verification documents: PDF/PNG/JPEG by file signature, 5 MB, 10 per company, random storage name, deletable only while pending, other companies get `404` |
| `GET /api/recruiters/company/document-types` | Allowed document types |

> The company record itself is created at registration (`POST /api/auth/register/recruiter`); the recruiter completes and maintains it here, so there is no separate `POST /api/recruiters/companies`.

## Also in this phase
* `GET /api/auth/session`: always answers `200` (`{authenticated, user}`), so the SPA's first load never produces a failed-request message in the browser console, even when the access token has expired (the SPA then silently refreshes).
* Database migration `V3__verification_workflow.sql` (review columns on companies and student profiles, document filename).

## Tests
Backend `AdminAndRecruiterIntegrationTest` (21 tests): authorization matrix for every role, CSRF, dashboard counts, search/filter/pagination cap, enrolment verify/reject, suspension (login blocked, live token dead, refresh revoked), the full approve / reject / resubmit / suspend workflow, notification emails and audit log, document upload security and ownership.
Frontend: recruiter verification page, student management page, company profile page, document list, paged-query hook, status helpers.
