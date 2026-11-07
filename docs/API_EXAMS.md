# Online exams (assessment round)

A recruiter builds one online exam per job. Every candidate who is **shortlisted** for that job is assigned the exam,
gets an email and an in-app notification, and their application moves to the **Assessment** stage. Each assigned
student must appear; anyone who does not start before the window closes is marked **absent** and told so.

All times are ISO-8601 instants (UTC). All money-like numbers are plain JSON numbers. Errors use the usual
`{ "message": "...", "fieldErrors": [...] }` shape (400 validation, 404 not yours / not found, 409 wrong state).

## Rules

* One exam per job. Only a `DRAFT` exam can be edited or deleted. `PUBLISHED` exams are frozen (except the closing time).
* **Assignment (the "every eligible student" rule).**
  * On publish: every application of the job that is `SHORTLISTED` or `ASSESSMENT` gets an attempt (`NOT_STARTED`).
    `SHORTLISTED` applications move to `ASSESSMENT` (recorded in the application history).
  * Later shortlisting of the same job (while the exam is `PUBLISHED` and its window has not closed) assigns the exam
    to that student at once, with the same email.
  * Rejected / withdrawn applications can no longer start the exam.
* **Window.** The student can start from `opensAt` until `closesAt`. Once started, the deadline is
  `min(startedAt + durationMinutes, closesAt)`, enforced on the server. Answers sent after the deadline are refused and
  the attempt is submitted automatically with what was saved.
* **One attempt.** Starting again while `IN_PROGRESS` returns the same paper (same shuffle, same saved answers, same
  deadline). A recruiter can reset an attempt (for example after a power cut) while the exam is `PUBLISHED`.
* **Marking.** Each question has `marks`. `SINGLE` has exactly one correct option, `MULTIPLE` one or more.
  Full marks only when the selected set equals the correct set. A wrong answer costs `marks * negativeMarking`
  (`0` to `1`); an unanswered question costs nothing. The total is never below 0.
  `percent = score / maxScore * 100`; `passed = percent >= passPercent`.
* **Never leaked.** Correct answers are returned only to the recruiter who owns the exam (never to students,
  and not to admins). Students get their score and pass/fail after submitting, not per-question answers.
* **Absence.** When the window closes (or the recruiter closes the exam early) every `NOT_STARTED` attempt becomes
  `ABSENT` and every `IN_PROGRESS` attempt is submitted. Students get an email either way.
* **Reminders.** A student who has not started gets one reminder 24 hours before the window closes (or halfway through a window shorter than 48 hours). Extending the window earns a new reminder.
* **Proctoring light.** The student page reports tab/window switches; the count is shown to the recruiter.

## Shared shapes

```
ExamStats    { eligible, assigned, notStarted, inProgress, submitted, absent, passed, failed }
             // eligible: DRAFT -> shortlisted applicants who would be assigned on publish; otherwise equals assigned
ExamSummary  { id, jobId, jobTitle, companyName, title, status: "DRAFT"|"PUBLISHED"|"CLOSED", durationMinutes,
               passPercent, negativeMarking, opensAt, closesAt, publishedAt, questionCount, totalMarks, stats: ExamStats }
Question     { id, position, topic, prompt, kind: "SINGLE"|"MULTIPLE", marks, options: [ { id, label, correct } ] }
ExamView     { ...ExamSummary, instructions, shuffle, questions: [Question] }       // recruiter only (has `correct`)
ResultRow    { attemptId, applicationId, studentName, studentEmail, department, cgpa, applicationStatus,
               status: "NOT_STARTED"|"IN_PROGRESS"|"SUBMITTED"|"ABSENT",
               score, maxScore, percent, passed /* true|false|null */, startedAt, submittedAt, autoSubmitted,
               timeTakenSeconds, tabSwitches, topics: [ { topic, earned, max } ],
               topicScores: [ { topic, score, max, percent } ] }   // per topic from the graded answers; [] unless SUBMITTED
ExamResults  { exam: ExamSummary,
               summary: { assigned, appeared, absent, passed, failed, averagePercent, highestPercent },
               rows: [ResultRow] }                                                    // best score first, then absent last
```

## Recruiter  (`/api/recruiters/exams`, RECRUITER only, own company's jobs)

| Method & path | Body | Result |
|---|---|---|
| `GET /` | | `[ExamSummary]` newest first |
| `POST /` | `ExamRequest` | `201 ExamView` (DRAFT) |
| `GET /{id}` | | `ExamView` |
| `PUT /{id}` | `ExamRequest` (full replace, DRAFT only) | `ExamView` |
| `DELETE /{id}` | | `204` (DRAFT only) |
| `POST /{id}/publish` | | `ExamView` (assigns + emails, see rules) |
| `POST /{id}/close` | | `ExamView` (absent / auto-submit, summary email to recruiters) |
| `PATCH /{id}/window` | `{ closesAt }` | `ExamView` (PUBLISHED only; must be in the future and after `opensAt`) |
| `GET /{id}/results` | | `ExamResults` |
| `POST /{id}/attempts/{attemptId}/reset` | | `ResultRow` (back to NOT_STARTED; PUBLISHED exams only; answers erased) |
| `POST /{id}/decide` | `{ advanceTo, rejectOthers, feedback }` | `{ advanced, rejected }` |

```
ExamRequest { jobId, title, instructions, durationMinutes /*5-240*/, passPercent /*1-100*/, negativeMarking /*0-1*/,
              shuffle, opensAt, closesAt,
              questions: [ { topic /*<=60, default "General"*/, prompt, kind, marks /*1-20*/,
                             options: [ { label, correct } ] /*2-6 options; SINGLE exactly one correct; MULTIPLE >=1*/ } ] }
```
`jobId` is fixed after creation. A DRAFT may be saved with zero questions; publishing needs at least 1 question,
`closesAt` in the future and `closesAt > opensAt`, and a job of the recruiter's company. At most 100 questions.
`POST /decide` (only when the exam is CLOSED): `advanceTo` is `"TECHNICAL_INTERVIEW"`, `"HR_INTERVIEW"`, `"SELECTED"`
or `null`. Every candidate who **passed** and is still in `ASSESSMENT` is moved there. If `rejectOthers`, every candidate
who failed or was absent and is still in `ASSESSMENT` is rejected (`feedback` is required and shown to them).
Each move sends the student the normal status email.

## Admin  (`/api/admin/exams`, read only)

`GET /` -> `[ExamSummary]` (all companies), `GET /{id}/results` -> `ExamResults` (rows without per-topic detail
is fine, but the shape is identical).

## Student  (`/api/students/exams`, STUDENT only, own attempts only)

```
StudentExamRow    { examId, attemptId, jobId, jobTitle, companyName, title, durationMinutes, questionCount, totalMarks,
                    passPercent, opensAt, closesAt,
                    state: "UPCOMING"|"OPEN"|"IN_PROGRESS"|"SUBMITTED"|"MISSED",
                    startedAt, deadlineAt, submittedAt, score, maxScore, percent, passed }
StudentExamDetail { ...StudentExamRow, instructions, negativeMarking, applicationStatus }
ExamPaper         { examId, attemptId, title, durationMinutes, startedAt, deadlineAt, serverNow, totalMarks, negativeMarking,
                    questions: [ { id, topic, prompt, kind, marks, options: [ { id, label } ] } ],   // shuffled per student
                    answers: { "<questionId>": [optionId, ...] } }
```
`state`: `UPCOMING` before `opensAt`; `OPEN` inside the window and not started; `IN_PROGRESS` started and before the
deadline; `SUBMITTED`; `MISSED` window closed without submitting.
`score`, `maxScore`, `percent`, `passed` are present only when `SUBMITTED`.

| Method & path | Body | Result |
|---|---|---|
| `GET /` | | `[StudentExamRow]` (soonest first) |
| `GET /{examId}` | | `StudentExamDetail` |
| `POST /{examId}/start` | | `ExamPaper` (409 if not open / already submitted / application no longer active) |
| `PUT /{examId}/answers` | `{ questionId, optionIds: [] }` | `{ deadlineAt, serverNow }` (empty array clears the answer; after the deadline, 409 with a field error named `examTimeUp`, and the attempt is submitted with what was saved) |
| `POST /{examId}/violations` | `{ type: "TAB_SWITCH" }` | `{ tabSwitches }` |
| `POST /{examId}/submit` | | `StudentExamDetail` (with the result; idempotent) |

`ExamPaper` and `answers` responses carry `Cache-Control: no-store`.

## Emails and notifications (templates)

`EXAM_ASSIGNED` (student, on assignment), `EXAM_REMINDER` (student, 24 h left), `EXAM_SUBMITTED` (student, with score),
`EXAM_MISSED` (student), `EXAM_RESET` (student), `EXAM_WINDOW_CHANGED` (students who still have to take it, when the closing time moves),
`EXAM_SUMMARY` (recruiters of the company, when the exam closes). Each is queued the moment the event happens, keyed so it can never be sent twice.
Links open `/student/exams`, `/recruiter/exams` or `/admin/exams`.

## Frontend routes

Student: `/student/exams` (list), `/student/exams/:id` (instructions / result), `/student/exams/:id/take` (the exam,
without the sidebar). Recruiter: `/recruiter/exams`, `/recruiter/exams/new?jobId=`, `/recruiter/exams/:id/edit`,
`/recruiter/exams/:id` (results). Admin: `/admin/exams`, `/admin/exams/:id` (read only results).

## Behaviour worth knowing

* The `PUT /answers` refusal after the deadline allows a 3 second grace for network delay; a save inside the grace is kept.
* `startedAt` and `deadlineAt` are whole seconds, so the deadline reads the same on every call.
* A candidate who is rejected or withdraws before starting no longer sees the exam (`GET` list/detail 404, `start` 409).
  When the exam closes, such a candidate is marked absent but is not emailed.
* A recruiter's scheduler (`ExamLifecycleJob`, every minute) submits overdue attempts, closes exams whose window ended and sends reminders.
  Students and recruiters also see the correct state at once when they open a page, without waiting for the job.
* Tests: `ExamGraderTest` (marking rules), `ExamsIntegrationTest` (21 tests: validation, publish/assign, late shortlisting,
  taking, negative marking, timer, windows, absence, reminders, decide, reset, isolation between students, recruiters and the office).

## Question bank (ready-made first-round questions)

The server ships 180 tough, company-style questions (124 hard, 56 medium) that recruiters add to an exam from the builder, either one by
one ("Add from question bank": filter by topic, subtopic, difficulty, search; code questions show in a monospace block) or in one click
with a template. The templates are short skill checks (ten questions is the normal first-round screen, so a student finishes in 10 to 20 minutes):

| Template id (first is the default) | Name | Questions | Minutes | Pass % | Negative | Composition |
|---|---|---|---|---|---|---|
| `skill-check` | Skill check | 10 | 20 | 50 | 0.25 | Quantitative Aptitude 3, Logical Reasoning 2, Verbal Ability 1, Coding & Technical 4 |
| `technical-skill-check` | Technical skill check | 10 | 15 | 50 | 0.25 | Coding & Technical 10 |
| `aptitude-check` | Aptitude check | 10 | 12 | 50 | 0.25 | Quantitative Aptitude 5, Logical Reasoning 4, Verbal Ability 1 |
| `extended-assessment` | Extended assessment | 20 | 35 | 55 | 0.25 | Quantitative Aptitude 6, Logical Reasoning 5, Verbal Ability 2, Coding & Technical 7 |

Every composition is satisfiable from the bank (a test checks that each topic has at least as many questions as the slot asks for).

**Skill fit in results.** `ResultRow.topicScores` holds, per topic of the exam, `score` (marks earned, never below zero), `max` (marks available) and
`percent` (two decimals), computed from the graded answers. It is `[]` for attempts that were never submitted. It is present in both the recruiter
results (`GET /api/recruiters/exams/{id}/results`) and the admin results (`GET /api/admin/exams/{id}/results`). The older `topics` field
(`earned`, `max`) is unchanged. The overall Skill fit badge (STRONG, MEETS, BELOW against the pass percent) is computed by the frontend.

| Topic | Questions | Subtopics |
|---|---|---|
| Quantitative Aptitude | 48 | Ages, Algebra, Averages, Boats and Streams, Clocks and Calendars, Data Interpretation, Geometry and Mensuration, Mixtures and Alligation, Number System, Percentages, Permutations and Combinations, Pipes and Cisterns, Probability, Profit and Loss, Ratio and Proportion, Remainders and Divisibility, Sequences and Series, Set Theory, Simple and Compound Interest, Time Speed Distance, Time and Work, Trains |
| Logical Reasoning | 36 | Blood Relations, Clocks and Calendars, Coding and Decoding, Cubes and Dice, Data Sufficiency, Direction Sense, Letter Series, Number Series, Puzzles, Ranking and Order, Seating Arrangement, Statement and Conclusions, Syllogisms, Venn Diagrams and Set Logic, Visual-free pattern logic |
| Verbal Ability | 24 | Error Spotting, Fill in the Blanks, Idioms and Usage, Para Jumbles, Reading Comprehension, Sentence Correction, Vocabulary in Context |
| Coding & Technical | 72 | Algorithms, Bit Manipulation and Operators, Computer Networks, DBMS, Data Structures, Debugging and Fixing Code, Object-Oriented Programming, Operating Systems, Output Prediction Java, Output Prediction JavaScript, Output Prediction Python, Recursion and Dry Run, SQL, Time and Space Complexity |

* `GET /api/recruiters/question-bank` (RECRUITER only) -> `{ questions: [{ id, topic, subtopic, difficulty, kind, marks, prompt, options: [{label, correct}], explanation }], templates: [{ id, name, description, durationMinutes, passPercent, negativeMarking, composition: [{topic, count}] }] }`.
  The bank carries answer keys, so it is never sent to students and is not a public file. Questions are copied into the exam, so later edits to
  the bank never change an exam that was already published.
* Code is written between lines of three backticks inside the question text; the student screen and the builder preview show it as code.
* Every key was produced or re-checked by running code (Python for the arithmetic and puzzles, `sqlite3` for SQL, the real Python / Java / Node
  for output questions, `ipaddress` and simulations for networking and OS). The verbal questions are grammar and logic items whose keys cannot
  be executed; they were reasoned twice and the uncertain ones were reviewed again.
* `QuestionBankServiceTest` guards the files on every build (all rules an exam enforces, key position spread, minimum size per topic and per template,
  hard share, closed code fences); `ExamsIntegrationTest` imports the whole bank into real exams through the API.
* Not included: live coding problems that run a candidate's program against test cases. That needs a sandbox for untrusted code and is a separate piece of work.
