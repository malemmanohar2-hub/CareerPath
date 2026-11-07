-- Phase 8: reliable email delivery.
-- The body is kept ONLY while an email is not yet delivered (so it can be retried) and is wiped as soon as it is sent.
-- Emails that carry one-time links (verification, password reset) never have their body stored at all.
ALTER TABLE email_logs
    ADD COLUMN body MEDIUMTEXT NULL AFTER subject,
    ADD COLUMN link VARCHAR(255) NULL AFTER body;
