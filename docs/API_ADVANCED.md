# Advanced features — contract

Paths are under `/api`. Errors use the usual `ApiError` shape. All read-only unless stated; every response is built from data the platform already holds (no external AI service).

## 1. Job match and skill gap (STUDENT)

`GET /students/jobs/{id}/match` (any job the student can see) →
```json
{ "jobId": 3, "score": 72,
  "verdict": "STRONG" | "GOOD" | "PARTIAL" | "LOW",
  "matched":  [ { "name": "Java", "required": true } ],
  "missing":  [ { "name": "Spring Boot", "required": true } ],
  "bonus":    [ { "name": "Docker", "required": false } ],
  "eligibility": "ELIGIBLE" | "NOT_ELIGIBLE" | "NOT_VERIFIED",
  "headline": "You match 4 of 6 required skills.",
  "tips": [ "Add Spring Boot to your skills once you have used it in a project.", "…" ],
  "practiceTopics": [ "Coding & Technical" ] }
```
Score = 70% required-skill coverage + 20% preferred-skill coverage + 10% eligibility (all-or-nothing), 0–100 integer; a job with no listed skills scores on eligibility alone and says so in `headline`. `verdict`: ≥80 STRONG, ≥60 GOOD, ≥35 PARTIAL, else LOW. Skills compare case-insensitively on the platform's canonical skill names (reuse the student's skill list and the job's `JobSkill`s). `tips` are 0–4 plain sentences (missing required skills first, then profile gaps such as no resume or no projects). `practiceTopics` come from the missing skills (technical → "Coding & Technical", otherwise "Quantitative Aptitude"/"Logical Reasoning"/"Verbal Ability" by simple keyword rules) and may be empty.

`GET /students/insights/skills` →
```json
{ "openJobs": 6, "yourSkillCount": 7,
  "inDemand": [ { "skill": "Java", "jobs": 4, "have": true } ],
  "gaps":     [ { "skill": "Docker", "jobs": 3 } ],
  "strengths":[ { "skill": "Python", "jobs": 2 } ] }
```
`inDemand`: up to 10 skills most required or preferred across PUBLISHED jobs with a future deadline, descending by `jobs`; `gaps` = top 5 of them the student lacks; `strengths` = top 5 the student has.

## 2. Resume fit against a job (STUDENT)

Extend the existing `GET /students/resume/{id}/analysis` with an optional `?jobId=` parameter. Without it the response is unchanged. With it the response gains
```json
"jobFit": { "jobId": 3, "jobTitle": "Backend Engineer", "company": "Nimbus Labs", "score": 64,
            "keywordsFound": ["Java","SQL"], "keywordsMissing": ["Spring Boot","Docker"], "advice": ["…"] }
```
Keywords = the job's required + preferred skills plus up to 10 distinctive words from the job title/description (ignoring stop-words); "found" means present in the resume's extracted text (case-insensitive, whole word). Unknown job → 404; a job the student cannot see → 404.

## 3. Calendar export (.ics)

All roles, cookie-authenticated, `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: attachment`, RFC 5545 CRLF lines, folded at 75 octets, escaped text, UTC times, stable `UID`s (`{kind}-{id}@campushire`), a 15-minute `VALARM` on interviews and exams.

- `GET /calendar/me.ics` — everything upcoming (and the last 7 days) the caller is part of: interviews (student/recruiter), exam windows (a student's assigned exams; a recruiter's exams; admin none), upcoming placement drives (all roles).
- `GET /interviews/{id}/calendar.ics` — one interview, participants only (others 404). Includes the join link (`{FRONTEND_URL}/call/{id}` for ONLINE interviews without an external link, else the meeting link) in `DESCRIPTION` and `URL`.

## 4. Verified placement certificate

Migration `V9__placement_credentials.sql`: table `placement_credentials` (`id`, `code` VARCHAR(24) UNIQUE random URL-safe, `offer_id` UNIQUE FK, `student_id`, `issued_at`).

`POST /students/offers/{id}/certificate` — the student's own ACCEPTED offer only (otherwise 409 "Only an accepted offer can be certified"; others' offers 404). Idempotent: returns the existing credential if there is one.
`GET /students/certificates` → `[ CertificateView ]` for the student's accepted offers (without creating anything).

`CertificateView` = `{ "code":"…", "studentName":"…", "college":"…", "department":"…", "company":"Nimbus Labs", "role":"Backend Engineer", "packageLpa": 6.5 | null, "joiningDate": "2026-07-01" | null, "issuedAt":"…", "verifyUrl":"{FRONTEND_URL}/verify/{code}" }`. `packageLpa` is included only in the student's own listing, never on the public one.

Public, unauthenticated (add to the permit-all rules, GET only): `GET /public/verify/{code}` → `{ "valid": true, "studentName":"…", "college":"…", "department":"…", "company":"…", "role":"…", "issuedAt":"…" }` — 404 `{message:"This certificate could not be verified."}` for an unknown/malformed code. No package, email, phone or ids. A simple in-memory limiter allows 30 lookups per minute per client IP (429 afterwards). Responses carry `Cache-Control: no-store`.

---

## Frontend-only features (no API)

- **Installable app (PWA):** `manifest.webmanifest` (name CampusHire, standalone, theme colour from the navy palette, 192/512 PNG icons plus a maskable one), a service worker (`public/sw.js`) that precaches the built shell, serves hashed assets cache-first, navigations network-first with an offline fallback page, and **never** caches `/api/*`. Register only in production builds. An "Install app" entry in the user menu appears when `beforeinstallprompt` fires.
- **Desktop alerts:** opt-in switch in Email notifications settings ("Show desktop alerts when CampusHire is in the background"); uses the Notification API, remembered in localStorage; a live notification shows an OS notification only while the tab is hidden; clicking focuses the tab and opens the link.
- **Achievements:** streaks and badges for practice (First practice, 5 sessions, 80%+ score, perfect score, all four topics tried, 3-day streak, 7-day streak) computed from the local practice history; shown on the Practice page and the student dashboard, with a one-time celebration when a new badge is earned.
