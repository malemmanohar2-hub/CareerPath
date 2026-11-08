-- Mock Interview Coach: private practice sessions of one student (contract: docs/API_MOCK_INTERVIEW.md).
-- The questions of a session are copied into questions_json so a session stays stable if the question bank changes.
-- Nothing here is visible to recruiters or admins through any endpoint.
CREATE TABLE mock_interviews (
    id              BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    student_id      BIGINT UNSIGNED NOT NULL,
    kind            VARCHAR(20) NOT NULL,
    job_id          BIGINT UNSIGNED NULL,
    job_title       VARCHAR(200) NULL,
    mode            VARCHAR(10) NOT NULL DEFAULT 'BASIC',
    status          VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS',
    question_count  INT NOT NULL,
    questions_json  LONGTEXT NOT NULL,
    overall_score   INT NULL,
    result_json     LONGTEXT NULL,
    created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    finished_at     DATETIME(3) NULL,
    CONSTRAINT fk_mock_interviews_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    CONSTRAINT fk_mock_interviews_job     FOREIGN KEY (job_id)     REFERENCES jobs(id)             ON DELETE SET NULL,
    INDEX idx_mock_interviews_student (student_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE mock_interview_answers (
    id              BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    interview_id    BIGINT UNSIGNED NOT NULL,
    question_index  INT NOT NULL,
    question_text   VARCHAR(500) NOT NULL,
    category        VARCHAR(20) NOT NULL,
    answer          TEXT NOT NULL,
    score           INT NOT NULL,
    feedback_json   TEXT NOT NULL,
    created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_mock_answers_interview FOREIGN KEY (interview_id) REFERENCES mock_interviews(id) ON DELETE CASCADE,
    CONSTRAINT uq_mock_answer UNIQUE (interview_id, question_index),
    INDEX idx_mock_answers_interview (interview_id)
) ENGINE=InnoDB;
