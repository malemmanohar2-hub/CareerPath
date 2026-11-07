-- Resume builder: one editable draft per student (JSON), kept apart from the uploaded resume versions.
-- Publishing a draft creates an ordinary row in resumes (a generated PDF), so this table never holds anything recruiters see.
CREATE TABLE resume_drafts (
    student_id BIGINT UNSIGNED PRIMARY KEY,
    content    LONGTEXT NOT NULL,
    template   VARCHAR(20) NOT NULL DEFAULT 'classic',
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_resume_drafts_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB;
