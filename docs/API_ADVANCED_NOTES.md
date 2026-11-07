# Advanced features: how the backend reads the contract

`API_ADVANCED.md` is implemented as written. These are the places where the contract left room, and what the backend does. The shapes and URLs are exactly as in the contract.

## Job match
- **`matched` / `missing` / `bonus`:** `matched` = the job's *required* skills the student has (`required: true`). `bonus` = the job's *preferred* skills the student has (`required: false`). `missing` = every skill the student lacks: required ones first (`required: true`), then preferred ones (`required: false`). The headline counts required skills only.
- **Score when a part is empty:** the formula is 70 / 20 / 10. A part the job does not list is left out and the remaining parts are rescaled, so a job with only required skills still reaches 100 for a full match and a job with no skills at all scores on eligibility alone (100 if `ELIGIBLE`, otherwise 0). Eligibility is all-or-nothing: only `ELIGIBLE` earns its 10 points (`NOT_VERIFIED` earns none).
- **Visibility:** the job is looked up through the same rules as `GET /students/jobs/{id}` (drafts and archived jobs, and closed jobs the student never applied to, answer 404).
- **Tips:** at most 4. Up to 3 "Add X to your skills..." tips for missing required skills, then profile gaps in this order: no skills on the profile, no resume uploaded, no projects added.
- **`practiceTopics`:** a missing skill whose catalogue category is a technology (language, framework, database, tool, cloud) or that is unknown maps to "Coding & Technical"; keyword rules send names about maths/statistics/finance to "Quantitative Aptitude", logic/analytical/problem solving to "Logical Reasoning", and communication/English/writing/teamwork (or any other soft skill) to "Verbal Ability". Duplicates are removed, order follows the missing list.

## Skill insights
Counts come from published jobs with a future deadline (the same set as the student job list). A skill is counted once per job, required or preferred. Ties are broken alphabetically. Skills compare case-insensitively and are shown with the spelling of the first job that lists them.

## Resume fit
- `jobFit` is only present when `jobId` is given (the field is omitted, not null, otherwise).
- Score = share of keywords found, with the job's required skills counting double. A resume with no readable text scores 0 and says so in `advice`.
- Words from the title and description: title words first, then the most frequent description words, at most 10, skipping stop-words, filler words common to every posting (for example "experience", "team", "role") and words that are already part of a listed skill name. They are shown in lower case.

## Calendar
- Exam windows: a student's *published* exams that they were assigned (an exam never started by someone no longer in the process is hidden, as in their exam list); a recruiter's *published* company exams. Closed or draft exams are not listed. The event runs from `opensAt` to `closesAt`.
- Placement drives are all-day events (`DTSTART;VALUE=DATE`, exclusive end date), not UTC times, because a drive has dates and no times. They come from every drive that is not cancelled and ends within the last 7 days or later.
- `GET /interviews/{id}/calendar.ics` exports a cancelled interview with `STATUS:CANCELLED` and no alarm (the full calendar skips cancelled interviews).

## Certificates
- `role` is the offer's designation (what the company offered), not the job posting title.
- `POST /students/offers/{id}/certificate` answers 404 for another student's offer **and for the student's own draft offer** (a draft is invisible to its student, as everywhere else), 409 `Only an accepted offer can be certified` for any other non-accepted state, and 200 for the first call and every repeat.
- `GET /students/certificates` lists existing credentials of accepted offers; an accepted offer without a credential yet is simply not in the list.
- A credential only verifies while its offer is still `ACCEPTED`.
- The code column is case sensitive (`ascii_bin`), so codes that differ only by letter case are different codes.
- Public verify is limited per client address by `request.getRemoteAddr()`. Behind a reverse proxy configure `server.forward-headers-strategy` so that is the real visitor address (same note as the login limiter).
