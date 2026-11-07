# Phase 4 – Student API

All endpoints require a logged-in **STUDENT**. The student is always the logged-in user; there are no student ids in the URLs, and every child record (project, resume...) is looked up by `(id, studentId)`, so another student's id simply returns `404`. Mutating calls need the CSRF header (see [API_AUTH.md](API_AUTH.md)).

| Method & path | Purpose |
|---|---|
| `GET /api/students/me` | Profile, completion % and what is still missing |
| `PUT /api/students/me` | Update personal/academic details (college, roll number, enrolment and placement status can **not** be changed here) |
| `GET /api/students/me/dashboard` | Completion plus counts (skills, projects, resumes...) |
| `POST /api/students/me/photo` (multipart `file`) / `GET /api/students/me/photo` | PNG/JPEG/WebP up to 2 MB, validated by file signature |
| `GET/POST /api/students/academics`, `PUT/DELETE /api/students/academics/{id}` | Academic history |
| `GET/POST /api/students/projects`, `PUT/DELETE /api/students/projects/{id}` | Projects (tech stack is normalised) |
| `GET/POST /api/students/certifications`, `PUT/DELETE .../{id}` | Certifications |
| `GET/POST /api/students/internships`, `PUT/DELETE .../{id}` | Internships / work experience |
| `GET /api/students/skills`, `PUT /api/students/skills` | Replace the skill list (max 30, deduplicated, unknown names join the catalogue) |
| `GET /api/skills?q=` | Skills catalogue search (any logged-in user) |
| `POST /api/students/resume` (multipart `file`, optional `label`) | Upload a new resume **version** |
| `GET /api/students/resumes` | Version history |
| `PUT /api/students/resume/{id}/activate` | Make an older version the active one |
| `GET /api/students/resume/{id}/file?inline=true|false` | Preview / download (never public, `Cache-Control: no-store`) |
| `GET /api/students/resume/{id}/analysis` | Explainable, advisory-only resume feedback |
| `POST /api/auth/change-password` | Any role: verify current password, sign out other devices |

## Profile completion (computed on the server, 0-100)
Personal 20 (phone, address, photo, summary) + academic 20 (university, graduation year, CGPA) + skills 15 (3 or more) + projects 15 + resume 20 + certification or internship 10.

## Resume rules (enforced server side)
* The bytes must start with `%PDF-` and parse with PDFBox; the filename and the browser's content type are ignored.
* 5 MB maximum, 15 pages maximum, password-protected files rejected, the exact same file cannot be uploaded twice, 20 versions maximum.
* Files are stored **outside the web root** under a random name (`storage/resumes/{studentId}/{uuid}.pdf`); the display filename is sanitised and never used as a path.
* Text is extracted for the analysis (sections found, contact details, length, profile-skill vs resume-skill matching). The analysis never changes any status or score.

## Tests
`backend`: `StudentApiIntegrationTest` (26 tests: access control, CSRF, ownership isolation, validation, resume and photo security, change password) and `ServiceHelpersTest`.
`frontend`: file validation, projects page flows, account settings, progress bar.
