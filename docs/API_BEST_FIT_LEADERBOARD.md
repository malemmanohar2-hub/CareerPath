# CampusHire Best-fit candidates and student leaderboard — contract

Two features. Errors use the usual `ApiError` shape (`message`, `fieldErrors`). Every state-changing call needs the CSRF header like the rest of the API. Wrong role is `403`, anonymous is `401`.

---

# Part 1. Best-fit candidates (RECRUITER)

`GET /api/recruiters/jobs/{jobId}/best-fit?limit=25&minScore=0` — RECRUITER role (`/api/recruiters/**`) and an **approved** company (`recruiterService.requireApprovedRecruiter`, so an unapproved company gets `403` exactly like candidate search). It ranks the students a company could invite for one of its jobs. Invitations themselves use the **existing** `POST /api/recruiters/candidates/{profileId}/invite {jobId, message?}` (docs/API_PHASE9.md); nothing about invitations is duplicated.

## Rules

- The job must belong to the caller's company, otherwise `404 Job not found.` (same as invite).
- The invite endpoint only accepts a job that is `PUBLISHED` with an application deadline in the future, so best-fit mirrors it: any other job answers `409 Best-fit candidates are available for published jobs that are still open for applications.` (the UI shows this as the "job not published" state). `DRAFT` is not allowed because a draft cannot be invited to.
- `limit` 1..50 (default 25) and `minScore` 0..100 (default 0). Anything outside the range, or not a number, is `400` (`fieldErrors` names the parameter). Nothing is silently clamped.
- Who can appear: exactly the students candidate search can show (`CandidateService.visible()`, one shared rule): enrolment `VERIFIED`, account `ACTIVE`, search visibility on, not `PLACED`. The scan cap is the same as candidate search (2 000 matching students, best CGPA first); `scanned` is how many students were looked at.
- Privacy: only what candidate search already shows plus the score. Never email, phone, resume, roll number or the student's user id. `profileId` is the same id the candidate detail endpoint takes.
- **Audit**: every request writes one `BEST_FIT_VIEWED` entry (`entityType JOB`, `entityId = jobId`), like `CANDIDATE_VIEWED`.

## Response `200`

```json
{ "jobId": 12, "jobTitle": "Backend Engineer", "generatedAt": "2026-11-08T10:15:00Z", "scanned": 148,
  "items": [ { "profileId": 31, "name": "Ananya Iyer", "department": "Information Technology", "graduationYear": 2026, "cgpa": 8.9,
               "score": 92, "verdict": "STRONG", "matchedSkills": ["Java", "Spring Boot"], "missingSkills": ["Docker"],
               "eligible": true, "alreadyApplied": false, "alreadyInvited": false } ] }
```

Ordered by `score` desc, then `cgpa` desc (missing CGPA last), then `name` (case-insensitive), then `profileId`. `items` holds at most `limit` students whose `score >= minScore`.

## Score and verdict (one shared formula)

`MatchScore.score(...)` / `MatchScore.verdict(...)` (public, in `com.campushire.service`) are the formula the student's own "How well do I match this job?" card uses (`JobMatchService` now delegates to them; the formula is not copied): 70 points for required skills covered, 20 for preferred skills covered, 10 for eligibility (all or nothing). A component the job does not list is left out and the rest is rescaled, so a job without any listed skills scores on eligibility alone. `verdict`: `STRONG` from 80, `GOOD` from 60, `PARTIAL` from 35, else `LOW`.

- `matchedSkills` are the job's skills (required first, then preferred) the student has; `missingSkills` the ones they do not. Matching is case-insensitive on the canonical skill names.
- `eligible` is `EligibilityService.evaluate(...)` == `ELIGIBLE`, the same engine the apply endpoint and the student's card use. It is a pure in-memory function of (job, student, skill set, now), so it runs once per scanned student with **no extra query**. (Note the engine counts a missing required skill as not eligible, same as for the student.)
- Efficiency: one query for the visible students (with their user fetched), one query for all their skills, one for the job's skills; then two small queries only for the returned page (applications, invitation emails). No per-student queries.
- `alreadyApplied`: an application of that student for that job exists. `alreadyInvited`: an invitation email log with the dedupe key `invite:{jobId}:{profileId}` exists, which is exactly how `CandidateService.invite` enforces "one invitation per student per job". Both are computed for the returned items only.

---

# Part 2. Opt-in leaderboard (STUDENT)

Paths under `/api/students/leaderboard`, STUDENT role only. **Off by default**: nobody appears until they opt in. Viewing the board does not need opting in.

## Visibility rules

- Only students with `leaderboard_opt_in = true`, enrolment `VERIFIED` and account `ACTIVE` can appear or be ranked, and only with points > 0.
- Shown for a person: first name + last initial (`"Ananya I."`; one-word names stay as they are), department, points, badges and rank. No email, phone, roll number, college-internal id, user id or profile id is ever in the response. `isYou` marks the caller's own row.
- Opting out takes effect at once (the next request no longer lists the student). Nothing is cached.
- Audit: `LEADERBOARD_OPT_IN` / `LEADERBOARD_OPT_OUT` (only when the value actually changes), like `SEARCH_VISIBILITY_ON/OFF`.

## `GET /api/students/leaderboard?scope=college|department&period=week|all`

Defaults `scope=college`, `period=week`. Anything else is `400`. `college` = students of the caller's college; `department` = the caller's college **and** department.

```json
{ "scope": "college", "period": "week", "optedIn": true,
  "you": { "rank": 3, "points": 181, "outOf": 24, "breakdown": { "interviews": 120, "exams": 61, "profile": 0 } },
  "top": [ { "rank": 1, "displayName": "Ananya I.", "department": "Information Technology", "points": 240, "badges": ["INTERVIEW_ACE"], "isYou": false } ],
  "generatedAt": "2026-11-08T10:15:00Z" }
```

- `top`: at most 10 rows, ordered by points desc then display name. Ties share a rank (competition ranking: 1, 1, 3). Someone tied with 10th place who does not fit is not listed.
- `you` is `null` and `optedIn` is `false` unless the caller opted in. When opted in, `you.rank` is the caller's rank or `null` when they have no points yet (or are not verified); `outOf` is the number of ranked students in this scope and period; `breakdown` explains the points.
- `badges` (codes, the UI supplies labels): `INTERVIEW_ACE` (a mock interview of 80+ in the period), `EXAM_ACE` (an employer exam of 80%+ in the period), `ALL_ROUNDER` (points from both interviews and exams), `PROFILE_STAR` (a 100% complete profile, `period=all` only).

## `PUT /api/students/leaderboard/opt-in`

Body `{ "optIn": true|false }` (`optIn` required, else `400`) → `200 { "optIn": true }`. Idempotent. Stores `leaderboard_opt_in` and `leaderboard_opted_at` (time of the latest opt-in, `NULL` after opting out).

## Points: one documented pure function (`LeaderboardPoints`)

Only data the server owns and a client cannot forge is used. **Not used on purpose:** practice sessions, streaks and achievements, because they live only in the student's browser (the practice API is stateless), so any number a client sent could be faked.

| Source | Counts when | Points | Anti-abuse cap |
|---|---|---|---|
| Mock interviews | `COMPLETED`, finished in the period, overall score >= 30 | `round(overallScore x 0.5)` each (max 50) | the **best 5** sessions per period; below 30 earns nothing, so spamming empty sessions is worth 0 |
| Employer exams | `SUBMITTED` attempt with a percent, submitted in the period | `round(percent x 0.4)`, +10 if passed (max 50) each | the **best 10** attempts per period (an exam only exists through a real application) |
| Profile completeness | `period=all` only (it has no timestamp) | `round(profileCompletion x 0.2)` (max 20) | one value per student |

`period=week` is a rolling window: the last 7 days, by `finished_at` / `submitted_at`. `period=all` has no time limit. Total = interviews + exams + profile.

Efficiency: one query for the scope's participants and one aggregate-style query per source (mock interviews, exams), restricted to opted-in students by a subquery; the capping happens in memory over those rows only. No per-student queries.

## Storage (migration `V12__leaderboard_opt_in.sql`)

`student_profiles.leaderboard_opt_in BOOLEAN NOT NULL DEFAULT FALSE` and `student_profiles.leaderboard_opted_at DATETIME(3) NULL`, plus an index on `leaderboard_opt_in`. No new table.

---

# Part 3. Frontend behaviour (not API)

- `/recruiter/jobs/:id/best-fit` ("Best-fit candidates" button on each published job in Manage Jobs): header with the job title, a short "how the score works" (skills 70 / 20 + eligibility 10) and the privacy note; ranked cards (initials avatar, name, department / class / CGPA, score ring + verdict badge, green matched chips, grey missing chips with "+N more", badges "Not eligible", "Already applied", "Invited"); filters (minimum score all / 50+ / 70+ / 80+, hide not eligible); "View profile" opens the same profile modal as candidate search; "Invite" opens a dialog with an editable default message and calls the existing invite endpoint (409 = already invited, flips to "Invited"); "Invite top N" (3 / 5 / 10) with a confirm dialog listing exactly who, sent one by one with progress, skipping invited, applied and not eligible students, and a final report of successes and failures. Empty states: nothing at this score, no searchable students, job not published.
- `/student/leaderboard` ("Leaderboard" in the menu, card on the dashboard): gold / silver / bronze podium (icon and text, not colour alone), ranked list, your row marked "You", scope and period segmented controls (radio groups), a your-rank card with the points breakdown, a privacy panel with the "Show me on the leaderboard" switch (off by default, says exactly what others see and that you can leave any time), a "Join to see where you stand" call to action while off, and an empty state when nobody has opted in.
