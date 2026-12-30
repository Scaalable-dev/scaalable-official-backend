-- ============================================================================
-- Migration: 002_enhance_applications_table.sql
-- Purpose:   Safely extend the existing `applications` table with structured
--            IT/service-company candidate fields (personal, professional,
--            education, JSON skills, social profiles, optional document, consent).
-- Safety:    Non-destructive. Preserves all existing columns and records.
--            Reuses existing `name`, `email`, `phone`, `resume_url`, `cover_letter`.
--            No DROP TABLE, no TRUNCATE, no DELETE.
-- Usage:     Run idempotently via `npm run db:migrate` (scripts/migrateDb.js).
-- ============================================================================

ALTER TABLE applications
  ADD COLUMN current_location VARCHAR(150) NOT NULL DEFAULT '' AFTER phone,
  ADD COLUMN total_experience DECIMAL(4, 1) NOT NULL DEFAULT 0.0 AFTER experience,
  ADD COLUMN relevant_experience DECIMAL(4, 1) NOT NULL DEFAULT 0.0 AFTER total_experience,
  ADD COLUMN current_employment_status ENUM('STUDENT', 'EMPLOYED', 'UNEMPLOYED', 'FREELANCER') NOT NULL DEFAULT 'UNEMPLOYED' AFTER relevant_experience,
  ADD COLUMN current_company VARCHAR(150) NULL AFTER current_employment_status,
  ADD COLUMN current_designation VARCHAR(150) NULL AFTER current_company,
  ADD COLUMN current_ctc DECIMAL(12, 2) NULL AFTER current_designation,
  ADD COLUMN expected_ctc DECIMAL(12, 2) NOT NULL DEFAULT 0.00 AFTER current_ctc,
  ADD COLUMN notice_period ENUM('IMMEDIATE', '15_DAYS', '30_DAYS', '60_DAYS', '90_DAYS', 'OTHER') NOT NULL DEFAULT 'IMMEDIATE' AFTER expected_ctc,
  ADD COLUMN highest_qualification VARCHAR(150) NOT NULL DEFAULT '' AFTER notice_period,
  ADD COLUMN specialization VARCHAR(150) NOT NULL DEFAULT '' AFTER highest_qualification,
  ADD COLUMN college_name VARCHAR(200) NOT NULL DEFAULT '' AFTER specialization,
  ADD COLUMN graduation_year SMALLINT UNSIGNED NOT NULL DEFAULT 2000 AFTER college_name,
  ADD COLUMN cgpa_or_percentage VARCHAR(30) NULL AFTER graduation_year,
  ADD COLUMN skills JSON NULL AFTER cgpa_or_percentage,
  ADD COLUMN linkedin_url VARCHAR(500) NULL AFTER skills,
  ADD COLUMN github_url VARCHAR(500) NULL AFTER linkedin_url,
  ADD COLUMN portfolio_url VARCHAR(500) NULL AFTER github_url,
  ADD COLUMN additional_document_url VARCHAR(500) NULL AFTER resume_url,
  ADD COLUMN privacy_consent TINYINT(1) NOT NULL DEFAULT 0 AFTER cover_letter,
  ADD INDEX idx_applications_current_location (current_location),
  ADD INDEX idx_applications_employment_status (current_employment_status),
  ADD INDEX idx_applications_notice_period (notice_period),
  ADD INDEX idx_applications_graduation_year (graduation_year),
  ADD CONSTRAINT chk_applications_experience_non_negative
    CHECK (total_experience >= 0 AND relevant_experience >= 0 AND relevant_experience <= total_experience),
  ADD CONSTRAINT chk_applications_ctc_non_negative
    CHECK ((current_ctc IS NULL OR current_ctc >= 0) AND expected_ctc >= 0),
  ADD CONSTRAINT chk_applications_graduation_year
    CHECK (graduation_year BETWEEN 1950 AND 2100);
