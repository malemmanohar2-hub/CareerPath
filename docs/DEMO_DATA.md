# Demo data (local development only)

A ready-made set of accounts and records so every screen has something to show. It is created through the real services, so the application history, emails and in-app notifications look exactly like real use.

**Never use this in production.** All demo accounts share one published password. The seeder refuses to run when `COOKIE_SECURE=true`.

## Turning it on
It is off by default. Start the backend once with `DEMO_DATA=true` (for example `$env:DEMO_DATA='true'` before `.\mvn.ps1 spring-boot:run`). It runs once: if the demo officer already exists it does nothing, so later restarts are safe.

## Logins
Password for **every** demo account: `Demo@12345`

| Role | Email | Notes |
|---|---|---|
| Placement officer | `officer@demo.campushire.example` | Dr. Kavya Menon. Sees the approval and verification queues, jobs, interviews |
| Recruiter | `hr@nimbus.example` | Nimbus Labs (approved): Backend Engineer, Software Engineering Intern |
| Recruiter | `talent@veridian.example` | Veridian Systems (approved): Frontend Developer, Full Stack Developer, plus a draft DevOps job |
| Recruiter | `jobs@brightpath.example` | BrightPath Analytics (approved): Data Analyst, Machine Learning Intern |
| Recruiter | `hr@pixelforge.example` | PixelForge Studios, **awaiting approval**. Can log in but cannot post jobs until the officer approves |

On the login page pick the matching tab (Student, Recruiter or Placement Officer).

### Students (`<name>@demo.campushire.example`)
| Student | Department | CGPA | What they show off |
|---|---|---|---|
| `aarav` Aarav Sharma | Computer Science & Engineering | 8.9 | Strongest backend profile; technical interview booked; recruiter note and manual score |
| `meera` Meera Joshi | Computer Science & Engineering | 8.7 | Selected for the internship and **accepted the offer (placed)**; also in an HR interview |
| `diya` Diya Patel | Information Technology | 8.4 | Shortlisted, on-site interview; second application pending |
| `ananya` Ananya Iyer | Electronics | 9.1 | Top CGPA; under review and shortlisted for different jobs |
| `rohan` Rohan Mehta | Computer Science & Engineering | 7.6 | Shortlisted, online assessment booked |
| `sneha` Sneha Nair | Computer Science & Engineering | 8.0 | One application pending, one **rejected with feedback** |
| `karthik`, `pooja`, `ishaan` | various | 7.2 to 8.2 | Applications waiting for review; Ishaan has one backlog |
| `vikram` | Mechanical | 7.0 | Not eligible for most jobs (skills), shows the eligibility reasons |
| `arjun` | Information Technology | 6.4 | CGPA below most minimums, shows "not eligible" |
| `rahul`, `tara` | | | **Enrolment not yet verified**, waiting in the officer's queue |
| `yash` | Mechanical | | Brand-new account with an empty profile (profile-completion prompts) |

## What you can try
- **Officer:** approve PixelForge in Recruiter Verification; verify Rahul and Tara in Student Management; browse jobs and interviews.
- **Recruiter (Nimbus or BrightPath):** open Applications, sort a job by best match, open a candidate for the full review, compare candidates, shortlist several at once.
- **Student:** see eligibility reasons per job, track applications, find interviews in the calendar and request a reschedule.

## Starting over
The seeder only skips when the demo officer exists. To re-create the data, remove the demo rows (or use a fresh database) and start with `DEMO_DATA=true` again.

## Offers in the demo data
- **Meera** (`meera`) has an **accepted** offer from Nimbus Labs (Software Engineering Intern), which is why she shows as placed.
- **Ananya** (`ananya`) has a **published** offer from BrightPath Analytics (Machine Learning Intern) waiting for her answer. Log in as her and open *My Offers* to accept or decline it.
- **Aarav** (`aarav`) is selected for Backend Engineer at Nimbus Labs with a **draft** offer. Log in as `hr@nimbus.example`, open *Offers* and publish it, then answer it as Aarav.
- The placement officer sees all of these under *Offers*, and every email under *Email delivery*. In development mode emails are printed to the server log, so they show as "Delivered".

## Placement-office content in the demo data
- Two **placement drives** ("Autumn 2026 campus recruitment", ongoing, with jobs attached, and a planned "Winter internship drive"), three **announcements** (one for everybody and pinned, one for students, one for recruiters) and six **preparation resources**.
- The institution name is "CampusHire Institute of Technology" and the placement season is 2026-27.
- Log in as the officer to see the **Placement analytics**, **Reports**, **Placement calendar**, **Audit logs** and **System settings** pages filled with real activity; log in as `hr@nimbus.example` for **Candidate search** and **Hiring analytics**.
