-- Phase 5: company / enrolment verification workflow

ALTER TABLE companies
    ADD COLUMN review_remarks VARCHAR(500) NULL,
    ADD COLUMN reviewed_by    BIGINT UNSIGNED NULL,
    ADD COLUMN reviewed_at    DATETIME NULL,
    ADD CONSTRAINT fk_company_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE student_profiles
    ADD COLUMN enrollment_remarks     VARCHAR(255) NULL,
    ADD COLUMN enrollment_reviewed_at DATETIME NULL;

ALTER TABLE company_verifications
    ADD COLUMN original_filename VARCHAR(255) NULL;

CREATE INDEX idx_sp_enrollment ON student_profiles (enrollment_status);
CREATE INDEX idx_users_status ON users (status);
