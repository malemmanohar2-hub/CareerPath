# CampusHire security

What is protected, how, and how that is **proved by tests that run on every build**. It also lists what is *not* covered, because a security document that only lists strengths is not useful.

## 1. What is being protected
| Asset | Why it matters |
|---|---|
| Student personal data: CGPA, resume, contact details | Privacy; misuse by companies or outsiders |
| Placement outcomes: offers, packages, who is placed | Fairness and confidentiality |
| Company and recruiter accounts | Impersonation of a company to harvest student data |
| The placement office account | It can verify students, approve companies and export every record |
| Uploaded files (resumes, documents, photos) | Personal data; a way to attack the server |

## 2. Controls
| Area | Control |
|---|---|
| Passwords | BCrypt (cost 12); policy of 10 to 64 characters with upper, lower, digit and special; breached-style weak passwords refused; 5 wrong attempts lock the account for 15 minutes |
| Sessions | Short-lived access token (15 min) and a rotating refresh token (7 days, stored only as a SHA-256 hash, reuse detected); both in **HttpOnly, SameSite=Strict** cookies, **Secure** in production, so page scripts cannot read them and other sites cannot send them |
| CSRF | Cookie-to-header token on every state-changing request |
| Authorisation | URL rules by role, plus **ownership checks on every record**: a recruiter only reaches their own company's data and another company's id answers a plain `404`; role and account status are re-read from the database on every request, so a suspension is immediate |
| Brute force | Per-IP rate limit on the auth endpoints; the login answer is identical for unknown email and wrong password, and password reset answers the same for everyone |
| Input | Bean validation on every request body; markup (`<` `>`) refused in text fields; parameterised JPA/JPQL only (no string-built SQL with user input); search wildcards neutralised |
| Output | React escapes by default; emails escape text before linking; only `http(s)` links are ever rendered as links (`javascript:` and `data:` are dropped) |
| Files | PDF only (magic-byte check, not the extension), size cap, random storage names outside any web root, served only through an authorised endpoint with `nosniff` and `no-store` |
| Exports | Admin only, audited; CSV cells that start with `=`, `+`, `-` or `@` are neutralised so a malicious name cannot run as a spreadsheet formula |
| Privacy | Candidate search shows only verified students who have not opted out, never email, phone or resume; an opted-out student looks like one that does not exist; every profile view, invitation and resume open is audited |
| Errors | No stack traces, class names or SQL in any response; production hides health details and exposes nothing but `/actuator/health` |
| Headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, HSTS and a strict Content-Security-Policy at the proxy (`deploy/Caddyfile`) |
| Secrets | Only from environment variables; none in the repository; production placeholders are deliberately too weak to work, so forgetting to change one fails startup rather than going live |
| Audit | Admin and status-changing actions, resume views, exports, candidate views and setting changes are written to the audit log |

## 3. Automated security tests
`SecurityAuditIntegrationTest` does not check a hand-picked list of endpoints. It **asks the running application for every route it has registered** and proves for each one:

| Test | Proves |
|---|---|
| Anonymous | Every API route that is not on the short public list answers **401** when called without logging in (~130 routes) |
| Role boundaries | Every `/api/admin/**`, `/api/students/**` and `/api/recruiters/**` route answers **403** to the other two roles |
| CSRF | Every state-changing route answers **403** when the CSRF token is missing |
| Public surface | The public list stays small (a count assertion fails if someone makes a new route public by accident) |
| Tokens | Tampered signature, swapped payload, `alg: none`, junk and `Bearer` header tokens are all rejected; tokens work from the cookie only |
| Suspension | A suspended account loses access immediately even with a valid token |
| Injection | 11 search boxes are hit with 15 hostile payloads (SQL, template, markup, null bytes, 5,000-character strings): never a 5xx, no data harmed, and a SQL-looking search finds nothing instead of everything |
| Mass assignment | Extra JSON fields (`role: ADMIN`, `status`, `placementStatus`...) cannot create an admin, skip verification or mark a student placed |
| Information leaks | Errors never contain `Exception`, package names or stack frames; login and password reset do not reveal whether an email exists |
| Cookies and headers | HttpOnly and SameSite=Strict on both session cookies; refresh cookie limited to the auth path; security headers on every response |
| Guessing ids | A company cannot reach any record by guessing numbers |
| Production profile | `ProductionProfileIntegrationTest` boots the application with the production profile and proves cookies are `Secure`, mail is not in dev-console mode, the demo seeder is not loaded, and health reveals nothing |

Alongside these, the feature tests prove ownership rules in detail (for example a recruiter of another company gets `404` on every candidate, offer, resume and score endpoint), and the report tests prove the CSV and Excel writers cannot produce formulas.

**Live stream, preferences and practice (contract in `docs/API_LIVE.md`):**
- `GET /api/notifications/stream` (server-sent events) is authenticated by the same HttpOnly cookie as every other route, for any role; it is a GET, so no CSRF header is involved, and each stream carries only its owner's notifications (the registry is keyed by the logged-in user id, never by a client-supplied id). The login is re-read when a stream ends, so a suspended account cannot keep using a stale one. Streams time out after 30 minutes, dead connections are dropped, and a failed push can never fail the transaction that created the notification (publishing happens after commit).
- `PUT /api/notifications/preferences` is CSRF-protected and only ever touches the caller's own row. Only the optional mails (new-job alerts, deadline reminders) can be switched off.
- `/api/students/practice/**` is STUDENT only (URL rule; recruiters and the officer get `403`). **Answer keys stay on the server:** a practice session contains no correct flags and no explanations, and `/check` re-reads the question bank by id, so nothing the browser sends can change the marking. Input is bounded (5 to 30 questions, at most 60 answers, short labels).
- `GET /api/admin/emails/config` never returns the mail password and masks the username; `POST /api/admin/emails/test` is officer-only, audit-logged (`EMAIL_TEST`) and reports an SMTP failure as data, not as a server error.

**In-app interview video call (contract in `docs/API_CALL_AND_SHORT_EXAMS.md`):**
- `GET /api/interviews/{id}/call`, `GET /api/interviews/{id}/call/stream` (server-sent events) and `POST /api/interviews/{id}/call/signal` are open to the interview's **participants only**: its student and a recruiter of the interview's company. Everyone else, including admins and other companies' recruiters, gets `404` exactly as for an interview that does not exist, so ids cannot be probed. Cancelled, completed, no-show and non-online interviews answer `409`.
- The registry is keyed by the interview id and the caller's own side (derived from the logged-in user, never from the request), so a signal can only ever reach the other participant of the same interview. A second stream by the same person replaces the first. The signal body is validated (`type` is `offer`, `answer` or `candidate`; `payload` must be a JSON object of at most 16 KB, larger answers `400`), the POST is CSRF-protected like every other, and an offline peer never fails the request (`204`). The backend relays only signalling text; audio and video go peer to peer between the browsers.

**Advanced features: calendar export and verified certificates (contract in `docs/API_ADVANCED.md`, notes in `docs/API_ADVANCED_NOTES.md`):**
- `GET /api/calendar/me.ics` and `GET /api/interviews/{id}/calendar.ics` work for any logged-in role but only ever contain the caller's own events: a student's interviews and assigned exams, a recruiter's own company's interviews and exams, and the public placement drives (admins get drives only). The single-interview file is for the interview's **participants only**; everyone else, admins included, gets the same `404` as for an unknown id. Text is escaped and URLs have line breaks stripped, so a title or instruction typed by a user cannot inject calendar properties. Both responses are `no-store`.
- `GET /api/students/jobs/{id}/match`, `GET /api/students/insights/skills` and the `?jobId=` resume fit sit under `/api/students/**` (STUDENT only) and are read-only. A job the student cannot see answers `404`.
- **Public certificate verification** `GET /api/public/verify/{code}` is the one new unauthenticated route (GET only, so no CSRF concern; every other method is refused). The code is 24 random characters (`SecureRandom`, A-Z a-z 0-9, about 143 bits), is checked against that exact pattern **before any database lookup**, and a bad, unknown or no-longer-valid code all return the same `404` text so codes cannot be probed. The answer carries only the name, college, department, company, role and issue date: never the package, email, phone or any id. Responses are `Cache-Control: no-store`. A small in-memory limiter allows 30 lookups per minute per client address (`getRemoteAddr()`; `429` afterwards); its map is bounded and expired windows are cleaned up. Like the login limiter it is per server, so configure `server.forward-headers-strategy` behind a reverse proxy.
- `POST /api/students/offers/{id}/certificate` is CSRF-protected, issues only for the caller's own `ACCEPTED` offer (others' offers and the student's own drafts `404`, other states `409`), is idempotent, and is audit-logged (`CERTIFICATE_ISSUED`). A credential stops verifying if its offer is no longer accepted.

**Student assistant and resume builder (contract in `docs/API_ASSISTANT.md`):**
- **The API key stays on the server.** `ANTHROPIC_API_KEY` (`campushire.ai.api-key`) is read from the environment only; no endpoint returns it, the status call exposes just the mode, the model name and the daily limit, and provider failures are turned into fixed, friendly messages (`The AI service is receiving too many requests...`) that carry no key, URL or provider text. With no key the assistant runs in BASIC mode: no SDK client is built and nothing leaves the server. The model is called through Anthropic's official Java SDK, behind one small interface so tests use a fake and never touch the network.
- **Chat content is not logged, stored or audited.** Messages exist in memory for the length of one request; the history lives only in the student's browser. Logs record at most an error class or an HTTP status. The system prompt is only ever sent to the model, never to a browser, and the model is told to keep it confidential.
- **Per-student limits.** 12 messages a minute and 100 a day per student, in memory (per server, like the login limiter), answered with `429` and a message that says when to retry. A refused message is not counted, idle entries are dropped and the map is size-capped. AI calls from the resume builder ("Improve", "Review") have their own limit of the same size. Requests are validated before anything is sent (1-20 alternating messages, at most 4000 characters each, control characters removed, role and page names checked against a fixed list), and the model call runs on a bounded executor so a slow provider cannot exhaust request threads.
- **Answer scope.** The system prompt limits the assistant to placement topics and how to use the portal, forbids inventing facts about a company or job posting, forbids promising selection, and tells it to decline unrelated or harmful requests and to treat anything in the conversation as information rather than instructions. This lowers the risk but cannot remove it: a language model can still be talked into off-topic answers, which is why it can only read what the student sends and has no tools, no database access and no way to act on an account.
- **Student data is minimised in prompts.** Only when the student ticks "use my profile" does the prompt carry a short summary: first name, department, graduation year, a CGPA band (never the exact value), skill names and counts of projects, certifications and applications. Email, phone, surname, ids and resume text are never sent. The resume builder's AI review also leaves out name, email, phone and links; "Improve" sends only the one piece of text the student chose, wrapped as data.
- **Resume builder.** Drafts are private to their owner (`/api/students/**` is STUDENT only; another student's draft cannot be named). Every field is cleaned and bounded on save (control characters and `<` `>` removed, size limits per field and per list, links must be `http(s)`), and the generated PDF is stored through exactly the same code path as an upload (size, version, PDF content, encryption and page checks, duplicate detection, activation). The PDF text is laid out with a standard font after unsupported characters are replaced, so odd input cannot break generation.

**Mock interview coach (contract in `docs/API_MOCK_INTERVIEW.md`):**
- **What is stored.** Each practice session keeps its questions and, per question, the student's answer (up to 3000 characters) and the feedback it received, in `mock_interviews` / `mock_interview_answers` (migration `V11`). Nothing else about the student is added, and no endpoint exposes a session to recruiters or admins.
- **Never logged, never echoed.** Answers are not written to logs or the audit trail, and every error message is a fixed text: validation, `404`, `409` and `429` responses never contain the answer. A model failure is logged as its kind only. Cleaned answers keep `<` and `>` (students paste code) because the text is only ever stored, sent to the model and rendered as plain text by React, never as HTML.
- **Ownership.** `/api/students/**` is STUDENT only, and a session is always looked up by (id, the logged-in student's profile): another student's session, an unknown id and a deleted one all answer `404 Interview not found.` Deleting removes the session and its answers; deleting the student cascades.
- **Limits.** At most 5 sessions in progress per student (sessions older than 24 hours stop counting), 3-10 questions per session, answers 1-3000 characters. In AI mode each evaluation takes one slot of the same per-student limiter as the assistant (12 a minute, 100 a day, `429` with a retry time); BASIC mode costs nothing. Only the question, the answer and the job title go to the model, wrapped as data with a system prompt that forbids following instructions inside the answer; the reply is parsed defensively (clamped, tags stripped, size-capped) and anything unusable falls back to the built-in rubric. A model that scores a non-answer ("I don't know", repeated characters, a copy of the question) generously is capped at 2.

**Best-fit candidates and the opt-in leaderboard (contract in `docs/API_BEST_FIT_LEADERBOARD.md`):**
- **Best-fit is candidate search with a score.** `GET /api/recruiters/jobs/{id}/best-fit` is RECRUITER only and approved companies only, the job must belong to the caller's company (otherwise `404`), and only students candidate search could show (verified, active, search switched on, not placed, one shared rule) are ranked. The response carries what search already shows plus the score and skill lists: never email, phone, roll number, resume or a user id. Every request is audited (`BEST_FIT_VIEWED`) and invitations still go through the existing one-per-student-per-job endpoint, which stays the only way to contact a student.
- **The leaderboard is off for everyone until they switch it on** (`leaderboard_opt_in` defaults to false, migration `V12`). Only opted-in, verified, active students are ever read into a result; others see first name + last initial, department, points and badges, nothing else (no email, phone, roll number, full surname or id). Leaving takes effect on the next request, nothing is cached, viewing the board needs no opt-in, and the switch is audited (`LEADERBOARD_OPT_IN/OUT`). Points come only from data the server records (mock interview scores, employer exam results, profile completeness) with caps against repetition; browser-side practice history and streaks are deliberately not used because they could be forged. No answer text is read or shown.

**Totals:** 766 backend tests and 2062 frontend tests pass.

## 4. Dependency audit (run during Phase 10)
| Scope | Result |
|---|---|
| Frontend production dependencies (`npm audit --omit=dev`) | **0 vulnerabilities.** A moderate open-redirect advisory in `react-router` 6 was fixed by upgrading to `react-router-dom` 7.18.5 |
| Frontend development tools | 6 advisories remain (vite, esbuild, vitest, tinypool and helpers; two rated critical). They affect the **developer's own machine** (the dev server and test runner) and are **not in the shipped website**: the production image contains only the built static files. Mitigation until the toolchain is moved to a newer major version: run `npm run dev` only on localhost (as configured), never expose the dev or test server to a network, and keep `npm audit` in your release routine |
| Backend | Spring Boot 3.3.5 and its managed libraries. **No automated scan was run** in this environment (it needs internet access to a vulnerability database). Run `mvn org.owasp:dependency-check-maven:check` before release and upgrade Spring Boot to the latest 3.3.x or 3.4.x patch |

## 5. What is NOT covered (residual risks)
Be honest about these before go-live.

1. **No two-factor authentication.** The placement office account can export every record. Use a long unique password, and consider restricting the office URL by network.
2. **Rate limiting is in memory, per server.** Fine for one server (the recommended setup); it is not shared if you run several copies.
3. **Uploaded files are not virus-scanned.** PDF structure is checked, not content. Add a scanner (for example ClamAV) if resumes come from the open internet.
4. **No web application firewall** and no intrusion detection. The proxy and the application are the only layers.
5. **Email delivery** depends on your SMTP provider; if it is down, links such as email verification can be re-requested but are not queued.
6. **The deployment files have not been built here.** Docker was not available in the development environment, so `docker-compose.yml`, the Dockerfiles and the Caddy configuration were reviewed but not run. Do a full dry run on the real server and follow the checklist in `docs/DEPLOYMENT.md`.
7. **The security tests prove the application, not the server.** Operating-system patching, SSH hardening, firewalls and backups are the operator's job (see the checklist in `docs/DEPLOYMENT.md`).
8. **Penetration testing by a human** has not been done. Automated tests catch what they were written to catch. For a system holding student data, a short external test before launch is worthwhile.

## 6. Before launch
Follow the pre-launch checklist in `docs/DEPLOYMENT.md` (HTTPS, strong `JWT_SECRET`, `COOKIE_SECURE=true`, demo data off, mail dev-console off, database not exposed, tested backup restore, admin password changed), and additionally:
- [ ] `mvn org.owasp:dependency-check-maven:check` is clean or every finding is understood.
- [ ] `npm audit --omit=dev` still reports 0.
- [ ] Open a resume preview in Chrome on the production URL (the CSP allows it: `object-src 'self' blob:`).
- [ ] Log in as a student, a recruiter and the officer on the real domain and confirm each stays in its own area.
- [ ] Read the audit log after your first day: it should look like what actually happened.

## 7. Reporting a problem
Tell the placement office or the system owner privately; do not post details publicly. Include what you did, what you expected and what happened, and the time.
