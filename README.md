# CampusHire – Smart College Placement & Recruitment Portal

Three roles (Student, Company Recruiter, Placement Officer/Admin), Spring Boot REST API, React SPA, MySQL.

```
CampusHire/
  backend/    Spring Boot 3 (Java 21), Flyway migrations, JWT auth
  frontend/   React + Vite + Tailwind (added in Phase 3)
  docs/       ER diagram, architecture, DB setup script
  storage/    Private uploaded files (git-ignored, never web-served)
```

Docs: [Architecture](docs/ARCHITECTURE.md) · [ER diagram](docs/ER_DIAGRAM.md)

## Local development (uses your local MySQL on localhost:3306)

Prerequisites: JDK 21+ (JDK 23 works), Node 20+, MySQL 8 running locally.

### 1. Create the database (one time)

CampusHire uses its **own** database `campushire` and its **own** MySQL user, so it cannot affect other projects on the same server.

1. Open `docs/db-setup.sql` and change `CHANGE_ME_strong_password`.
2. Run it as a MySQL admin:
   ```
   "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p < docs\db-setup.sql
   ```

### 2. Configure the backend

```
copy backend\.env.example backend\.env
```
Set `DB_PASSWORD` (same as step 1), a random `JWT_SECRET` (32+ chars). The backend runs on port **8085** to avoid clashing with other local apps.

### 3. Run the backend

No Maven install needed; `backend/mvn.ps1` uses a project-local Maven (in `.tools/`, git-ignored) and JDK 21, and loads `backend/.env` for that process only.

```
cd backend
.\mvn.ps1 spring-boot:run     # http://localhost:8085 ; Flyway creates the 32 tables on first start
.\mvn.ps1 test                # unit + integration tests (use the separate campushire_test database)
```
API references: [Auth](docs/API_AUTH.md) · [Student](docs/API_STUDENT.md) · [Admin & recruiter](docs/API_ADMIN.md) · [Jobs & applications](docs/API_JOBS.md) · [Notifications & interviews](docs/API_INTERVIEWS.md) · [Candidate review & scoring](docs/API_REVIEW.md) · [Offers & email](docs/API_OFFERS.md) · [Analytics, reports & more](docs/API_PHASE9.md) · [Security](docs/SECURITY.md) · [Deployment](docs/DEPLOYMENT.md). Demo accounts and sample data for local development: [docs/DEMO_DATA.md](docs/DEMO_DATA.md). With `MAIL_DEV_CONSOLE=true` emails are printed in the backend console.

### 4. Run the frontend

```
cd frontend
npm install
npm run dev      # http://localhost:5174  (proxies /api to the backend on :8085)
npm test         # 749 tests (vitest + Testing Library)
npm run build    # production bundle in frontend/dist
```
The frontend uses **port 5174** (5173 is left free for other local projects). In development the Vite server proxies `/api`, so the browser talks to one origin and the HttpOnly auth cookies and CSRF cookie work without extra CORS setup. If you change the port, update `FRONTEND_URL` and `CORS_ORIGINS` in `backend/.env`.

## Phase status

See the build phase table in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#7-build-phases).
