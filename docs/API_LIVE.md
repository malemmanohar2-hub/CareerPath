# Live notifications, preferences, mail health and practice tests — API contract

All paths are under `/api`. Errors use the usual `ApiError` shape (`message`, `fieldErrors[{field,message}]`). CSRF/cookie rules are unchanged.

## 1. Live notification stream (any logged-in role)

`GET /notifications/stream` → `text/event-stream`, cookie-authenticated (the browser's `EventSource` with the same-origin proxy sends the cookies).

Events (each `data:` is JSON):

| event | data | when |
|---|---|---|
| `ready` | `{"unread": 3}` | right after connecting |
| `notification` | `{"id":12,"type":"EXAM_ASSIGNED","title":"…","message":"…","link":"/student/exams","createdAt":"2026-11-06T10:00:00Z","read":false}` | the moment a notification row is committed for this user |
| `unread` | `{"count": 4}` | after every `notification`, and when the user marks one/all read in another tab |

A comment line `: ping` is sent every 20 s so proxies keep the connection open. Emitters time out after 30 min; the client reconnects. A user may have several open streams (several tabs). Publishing happens **after commit** and never fails the transaction.

## 2. Notification preferences (any logged-in role)

`GET /notifications/preferences` → `{ "jobAlerts": true, "deadlineReminders": true }`
`PUT /notifications/preferences` body the same two booleans → the saved object.

Only these optional mails can be switched off. Mails about the person's own applications, exams, interviews and offers are always sent.

## 3. New optional emails

- `JOB_ALERT` — when a job becomes PUBLISHED (publish or reopen), every active, verified student who is ELIGIBLE for it and has `jobAlerts` on is emailed immediately (dedupe `jobalert:{jobId}:{userId}`, link `/student/jobs/{jobId}`). Also mirrored as an in-app notification with the same link.
- `JOB_DEADLINE` — hourly job: for each PUBLISHED job whose deadline is within the next 24 h, students who **saved** it, have **not applied**, and have `deadlineReminders` on get one reminder (dedupe `deadline:{jobId}:{userId}`, link `/student/jobs/{jobId}`).

## 4. Mail health (ADMIN)

`GET /admin/emails/config` →
```json
{ "mode": "DEV_CONSOLE" | "SMTP", "host": "smtp.gmail.com", "port": 587, "username": "ma***@gmail.com",
  "passwordSet": true, "passwordLooksValid": false, "from": "CampusHire <no-reply@campushire.local>",
  "ready": false, "hint": "Dev mode is on: emails are printed in the backend log, not delivered." }
```
Never returns the password. `passwordLooksValid` = 16 chars after removing spaces, letters only (a Gmail app password); only meaningful for Gmail hosts (otherwise equals `passwordSet`). `ready` = mode SMTP, username and password set.

`POST /admin/emails/test` body `{ "to": "optional@x.com" }` (defaults to the admin's own address). Sends one real message synchronously.
→ `{ "delivered": true|false, "mode": "SMTP"|"DEV_CONSOLE", "to": "…", "message": "Delivered to … " | "<short reason, e.g. Authentication failed — check the app password>" }`.
In DEV_CONSOLE mode it prints to the log and returns `delivered:false` with message "Dev mode: printed to the backend log, not delivered." Never 5xx on SMTP failure; audit-log `EMAIL_TEST`.

## 5. Aptitude practice (STUDENT only)

Built on the built-in question bank. Answer keys never leave the server until the student submits.

`GET /students/practice/topics` →
`[ { "topic":"Quantitative Aptitude", "total":48, "medium":14, "hard":34, "subtopics":["Percentages", …] }, … ]`

`POST /students/practice/sessions` body `{ "topics":["Quantitative Aptitude"], "count":10, "difficulty":"ANY"|"MEDIUM"|"HARD" }`
(count 5–30, topics 1+ from the list; empty topics = all) →
```json
{ "questions": [ { "id":"QA-017", "topic":"…", "subtopic":"…", "difficulty":"HARD", "kind":"SINGLE"|"MULTIPLE",
                   "marks":2, "prompt":"… (may contain ``` code fences)", "options":[ {"label":"…"} ] } ] }
```
Questions and their options are shuffled; no `correct` flag, no explanation.

`POST /students/practice/check` body `{ "answers":[ { "questionId":"QA-017", "selected":["label A","label B"] } ] }` (selected may be empty = skipped) →
```json
{ "score": 14, "max": 20, "percent": 70.00, "correctCount": 7, "answered": 9, "total": 10,
  "items": [ { "questionId":"QA-017", "topic":"…", "subtopic":"…", "prompt":"…", "kind":"SINGLE", "marks":2,
               "options":[{"label":"…","correct":true,"selected":false}], "correct":true, "skipped":false,
               "awarded":2, "explanation":"…" } ],
  "byTopic": [ { "topic":"…", "score":6, "max":8, "percent":75.00 } ] }
```
Marking: exact set match earns the marks, otherwise 0 (no negative marking in practice). Unknown question ids are ignored. Practice is stateless; nothing is stored.
