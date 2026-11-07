# Short skill-check exams and in-app interview video calls — contract

Paths are under `/api`. Errors use the usual `ApiError` shape.

## A. Short skill-check exams

The built-in templates (`QuestionBankService.TEMPLATES`, served in `GET /recruiters/question-bank` → `templates`) are replaced by these four. Ten questions is the new normal: a student should be able to finish a first-round screen in 10–20 minutes.

| id | name | questions | minutes | pass % | negative | composition |
|---|---|---|---|---|---|---|
| `skill-check` (first = default) | Skill check | 10 | 20 | 50 | 0.25 | Quantitative Aptitude 3, Logical Reasoning 2, Verbal Ability 1, Coding & Technical 4 |
| `technical-skill-check` | Technical skill check | 10 | 15 | 50 | 0.25 | Coding & Technical 10 |
| `aptitude-check` | Aptitude check | 10 | 12 | 50 | 0.25 | Quantitative Aptitude 5, Logical Reasoning 4, Verbal Ability 1 |
| `extended-assessment` | Extended assessment | 20 | 35 | 55 | 0.25 | Quantitative Aptitude 6, Logical Reasoning 5, Verbal Ability 2, Coding & Technical 7 |

Descriptions are one plain sentence each and state the count and time ("10 questions in 20 minutes").

### Skill matching (frontend only, no API change)
The exam builder knows the job (`jobId`) and its required and preferred skills. When a template is applied, the **Coding & Technical** slot prefers bank questions whose subtopic matches a job skill (Python, Java, JavaScript, SQL, Data Structures, Algorithms, OOP, DBMS, Operating Systems, Computer Networks, Debugging, Complexity, Recursion, Bit manipulation… via a skill → subtopic/keyword alias map such as `js`→JavaScript, `postgres|mysql|sql`→SQL, `dsa`→Data Structures + Algorithms, `oops`→Object-Oriented Programming). Rule: at least half of that slot (rounded up) comes from matching questions when enough exist, the rest from the general technical pool. The builder shows what matched ("Matched to this job's skills: Java, SQL — 3 of 4 technical questions") and which skills have no bank questions. A switch "Match questions to this job's skills" (default on) lets the recruiter turn it off.

### Skill fit in results
`ResultRow` (recruiter/admin results, `GET /recruiters/exams/{id}/results` and the admin equivalent) gains
`topicScores: [ { "topic": "Coding & Technical", "score": 5.5, "max": 8, "percent": 68.75 } ]`
(per topic of the exam's questions, from the graded answers; empty for attempts that were never submitted). The UI shows a **Skill fit** badge per candidate: `STRONG` when overall percent ≥ pass% + 20, `MEETS` when ≥ pass%, `BELOW` otherwise, plus the per-topic bars.

## B. In-app interview video call

Every ONLINE interview can be joined from inside CampusHire. A two-person WebRTC call; the backend only relays signalling.

Who may use it: the interview's student and the recruiter of the interview's company (the one who scheduled it). Everyone else gets 404 (not 403) so interview ids are not probeable. Cancelled or completed interviews cannot be joined (409 with a clear message).

`GET /interviews/{id}/call` →
```json
{ "interviewId": 7, "title": "Technical interview - Backend Engineer", "mode": "ONLINE", "status": "SCHEDULED",
  "scheduledStart": "…", "scheduledEnd": "…", "me": "RECRUITER" | "STUDENT", "myName": "Meghna Rao", "peerName": "Ananya Iyer",
  "iceServers": [ { "urls": ["stun:stun.l.google.com:19302"] } ] }
```
Only for `mode = ONLINE` (otherwise 409 "This interview is not an online interview").

`GET /interviews/{id}/call/stream` → `text/event-stream` (same SSE infrastructure and security treatment as `/notifications/stream`: cookie auth, heartbeat `: ping`, 30 min timeout, async dispatch handled). Events:

| event | data | meaning |
|---|---|---|
| `ready` | `{"me":"RECRUITER","peerPresent":false}` | first event after connecting |
| `peer` | `{"present":true}` / `{"present":false}` | the other participant opened / closed their stream |
| `signal` | `{"type":"offer"|"answer"|"candidate","payload":{…}}` | relayed from the other participant |

A participant counts as present while at least one of their streams for that interview is open. A second stream by the same person (another tab) replaces the first: the old one receives `event: replaced` `{}` and is closed.

`POST /interviews/{id}/call/signal` body `{ "type":"offer"|"answer"|"candidate"|"bye", "payload": {…} }` (payload ≤ 16 KB, type validated) → `204`; the message is relayed to the other participant's stream, or dropped (204 anyway) when they are not connected. CSRF/cookie rules as for every POST.

`bye` (payload `{}`) means "I hung up": the sender's stream is closed at once and the other person receives `peer {present:false}` immediately instead of after the next heartbeat.

Convention for the frontend: the **recruiter** creates the offer whenever the peer becomes present (`ready.peerPresent=true` or a `peer {present:true}` event); the student only answers. On `peer {present:false}` each side tears down its RTCPeerConnection and waits.

### Joining links
- The interview cards (student, recruiter, admin lists/calendar) show **Join video call** for ONLINE interviews that are SCHEDULED/RESCHEDULED… (whatever "live" means in `InterviewCard` today), linking to the full-screen route `/call/{interviewId}` (outside the dashboard layout; any logged-in role; unauthorised people see the not-found page). The existing external "Join meeting" link stays when a meeting link is set.
- Scheduling an ONLINE interview no longer requires a meeting link (the in-app call is the default). `validateWhenAndWhere` only rejects a malformed link when one is given. The interview emails (scheduled, rescheduled, reminder) mention "Join the video call from CampusHire: {FRONTEND_URL}/call/{id}" when no external link is set, and the notification link for INTERVIEW_* templates stays the interviews page.
- Camera/microphone are requested by the browser; the page explains and offers audio-only if no camera.
