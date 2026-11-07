# CampusHire – Entity Relationship Diagram

Source of truth: `backend/src/main/resources/db/migration/V1__init_schema.sql`.
Render this file in VS Code (Markdown Preview Mermaid Support) or on GitHub.

```mermaid
erDiagram
    ROLES ||--o{ USERS : "has"
    USERS ||--o{ VERIFICATION_TOKENS : "owns"
    USERS ||--o{ REFRESH_TOKENS : "owns"
    USERS ||--o| STUDENT_PROFILES : "is"
    USERS ||--o| RECRUITER_PROFILES : "is"
    USERS ||--o{ AUDIT_LOGS : "acts"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ EMAIL_LOGS : "emailed"
    USERS ||--o{ ANNOUNCEMENTS : "publishes"

    STUDENT_PROFILES ||--o{ ACADEMIC_RECORDS : "has"
    STUDENT_PROFILES ||--o{ STUDENT_SKILLS : "has"
    SKILLS ||--o{ STUDENT_SKILLS : "tagged"
    STUDENT_PROFILES ||--o{ PROJECTS : "builds"
    STUDENT_PROFILES ||--o{ CERTIFICATIONS : "earns"
    STUDENT_PROFILES ||--o{ INTERNSHIPS : "completes"
    STUDENT_PROFILES ||--o{ RESUMES : "uploads (versioned)"

    COMPANIES ||--o{ RECRUITER_PROFILES : "employs"
    COMPANIES ||--o{ COMPANY_VERIFICATIONS : "verified by"
    COMPANIES ||--o{ JOBS : "posts"
    USERS ||--o{ JOBS : "posted_by"
    PLACEMENT_DRIVES ||--o{ JOBS : "groups"
    JOBS ||--o{ JOB_SKILLS : "requires"
    SKILLS ||--o{ JOB_SKILLS : "required by"
    JOBS ||--o{ JOB_ROUNDS : "defines"
    JOBS ||--o{ REVIEW_CRITERIA : "weights"

    STUDENT_PROFILES ||--o{ APPLICATIONS : "submits"
    JOBS ||--o{ APPLICATIONS : "receives"
    RESUMES ||--o{ APPLICATIONS : "version used"
    APPLICATIONS ||--o{ APPLICATION_HISTORY : "audit trail"
    APPLICATIONS ||--o{ APPLICATION_SCORES : "advisory scores"
    APPLICATIONS ||--o{ INTERVIEWS : "scheduled"
    INTERVIEWS ||--o{ INTERVIEW_FEEDBACK : "feedback"
    APPLICATIONS ||--o| OFFERS : "results in"

    USERS {
        bigint id PK
        tinyint role_id FK
        varchar email UK
        varchar password_hash
        enum status
        bool email_verified
        int failed_login_count
        datetime locked_until
    }
    STUDENT_PROFILES {
        bigint id PK
        bigint user_id FK "UK"
        varchar roll_number "UK with college"
        varchar department
        decimal cgpa
        smallint active_backlogs
        enum enrollment_status
        enum placement_status
    }
    COMPANIES {
        bigint id PK
        varchar name UK
        enum verification_status
    }
    JOBS {
        bigint id PK
        bigint company_id FK
        decimal min_cgpa
        smallint max_active_backlogs
        smallint graduation_year
        datetime application_deadline
        enum status
    }
    APPLICATIONS {
        bigint id PK
        bigint student_id FK
        bigint job_id FK "UK(student_id, job_id)"
        bigint resume_id FK
        enum status
    }
    INTERVIEWS {
        bigint id PK
        bigint application_id FK
        enum round_type
        datetime scheduled_start
        enum status
    }
    OFFERS {
        bigint id PK
        bigint application_id FK "UK"
        decimal package_lpa
        enum status
    }
    EMAIL_LOGS {
        bigint id PK
        varchar dedupe_key "UK with to_address"
        enum status
        tinyint attempts
    }
```

## Key integrity rules enforced by the database

| Rule | Mechanism |
|------|-----------|
| One account per email | `uq_users_email` |
| One application per student per job | `uq_app_student_job` |
| One offer per application | `uq_offer_app` |
| Roll number unique within a college | `uq_sp_roll` |
| Resume versions never collide | `uq_resume_version (student_id, version_no)` |
| No duplicate notification/email for the same event | `uq_notif_dedupe`, `uq_email_dedupe` |
| CGPA 0–10, salary max ≥ min, interview end > start | `CHECK` constraints |
| Student/recruiter data removed with the user | `ON DELETE CASCADE` |
| History/audit never lost with a job or app | no cascade from users/jobs into history |
