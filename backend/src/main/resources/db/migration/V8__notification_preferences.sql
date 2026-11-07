-- Optional emails a person can switch off (new-job alerts, deadline reminders).
-- A missing row means "both on". Mails about a person's own applications, exams, interviews and offers are never optional.
CREATE TABLE notification_preferences (
    user_id            BIGINT UNSIGNED PRIMARY KEY,
    job_alerts         BOOLEAN NOT NULL DEFAULT TRUE,
    deadline_reminders BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_notif_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
