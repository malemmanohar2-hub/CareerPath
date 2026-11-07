-- Students can bookmark jobs and come back to them later.
CREATE TABLE saved_jobs (
    id         BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    student_id BIGINT UNSIGNED NOT NULL,
    job_id     BIGINT UNSIGNED NOT NULL,
    saved_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_saved_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    CONSTRAINT fk_saved_job     FOREIGN KEY (job_id)     REFERENCES jobs(id)             ON DELETE CASCADE,
    UNIQUE KEY uq_saved_student_job (student_id, job_id),
    INDEX idx_saved_student (student_id, saved_at)
) ENGINE=InnoDB;

-- Browsing sorts by publication date and filters "posted within".
CREATE INDEX idx_jobs_published ON jobs (status, published_at);
