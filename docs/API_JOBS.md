# Phase 6 – Jobs, eligibility and applications

## Recruiter endpoints (RECRUITER only; creating/changing jobs also needs an APPROVED company)
| Method & path | Purpose |
|---|---|
| `POST /api/recruiters/jobs` | Create a job (always starts as `DRAFT`) |
| `GET /api/recruiters/jobs?status&q&page&size` | Own company's jobs with application counts |
| `GET /api/recruiters/jobs/summary` | Dashboard counts: jobs by status, applications by status (every key present, zero-filled) |
| `GET /api/recruiters/jobs/{id}` | One job |
| `PUT /api/recruiters/jobs/{id}` | Edit. **Eligibility criteria are locked once any student has applied** (409); description, openings, salary etc. stay editable |
| `PATCH /api/recruiters/jobs/{id}/status` `{status}` | `DRAFT→PUBLISHED`, `PUBLISHED→CLOSED`, `CLOSED→PUBLISHED` (reopen), `DRAFT/CLOSED→ARCHIVED`. Anything else is 409. Publishing emails placement officers once |
| `DELETE /api/recruiters/jobs/{id}` | Only drafts with no applications |

A job holds: title, description, type, location, work mode, salary range, **minimum CGPA, maximum active backlogs, graduation year, allowed departments (none = all), required and preferred skills**, openings, deadline (must be in the future), and up to 8 ordered recruitment rounds.
Every job is looked up by `(id, companyId)`, so another company's job id returns `404`.

## Student endpoints (STUDENT only)
| Method & path | Purpose |
|---|---|
| `GET /api/students/jobs?q&type&mode&page&size` | Published, not-yet-expired jobs of approved companies, each with **this student's eligibility** |
| `GET /api/students/jobs/{id}` | Job detail + eligibility checks. Drafts/archived are invisible; closed jobs stay visible to students who applied |
| `GET /api/students/eligible-jobs` | Only jobs the server says the student is `ELIGIBLE` for and has not applied to |
| `GET /api/students/jobs/summary` | Open / eligible / applications / shortlisted counts |

### The eligibility engine (`EligibilityService`, the only place that decides)
Rules: job open · deadline · enrolment verified · minimum CGPA · department · graduation year · active backlogs · required skills.
Each rule returns `PASS`, `FAIL` (a known mismatch) or `UNKNOWN` (the student's own data is missing or not yet verified) plus a human-readable reason.
Overall: any `FAIL` → `NOT_ELIGIBLE`; else any `UNKNOWN` → `NOT_VERIFIED`; else `ELIGIBLE`.
`skillMatchPercent` (required skills count double) is advisory and never decides anything. The frontend only displays the result; `POST /api/applications` re-runs the engine.

## Application endpoints
| Method & path | Who | Purpose |
|---|---|---|
| `POST /api/applications` `{jobId}` | student | Apply. `422` with the failing rules if not eligible, `400` without an active resume, `409` if already applied (also enforced by a DB unique key). Records the **resume version** used |
| `GET /api/applications/me` | student | Own applications with history and the actions currently allowed |
| `GET /api/applications/{id}` | student (own) · recruiter (their company's jobs) · admin | Others get `404`. `internalNotes` is never returned to students |
| `PATCH /api/applications/{id}/status` `{status, remarks}` | recruiter / student | See the state machine. Admin gets `403` (monitor only) |

### Status machine (every change appends to `application_history`)
```
Recruiter:  APPLIED → UNDER_REVIEW | SHORTLISTED | REJECTED
            UNDER_REVIEW → SHORTLISTED | REJECTED
            SHORTLISTED → ASSESSMENT | TECHNICAL_INTERVIEW | HR_INTERVIEW | SELECTED | REJECTED
            ASSESSMENT → TECHNICAL_INTERVIEW | HR_INTERVIEW | SELECTED | REJECTED
            TECHNICAL_INTERVIEW → HR_INTERVIEW | SELECTED | REJECTED
            HR_INTERVIEW → SELECTED | REJECTED
Student:    any open stage → WITHDRAWN ;  SELECTED → OFFER_ACCEPTED | OFFER_DECLINED  (accepting marks the student PLACED)
```
Rejecting needs feedback (shown to the student). Repeating a status returns `409` and sends no second email: notifications are keyed by `(application, status)`. Final states (`REJECTED`, `WITHDRAWN`, offer decisions) cannot change.

## Finding and keeping jobs (student, Indeed-style)
All under `/api/students` (STUDENT only). Eligibility is computed on the server for the logged-in student in every response; each job view carries `saved` (bookmarked or not).

| Method and path | What it does |
|---|---|
| `GET /jobs?q&type&mode&sort&minSalary&postedWithinDays&page&size` | Browse open jobs. `sort` = `deadline` (default, soonest first), `newest` or `salary` (highest first). `minSalary` keeps jobs whose top salary is at least that many LPA (0 to 1000). `postedWithinDays` is 1 to 365. Bad values return `400`. |
| `PUT /jobs/{id}/save`, `DELETE /jobs/{id}/save` | Bookmark or un-bookmark a job. Both are idempotent (`204`). Only a published job of an approved company can be newly saved; otherwise `404`. |
| `GET /saved-jobs` | The student's bookmarks, newest first. Jobs that have closed since are still listed (with their real status) so the student can see why they went. |
| `GET /jobs/{id}/similar` | Up to 3 other open jobs sharing required skills (weighted most), the company, the type or the location. Drafts and unapproved companies are never shown. |
| `GET /companies?q&page&size` | Directory of **approved** companies (name or industry search) with their number of open jobs. Internal fields (email domain, review remarks) are never returned. |
| `GET /companies/{id}` | One approved company and the jobs it has open, each with this student's eligibility. Unapproved or unknown company: `404`. |

Recruiter: `POST /api/recruiters/jobs/{id}/duplicate` creates a new **DRAFT** copy of one of the company's own jobs (any status, including archived) with `(copy)` added to the title, skills and rounds carried over. If the original deadline has passed the copy gets a deadline 30 days out. Another company's job id returns `404`. Needs an approved company, like creating a job.

Database: migration `V6__saved_jobs.sql` adds `saved_jobs` (unique per student and job, removed with the student or the job) and an index on `jobs(status, published_at)`.

## Admin
`GET /api/admin/jobs?status&q` (monitor all postings with counts) and `PATCH /api/admin/jobs/{id}/status` (close or archive only; admins cannot publish for a company).

## Frontend
Recruiter: Post a Job (with skill tags, department checkboxes, rounds), Manage Jobs (tabs, search, publish / close / reopen / archive / delete / duplicate), dashboard stats and pipeline chart.
Student: Browse Jobs (search, type / mode / salary / posted filters, sort, result count, New badge, bookmark on every card, eligibility badge, matched/missing skill chips, deadline urgency), Job Detail (rule-by-rule eligibility, Apply, Save, Copy link, Similar jobs), Saved Jobs, Companies directory and company pages, My Applications (stage stepper, timeline, feedback, withdraw / accept / decline), recommended jobs on the dashboard.
Admin: Job Management.
App shell: grouped sidebar, user menu, **Ctrl+K quick navigation**, skeleton loading states, charts, code-split pages.

## Tests
Backend: `EligibilityServiceTest` (17), `JobsAndApplicationsIntegrationTest` (37: saved jobs, sort and filters, similar jobs, company directory, duplicate job, plus approval gate, validation, lifecycle, ownership, criteria lock, browsing, per-student eligibility, applying, status machine, notifications, privacy, summary, admin).
Frontend: save button, saved jobs, companies, company page, route and sidebar guard, job form, tag input, eligibility panel, job detail, browse, my applications, manage jobs, stepper, command palette, user menu, charts, dates.
