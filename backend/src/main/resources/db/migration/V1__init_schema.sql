-- =====================================================================
-- CampusHire  |  V1  |  Core schema (MySQL 8, InnoDB, utf8mb4)
-- Managed by Flyway. Never edit an applied migration; add V2__, V3__ ...
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. IDENTITY & ACCESS
-- ---------------------------------------------------------------------
CREATE TABLE roles (
    id          TINYINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    name        VARCHAR(30)  NOT NULL,
    description VARCHAR(255),
    CONSTRAINT uq_roles_name UNIQUE (name)
) ENGINE=InnoDB;

-- Roles are seeded here, never chosen from the frontend.
INSERT INTO roles (name, description) VALUES
  ('STUDENT',  'College student seeking placement'),
  ('RECRUITER','Company recruiter'),
  ('ADMIN',    'Placement officer / system administrator');

CREATE TABLE users (
    id                   BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    role_id              TINYINT UNSIGNED NOT NULL,
    email                VARCHAR(190) NOT NULL,
    password_hash        VARCHAR(100) NOT NULL,                 -- BCrypt
    full_name            VARCHAR(120) NOT NULL,
    phone                VARCHAR(20),
    status               ENUM('PENDING_VERIFICATION','ACTIVE','SUSPENDED','DELETED')
                         NOT NULL DEFAULT 'PENDING_VERIFICATION',
    email_verified       BOOLEAN NOT NULL DEFAULT FALSE,
    failed_login_count   INT NOT NULL DEFAULT 0,
    locked_until         DATETIME NULL,
    last_login_at        DATETIME NULL,
    created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_users_email UNIQUE (email),
    CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id),
    INDEX idx_users_role_status (role_id, status)
) ENGINE=InnoDB;

-- One table for email-verification and password-reset tokens.
-- Only a SHA-256 hash of the token is stored; the raw token is only in the email.
CREATE TABLE verification_tokens (
    id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    user_id     BIGINT UNSIGNED NOT NULL,
    token_hash  CHAR(64) NOT NULL,
    type        ENUM('EMAIL_VERIFY','PASSWORD_RESET') NOT NULL,
    expires_at  DATETIME NOT NULL,
    used_at     DATETIME NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_vt_hash UNIQUE (token_hash),
    CONSTRAINT fk_vt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_vt_user_type (user_id, type)
) ENGINE=InnoDB;

-- Refresh tokens (hashed) allow real server-side logout and rotation.
CREATE TABLE refresh_tokens (
    id           BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    user_id      BIGINT UNSIGNED NOT NULL,
    token_hash   CHAR(64) NOT NULL,
    expires_at   DATETIME NOT NULL,
    revoked_at   DATETIME NULL,
    user_agent   VARCHAR(255),
    ip_address   VARCHAR(45),
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_rt_hash UNIQUE (token_hash),
    CONSTRAINT fk_rt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_rt_user (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. STUDENT DOMAIN
-- ---------------------------------------------------------------------
CREATE TABLE student_profiles (
    id                 BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    user_id            BIGINT UNSIGNED NOT NULL,
    roll_number        VARCHAR(40)  NOT NULL,
    college_name       VARCHAR(150) NOT NULL,
    university         VARCHAR(150),
    department         VARCHAR(100) NOT NULL,
    academic_year      TINYINT UNSIGNED,
    graduation_year    SMALLINT UNSIGNED,
    cgpa               DECIMAL(4,2),
    active_backlogs    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    backlog_history    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    address            VARCHAR(255),
    photo_path         VARCHAR(255),
    github_url         VARCHAR(255),
    linkedin_url       VARCHAR(255),
    summary            TEXT,
    achievements       TEXT,
    enrollment_status  ENUM('UNVERIFIED','VERIFIED','REJECTED') NOT NULL DEFAULT 'UNVERIFIED',
    placement_status   ENUM('NOT_PLACED','PLACED','OPTED_OUT') NOT NULL DEFAULT 'NOT_PLACED',
    profile_completion TINYINT UNSIGNED NOT NULL DEFAULT 0,
    created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_sp_user UNIQUE (user_id),
    CONSTRAINT uq_sp_roll UNIQUE (college_name, roll_number),
    CONSTRAINT fk_sp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT ck_sp_cgpa CHECK (cgpa IS NULL OR (cgpa >= 0 AND cgpa <= 10)),
    INDEX idx_sp_dept_year (department, graduation_year),
    INDEX idx_sp_placement (placement_status)
) ENGINE=InnoDB;

CREATE TABLE academic_records (
    id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    student_id    BIGINT UNSIGNED NOT NULL,
    level         ENUM('TENTH','TWELFTH','DIPLOMA','UNDERGRADUATE','POSTGRADUATE','SEMESTER') NOT NULL,
    institution   VARCHAR(150) NOT NULL,
    board         VARCHAR(100),
    semester      TINYINT UNSIGNED,
    score         DECIMAL(5,2) NOT NULL,
    score_scale   ENUM('PERCENTAGE','CGPA10','CGPA4') NOT NULL DEFAULT 'PERCENTAGE',
    year_of_pass  SMALLINT UNSIGNED,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_ar_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    INDEX idx_ar_student (student_id)
) ENGINE=InnoDB;

CREATE TABLE skills (
    id        INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    name      VARCHAR(80) NOT NULL,
    category  ENUM('LANGUAGE','FRAMEWORK','DATABASE','TOOL','CLOUD','SOFT','OTHER') NOT NULL DEFAULT 'OTHER',
    CONSTRAINT uq_skills_name UNIQUE (name)
) ENGINE=InnoDB;

CREATE TABLE student_skills (
    student_id   BIGINT UNSIGNED NOT NULL,
    skill_id     INT UNSIGNED NOT NULL,
    proficiency  ENUM('BEGINNER','INTERMEDIATE','ADVANCED') NOT NULL DEFAULT 'INTERMEDIATE',
    PRIMARY KEY (student_id, skill_id),
    CONSTRAINT fk_ss_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    CONSTRAINT fk_ss_skill   FOREIGN KEY (skill_id)   REFERENCES skills(id),
    INDEX idx_ss_skill (skill_id)
) ENGINE=InnoDB;

CREATE TABLE projects (
    id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    student_id    BIGINT UNSIGNED NOT NULL,
    title         VARCHAR(150) NOT NULL,
    description   TEXT NOT NULL,
    tech_stack    VARCHAR(500) NOT NULL,             -- comma separated; also searchable
    contribution  TEXT,
    github_url    VARCHAR(255),
    live_url      VARCHAR(255),
    image_path    VARCHAR(255),
    start_date    DATE,
    end_date      DATE,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_pr_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    INDEX idx_pr_student (student_id),
    FULLTEXT INDEX ft_pr_tech (tech_stack, title)
) ENGINE=InnoDB;

CREATE TABLE certifications (
    id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    student_id     BIGINT UNSIGNED NOT NULL,
    name           VARCHAR(150) NOT NULL,
    issuer         VARCHAR(150) NOT NULL,
    issue_date     DATE,
    expiry_date    DATE,
    credential_url VARCHAR(255),
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ce_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    INDEX idx_ce_student (student_id)
) ENGINE=InnoDB;

CREATE TABLE internships (
    id           BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    student_id   BIGINT UNSIGNED NOT NULL,
    company_name VARCHAR(150) NOT NULL,
    role_title   VARCHAR(120) NOT NULL,
    description  TEXT,
    start_date   DATE,
    end_date     DATE,
    is_work_experience BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_in_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    INDEX idx_in_student (student_id)
) ENGINE=InnoDB;

-- Resumes are versioned. Files live OUTSIDE the web root; only storage_key is stored.
CREATE TABLE resumes (
    id                BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    student_id        BIGINT UNSIGNED NOT NULL,
    version_no        INT UNSIGNED NOT NULL,
    label             VARCHAR(80),
    original_filename VARCHAR(255) NOT NULL,
    storage_key       VARCHAR(255) NOT NULL,
    content_type      VARCHAR(60)  NOT NULL DEFAULT 'application/pdf',
    size_bytes        INT UNSIGNED NOT NULL,
    sha256            CHAR(64) NOT NULL,
    extracted_text    MEDIUMTEXT,
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    uploaded_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_resume_version UNIQUE (student_id, version_no),
    CONSTRAINT uq_resume_key UNIQUE (storage_key),
    CONSTRAINT fk_rs_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    INDEX idx_rs_student_active (student_id, is_active)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. COMPANY / RECRUITER DOMAIN
-- ---------------------------------------------------------------------
CREATE TABLE companies (
    id                  BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    name                VARCHAR(150) NOT NULL,
    website             VARCHAR(255),
    email_domain        VARCHAR(120),
    industry            VARCHAR(100),
    size_range          VARCHAR(40),
    headquarters        VARCHAR(150),
    description         TEXT,
    logo_path           VARCHAR(255),
    verification_status ENUM('PENDING','APPROVED','REJECTED','SUSPENDED') NOT NULL DEFAULT 'PENDING',
    created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_company_name UNIQUE (name),
    INDEX idx_company_status (verification_status)
) ENGINE=InnoDB;

CREATE TABLE recruiter_profiles (
    id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    user_id     BIGINT UNSIGNED NOT NULL,
    company_id  BIGINT UNSIGNED NOT NULL,
    designation VARCHAR(100) NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_rp_user UNIQUE (user_id),
    CONSTRAINT fk_rp_user    FOREIGN KEY (user_id)    REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_rp_company FOREIGN KEY (company_id) REFERENCES companies(id),
    INDEX idx_rp_company (company_id)
) ENGINE=InnoDB;

CREATE TABLE company_verifications (
    id              BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    company_id      BIGINT UNSIGNED NOT NULL,
    submitted_by    BIGINT UNSIGNED NOT NULL,
    document_type   VARCHAR(60) NOT NULL,
    document_path   VARCHAR(255),
    status          ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
    reviewed_by     BIGINT UNSIGNED NULL,
    review_remarks  VARCHAR(500),
    submitted_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at     DATETIME NULL,
    CONSTRAINT fk_cv_company  FOREIGN KEY (company_id)   REFERENCES companies(id) ON DELETE CASCADE,
    CONSTRAINT fk_cv_submit   FOREIGN KEY (submitted_by) REFERENCES users(id),
    CONSTRAINT fk_cv_reviewer FOREIGN KEY (reviewed_by)  REFERENCES users(id),
    INDEX idx_cv_status (status)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. JOBS
-- ---------------------------------------------------------------------
CREATE TABLE placement_drives (
    id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    title       VARCHAR(150) NOT NULL,
    description TEXT,
    start_date  DATE NOT NULL,
    end_date    DATE NOT NULL,
    status      ENUM('PLANNED','ONGOING','COMPLETED','CANCELLED') NOT NULL DEFAULT 'PLANNED',
    created_by  BIGINT UNSIGNED NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pd_creator FOREIGN KEY (created_by) REFERENCES users(id),
    CONSTRAINT ck_pd_dates CHECK (end_date >= start_date)
) ENGINE=InnoDB;

CREATE TABLE jobs (
    id                   BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    company_id           BIGINT UNSIGNED NOT NULL,
    posted_by            BIGINT UNSIGNED NOT NULL,
    drive_id             BIGINT UNSIGNED NULL,
    title                VARCHAR(150) NOT NULL,
    description          TEXT NOT NULL,
    job_type             ENUM('FULL_TIME','INTERNSHIP','INTERNSHIP_PPO','CONTRACT') NOT NULL DEFAULT 'FULL_TIME',
    location             VARCHAR(150),
    work_mode            ENUM('ONSITE','REMOTE','HYBRID') NOT NULL DEFAULT 'ONSITE',
    salary_min_lpa       DECIMAL(6,2),
    salary_max_lpa       DECIMAL(6,2),
    min_cgpa             DECIMAL(4,2) NOT NULL DEFAULT 0,
    max_active_backlogs  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    graduation_year      SMALLINT UNSIGNED,
    allowed_departments  VARCHAR(500),                -- comma-separated; NULL = all
    openings             INT UNSIGNED NOT NULL DEFAULT 1,
    application_deadline DATETIME NOT NULL,
    status               ENUM('DRAFT','PUBLISHED','CLOSED','ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    published_at         DATETIME NULL,
    created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_jobs_company FOREIGN KEY (company_id) REFERENCES companies(id),
    CONSTRAINT fk_jobs_poster  FOREIGN KEY (posted_by)  REFERENCES users(id),
    CONSTRAINT fk_jobs_drive   FOREIGN KEY (drive_id)   REFERENCES placement_drives(id) ON DELETE SET NULL,
    CONSTRAINT ck_jobs_salary  CHECK (salary_max_lpa IS NULL OR salary_min_lpa IS NULL OR salary_max_lpa >= salary_min_lpa),
    INDEX idx_jobs_status_deadline (status, application_deadline),
    INDEX idx_jobs_company (company_id),
    FULLTEXT INDEX ft_jobs_search (title, description)
) ENGINE=InnoDB;

CREATE TABLE job_skills (
    job_id    BIGINT UNSIGNED NOT NULL,
    skill_id  INT UNSIGNED NOT NULL,
    required  BOOLEAN NOT NULL DEFAULT TRUE,          -- FALSE = preferred
    PRIMARY KEY (job_id, skill_id),
    CONSTRAINT fk_js_job   FOREIGN KEY (job_id)   REFERENCES jobs(id) ON DELETE CASCADE,
    CONSTRAINT fk_js_skill FOREIGN KEY (skill_id) REFERENCES skills(id),
    INDEX idx_js_skill (skill_id)
) ENGINE=InnoDB;

CREATE TABLE job_rounds (
    id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    job_id      BIGINT UNSIGNED NOT NULL,
    round_no    TINYINT UNSIGNED NOT NULL,
    round_type  ENUM('SCREENING','ASSESSMENT','TECHNICAL','HR','GROUP_DISCUSSION') NOT NULL,
    description VARCHAR(255),
    CONSTRAINT uq_jr UNIQUE (job_id, round_no),
    CONSTRAINT fk_jr_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. APPLICATIONS & REVIEW
-- ---------------------------------------------------------------------
CREATE TABLE applications (
    id               BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    student_id       BIGINT UNSIGNED NOT NULL,
    job_id           BIGINT UNSIGNED NOT NULL,
    resume_id        BIGINT UNSIGNED NOT NULL,         -- resume version used
    status           ENUM('APPLIED','UNDER_REVIEW','SHORTLISTED','ASSESSMENT',
                          'TECHNICAL_INTERVIEW','HR_INTERVIEW','SELECTED','REJECTED',
                          'OFFER_ACCEPTED','OFFER_DECLINED','WITHDRAWN') NOT NULL DEFAULT 'APPLIED',
    recruiter_feedback VARCHAR(1000),                  -- visible to student
    internal_notes     TEXT,                           -- recruiter-only
    applied_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_app_student_job UNIQUE (student_id, job_id),          -- no duplicate applications
    CONSTRAINT fk_app_student FOREIGN KEY (student_id) REFERENCES student_profiles(id),
    CONSTRAINT fk_app_job     FOREIGN KEY (job_id)     REFERENCES jobs(id),
    CONSTRAINT fk_app_resume  FOREIGN KEY (resume_id)  REFERENCES resumes(id),
    INDEX idx_app_job_status (job_id, status),
    INDEX idx_app_student (student_id)
) ENGINE=InnoDB;

CREATE TABLE application_history (
    id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    application_id BIGINT UNSIGNED NOT NULL,
    from_status    VARCHAR(30),
    to_status      VARCHAR(30) NOT NULL,
    changed_by     BIGINT UNSIGNED NOT NULL,
    remarks        VARCHAR(500),
    changed_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ah_app  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
    CONSTRAINT fk_ah_user FOREIGN KEY (changed_by)     REFERENCES users(id),
    INDEX idx_ah_app (application_id, changed_at)
) ENGINE=InnoDB;

-- Transparent, advisory-only review scoring. Recruiter always decides.
CREATE TABLE review_criteria (
    id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    job_id      BIGINT UNSIGNED NOT NULL,
    code        ENUM('RELEVANT_SKILLS','PROJECT_RELEVANCE','INTERNSHIP_EXPERIENCE',
                     'ASSESSMENT_PERFORMANCE','RESUME_COMPLETENESS') NOT NULL,
    weight      TINYINT UNSIGNED NOT NULL,             -- 0..100, all weights per job sum to 100
    CONSTRAINT uq_rc UNIQUE (job_id, code),
    CONSTRAINT fk_rc_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
    CONSTRAINT ck_rc_weight CHECK (weight <= 100)
) ENGINE=InnoDB;

CREATE TABLE application_scores (
    id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    application_id BIGINT UNSIGNED NOT NULL,
    criterion_code VARCHAR(40) NOT NULL,
    auto_score     TINYINT UNSIGNED,                   -- advisory, system computed (0-100)
    auto_reason    VARCHAR(500),                       -- explanation shown to recruiter
    manual_score   TINYINT UNSIGNED,                   -- recruiter override / correction
    manual_reason  VARCHAR(500),
    updated_by     BIGINT UNSIGNED NULL,
    updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_as UNIQUE (application_id, criterion_code),
    CONSTRAINT fk_as_app  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
    CONSTRAINT fk_as_user FOREIGN KEY (updated_by)     REFERENCES users(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. INTERVIEWS & OFFERS
-- ---------------------------------------------------------------------
CREATE TABLE interviews (
    id               BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    application_id   BIGINT UNSIGNED NOT NULL,
    round_type       ENUM('TECHNICAL','HR','ASSESSMENT','GROUP_DISCUSSION') NOT NULL,
    scheduled_start  DATETIME NOT NULL,
    scheduled_end    DATETIME NOT NULL,
    mode             ENUM('ONLINE','ONSITE','PHONE') NOT NULL DEFAULT 'ONLINE',
    meeting_link     VARCHAR(255),
    location         VARCHAR(255),
    instructions     TEXT,
    status           ENUM('SCHEDULED','RESCHEDULE_REQUESTED','RESCHEDULED','COMPLETED','CANCELLED','NO_SHOW')
                     NOT NULL DEFAULT 'SCHEDULED',
    reschedule_reason VARCHAR(500),
    scheduled_by     BIGINT UNSIGNED NOT NULL,
    reminder_sent    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_iv_app  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
    CONSTRAINT fk_iv_user FOREIGN KEY (scheduled_by)   REFERENCES users(id),
    CONSTRAINT ck_iv_time CHECK (scheduled_end > scheduled_start),
    INDEX idx_iv_start (scheduled_start, status),
    INDEX idx_iv_app (application_id)
) ENGINE=InnoDB;

CREATE TABLE interview_feedback (
    id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    interview_id  BIGINT UNSIGNED NOT NULL,
    reviewer_id   BIGINT UNSIGNED NOT NULL,
    rating        TINYINT UNSIGNED,
    strengths     TEXT,
    improvements  TEXT,
    result        ENUM('PASS','FAIL','HOLD') NOT NULL,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_if UNIQUE (interview_id, reviewer_id),
    CONSTRAINT fk_if_iv   FOREIGN KEY (interview_id) REFERENCES interviews(id) ON DELETE CASCADE,
    CONSTRAINT fk_if_user FOREIGN KEY (reviewer_id)  REFERENCES users(id),
    CONSTRAINT ck_if_rating CHECK (rating IS NULL OR rating BETWEEN 1 AND 5)
) ENGINE=InnoDB;

CREATE TABLE offers (
    id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    application_id BIGINT UNSIGNED NOT NULL,
    package_lpa    DECIMAL(6,2) NOT NULL,
    designation    VARCHAR(120) NOT NULL,
    joining_date   DATE,
    location       VARCHAR(150),
    terms          TEXT,
    status         ENUM('DRAFT','PUBLISHED','ACCEPTED','DECLINED','WITHDRAWN','EXPIRED') NOT NULL DEFAULT 'DRAFT',
    valid_until    DATETIME,
    published_at   DATETIME NULL,
    responded_at   DATETIME NULL,
    created_by     BIGINT UNSIGNED NOT NULL,
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_offer_app UNIQUE (application_id),
    CONSTRAINT fk_of_app  FOREIGN KEY (application_id) REFERENCES applications(id),
    CONSTRAINT fk_of_user FOREIGN KEY (created_by)     REFERENCES users(id),
    INDEX idx_of_status (status)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. COMMUNICATION
-- ---------------------------------------------------------------------
CREATE TABLE notifications (
    id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    user_id     BIGINT UNSIGNED NOT NULL,
    type        VARCHAR(40) NOT NULL,
    title       VARCHAR(150) NOT NULL,
    message     VARCHAR(500) NOT NULL,
    link        VARCHAR(255),
    dedupe_key  VARCHAR(120),                         -- prevents duplicate notifications
    is_read     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_notif_dedupe UNIQUE (user_id, dedupe_key),
    CONSTRAINT fk_nt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_nt_user_read (user_id, is_read, created_at)
) ENGINE=InnoDB;

CREATE TABLE email_logs (
    id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    user_id        BIGINT UNSIGNED NULL,
    to_address     VARCHAR(190) NOT NULL,
    template       VARCHAR(60)  NOT NULL,
    subject        VARCHAR(200) NOT NULL,
    dedupe_key     VARCHAR(120),
    status         ENUM('PENDING','SENT','FAILED','DEAD') NOT NULL DEFAULT 'PENDING',
    attempts       TINYINT UNSIGNED NOT NULL DEFAULT 0,
    last_error     VARCHAR(500),
    next_retry_at  DATETIME NULL,
    sent_at        DATETIME NULL,
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_email_dedupe UNIQUE (to_address, dedupe_key),
    CONSTRAINT fk_el_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_el_retry (status, next_retry_at)
) ENGINE=InnoDB;

CREATE TABLE announcements (
    id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    title       VARCHAR(150) NOT NULL,
    body        TEXT NOT NULL,
    audience    ENUM('ALL','STUDENTS','RECRUITERS') NOT NULL DEFAULT 'ALL',
    pinned      BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at  DATETIME NULL,
    created_by  BIGINT UNSIGNED NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_an_user FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_an_audience (audience, created_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. GOVERNANCE
-- ---------------------------------------------------------------------
CREATE TABLE audit_logs (
    id           BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    actor_id     BIGINT UNSIGNED NULL,
    action       VARCHAR(60) NOT NULL,                -- e.g. RECRUITER_APPROVED
    entity_type  VARCHAR(40) NOT NULL,
    entity_id    BIGINT UNSIGNED NULL,
    details      JSON NULL,                           -- never contains secrets / PII beyond ids
    ip_address   VARCHAR(45),
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_au_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_au_actor (actor_id, created_at),
    INDEX idx_au_entity (entity_type, entity_id)
) ENGINE=InnoDB;

CREATE TABLE system_settings (
    setting_key   VARCHAR(80) PRIMARY KEY,
    setting_value VARCHAR(500) NOT NULL,
    updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT INTO system_settings (setting_key, setting_value) VALUES
  ('resume.max_size_mb', '5'),
  ('auth.max_failed_logins', '5'),
  ('auth.lock_minutes', '15'),
  ('placement.require_enrollment_verification', 'true');
