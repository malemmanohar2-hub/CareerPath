-- Opt-in student leaderboard (contract: docs/API_BEST_FIT_LEADERBOARD.md).
-- Nobody is on the board until they switch it on themselves, so the default is FALSE for every existing and new student.
ALTER TABLE student_profiles
    ADD COLUMN leaderboard_opt_in  BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN leaderboard_opted_at DATETIME(3) NULL;

CREATE INDEX idx_student_leaderboard ON student_profiles (leaderboard_opt_in);
