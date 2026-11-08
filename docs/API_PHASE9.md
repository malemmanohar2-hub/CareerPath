# Phase 9 – Analytics, reports, announcements, drives, settings, audit log, candidate search

All `/api/admin/**` endpoints are **ADMIN only**, all `/api/recruiters/**` are **RECRUITER only**, all `/api/students/**` are **STUDENT only**. State-changing calls need the CSRF header. Run `docs/SECURITY.md` for the automated proof of these rules.

## Placement analytics (admin)
`GET /api/admin/analytics`: every figure is one aggregate query.

| Field | Meaning |
|---|---|
| `students`, `verifiedStudents`, `placedStudents`, `placementRate` | Placement rate is **placed ÷ verified students**, in percent to one decimal |
| `companiesApproved`, `jobsPublished`, `applications`, `offersTotal` (drafts excluded), `offersAccepted`, `interviewsUpcoming` | Headline counts |
| `packages` | `{count, average, median, highest, lowest}` in LPA over accepted offers (all zero when there are none) |
| `byDepartment` | Verified students, placed, rate per department |
| `byCompany` | Top 10 approved companies by hires: jobs, applications, offers, hires, average package |
| `applicationsByStatus`, `offersByStatus` | Every status present, zero-filled |
| `trend` | Last six calendar months: applications and placements (accepted offers) |
| `topSkills` | Required skills most in demand across published jobs |

`placedStudents` includes students who accepted before formal offers existed, so it can be higher than `offersAccepted`.

## Hiring analytics (a company)
`GET /api/recruiters/analytics`: only the caller's own company.
`funnel` counts **distinct applications that ever reached** a stage (read from the status history, so a candidate rejected after an interview still counts as interviewed): Applied, Shortlisted, Interviewed (assessment or technical or HR), Selected, Joined. Also `shortlistRate`, `offerAcceptRate` (accepted ÷ answered), per-job rows, offers by status, and applications per week for the last eight weeks.

## Reports (admin)
| Method & path | |
|---|---|
| `GET /api/admin/reports` | The seven report types |
| `GET /api/admin/reports/{type}?format=xlsx\|csv\|pdf&department&graduationYear` | Download. `type`: `students`, `placed-students`, `department-summary`, `companies`, `jobs`, `applications`, `offers` |

- **Excel** is a real `.xlsx` (header row bold and frozen, numbers stored as numbers, text never as a formula). **CSV** has a UTF-8 byte-order mark so Excel shows non-English names correctly. **PDF** is a landscape table with the header repeated on every page.
- **Spreadsheet-injection protection:** a CSV cell that starts with `=`, `+`, `-` or `@` is prefixed with an apostrophe, so a student whose name is a formula can never run code when an officer opens the file.
- Capped at 20,000 rows. Sent as a download with `Cache-Control: no-store`. **Every export is written to the audit log** (`REPORT_EXPORTED`).

## Announcements
| Method & path | |
|---|---|
| `GET /api/announcements` | Any logged-in role: current notices addressed to them, pinned first. The office sees all current notices |
| `GET/POST /api/admin/announcements`, `PUT/DELETE /api/admin/announcements/{id}` | Manage. `audience` is `ALL`, `STUDENTS` or `RECRUITERS`; optional future `expiresAt`; no `<` or `>` |

Creating one sends an **in-app notification** to everyone addressed (no email, so a notice board never floods mailboxes). Editing does not re-notify.

## Placement drives
`GET/POST /api/admin/drives`, `PUT/DELETE /api/admin/drives/{id}`, `GET/PUT /api/admin/drives/{id}/jobs` (replaces the set of attached jobs). Each drive reports its `jobs`, `applications` and `offersAccepted`. Deleting a drive keeps its jobs. `GET /api/drives/upcoming` (any role) lists planned or ongoing drives that have not ended.

## Preparation resources
`GET /api/resources?category&q&page&size` (any role). `POST/PUT/DELETE /api/admin/resources` (admin). The link must be `http://` or `https://` (anything else, such as `javascript:`, is refused). Categories: `GENERAL`, `APTITUDE`, `CODING`, `INTERVIEW`, `RESUME`, `COMPANY_PREP`.

## System settings
`GET /api/admin/settings`, `PUT /api/admin/settings {values:{key:"value"}}`. Only keys the application really uses can be read or changed, and a bad value anywhere means nothing is saved.

| Key | Type | Effect |
|---|---|---|
| `registration.students.open` | boolean | When off, `POST /api/auth/register/student` answers 403 |
| `registration.recruiters.open` | boolean | When off, company registration answers 403 |
| `applications.max_per_student` | 0 to 100 | Limit on a student's **active** applications (ended ones do not count). 0 = no limit |
| `institution.name`, `placement.season` | text | Shown in the app |
| `site.banner` | text ≤ 300 | A notice shown at the top of every page |

`GET /api/public/settings` (no login) returns the institution name, season, banner and whether sign-ups are open. Only the values that differ from their default are stored.

## Placement calendar and audit log (admin)
- `GET /api/admin/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD` (at most 100 days): drives, interviews, job deadlines and offer deadlines in time order.
- `GET /api/admin/audit?action&entityType&actor&from&to&page&size`: newest first; `actor` matches name or email (a `%` is not a wildcard); `to` includes that whole day. `GET /api/admin/audit/actions` lists the actions seen so far.
- `GET /api/admin/applications?status&q&page&size`: every application across companies.

## Candidate search (recruiter, approved company only)
Privacy first. Only students who are **verified, active, not yet placed and have not switched search off** can be found. **No email, phone or resume is ever returned.** An opted-out student looks exactly like a student that does not exist (404).

| Method & path | |
|---|---|
| `GET /api/recruiters/candidates?q&skills=Java,SQL&department&minCgpa&graduationYear&maxBacklogs&page&size` | `skills` is case-insensitive and the student must have **all** of them. Best CGPA first. Looks at up to 2,000 matches |
| `GET /api/recruiters/candidates/{profileId}` | Profile for review (skills, projects, internships, certifications, public links). **Each view is audited** (`CANDIDATE_VIEWED`) |
| `POST /api/recruiters/candidates/{profileId}/invite {jobId, message?}` | Notifies and emails the student to apply. One invitation per student per job. 409 if already invited, already applied or the job is closed; 404 if the job is another company's. Audited (`CANDIDATE_INVITED`) |
| `GET/PUT /api/students/visibility {searchable}` | The student's own switch (on by default) |

## New audit actions
`REPORT_EXPORTED`, `ANNOUNCEMENT_CREATED/UPDATED/DELETED`, `DRIVE_CREATED/UPDATED/DELETED`, `DRIVE_JOBS_SET`, `RESOURCE_CREATED/UPDATED/DELETED`, `SETTINGS_UPDATED`, `CANDIDATE_VIEWED`, `CANDIDATE_INVITED`, `SEARCH_VISIBILITY_ON/OFF`, `BEST_FIT_VIEWED`, `LEADERBOARD_OPT_IN/OUT`.
