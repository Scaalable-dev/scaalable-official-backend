-- ============================================================================
-- Career Management System — Database Schema
-- Schema Version: 1.1.0
-- Target Engine:  MySQL 8.0+ (InnoDB, utf8mb4_unicode_ci)
-- Safety:         Non-destructive & idempotent (CREATE TABLE IF NOT EXISTS)
--                 No DROP TABLE, no TRUNCATE, no seed/fake production records.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. admins
-- Stores system administrator accounts. Admins are deactivated via is_active=0
-- rather than hard-deleted to preserve job and application-note audit trails.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admins (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'ADMIN',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_admins_email (email),
  KEY idx_admins_role (role),
  KEY idx_admins_is_active (is_active)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. jobs
-- Stores job postings created and managed by administrators.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jobs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  admin_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(200) NOT NULL,
  department VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  requirements TEXT NULL,
  responsibilities TEXT NULL,
  location VARCHAR(150) NOT NULL,
  employment_type ENUM('FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT') NOT NULL DEFAULT 'FULL_TIME',
  experience VARCHAR(100) NULL,
  salary_min DECIMAL(12, 2) NULL,
  salary_max DECIMAL(12, 2) NULL,
  deadline DATE NULL,
  status ENUM('DRAFT', 'PUBLISHED', 'CLOSED') NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_jobs_admin_id (admin_id),
  KEY idx_jobs_status (status),
  KEY idx_jobs_department (department),
  KEY idx_jobs_location (location),
  KEY idx_jobs_employment_type (employment_type),
  KEY idx_jobs_deadline (deadline),
  KEY idx_jobs_title (title),
  KEY idx_jobs_status_created_at (status, created_at),

  CONSTRAINT chk_jobs_salary_non_negative
    CHECK ((salary_min IS NULL OR salary_min >= 0) AND (salary_max IS NULL OR salary_max >= 0)),
  CONSTRAINT chk_jobs_salary_range
    CHECK (salary_min IS NULL OR salary_max IS NULL OR salary_max >= salary_min),
  CONSTRAINT fk_jobs_admin_id
    FOREIGN KEY (admin_id)
    REFERENCES admins (id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. applications
-- Stores detailed IT/service-company candidate job applications.
-- Reuses existing `name` column for candidate full_name (no duplicate name columns).
-- Deleting a job sets job_id = NULL to preserve historical candidate records.
-- Unique (job_id, email) prevents duplicate applications to the same active job
-- while still allowing multiple preserved rows with job_id IS NULL in MySQL.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  job_id BIGINT UNSIGNED NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  current_location VARCHAR(150) NOT NULL DEFAULT '',
  experience VARCHAR(100) NULL,
  total_experience DECIMAL(4, 1) NOT NULL DEFAULT 0.0,
  relevant_experience DECIMAL(4, 1) NOT NULL DEFAULT 0.0,
  current_employment_status ENUM('STUDENT', 'EMPLOYED', 'UNEMPLOYED', 'FREELANCER') NOT NULL DEFAULT 'UNEMPLOYED',
  current_company VARCHAR(150) NULL,
  current_designation VARCHAR(150) NULL,
  current_ctc DECIMAL(12, 2) NULL,
  expected_ctc DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  notice_period ENUM('IMMEDIATE', '15_DAYS', '30_DAYS', '60_DAYS', '90_DAYS', 'OTHER') NOT NULL DEFAULT 'IMMEDIATE',
  highest_qualification VARCHAR(150) NOT NULL DEFAULT '',
  specialization VARCHAR(150) NOT NULL DEFAULT '',
  college_name VARCHAR(200) NOT NULL DEFAULT '',
  graduation_year SMALLINT UNSIGNED NOT NULL DEFAULT 2000,
  cgpa_or_percentage VARCHAR(30) NULL,
  skills JSON NULL,
  linkedin_url VARCHAR(500) NULL,
  github_url VARCHAR(500) NULL,
  portfolio_url VARCHAR(500) NULL,
  resume_url VARCHAR(500) NOT NULL,
  additional_document_url VARCHAR(500) NULL,
  cover_letter TEXT NULL,
  privacy_consent TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM(
    'PENDING',
    'UNDER_REVIEW',
    'SHORTLISTED',
    'INTERVIEW_SCHEDULED',
    'REJECTED',
    'SELECTED'
  ) NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_applications_job_email (job_id, email),
  KEY idx_applications_job_id (job_id),
  KEY idx_applications_email (email),
  KEY idx_applications_status (status),
  KEY idx_applications_created_at (created_at),
  KEY idx_applications_job_status (job_id, status),
  KEY idx_applications_current_location (current_location),
  KEY idx_applications_employment_status (current_employment_status),
  KEY idx_applications_notice_period (notice_period),
  KEY idx_applications_graduation_year (graduation_year),

  CONSTRAINT chk_applications_experience_non_negative
    CHECK (total_experience >= 0 AND relevant_experience >= 0 AND relevant_experience <= total_experience),
  CONSTRAINT chk_applications_ctc_non_negative
    CHECK ((current_ctc IS NULL OR current_ctc >= 0) AND expected_ctc >= 0),
  CONSTRAINT chk_applications_graduation_year
    CHECK (graduation_year BETWEEN 1950 AND 2100),
  CONSTRAINT fk_applications_job_id
    FOREIGN KEY (job_id)
    REFERENCES jobs (id)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. queries
-- Stores public contact form inquiries managed by administrators.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS queries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL,
  subject VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('NEW', 'IN_PROGRESS', 'RESOLVED', 'CLOSED') NOT NULL DEFAULT 'NEW',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_queries_email (email),
  KEY idx_queries_status (status),
  KEY idx_queries_created_at (created_at),
  KEY idx_queries_status_created_at (status, created_at)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. application_notes
-- Stores internal admin review notes attached to candidate applications.
-- Permanently deleting an application cascade-deletes its notes.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS application_notes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  admin_id BIGINT UNSIGNED NOT NULL,
  note TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_application_notes_application_id (application_id),
  KEY idx_application_notes_admin_id (admin_id),
  KEY idx_application_notes_app_created (application_id, created_at),

  CONSTRAINT fk_application_notes_application_id
    FOREIGN KEY (application_id)
    REFERENCES applications (id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT fk_application_notes_admin_id
    FOREIGN KEY (admin_id)
    REFERENCES admins (id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;
