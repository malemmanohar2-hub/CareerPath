-- Phase 9: recruiter candidate search opt-out, placement resources.

-- Students decide whether companies may find them in candidate search. On by default; they can turn it off any time.
ALTER TABLE student_profiles ADD COLUMN searchable BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE resources (
    id          BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    title       VARCHAR(150) NOT NULL,
    description TEXT,
    url         VARCHAR(255) NOT NULL,
    category    VARCHAR(30)  NOT NULL DEFAULT 'GENERAL',
    created_by  BIGINT UNSIGNED NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_res_user FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_res_category (category, created_at)
) ENGINE=InnoDB;
