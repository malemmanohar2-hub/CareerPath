# Phase 8 (part 1) – Notifications, interviews and applicant management

All endpoints need a logged-in session. State-changing calls need the CSRF header (`X-XSRF-TOKEN`).

## Notifications (any role)
Every email the system queues (except account-verification and password-reset mails) is also saved as an in-app notification for the same user, with a link to the right page for their role. A notification is created at most once per `(user, dedupeKey)`, so repeated clicks never produce duplicates.

| Method & path | Purpose |
|---|---|
| `GET /api/notifications?unreadOnly&page&size` | Own notifications, newest first (`size` is capped at 50) |
| `GET /api/notifications/unread-count` | `{count}` for the bell badge |
| `PATCH /api/notifications/{id}/read` | Mark one read. Another user's id returns `404` |
| `POST /api/notifications/read-all` | Mark all own notifications read (`204`) |

The bell polls the count every 30 s while the tab is visible, and again on focus.

## Applicant list (RECRUITER, approved company)
| Method & path | Purpose |
|---|---|
| `GET /api/recruiters/applications?jobId&status&q&page&size` | Applicants for the recruiter's own company only. Each row carries `allowedActions`, the next statuses the state machine permits |

Status changes use `PATCH /api/applications/{id}/status` (see [API_JOBS.md](API_JOBS.md)); rejecting needs written feedback.

## Interviews
| Method & path | Who | Purpose |
|---|---|---|
| `POST /api/interviews` | recruiter | Schedule: `{applicationId, roundType, scheduledStart, scheduledEnd, mode, meetingLink?, location?, instructions?}` |
| `GET /api/interviews/me?from&to` | any role | Own interviews (student: theirs; recruiter: their company's; admin: all, read-only). Capped at 500 |
| `PUT /api/interviews/{id}` | recruiter | Edit or reschedule. A time change sets `RESCHEDULED`, re-notifies the student and re-arms the reminder |
| `PATCH /api/interviews/{id}/status` | recruiter | `COMPLETED`, `CANCELLED` or `NO_SHOW` (cancelling notifies the student) |
| `POST /api/interviews/{id}/feedback` | recruiter | `{rating 1-5, strengths?, improvements?, result PASS/FAIL/HOLD}`, only after the interview has started, one per reviewer |
| `POST /api/interviews/{id}/reschedule-request` | student | `{reason}` (5–500 chars). Sets `RESCHEDULE_REQUESTED` and notifies the company's recruiters |

### Rules the server enforces
- The application must be `SHORTLISTED`, `ASSESSMENT`, `TECHNICAL_INTERVIEW` or `HR_INTERVIEW`, and belong to the recruiter's own company (anything else is `404`/`409`).
- Start must be in the future, end after start, length at most 8 hours.
- `ONLINE` no longer needs a meeting link (the in-app video call is the default); a link, when given, must be `http(s)`. `ONSITE` needs a venue. Emails (scheduled, rescheduled, reminder) add "Join the video call from CampusHire: {FRONTEND_URL}/call/{id}" when an ONLINE interview has no external link. Field errors come back as `fieldErrors[]` so the form can show them next to the field.
- A student cannot be double-booked: an overlapping live interview is `409` on `scheduledStart`.
- Scheduling moves the application stage forward automatically (`TECHNICAL` → `TECHNICAL_INTERVIEW`, `HR` → `HR_INTERVIEW`, `ASSESSMENT` → `ASSESSMENT`; group discussion leaves it unchanged) and is recorded in the application history.
- Feedback never changes the application status, and **students never see feedback**.
- A reminder is sent once per interview, for interviews starting within 24 h (a scheduled job runs every 15 minutes).

### Time zone
Times are stored and exchanged in UTC (ISO-8601). Times written inside emails and notifications are shown in the campus zone, set with `APP_TIMEZONE` (default `Asia/Kolkata`, shown as e.g. `Thu 5 Nov 2026, 10:00 IST`). The web app shows times in the viewer's browser zone.

## Interview statuses
`SCHEDULED → RESCHEDULE_REQUESTED → RESCHEDULED`, and `COMPLETED`, `CANCELLED`, `NO_SHOW`.

## In-app video call (contract in `docs/API_CALL_AND_SHORT_EXAMS.md`)
`GET /api/interviews/{id}/call` (call details and ICE servers), `GET /api/interviews/{id}/call/stream` (server-sent events: `ready`, `peer`, `signal`, `replaced`) and `POST /api/interviews/{id}/call/signal` (`{type: offer|answer|candidate, payload: {...}}`, 204). Only the interview's student and a recruiter of its company take part; everyone else, admins included, gets `404`. Non-ONLINE interviews and cancelled, completed or no-show interviews answer `409`. The STUN list is configurable with `campushire.call.stun-urls` (comma separated; default Google's public STUN).
