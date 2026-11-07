-- Verified placement certificates. One credential per accepted offer; the random code is what a public verification link carries.
-- The code column is case-sensitive (ascii_bin) so two codes that differ only in letter case can never collide or match each other.
CREATE TABLE placement_credentials (
    id         BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    code       VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    offer_id   BIGINT UNSIGNED NOT NULL,
    student_id BIGINT UNSIGNED NOT NULL,
    issued_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pcred_offer   FOREIGN KEY (offer_id)   REFERENCES offers(id)           ON DELETE CASCADE,
    CONSTRAINT fk_pcred_student FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    UNIQUE KEY uq_pcred_code  (code),
    UNIQUE KEY uq_pcred_offer (offer_id),
    INDEX idx_pcred_student (student_id)
) ENGINE=InnoDB;
