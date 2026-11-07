-- =====================================================================
-- CampusHire: one-time local MySQL setup (run as a MySQL admin user)
-- Creates ONLY a new database + a new user limited to that database.
-- It does not read, alter or drop anything in any other schema.
--
--   "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p < docs\db-setup.sql
--
-- CHANGE THE PASSWORD BELOW before running, then put the same value in
-- backend/.env (DB_PASSWORD).
-- =====================================================================
CREATE DATABASE IF NOT EXISTS campushire
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'campushire_app'@'localhost' IDENTIFIED BY 'CHANGE_ME_strong_password';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
    ON campushire.* TO 'campushire_app'@'localhost';

FLUSH PRIVILEGES;
