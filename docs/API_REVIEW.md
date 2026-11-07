# Phase 7 – Candidate review, scoring and shortlisting

All endpoints are **RECRUITER only** and scoped to the recruiter's own company. Another company's application or job is always a plain `404`, never a hint that the id exists. Calls that change data need the CSRF header, and (except for reading) a company that the placement office has approved.

## Candidate review
| Method & path | Purpose |
|---|---|
| `GET /api/recruiters/applications/{id}` | Everything about one applicant: profile, skills (tagged `REQUIRED` / `PREFERRED` / `OTHER`), skills the job needs that they no longer list, projects, internships, certifications, the resume they applied with, the match scorecard, internal notes, history and the moves allowed from the current stage |
| `GET /api/recruiters/applications/{id}/resume?inline` | The exact resume version the student applied with (`application/pdf`, `no-store`, `nosniff`). Every view is written to the audit log as `RESUME_VIEWED` |
| `PUT /api/recruiters/applications/{id}/notes` `{notes}` | Internal notes (max 2000 chars, no `<` or `>`). A blank value clears them. **Never shown to students** |

A recruiter sees only what is needed to review: name, email, academics, backlogs, links, summary, portfolio. The phone number is not included.

## The match score (advisory)
Scoring is a pure function of the profile (`ScoringService`), in the same spirit as the eligibility engine. **Scores never change an application's status.** Every number comes with a plain-English reason.

| Criterion | How the automatic score works | Default weight |
|---|---|---|
| `RELEVANT_SKILLS` | Share of the job's required skills the student has (85%), plus preferred skills (15%). Not scored if the job lists no required skills | 40 |
| `PROJECT_RELEVANCE` | How many required skills appear in their projects (whole-word match, so "Java" is not found in "JavaScript"), plus how many projects they have | 25 |
| `INTERNSHIP_EXPERIENCE` | Months of internships and work experience; six months is full marks | 15 |
| `ASSESSMENT_PERFORMANCE` | Never automatic. Only the recruiter can enter it | 0 |
| `RESUME_COMPLETENESS` | Resume, summary, 3+ skills, a project, certification, GitHub/LinkedIn link, internship | 20 |

The **overall** score is the weighted average of the criteria that have a score. Criteria with no score are left out, and `coveragePercent` says how much of the total weight the result is based on. A recruiter's own score for a criterion replaces the automatic one for that criterion. It needs a reason of 5 to 500 characters, and it can be reset to the automatic score. Automatic scores are computed on demand and are not stored, so they can never be stale. Only the recruiter's own scores and the weights are saved.

| Method & path | Purpose |
|---|---|
| `PUT /api/recruiters/applications/{id}/scores/{code}` `{score 0-100, reason}` | Set your own score for one criterion. Returns the updated scorecard |
| `DELETE /api/recruiters/applications/{id}/scores/{code}` | Go back to the automatic score (harmless if there was none) |
| `GET /api/recruiters/jobs/{id}/criteria` | The job's weights (`isDefault: true` until customised) |
| `PUT /api/recruiters/jobs/{id}/criteria` `{weights:{CODE: n}}` | Replace the weights. All five criteria must be given, each 0 to 100, adding up to exactly 100 |

## Ranking, comparing and shortlisting
| Method & path | Purpose |
|---|---|
| `GET /api/recruiters/applications?jobId&sort=match` | The applicant list of one job, best match first, each row with `matchScore`. Needs a job (`400` otherwise). Looks at up to 500 applicants. `sort=recent` (the default) has no scores |
| `GET /api/recruiters/applications/compare?ids=1,2,3` | Side by side: key facts, required skills matched and missing, and each criterion's score. 2 to 4 distinct applicants of the **same job**, all in your company |
| `POST /api/recruiters/applications/bulk-status` `{applicationIds (1-100), status, remarks}` | Move many candidates at once. `status` is `UNDER_REVIEW`, `SHORTLISTED` or `REJECTED` (rejecting needs `remarks`, which the students see) |

Bulk updates are **not** one big transaction. Each candidate goes through the normal status rules (and sends its normal notification) on its own, and the response lists the result for every id (`succeeded`, `failed`, `items[{applicationId, ok, message}]`). One candidate that cannot move, for example someone already rejected or not yours, never blocks the others.

## Audit trail
`RESUME_VIEWED`, `APPLICATION_NOTES_UPDATED`, `APPLICATION_SCORE_SET`, `APPLICATION_SCORE_CLEARED`, `JOB_CRITERIA_UPDATED`, plus the usual `APPLICATION_<STATUS>` entries for every move.

## In the web app
- **Applications**: checkboxes, a bulk bar (Shortlist, Mark under review, Reject…, Compare), a Sort menu (Best match first once a job is chosen), and a Scoring criteria button for the chosen job.
- **Review** (`/recruiter/applications/:id`): scorecard with reasons, skill chips, projects, experience, resume preview and download, private notes, history.
- **Compare** (`/recruiter/applications/compare?ids=…`): the best value in each row is highlighted.
- **Shortlisted Students** (`/recruiter/shortlisted`): the Applications page pre-filtered to shortlisted candidates.
