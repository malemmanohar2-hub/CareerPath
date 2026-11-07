-- Online exams (the assessment round). One exam per job; every shortlisted candidate gets an attempt.

CREATE TABLE exams (
    id               BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    job_id           BIGINT UNSIGNED NOT NULL,
    title            VARCHAR(150) NOT NULL,
    instructions     TEXT,
    duration_minutes INT NOT NULL,
    pass_percent     DECIMAL(5,2) NOT NULL DEFAULT 50.00,
    negative_marking DECIMAL(4,2) NOT NULL DEFAULT 0.00,
    shuffle          BOOLEAN NOT NULL DEFAULT TRUE,
    opens_at         DATETIME NOT NULL,
    closes_at        DATETIME NOT NULL,
    status           ENUM('DRAFT','PUBLISHED','CLOSED') NOT NULL DEFAULT 'DRAFT',
    created_by       BIGINT UNSIGNED NOT NULL,
    published_at     DATETIME NULL,
    created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_exam_job  FOREIGN KEY (job_id)     REFERENCES jobs(id)  ON DELETE CASCADE,
    CONSTRAINT fk_exam_user FOREIGN KEY (created_by) REFERENCES users(id),
    CONSTRAINT ck_exam_window CHECK (closes_at > opens_at),
    UNIQUE KEY uq_exam_job (job_id),
    INDEX idx_exam_status_close (status, closes_at)
) ENGINE=InnoDB;

CREATE TABLE exam_questions (
    id       BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    exam_id  BIGINT UNSIGNED NOT NULL,
    position INT NOT NULL,
    topic    VARCHAR(60) NOT NULL DEFAULT 'General',
    prompt   TEXT NOT NULL,
    kind     ENUM('SINGLE','MULTIPLE') NOT NULL DEFAULT 'SINGLE',
    marks    INT NOT NULL DEFAULT 1,
    CONSTRAINT fk_eq_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
    INDEX idx_eq_exam (exam_id, position)
) ENGINE=InnoDB;

CREATE TABLE exam_options (
    id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    question_id BIGINT UNSIGNED NOT NULL,
    position    INT NOT NULL,
    label       VARCHAR(500) NOT NULL,
    is_correct  BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_eo_question FOREIGN KEY (question_id) REFERENCES exam_questions(id) ON DELETE CASCADE,
    INDEX idx_eo_question (question_id, position)
) ENGINE=InnoDB;

CREATE TABLE exam_attempts (
    id             BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    exam_id        BIGINT UNSIGNED NOT NULL,
    application_id BIGINT UNSIGNED NOT NULL,
    student_id     BIGINT UNSIGNED NOT NULL,
    status         ENUM('NOT_STARTED','IN_PROGRESS','SUBMITTED','ABSENT') NOT NULL DEFAULT 'NOT_STARTED',
    seed           BIGINT NOT NULL,
    started_at     DATETIME NULL,
    deadline_at    DATETIME NULL,
    submitted_at   DATETIME NULL,
    auto_submitted BOOLEAN NOT NULL DEFAULT FALSE,
    score          DECIMAL(8,2) NULL,
    max_score      DECIMAL(8,2) NULL,
    percent        DECIMAL(5,2) NULL,
    passed         BOOLEAN NULL,
    tab_switches   INT NOT NULL DEFAULT 0,
    reminder_sent  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_ea_exam    FOREIGN KEY (exam_id)        REFERENCES exams(id)            ON DELETE CASCADE,
    CONSTRAINT fk_ea_app     FOREIGN KEY (application_id) REFERENCES applications(id)     ON DELETE CASCADE,
    CONSTRAINT fk_ea_student FOREIGN KEY (student_id)     REFERENCES student_profiles(id) ON DELETE CASCADE,
    UNIQUE KEY uq_attempt_exam_app (exam_id, application_id),
    INDEX idx_attempt_student (student_id),
    INDEX idx_attempt_status_deadline (status, deadline_at)
) ENGINE=InnoDB;

CREATE TABLE exam_answers (
    id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    attempt_id  BIGINT UNSIGNED NOT NULL,
    question_id BIGINT UNSIGNED NOT NULL,
    selected    VARCHAR(255) NOT NULL DEFAULT '',   -- option ids, comma separated; empty means cleared
    awarded     DECIMAL(6,2) NULL,                  -- marks earned for this question, filled when graded
    CONSTRAINT fk_ean_attempt  FOREIGN KEY (attempt_id)  REFERENCES exam_attempts(id)  ON DELETE CASCADE,
    CONSTRAINT fk_ean_question FOREIGN KEY (question_id) REFERENCES exam_questions(id) ON DELETE CASCADE,
    UNIQUE KEY uq_answer_attempt_question (attempt_id, question_id)
) ENGINE=InnoDB;
